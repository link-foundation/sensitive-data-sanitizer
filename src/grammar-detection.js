import { Buffer } from 'node:buffer';
import { isIP } from 'node:net';
import { providerCredentials } from './credential-grammar.js';
import { escapePattern } from './escape-pattern.js';
import { sensitivePrefixes } from './sensitive-grammar.js';
import { grammarFinding } from './sensitive-ontology.js';

const tokenSegment = sensitivePrefixes.get('jwt_segment');
const segmentedCredentials = [
  ['jwt', ['eyJ']],
  ['discord', ['M', 'N']],
].map(([rule, markers]) => ({
  markers,
  match: sensitivePrefixes.get(`${rule}_token`),
  finding: grammarFinding(`${rule}_token`, rule),
}));
const providersByMarker = new Map();
for (const {
  rule,
  name,
  markers,
  leftBoundary,
  rightBoundary,
  spanStart,
} of providerCredentials) {
  const provider = {
    match: sensitivePrefixes.get(name),
    finding: grammarFinding(name, rule),
    leftBoundary,
    rightBoundary,
    spanStart,
  };
  for (const marker of markers) {
    const providers = providersByMarker.get(marker) ?? [];
    providers.push(provider);
    providersByMarker.set(marker, providers);
  }
}
const providerMarker = [...providersByMarker]
  .map(([marker, providers]) => {
    const guard = providers[0].leftBoundary?.source;
    const anchored =
      guard &&
      providers.every(
        (provider) =>
          !provider.spanStart && provider.leftBoundary?.source === guard
      );
    return `${anchored ? `(?<!${guard})` : ''}${escapePattern(marker)}`;
  })
  .join('|');

export function detectCredentialGrammar(text, emit) {
  detectProviderCredentials(text, emit);
  detectSegmentedCredentials(text, emit);
  detectCompactJose(text, emit);
}

function detectProviderCredentials(text, emit) {
  // Marker discovery allows overlapping prefixes. Each provider keeps its own
  // last end so non-overlapping findings match its former scanner behavior.
  const lastEnd = new Map();
  const candidates = new RegExp(providerMarker, 'g');
  let candidate;
  while ((candidate = candidates.exec(text))) {
    candidates.lastIndex = candidate.index + 1;
    for (const {
      match,
      finding,
      leftBoundary,
      rightBoundary,
      spanStart,
    } of providersByMarker.get(candidate[0])) {
      const start = spanStart
        ? spanStart(text, candidate.index)
        : candidate.index;
      if (
        start < (lastEnd.get(finding.rule) ?? 0) ||
        leftBoundary?.test(text[start - 1] ?? '')
      ) {
        continue;
      }
      const end = match(text, start);
      if (end > start && !rightBoundary?.test(text[end] ?? '')) {
        lastEnd.set(finding.rule, end);
        emit({ ...finding, start, end });
      }
    }
  }
}

function detectSegmentedCredentials(text, emit) {
  if (!text.includes('.')) {
    return;
  }
  for (const { markers, match, finding } of segmentedCredentials) {
    const positions = markers.map(() => -1);
    let next = 0;
    while (next < text.length) {
      for (const [i, marker] of markers.entries()) {
        if (positions[i] < next) {
          const at = text.indexOf(marker, next);
          positions[i] = at < 0 ? text.length : at;
        }
      }
      const start = Math.min(...positions);
      if (start === text.length) {
        break;
      }
      const end = match(text, start);
      // Another prefix inside a failed segment has the same following
      // segments and fewer characters before the first separator.
      next = end > start ? end : tokenSegment(text, start);
      if (end > start) {
        emit({ ...finding, start, end });
      }
    }
  }
}

const MAX_PROTECTED_HEADER = 4096;
const base64url = sensitivePrefixes.get('jwt_unit');
const headerPrefix = sensitivePrefixes.get('jose_start');
const signedCompact = sensitivePrefixes.get('jws_compact');
const encryptedCompact = sensitivePrefixes.get('jwe_compact');
const signedFinding = grammarFinding('jws_compact', 'jwt');
const encryptedFinding = grammarFinding('jwe_compact', 'jwt');

function parseProtectedHeader(raw) {
  const bytes = Buffer.from(raw, 'base64url');
  const json = bytes.toString('utf8');
  if (
    !json.trimStart().startsWith('{') ||
    bytes.toString('base64url') !== raw
  ) {
    return undefined;
  }
  try {
    const header = JSON.parse(json);
    return typeof header.alg === 'string' && header.alg ? header : undefined;
  } catch {
    return undefined;
  }
}

function protectedHeaderStart(text, dot) {
  let start = dot;
  while (
    dot - start <= MAX_PROTECTED_HEADER &&
    start > 0 &&
    base64url(text, start - 1) === start
  ) {
    start--;
  }
  // JSON starts with a brace or ASCII whitespace, even before decoding.
  return dot - start >= 12 &&
    dot - start <= MAX_PROTECTED_HEADER &&
    headerPrefix(text, start) > start
    ? start
    : -1;
}

function detectCompactJose(text, emit) {
  let dot = text.indexOf('.');
  while (dot >= 0) {
    const start = protectedHeaderStart(text, dot);
    const header =
      start >= 0 ? parseProtectedHeader(text.slice(start, dot)) : undefined;
    let end = -1;
    if (header) {
      const encrypted = typeof header.enc === 'string' && header.enc;
      end = (encrypted ? encryptedCompact : signedCompact)(text, start);
      if (
        end > dot &&
        (encrypted || header.alg === 'none' || text[end - 1] !== '.')
      ) {
        emit({ ...(encrypted ? encryptedFinding : signedFinding), start, end });
      }
    }
    dot = text.indexOf('.', Math.max(dot + 1, end));
  }
}

const quotedMailbox = sensitivePrefixes.get('quoted_mailbox');
const mailboxFinding = grammarFinding('quoted_mailbox', 'email');
const addressAtom = sensitivePrefixes.get('address_atom');
const domainLiteral = sensitivePrefixes.get('domain_literal');
const dotMailboxFinding = grammarFinding('dot_mailbox', 'email');
const mailboxBoundary = /[\p{L}\p{N}_-]/u;
const alphanumeric = /[\p{L}\p{N}]/u;
const letter = /\p{L}/u;

function codePointAt(text, index) {
  const point = text.codePointAt(index);
  return point === undefined ? '' : String.fromCodePoint(point);
}

function escapedQuote(text, index, floor) {
  let start = index;
  while (start > floor && text[start - 1] === '\\') {
    start--;
  }
  return (index - start) % 2 !== 0;
}

function openingQuote(text, close) {
  const floor = Math.max(0, close - 320);
  if (!escapedQuote(text, close, floor)) {
    for (let index = close - 1; index >= floor; index--) {
      const character = text[index];
      if (character === '\n' || character === '\r') {
        break;
      }
      if (character === '"' && !escapedQuote(text, index, floor)) {
        return index;
      }
    }
  }
  return -1;
}

function mailboxDomain(domain) {
  if (!domain.startsWith('[')) {
    const suffix = domain.slice(domain.lastIndexOf('.') + 1);
    return suffix.length >= 2 && suffix.length <= 63;
  }
  const address = domain.slice(1, -1);
  return address.slice(0, 5).toLowerCase() === 'ipv6:'
    ? isIP(address.slice(5)) === 6
    : isIP(address) === 4;
}

export function detectQuotedMailboxes(text, emit) {
  let close = text.indexOf('"@');
  while (close >= 0) {
    const start = openingQuote(text, close);
    const next = close + 2;
    if (start >= 0) {
      const value = text.slice(start, next + 255);
      const end = start + quotedMailbox(value, 0);
      if (
        end > next &&
        !mailboxBoundary.test(codePointAt(text, end)) &&
        mailboxDomain(text.slice(next, end))
      ) {
        emit({ ...mailboxFinding, start, end });
      }
    }
    close = text.indexOf('"@', next);
  }
}

// Scan the last complete alphabetic suffix within the historic domain
// window, including partially copied domains that are invalid in SMTP.
function mailDomainEnd(text, start) {
  if (text[start] === '[') {
    const end = domainLiteral(text.slice(start, start + 255), 0);
    return end > 0 && mailboxDomain(text.slice(start, start + end))
      ? start + end
      : -1;
  }
  if (!alphanumeric.test(codePointAt(text, start))) {
    return -1;
  }
  let suffixSize = 0;
  let end = -1;
  let dot = false;
  let cursor = start;
  for (let count = 0; count <= 317; count++) {
    const character = codePointAt(text, cursor);
    if (letter.test(character)) {
      suffixSize++;
    } else {
      if (
        dot &&
        suffixSize >= 2 &&
        suffixSize <= 63 &&
        !mailboxBoundary.test(character)
      ) {
        end = cursor;
      }
      if (
        character !== '.' &&
        character !== '-' &&
        !alphanumeric.test(character)
      ) {
        break;
      }
      dot = character === '.' && count <= 253;
      suffixSize = 0;
    }
    cursor += character.length;
  }
  return end;
}

function localPartStart(text, at) {
  let start = at;
  while (start > 0) {
    let previous = start - 1;
    const trailing = text.charCodeAt(previous);
    if (trailing >= 0xdc00 && trailing <= 0xdfff && previous > 0) {
      const leading = text.charCodeAt(previous - 1);
      if (leading >= 0xd800 && leading <= 0xdbff) {
        previous--;
      }
    }
    if (addressAtom(text, previous) < 0) {
      break;
    }
    start = previous;
  }
  return start;
}

export function detectDotMailboxes(text, emit) {
  let cursor = 0;
  let at;
  while ((at = text.indexOf('@', cursor)) >= 0) {
    const start = localPartStart(text, at);
    const end =
      start < at && start >= cursor ? mailDomainEnd(text, at + 1) : -1;
    if (end > 0) {
      emit({ ...dotMailboxFinding, start, end });
    }
    cursor = end > 0 ? end : at + 1;
  }
}

const globalSubscriber = sensitivePrefixes.get('international_subscriber');
const localSubscriber = sensitivePrefixes.get('local_subscriber');
const phoneContext = sensitivePrefixes.get('phone_context');
const telephoneFinding = {
  ...grammarFinding('international_subscriber', 'tel-uri'),
  confidence: 0.9,
};
const telephoneScheme = /(?<![\p{L}\p{N}_])tel:[ \t]*/giu;
const telephoneDigit = /[0-9]/;
const visualNumberUnit = /[0-9(). -]/;
const telephoneBoundary = /[\p{L}\p{N}_]/u;

function telephoneEnd(value, global) {
  const end = (global ? globalSubscriber : localSubscriber)(value, 0);
  if (end < 0 || /[\p{L}\p{N}_%+#*]/u.test(codePointAt(value, end))) {
    return -1;
  }
  const subscriber = value.slice(0, end);
  const extension = subscriber.indexOf(';');
  const number = extension < 0 ? subscriber : subscriber.slice(0, extension);
  const digits = number.replace(global ? /\D/g : /[^\da-f#*]/gi, '').length;
  if (digits < (global ? 8 : 1) || digits > 15) {
    return -1;
  }
  if (!global && phoneContext(value, end) <= end) {
    return -1;
  }
  const tail = extension < 0 ? 0 : subscriber.indexOf('=', extension) + 1;
  return trimTelephonePunctuation(value, tail, end);
}

function trimTelephonePunctuation(value, tail, end) {
  // An unmatched closing parenthesis or a full stop can delimit prose.
  let trimmed = end;
  let parentheses = 0;
  for (let index = tail; index < end; index++) {
    if (value[index] === '(') {
      parentheses++;
    } else if (value[index] === ')') {
      parentheses--;
    }
  }
  while (
    value[trimmed - 1] === '.' ||
    value[trimmed - 1] === '-' ||
    (value[trimmed - 1] === ')' && parentheses < 0)
  ) {
    if (value[trimmed - 1] === ')') {
      parentheses++;
    }
    trimmed--;
  }
  return trimmed;
}

// Recovered log spellings (including spaces, missing context, and partial
// numbers) keep the existing tel-uri rule and its 40-character bound.
function recoveredTelephoneEnd(value) {
  const start = value.startsWith('+') ? 1 : 0;
  if (!telephoneDigit.test(value[start] ?? '')) {
    return -1;
  }
  let end = -1;
  for (let cursor = start; cursor < start + 40; cursor++) {
    const character = value[cursor] ?? '';
    if (!visualNumberUnit.test(character)) {
      break;
    }
    if (
      telephoneDigit.test(character) &&
      !telephoneBoundary.test(codePointAt(value, cursor + 1))
    ) {
      end = cursor + 1;
    }
  }
  return end;
}

export function detectTelephoneUris(text, emit) {
  for (const scheme of text.matchAll(telephoneScheme)) {
    const start = scheme.index + scheme[0].length;
    const value = text.slice(start, start + 257);
    const parsed = telephoneEnd(value, value.startsWith('+'));
    const recovered = recoveredTelephoneEnd(value);
    const end = parsed <= 256 ? Math.max(parsed, recovered) : recovered;
    if (end > 0) {
      emit({ ...telephoneFinding, start, end: start + end });
    }
  }
}

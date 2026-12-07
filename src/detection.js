import {
  cardNetwork,
  cardEvidence,
  cardContext,
  uatpCard,
} from './confidence.js';
import { isIP } from 'node:net';
import { Buffer } from 'node:buffer';
import { serviceRules } from './rules.js';
import { detectContext, valueRange, authorizationRanges } from './context.js';
import { detectGitleaks } from './gitleaks.js';
import {
  detectCredentialFormats,
  credentialPlaceholder,
  maskedValue,
} from './credentials.js';
import { localAddress } from './public.js';
import { detectKnownPersonal } from './personal-variants.js';
import { detectKnownRecords, hasRecordKey } from './known-records.js';
import { knownView } from './known-view.js';
import { builtInEnabled } from './policy.js';
import { feature } from './features.js';
import { tokenChecksum } from './token-checksum.js';
import { refineCredentialSpans, cookieValues } from './credential-spans.js';
import { unicodeRun } from './unicode-runs.js';
import { escapePattern } from './escape-pattern.js';
import { reservedPlaceholderTypes } from './placeholder-types.js';
import { candidateLines } from './candidate-lines.js';

export const REDACTED = '[REDACTED]';
const residualStages = new Set([
  'callback-output',
  'redaction-verification',
  'known-output',
  'placeholder-output',
]);
let safeFindingTypes;
function residualMetadata(code, { stage, findingCounts }) {
  if (code !== 'ERR_RESIDUAL' || !residualStages.has(stage)) {
    return {};
  }
  safeFindingTypes ??= new Set([...reservedPlaceholderTypes(), 'CUSTOM']);
  return {
    stage,
    findingCounts: Object.fromEntries(
      Object.entries(findingCounts ?? {}).filter(
        ([type, count]) =>
          safeFindingTypes.has(type) && Number.isSafeInteger(count) && count > 0
      )
    ),
  };
}
export const failure = (code = 'ERR_SANITIZATION', location = {}) =>
  Object.assign(new Error('Sanitization failed; output was blocked.'), {
    code,
    ...residualMetadata(code, location),
    ...Object.fromEntries(
      ['record', 'offset', 'recordOffset']
        .filter(
          (key) => Number.isSafeInteger(location[key]) && location[key] >= 0
        )
        .map((key) => [key, location[key]])
    ),
  });
export function residualFailure(stage, findings) {
  safeFindingTypes ??= new Set([...reservedPlaceholderTypes(), 'CUSTOM']);
  const findingCounts = Object.create(null);
  for (const finding of findings) {
    const type = safeFindingTypes.has(finding.type) ? finding.type : 'CUSTOM';
    findingCounts[type] = (findingCounts[type] ?? 0) + 1;
  }
  return failure('ERR_RESIDUAL', { stage, findingCounts });
}
// Unexpected errors are replaced by a generic failure so no input text can
// leak through an error message. `SENSITIVE_DATA_SANITIZER_DEBUG=1` prints
// the original stack to stderr for local diagnosis (for example a
// `RangeError` from V8's regular-expression stack, #170 and #172); it is off
// by default because a message may quote part of the input.
const debugFailures = (() => {
  try {
    return /^(?:1|true|yes)$/i.test(
      globalThis.process?.env?.SENSITIVE_DATA_SANITIZER_DEBUG ?? ''
    );
  } catch {
    return false;
  }
})();
export function internalFailure(error) {
  if (/^ERR_[A-Z_]+$/.test(error?.code)) {
    return error;
  }
  if (debugFailures) {
    globalThis.process?.stderr?.write(
      `sensitive-data-sanitizer internal failure: ${error?.stack ?? error}\n`
    );
  }
  return failure();
}
export const maxPropagationLength = 256;
// Verification redacts values found again after a replacement, up to this many
// extra rounds, before publication fails closed with ERR_RESIDUAL.
export const residualRounds = 3;
export function personalPattern(value) {
  if (value.length > maxPropagationLength) {
    throw failure('ERR_LIMIT');
  }
  // Split before escaping: replacing hyphens in an escaped pattern can turn
  // a preceding literal backslash into regexp syntax.
  return value
    .split(/[ _-]+/)
    .map(escapePattern)
    .join('[ \\t_-]+');
}
// Hex and base64 spellings of a known secret, at any length. The generic
// decoders need 16 or more encoded characters, so they cannot see short ones.
const encodedForms = new Map();
function knownEncodedForms(value) {
  let pattern = encodedForms.get(value);
  if (!pattern) {
    const bytes = Buffer.from(value, 'utf8');
    const hex = bytes.toString('hex');
    const base64 = bytes.toString('base64').replace(/=+$/, '');
    const url = bytes.toString('base64url');
    const alternatives = [...new Set([hex, hex.toUpperCase()])].join('|');
    const base64Forms = [...new Set([base64, url])].map(escapePattern);
    pattern = new RegExp(
      `(?<![\\da-fA-F])(?:${alternatives})(?![\\da-fA-F])|(?<![\\w+/-])(?:${base64Forms.join('|')})(?:={0,2}(?![\\w+/=-]))`,
      'g'
    );
    if (encodedForms.size > 1024) {
      encodedForms.clear();
    }
    encodedForms.set(value, pattern);
  }
  return pattern;
}

/**
 * Visits matches like `text.matchAll(regex)` without cloning the
 * expression. `matchAll` copies it on every call, and a short structured
 * value pays that copy for each shared pattern (issue 165). The scan keeps
 * its own position, so `visit` may reuse the expression, and leaves
 * `lastIndex` as it found it. Every scan starts at index 0.
 */
export function eachMatch(text, regex, visit) {
  const pattern = regex.global
    ? regex
    : new RegExp(regex.source, `${regex.flags}g`);
  const initial = pattern.lastIndex;
  const unicode = pattern.unicode || pattern.unicodeSets;
  let next = 0;
  try {
    for (;;) {
      pattern.lastIndex = next;
      const match = pattern.exec(text);
      if (match === null) {
        return;
      }
      next =
        match[0] === ''
          ? advanceIndex(text, pattern.lastIndex, unicode)
          : pattern.lastIndex;
      pattern.lastIndex = initial;
      visit(match);
    }
  } finally {
    pattern.lastIndex = initial;
  }
}

/** All matches of `eachMatch` as an array. */
export function scanMatches(text, regex) {
  const matches = [];
  eachMatch(text, regex, (match) => matches.push(match));
  return matches;
}

export function collectMatches(
  text,
  regex,
  emit,
  details,
  group = 0,
  accept = () => true
) {
  eachMatch(text, regex, (match) =>
    collectMatch(match, group, details, accept, emit)
  );
}

export function collectLineMatches(
  text,
  marker,
  regex,
  emit,
  details,
  accept = () => true
) {
  for (const line of candidateLines(text, marker)) {
    eachMatch(line.text, regex, (match) => {
      match.index += line.start;
      collectMatch(match, 0, details, accept, emit);
    });
  }
}

function advanceIndex(text, index, unicode) {
  if (!unicode || index + 1 >= text.length) {
    return index + 1;
  }
  const code = text.charCodeAt(index);
  if (code < 0xd800 || code > 0xdbff) {
    return index + 1;
  }
  const low = text.charCodeAt(index + 1);
  return low >= 0xdc00 && low <= 0xdfff ? index + 2 : index + 1;
}

function collectMatch(match, group, details, accept, emit) {
  const raw = match[group];
  const value = details.category === 'personal' ? raw?.trim() : raw;
  if (
    !value ||
    (details.rule !== 'known-secret' && value.trim() === REDACTED) ||
    !accept(value, match)
  ) {
    return;
  }
  const offset = group ? match[0].lastIndexOf(value) : 0;
  emit({
    start: match.index + offset,
    end: match.index + offset + value.length,
    ...details,
  });
}

// Shannon entropy per code point, divided by the UTF-16 length. Numeric code
// points (a surrogate pair is one) are counted without allocating a string
// per character, so a multi-megabyte value scores quickly. Terms are summed
// in order of first occurrence, which keeps the result bit-identical to a
// string-keyed count (experiments/issue-173/entropy-equivalence.mjs).
export function entropy(value) {
  const ascii = new Float64Array(128);
  const other = new Map();
  const order = [];
  for (let index = 0; index < value.length; index++) {
    const char = value.charCodeAt(index);
    if (char < 128) {
      if (ascii[char]++ === 0) {
        order.push(char);
      }
      continue;
    }
    const point = value.codePointAt(index);
    if (point > 0xffff) {
      index++;
    }
    const count = other.get(point);
    if (count === undefined) {
      order.push(point);
    }
    other.set(point, (count ?? 0) + 1);
  }
  let result = 0;
  for (const char of order) {
    const p = (char < 128 ? ascii[char] : other.get(char)) / value.length;
    result -= p * Math.log2(p);
  }
  return result;
}

export function luhn(value) {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) {
    return false;
  }
  let total = 0;
  for (
    let i = digits.length - 1, double = false;
    i >= 0;
    i--, double = !double
  ) {
    let n = Number(digits[i]);
    if (double) {
      n *= 2;
      if (n > 9) {
        n -= 9;
      }
    }
    total += n;
  }
  return total % 10 === 0;
}

function detectCookies(text, emit) {
  for (const match of text.matchAll(/(?:Set-)?Cookie[ \t]*:[ \t]*/gi)) {
    const range = valueRange(text, match.index + match[0].length, 'line');
    for (const value of range
      ? cookieValues(text, range.start, range.end)
      : []) {
      if (!maskedValue(text.slice(value.start, value.end))) {
        emit({
          ...value,
          type: 'SECRET',
          category: 'credential',
          rule: 'cookie',
        });
      }
    }
  }
}

export function nativeDetect(text, options, emit) {
  const found = [];
  detectNative(text, options, (finding) => found.push(finding));
  for (const finding of refineCredentialSpans(text, found)) {
    if (builtInEnabled(finding, options)) {
      emit(finding);
    }
  }
}

// Characters that cannot be part of a listed-name match: no name gap or
// initial holds them, and no listed value does. A URL value's query may hold
// `&`. A decoded view that only turns `&amp;` or `&lt;` into one of them finds
// nothing the text does not, so it is not built (issue 202). Record values
// may hold them and the `;` of a reference splits CSV cells, so a text with a
// record key keeps the view.
const inertCache = new WeakMap();
function inertCharacters(lists) {
  let inert = '';
  for (const char of '&<') {
    if (
      lists.every(([entries]) => {
        if (!inertCache.has(entries)) {
          inertCache.set(
            entries,
            [...'&<'].filter(
              (mark) =>
                !entries.some(
                  (entry) =>
                    String(entry.value).includes(mark) ||
                    (mark === '&' && entry.type === 'URL')
                )
            )
          );
        }
        return inertCache.get(entries).includes(char);
      })
    ) {
      inert += char;
    }
  }
  return inert;
}

// Listed names are matched in the text, in the records it holds and in its
// decoded view (`%D0%9F…`, `&#1055;…`, `Велими́ра`, `Пряжкинa`). A finding
// of the view covers the original characters it was decoded from.
function detectKnownValues(text, options, emit) {
  const lists = [
    [options.knownPersonal, 'known-personal'],
    [options.confirmedPersonal, 'confirmed-personal'],
  ].filter(([entries]) => entries?.length);
  if (!lists.length) {
    return;
  }
  const view = knownView(
    text,
    options.decode !== false,
    hasRecordKey(text) ? '' : inertCharacters(lists)
  );
  const isDecoded = (start, end) =>
    text.slice(view.starts[start], view.ends[end - 1]) !==
    view.text.slice(start, end);
  const decoded = (finding) => {
    const start = view.starts[finding.start];
    const end = view.ends[finding.end - 1];
    if (isDecoded(finding.start, finding.end)) {
      emit({ ...finding, start, end });
    }
  };
  for (const [entries, rule] of lists) {
    detectKnownPersonal(text, entries, rule, emit, options);
    detectKnownRecords(text, entries, rule, emit, options);
    if (view) {
      detectKnownPersonal(
        view.text,
        entries,
        rule,
        decoded,
        options,
        isDecoded
      );
      detectKnownRecords(view.text, entries, rule, decoded, options);
    }
  }
}

function detectKnownSecrets(text, values, emit) {
  const credential = { type: 'SECRET', category: 'credential' };
  for (const value of values) {
    collectMatches(text, new RegExp(escapePattern(value), 'g'), emit, {
      ...credential,
      rule: 'known-secret',
    });
    collectMatches(text, knownEncodedForms(value), emit, {
      ...credential,
      rule: 'known-secret',
    });
  }
}

export function containsKnownSecret(text, values) {
  let found = false;
  detectKnownSecrets(text, values, () => {
    found = true;
  });
  return found;
}

function quotedEntropy(text, value, offset) {
  const hex = /^[a-f0-9]+$/i.test(value);
  // A named SHA-256 field is explicit checksum metadata. Exact known secrets
  // and credential-specific detectors are independent of this heuristic.
  if (
    hex &&
    (value.length === 40 ||
      (value.length === 64 &&
        /"sha256"[ \t]*:[ \t]*$/i.test(
          text.slice(Math.max(0, offset - 64), offset)
        )))
  ) {
    return false;
  }
  return entropy(value) >= (hex ? 3 : 4.5);
}

function detectNative(text, options, emit) {
  const credential = { type: 'SECRET', category: 'credential' };
  detectKnownSecrets(text, options.knownSecrets ?? [], emit);
  detectKnownValues(text, options, emit);
  if (options.knownOnly) {
    return;
  }
  detectGitleaks(
    text,
    emit,
    options.debug
      ? (details) => options.debug({ event: 'gitleaks-rule', ...details })
      : undefined,
    options
  );
  const checked = (finding) =>
    emit(
      tokenChecksum(text.slice(finding.start, finding.end))
        ? { ...finding, confidence: 0.99 }
        : finding
    );
  for (const [rule, pattern] of serviceRules) {
    collectMatches(text, pattern, checked, { ...credential, rule });
  }
  detectContext(text, emit, options.credentialsOnly);
  if (!options.credentialsOnly) {
    feature('detectPersonalData')(text, emit, options);
  }
  detectCredentialFormats(text, emit);
  // detect-secrets-style quoted entropy detection; bare commit hashes and
  // common tool identifiers remain outside this heuristic's scope.
  collectMatches(
    text,
    /["']([A-Za-z0-9+/=_-]{20,256})["']/g,
    emit,
    { ...credential, rule: 'quoted-entropy' },
    1,
    (value, match) => quotedEntropy(text, value, match.index)
  );
  collectMatches(
    text,
    /-----BEGIN ([A-Z0-9 ]*PRIVATE KEY)-----[\s\S]*?(?:-----END \1-----|$)/g,
    emit,
    { ...credential, type: 'PRIVATE_KEY', rule: 'private-key' }
  );
  detectAuthorization(text, emit, credential);
  detectCookies(text, emit);
  collectMatches(
    text,
    /(?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/([^\s/@]+)@/gi,
    emit,
    { ...credential, rule: 'url-userinfo' },
    1
  );
  collectMatches(
    text,
    /https:\/\/(?:hooks\.slack\.com\/services|(?:canary\.)?discord(?:app)?\.com\/api\/webhooks)\/([^\s"'<>]+)/gi,
    emit,
    { ...credential, rule: 'webhook' },
    1
  );
  if (options.credentialsOnly && !options.paranoid) {
    return;
  }
  detectPersonalFormats(text, options, emit);
  if (options.paranoid) {
    collectMatches(
      text,
      /(?<![A-Za-z0-9_+/-])[A-Za-z0-9_+/-]{20,256}={0,2}(?![A-Za-z0-9_+/-])/g,
      emit,
      { ...credential, rule: 'entropy' },
      0,
      (v) =>
        !(
          /^[a-f0-9]{7,64}$/i.test(v) ||
          /^mcp__|^browser_|^\[REDACTED\]$/.test(v)
        ) && entropy(v) >= 4.2
    );
  }
}

function detectAuthorization(text, emit, credential) {
  for (const match of text.matchAll(
    /(?:Proxy-)?Authorization[ \t]*:[ \t]*/gi
  )) {
    const start = match.index + match[0].length;
    for (const range of authorizationRanges(text, start)) {
      if (!credentialPlaceholder(text.slice(range.start, range.end))) {
        emit({ ...range, ...credential, rule: 'authorization' });
      }
    }
  }
}

// `/` and `|` are valid local-part characters, so `@handle/jane@example.com`
// reads as one address that starts after `@`. A mention keeps its own finding;
// any other leading `@` joins the address so that it cannot survive as a handle.
function emailAfterMention(text, finding) {
  if (
    text[finding.start - 1] !== '@' ||
    /[\p{L}\p{N}_.\]]/u.test(text[finding.start - 2] ?? '')
  ) {
    return finding;
  }
  const handle = /^[\p{L}\p{N}_]{2,32}[/|]/u.exec(
    text.slice(finding.start, finding.end)
  );
  return handle
    ? { ...finding, start: finding.start + handle[0].length }
    : { ...finding, start: finding.start - 1 };
}

// The local part is a `unicodeRun`: a plain `[\p{L}…]+` loop pushed one
// backtracking entry per character on a two-byte string, so a long letter
// run overflowed V8's regular-expression stack (#172).
const email = new RegExp(
  `(?<![\\p{L}\\p{N}_.!#$%&'*+/?^\`{|}~-])${unicodeRun("[\\p{L}\\p{N}_.!#$%&'*+/?^`{|}~-]")}@[\\p{L}\\p{N}](?:[\\p{L}\\p{N}.-]{0,252})\\.[\\p{L}]{2,63}(?![\\p{L}\\p{N}_-])`,
  'gu'
);
function detectPersonalFormats(text, options, emit) {
  collectLineMatches(
    text,
    /@/,
    email,
    (finding) => {
      // `https://user:password@host` is URL user info, not an address.
      if (
        !/[a-z][a-z0-9+.-]*:\/\/[^\s/@]*:$/i.test(
          text.slice(Math.max(0, finding.start - 256), finding.start)
        )
      ) {
        emit(emailAfterMention(text, finding));
      }
    },
    { type: 'EMAIL', category: 'personal', rule: 'email' }
  );
  collectMatches(
    text,
    /(?<!\d)\+\d[\d ()-]{6,24}\d(?!\d)/g,
    (finding) => {
      if (
        /[?&]phone=$/i.test(
          text.slice(Math.max(0, finding.start - 8), finding.start)
        )
      ) {
        const token = /^[^\s&#]+/.exec(
          text.slice(finding.start, finding.end)
        )[0];
        finding.end = finding.start + token.length;
      }
      emit(finding);
    },
    { type: 'PHONE', category: 'personal', rule: 'international-phone' },
    0,
    (v) => {
      const n = v.replace(/\D/g, '').length;
      return n >= 8 && n <= 15;
    }
  );
  collectMatches(
    text,
    /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,
    emit,
    { type: 'CREDIT_CARD', category: 'personal', rule: 'luhn' },
    0,
    (value, match) =>
      luhn(value) &&
      (cardNetwork(value) ||
        (uatpCard(value) && cardContext(text, match.index, value))) &&
      cardEvidence(text, match.index, value)
  );
  collectMatches(
    text,
    /(?<![\w.-])\d{3}([-.])\d{2}\1\d{4}(?![\w-]|\.\d)/g,
    emit,
    { type: 'ID', category: 'personal', rule: 'us-ssn' },
    0,
    (v) => !/^(?:000|666|9\d\d)\D|^\d{3}\D00\D|0000$/.test(v)
  );
  collectMatches(
    text,
    /(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?!\w|\.\d)/g,
    emit,
    { type: 'IP_ADDRESS', category: 'personal', rule: 'ipv4' },
    0,
    (v) =>
      isIP(v) === 4 && (options.publicKnowledge === false || !localAddress(v))
  );
  collectMatches(
    text,
    /(?<![\p{L}\p{M}\p{N}_:>])(?:[a-fA-F0-9]{0,4}:){2,7}[a-fA-F0-9]{0,4}(?![\p{L}\p{M}\p{N}_:<])/gu,
    emit,
    { type: 'IP_ADDRESS', category: 'personal', rule: 'ipv6' },
    0,
    (value, match) => ipv6Evidence(text, value, match.index, options)
  );
}

function ipv6Evidence(text, value, start, options) {
  if (
    isIP(value) !== 6 ||
    (options.publicKnowledge !== false && localAddress(value))
  ) {
    return false;
  }
  // Rust paths such as a::b and namespace prefixes also have IPv6 syntax.
  if (
    /^[a-fA-F0-9]{0,4}::$/.test(value) ||
    (value.split(':').filter(Boolean).length < 3 && !/\d/.test(value))
  ) {
    return false;
  }
  // In documents and their JSON recordings, a short decimal suffix often
  // identifies a component index. Require address context for these forms.
  return (
    !options.documentEntities ||
    value === '::1' ||
    !/^[a-fA-F0-9]{0,2}::\d{1,2}$/.test(value) ||
    /(?<![\p{L}\p{M}\p{N}_])(?:ipv?6?|адрес|host)["'\]\s:=[]*$/iu.test(
      text.slice(Math.max(0, start - 48), start)
    )
  );
}

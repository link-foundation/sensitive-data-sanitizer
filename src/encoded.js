import { mixedRuns } from './mixed-grammar.js';
import { TextDecoder } from 'node:util';
import { Buffer } from 'node:buffer';
import { jsonStringRuns } from './json-string-runs.js';

// Decoded candidates are re-scanned by every detector, so their number is
// bounded per window of the input; a denser window falls back to masking the
// remaining candidates as `encoded-limit` runs, without blocking the text.
const WINDOW = 65536;
const WINDOW_CANDIDATES = 4096;
const MAX_EMBEDDING_DEPTH = 8;
const MAX_EMBEDDED_VIEWS = 128;
const MAX_TEXT_RUN = 8192;
// Inspect a complete bounded binary payload, including any embedded text.
// Ordinary text detection retains its 8 KiB cap.
const WRAPPED_BINARY_LIMIT = 256 * 1024;

// Wrapped runs are `[A-Za-z0-9_+/-]{16,128}(?:\r?\n[A-Za-z0-9_+/-]{1,128})+`
// followed by up to two `=`, and percent-encoded runs are
// chained actual `%XX` escapes. Both are
// matched line by line and escape by escape: as one regular expression, the
// outer loop pushes a backtracking entry per line or escape, so a long run
// overflowed V8's regular-expression stack and failed sanitization closed
// (issue 170).
const WRAPPED = 'wrapped';
const PERCENT = 'percent';
const WRAPPED_HEAD =
  /(?<![A-Za-z0-9_+/-])[A-Za-z0-9_+/-]{16,128}(?=\r?\n[A-Za-z0-9_+/-])/g;
const WRAPPED_LINE = /\r?\n[A-Za-z0-9_+/-]{1,128}(?![A-Za-z0-9_+/-])/y;
const WRAPPED_PADDING = /={1,2}(?![A-Za-z0-9_+/-])/y;
const PERCENT_ESCAPE = /%[\da-fA-F]{2}/g;
const PERCENT_STOP = /[\s"'<>?=&:/]/;
const PERCENT_GAP = 128;

function structural(run) {
  return ['json-content', 'markdown', 'javascript'].includes(run.encoding);
}

export function* decodedRuns(text, debug) {
  for (const root of immediateRuns(text)) {
    yield { ...root, depth: 0 };
    if (root.limited) {
      continue;
    }
    trace(debug, root, 0);
    yield* nestedRuns(root, debug);
  }
}

function trace(debug, run, depth) {
  if (debug && structural(run)) {
    debug({
      event: 'mixed-grammar',
      encoding: run.encoding,
      depth,
      length: run.text.length,
    });
  }
}

// Every structural projection re-enters the same mixed grammar. Charge
// decoded units and views across branches. Keep the independent depth
// bound for opaque codecs. The work list consumes no JS call stack per host.
function* nestedRuns(root, debug) {
  let views = MAX_EMBEDDED_VIEWS;
  let units = Math.max(4096, root.text.length * 4);
  const stack = [
    { runs: immediateRuns(root.text), opaque: Number(!structural(root)) },
  ];
  while (stack.length) {
    const frame = stack.at(-1);
    const { value: run, done } = frame.runs.next();
    if (done) {
      stack.pop();
      continue;
    }
    const depth = stack.length;
    const opaque = frame.opaque + Number(!structural(run));
    if (
      run.limited ||
      opaque > MAX_EMBEDDING_DEPTH ||
      !views ||
      run.text.length > units
    ) {
      yield { start: root.start, end: root.end, limited: true, depth };
      return;
    }
    views--;
    units -= run.text.length;
    trace(debug, run, depth);
    yield { ...root, text: run.text, depth };
    stack.push({ runs: immediateRuns(run.text), opaque });
  }
}

function* immediateRuns(text) {
  // Wrapped runs come first: a line inside a decoded wrapped run is covered
  // by the run's own finding and is not decoded again.
  const patterns = [
    WRAPPED,
    /(?<![A-Za-z0-9_+/-])[A-Za-z0-9_+/-]{16}[A-Za-z0-9_+/-]*={0,2}(?![A-Za-z0-9_+/-])/g,
    PERCENT,
    /(?:&#(?:x[\da-fA-F]{1,6}|\d{1,7});|&(?:amp|lt|gt|quot|apos|nbsp);){2,2048}/g,
    /(?:\\x[\da-fA-F]{2}){2,2048}/g,
    undefined, // JSON candidates use a linear scanner below.
  ];
  const scan = { seen: new Set(), counts: new Map(), covered: [] };
  for (const [index, pattern] of patterns.entries()) {
    const marker = ['\n', '', '%', '&', '\\x', '"'][index];
    if (marker && !text.includes(marker)) {
      continue;
    }
    const inWrappedRun = coverage(scan.covered);
    for (const match of candidateMatches(text, pattern)) {
      if (index !== 1 || !inWrappedRun(match.index)) {
        yield* matchRuns(match, pattern, scan);
      }
    }
  }
  for (const run of mixedRuns(text)) {
    const window = Math.floor(run.start / WINDOW);
    const count = (scan.counts.get(window) ?? 0) + 1;
    scan.counts.set(window, count);
    yield count > WINDOW_CANDIDATES || run.text.length > MAX_TEXT_RUN
      ? { start: run.start, end: run.end, limited: true }
      : run;
  }
}

// Tests ascending offsets against the sorted, disjoint wrapped runs.
function coverage(covered) {
  let cursor = 0;
  return (start) => {
    while (cursor < covered.length && covered[cursor].end <= start) {
      cursor++;
    }
    return cursor < covered.length && covered[cursor].start <= start;
  };
}

function* matchRuns(match, pattern, scan) {
  const raw = match[0];
  const start = match.index;
  const end = start + raw.length;
  const wrapped = pattern === WRAPPED;
  const candidates = runCandidates(raw, wrapped);
  if (!candidates) {
    if (pattern === PERCENT || isLimitedTextRun(raw, wrapped)) {
      const limited = { start, end, limited: true };
      scan.covered.push(limited);
      yield limited;
    }
    return;
  }
  const window = Math.floor(start / WINDOW);
  for (const candidate of candidates) {
    const { text: decoded, encoding } = candidate;
    const key = `${start}:${raw.length}:${decoded}`;
    if (scan.seen.has(key) || !decodedText(raw, decoded)) {
      continue;
    }
    scan.seen.add(key);
    const count = (scan.counts.get(window) ?? 0) + 1;
    scan.counts.set(window, count);
    const inset = encoding === 'json-content' ? 1 : 0;
    const span = { start: start + inset, end: end - inset };
    if (count > WINDOW_CANDIDATES) {
      yield { ...span, limited: true };
      return;
    }
    if (wrapped && scan.covered.at(-1)?.start !== start) {
      scan.covered.push({ start, end });
    }
    yield {
      ...span,
      text: decoded,
      encoding,
      ...(candidate.layout && { layout: candidate.layout }),
    };
  }
}

function runCandidates(raw, wrapped) {
  if (raw.length <= MAX_TEXT_RUN) {
    return decodeCandidates(raw);
  }
  const binary = wrapped && boundedWrappedBinary(raw);
  return binary ? [binary] : undefined;
}

function boundedWrappedBinary(raw) {
  if (raw.length > WRAPPED_BINARY_LIMIT || !isWrappedBinary(raw)) {
    return false;
  }
  const bytes = base64Bytes(raw.replace(/\s/g, ''));
  if (!bytes) {
    return false;
  }
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (decodedText(raw, decoded)) {
      return undefined;
    }
  } catch {
    /* Binary content still needs an embedded-text detection view. */
  }
  return {
    encoding: 'binary',
    // Preserve text offsets within the view while separating binary controls
    // and invalid UTF-8. This view is never used to reconstruct binary bytes.
    text: bytes
      .toString('utf8')
      // eslint-disable-next-line no-control-regex -- Replace binary controls in the text detection view.
      .replace(/[\x00-\x08\x0e-\x1f\x7f\ufffd]/g, ' '),
  };
}

function candidateMatches(text, pattern) {
  if (pattern === WRAPPED) {
    return wrappedMatches(text);
  }
  if (pattern === PERCENT) {
    return percentMatches(text);
  }
  return pattern ? text.matchAll(pattern) : jsonStringRuns(text, MAX_TEXT_RUN);
}

// The next wrapped run at or after `from`: a head line of 16 to 128 characters
// and one or more complete lines of at most 128 characters.
function wrappedAt(text, from) {
  const head = new RegExp(WRAPPED_HEAD);
  head.lastIndex = from;
  const line = new RegExp(WRAPPED_LINE);
  const padding = new RegExp(WRAPPED_PADDING);
  let found;
  while ((found = head.exec(text))) {
    let end = head.lastIndex;
    line.lastIndex = end;
    while (line.test(text)) {
      end = line.lastIndex;
    }
    if (end > head.lastIndex) {
      padding.lastIndex = end;
      if (padding.test(text)) {
        end = padding.lastIndex;
      }
      return Object.assign([text.slice(found.index, end)], {
        index: found.index,
      });
    }
  }
  return null;
}

// Each match starts at most 128 characters before its first escape, chains
// escapes at most 128 characters apart and keeps up to 128 more characters,
// all within one run of characters outside `PERCENT_STOP`.
function* percentMatches(text) {
  const escape = new RegExp(PERCENT_ESCAPE);
  const stop = new RegExp(PERCENT_STOP, 'g');
  let from = 0;
  let runEnd = 0;
  let found = escape.exec(text);
  while (found) {
    const floor = Math.max(from, found.index - PERCENT_GAP);
    let start = found.index;
    while (start > floor && !PERCENT_STOP.test(text[start - 1])) {
      start--;
    }
    // Later matches in the same run reuse its end, keeping the scan linear.
    if (runEnd <= found.index) {
      stop.lastIndex = found.index;
      runEnd = stop.exec(text)?.index ?? text.length;
      // Preserve the backslashes that control the next JSON quote. Backslashes
      // within a percent run may be part of a partly encoded credential.
      if (text[runEnd] === '"') {
        while (text[runEnd - 1] === '\\') {
          runEnd--;
        }
      }
    }
    let end = escape.lastIndex;
    while (
      (found = escape.exec(text)) &&
      found.index < runEnd &&
      found.index - end <= PERCENT_GAP
    ) {
      end = escape.lastIndex;
    }
    from = Math.min(end + PERCENT_GAP, runEnd);
    yield Object.assign([text.slice(start, from)], { index: start });
  }
}

function* wrappedMatches(text) {
  let from = 0;
  let match;
  while ((match = wrappedAt(text, from))) {
    from = match.index + match[0].length;
    const raw = match[0];
    // An unpadded payload has no alphabet delimiter before the next line.
    // The greedy matcher can include prose (e.g. "trailing"), invalidating
    // the complete UTF-8 decode. Recover the longest textual prefix at a
    // newline to keep the decoded payload intact.
    // Only ordinary, bounded text is retried; large runs use their normal
    // binary inspection and fail-closed limits.
    if (raw.length <= MAX_TEXT_RUN && !hasTextCandidate(raw)) {
      let end = raw.lastIndexOf('\n');
      while (end >= 0) {
        const prefix = raw.slice(0, raw[end - 1] === '\r' ? end - 1 : end);
        if (!prefix.includes('\n')) {
          break;
        }
        if (hasTextCandidate(prefix)) {
          yield Object.assign([prefix], { index: match.index });
          // The rejected suffix may contain another independent payload.
          from = match.index + prefix.length;
          break;
        }
        end = raw.lastIndexOf('\n', end - 1);
      }
    } else {
      yield match;
    }
  }
}

function hasTextCandidate(raw) {
  return decodeCandidates(raw).some((c) => decodedText(raw, c.text));
}

function decodedText(raw, decoded) {
  return (
    decoded !== raw &&
    Boolean(decoded) &&
    // eslint-disable-next-line no-control-regex -- Binary controls cannot form text detection views.
    !/[\x00-\x08\x0e-\x1f\x7f]/.test(decoded)
  );
}

function isLimitedTextRun(raw, wrapped) {
  // Bare opaque identifiers may share the base64 alphabet. Require a
  // textual decode or the uniform layout of
  // wrapped base64 (`base64 -w`, PEM bodies). Lists of identifiers or commit
  // hashes are ordinary lines and are scanned one by one.
  const head = wrapped
    ? raw.slice(0, MAX_TEXT_RUN).replace(/\s/g, '').slice(0, 4096)
    : raw.slice(0, 4096);
  const probe = decodeCandidates(head, true);
  return (
    probe.some(
      // eslint-disable-next-line no-control-regex -- Exclude binary controls from the bounded UTF-8 text probe.
      (c) => c.text && !/[\x00-\x08\x0e-\x1f\x7f]/.test(c.text)
    ) ||
    (wrapped && isWrappedBinary(raw))
  );
}

// Wrapped binary base64 uses the standard alphabet, lines of one width that
// is a multiple of four and is not plain hexadecimal.
function isWrappedBinary(raw) {
  // Trim the padding without a regular expression: `/=+$/` backtracks
  // quadratically over long `=` runs that are not at the end.
  let end = raw.length;
  while (end > 0 && raw.charCodeAt(end - 1) === 61) {
    end -= 1;
  }
  const lines = raw.slice(0, end).split(/\r?\n/);
  const width = lines[0].length;
  return (
    width % 4 === 0 &&
    !/[-_]/.test(raw) &&
    !/^[\da-fA-F\s]+$/.test(raw) &&
    lines.every((line, i) =>
      i === lines.length - 1 ? line.length <= width : line.length === width
    )
  );
}

// Line width and separator of a wrapped run, re-applied when re-encoding.
function wrapLayout(raw) {
  if (!raw.includes('\n')) {
    return undefined;
  }
  return {
    width: raw.split(/\r?\n/, 1)[0].length,
    newline: raw.includes('\r\n') ? '\r\n' : '\n',
  };
}

function decodeCandidates(raw, partial) {
  const candidates = [];
  if (raw.startsWith('"')) {
    return decodeJson(raw);
  }
  if (raw.startsWith('&#') || /^&(?:amp|lt|gt|quot|apos|nbsp);/.test(raw)) {
    candidates.push({
      encoding: raw.startsWith('&#x') ? 'html-hex' : 'html-decimal',
      text: raw.replace(
        /&(?:#(x[\da-fA-F]+|\d+)|(amp|lt|gt|quot|apos|nbsp));/g,
        (whole, code, named) => {
          if (named) {
            return {
              amp: '&',
              lt: '<',
              gt: '>',
              quot: '"',
              apos: "'",
              nbsp: ' ',
            }[named];
          }
          const point =
            code[0] === 'x' ? parseInt(code.slice(1), 16) : Number(code);
          return point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
            ? String.fromCodePoint(point)
            : whole;
        }
      ),
    });
  } else if (raw.startsWith('\\x')) {
    try {
      candidates.push({
        encoding: 'byte-escape',
        text: new TextDecoder('utf-8', { fatal: true }).decode(
          Buffer.from(raw.replaceAll('\\x', ''), 'hex')
        ),
      });
    } catch {
      /* Non-text bytes. */
    }
  } else if (raw.includes('%')) {
    try {
      candidates.push({ encoding: 'percent', text: decodeURIComponent(raw) });
    } catch {
      return [];
    }
  } else {
    const compact = raw.replace(/\s/g, '');
    // Decode canonical base64 text only.
    const bytes = base64Bytes(compact);
    if (bytes) {
      try {
        candidates.push({
          encoding:
            compact.includes('-') || compact.includes('_')
              ? 'base64url'
              : 'base64',
          text: new TextDecoder('utf-8', { fatal: true }).decode(bytes, {
            stream: partial,
          }),
          layout: wrapLayout(raw),
        });
      } catch {
        /* Binary content. */
      }
    }
    if (/^(?:[a-fA-F0-9]{2}){16,}$/.test(compact)) {
      try {
        candidates.push({
          encoding: 'hex',
          text: new TextDecoder('utf-8', { fatal: true }).decode(
            Buffer.from(compact, 'hex')
          ),
          layout: wrapLayout(raw),
        });
      } catch {
        /* Binary content. */
      }
    }
  }
  return candidates;
}

function base64Bytes(compact) {
  const bytes = Buffer.from(compact, 'base64url');
  return bytes.toString('base64url') ===
    compact.replace(/=+$/, '').replaceAll('+', '-').replaceAll('/', '_')
    ? bytes
    : undefined;
}

export function encodeRun(run, text) {
  if (['binary', 'javascript', 'markdown'].includes(run.encoding)) {
    return undefined;
  }
  const bytes = Buffer.from(text, 'utf8');
  let encoded;
  if (run.encoding === 'json-content') {
    encoded = JSON.stringify(text).slice(1, -1);
  } else if (run.encoding === 'percent') {
    encoded = Array.from(
      bytes,
      (b) => `%${b.toString(16).padStart(2, '0')}`
    ).join('');
  } else if (run.encoding === 'byte-escape') {
    encoded = Array.from(
      bytes,
      (b) => `\\x${b.toString(16).padStart(2, '0')}`
    ).join('');
  } else if (run.encoding.startsWith('html-')) {
    encoded = Array.from(text, (c) =>
      run.encoding === 'html-hex'
        ? `&#x${c.codePointAt(0).toString(16)};`
        : `&#${c.codePointAt(0)};`
    ).join('');
  } else {
    encoded = wrap(bytes.toString(run.encoding), run.layout);
  }
  const decoded =
    run.encoding === 'json-content'
      ? { text: JSON.parse(`"${encoded}"`) }
      : decodeCandidates(encoded).find((c) => c.encoding === run.encoding);
  // A short payload may re-encode below the length a decoder recognizes
  // (hex needs 32 digits); callers then mask the encoded text as it stands.
  return decoded?.text === text ? encoded : undefined;
}

function wrap(encoded, layout) {
  if (!layout?.width || encoded.length <= layout.width) {
    return encoded;
  }
  const lines = [];
  for (let i = 0; i < encoded.length; i += layout.width) {
    lines.push(encoded.slice(i, i + layout.width));
  }
  // Padding never starts a line of its own.
  if (/^=+$/.test(lines.at(-1)) && lines.length > 1) {
    lines[lines.length - 2] += lines.pop();
  }
  return lines.join(layout.newline);
}

export function encodedValue(raw) {
  for (const run of immediateRuns(raw)) {
    if (run.start === 0 && run.end === raw.length) {
      return run;
    }
  }
  if (raw.includes('\\')) {
    try {
      return { encoding: 'json-content', text: JSON.parse(`"${raw}"`) };
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function decodeJson(raw) {
  if (!raw.includes('\\')) {
    return [];
  }
  try {
    return [{ encoding: 'json-content', text: JSON.parse(raw) }];
  } catch {
    return [];
  }
}

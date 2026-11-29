import { decode, encode, isCompactNotation } from 'lino-objects-codec';
import { failure } from './detection.js';

export function encodeLinoObject(object) {
  return `${encode({ obj: serializableTree(object) })}\n`;
}

// Reports use optional properties, which were omitted by the JSON writer.
function serializableTree(value) {
  if (Array.isArray(value)) {
    return value.map((item) => serializableTree(item ?? null));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, child]) => child !== undefined)
        .map(([key, child]) => [key, serializableTree(child)])
    );
  }
  return value;
}

// Limit nesting before using the object codec's recursive reader. Restrict
// external files to plain trees so compact object graphs cannot enter policy.
export function decodeLinoObject(text, maxBytes) {
  if (
    Buffer.byteLength(text) > maxBytes ||
    !text.trim() ||
    isCompactNotation(text)
  ) {
    throw failure('ERR_CONFIG');
  }
  let object;
  try {
    object = readDocument(text);
  } catch {
    throw failure('ERR_CONFIG');
  }
  if (!object || typeof object !== 'object' || Array.isArray(object)) {
    throw failure('ERR_CONFIG');
  }
  checkPlainTree(object);
  return object;
}

// The Node LTS-compatible codec handles scalar and escaped values. Read the
// containers here to enforce depth and reject duplicate keys before any key is
// assigned. Compact object graphs are never passed to the scalar reader.
function readDocument(text) {
  const tokens = tokenize(text);
  let position = 0;
  function readMarker() {
    if (['o:', 'a:'].includes(tokens[position])) {
      return tokens[position++];
    }
    return undefined;
  }
  function readRows(depth) {
    if (depth > 32) {
      throw failure('ERR_CONFIG');
    }
    const marker = depth > 0 ? readMarker() : undefined;
    const rows = [];
    let row = [];
    let multiline;
    while (position < tokens.length) {
      const token = tokens[position++];
      if (token === ')') {
        if (depth === 0) {
          throw failure('ERR_CONFIG');
        }
        if (row.length) {
          rows.push(row);
        }
        return { rows, marker, multiline: multiline ?? false };
      }
      if (token === '\n') {
        multiline ??= true;
        if (row.length) {
          rows.push(row);
        }
        row = [];
      } else if (token === '(') {
        const group = readRows(depth + 1);
        multiline ??= group.multiline;
        row.push(group);
      } else {
        row.push(token);
      }
    }
    if (depth > 0) {
      throw failure('ERR_CONFIG');
    }
    if (row.length) {
      rows.push(row);
    }
    return { rows, multiline: true };
  }
  const document = readRows(0);
  return document.rows.length === 1 && document.rows[0].length === 1
    ? readValue(document.rows[0][0])
    : readValue(document);
}

function tokenize(text) {
  const tokens = [];
  const pattern = /[^\S\n]+|[\n()]|[^\s()'"`]+|['"`]/gy;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const token = match[0];
    if (isQuote(token[0])) {
      // A quote run encloses a literal. Single delimiters can be doubled,
      // two opening delimiters spell an empty string, and longer runs close
      // at the first run at least as long.
      const delimiter = new RegExp(`${token}+`, 'g');
      delimiter.lastIndex = match.index;
      const opening = delimiter.exec(text)[0].length;
      if (opening !== 2) {
        let closing;
        do {
          closing = delimiter.exec(text)?.[0].length;
          if (closing === undefined) {
            throw failure('ERR_CONFIG');
          }
        } while (opening === 1 ? closing % 2 === 0 : closing < opening);
      }
      pattern.lastIndex = delimiter.lastIndex;
      tokens.push(text.slice(match.index, pattern.lastIndex));
    } else if (token === '\n' || token.trim()) {
      tokens.push(token);
    }
  }
  return tokens;
}

const isQuote = (value) => value === '"' || value === "'" || value === '`';

function markedValue({ rows, marker }) {
  if (marker === 'o:' || rows.length !== 1 || rows[0].length !== 2) {
    return undefined;
  }
  const [name, payload] = rows[0];
  if (
    ['escaped', 'base64'].includes(name) &&
    typeof payload === 'string' &&
    isQuote(payload[0])
  ) {
    return decode({ notation: `(${name} ${payload})` });
  }
  return undefined;
}

function readKey(node) {
  if (typeof node === 'string') {
    return isQuote(node[0]) ? decode({ notation: node }) : node;
  }
  return markedValue(node);
}

function readValue(node) {
  if (typeof node === 'string') {
    return decode({ notation: node });
  }
  const { rows, marker, multiline } = node;
  const marked = markedValue(node);
  if (marked !== undefined) {
    return marked;
  }
  const pairs =
    marker === 'o:'
      ? rows.flat().map((pair) => {
          if (pair.marker === 'o:' || pair.rows?.length !== 1) {
            throw failure('ERR_CONFIG');
          }
          return pair.rows[0];
        })
      : rows;
  const keys = pairs.map((pair) =>
    pair.length === 2 ? readKey(pair[0]) : undefined
  );
  if (multiline || marker === 'o:') {
    if (keys.every((key) => key !== undefined)) {
      if (new Set(keys).size !== keys.length) {
        throw failure('ERR_CONFIG');
      }
      return Object.fromEntries(
        pairs.map((pair, index) => [keys[index], readValue(pair[1])])
      );
    }
    if (marker === 'o:') {
      throw failure('ERR_CONFIG');
    }
  }
  return rows.flat().map(readValue);
}

function checkPlainTree(value) {
  if (!value || typeof value !== 'object') {
    if (
      value === undefined ||
      (typeof value === 'number' && !Number.isFinite(value))
    ) {
      throw failure('ERR_CONFIG');
    }
    return;
  }
  if (
    Object.getPrototypeOf(value) !==
    (Array.isArray(value) ? Array.prototype : Object.prototype)
  ) {
    throw failure('ERR_CONFIG');
  }
  for (const child of Object.values(value)) {
    checkPlainTree(child);
  }
}

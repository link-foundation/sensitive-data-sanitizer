import { createHash } from 'node:crypto';
import { Parser, Link } from 'links-notation';
import { failure } from './detection.js';
import { escapePattern } from './escape-pattern.js';
import { atomicWrite, readTextFile } from './files.js';
import { decodeLinoObject, encodeLinoObject } from './lino-object.js';
import { reservedPlaceholderTypes } from './placeholder-types.js';

export const restoreMapKind = 'sensitive-data-restore-map';
export const documentDigest = (text) =>
  createHash('sha256').update(text).digest('hex');
const defaultFormat = '{Type}-{n}';
const maxMapBytes = 32 * 1024 * 1024;
const legacyLino = /^\s*\(["\x27`]?sensitive-data-restore-map["\x27`]?\s*:/;
export function validatePlaceholderFormat(format = defaultFormat) {
  if (
    typeof format !== 'string' ||
    format.length > 128 ||
    !/\{(?:Type|TYPE|type)\}/.test(format) ||
    !format.includes('{n}') ||
    /[\r\n\0]/.test(format) ||
    (format.match(/\{n\}/g) ?? []).length !== 1 ||
    (format.match(/\{(?:Type|TYPE|type)\}/g) ?? []).length !== 1 ||
    /[{}]/.test(
      format
        .replace(/\{(?:Type|TYPE|type|n)\}/g, '')
        .replaceAll('{{', '')
        .replaceAll('}}', '')
    )
  ) {
    throw failure('ERR_CONFIG');
  }
  return format;
}
const typeGrammar = /^[A-Z][A-Z0-9_]{0,63}$/;
// A label is one or more ASCII words of letters and digits joined by single
// underscores, so that every case variant of the format stays a plain word.
const labelGrammar = /^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$/;
const maxLabelLength = 64;
const maxTypeLabels = 1024;
// Spellings that differ only by case or underscores could not be told apart in
// every format, so labels are compared by this key.
const labelKey = (label) => label.toUpperCase().replaceAll('_', '');
// The display label of a type: its custom label, or the type itself.
export const typeLabel = (type, typeLabels) =>
  (typeLabels && Object.hasOwn(typeLabels, type) && typeLabels[type]) || type;
// Validates optional `typeLabels`, such as `{ ORGANIZATION: 'Company' }`. A
// label may not spell the same word as the label of another type: the types of
// the built-in rules, those labelled, and any `types` already in use.
export function validateTypeLabels(
  typeLabels,
  types = [],
  code = 'ERR_CONFIG'
) {
  if (typeLabels === undefined) {
    return typeLabels;
  }
  if (
    typeLabels === null ||
    typeof typeLabels !== 'object' ||
    Array.isArray(typeLabels) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(typeLabels))
  ) {
    throw failure(code);
  }
  const labelled = Object.keys(typeLabels);
  if (
    labelled.length > maxTypeLabels ||
    Object.getOwnPropertySymbols(typeLabels).length ||
    labelled.some(
      (type) =>
        !typeGrammar.test(type) ||
        typeof typeLabels[type] !== 'string' ||
        typeLabels[type].length > maxLabelLength ||
        !labelGrammar.test(typeLabels[type])
    )
  ) {
    throw failure(code);
  }
  if (!labelled.length) {
    return typeLabels;
  }
  const owners = new Map();
  for (const type of new Set([
    ...reservedPlaceholderTypes(),
    ...labelled,
    ...types,
  ])) {
    const key = labelKey(typeLabel(type, typeLabels));
    owners.set(key, [...(owners.get(key) ?? []), type]);
  }
  if (
    labelled.some((type) => owners.get(labelKey(typeLabels[type])).length > 1)
  ) {
    throw failure(code);
  }
  return typeLabels;
}
// A word keeps its own capitals when it has lowercase letters, so `Company`
// and `CreditCard` stay as written while `CREDIT_CARD` becomes `CreditCard`.
const titleWord = (word) =>
  /[a-z]/.test(word)
    ? word[0].toUpperCase() + word.slice(1)
    : word[0] + word.slice(1).toLowerCase();
export function placeholderToken(
  type,
  number,
  format = defaultFormat,
  typeLabels = undefined
) {
  const label = typeLabel(type, typeLabels);
  const title = label.split('_').filter(Boolean).map(titleWord).join('');
  return format.replace(
    /\{(Type|TYPE|type|n)\}/g,
    (_, key) =>
      ({
        Type: title,
        TYPE: label.toUpperCase(),
        type: label.toLowerCase(),
        n: String(number),
      })[key]
  );
}
export function createRestoreMap({
  format = defaultFormat,
  typeLabels = undefined,
} = {}) {
  validateTypeLabels(typeLabels);
  return {
    kind: restoreMapKind,
    version: 1,
    format: validatePlaceholderFormat(format),
    // Saved without the setting, a map keeps the default labels and its
    // earlier serialized form.
    ...(typeLabels && Object.keys(typeLabels).length
      ? { typeLabels: { ...typeLabels } }
      : {}),
    entries: [],
    documents: [],
  };
}
export function validateRestoreMap(map) {
  if (
    !map ||
    map.kind !== restoreMapKind ||
    map.version !== 1 ||
    !Array.isArray(map.entries) ||
    !Array.isArray(map.documents) ||
    map.entries.length > 100000 ||
    map.documents.length > 100000
  ) {
    throw failure('ERR_MAP');
  }
  validatePlaceholderFormat(map.format);
  validateTypeLabels(
    map.typeLabels,
    map.entries
      .map((entry) => entry?.type)
      .filter((type) => typeof type === 'string'),
    'ERR_MAP'
  );
  validateEntries(map);
  for (const doc of map.documents) {
    validateDocument(doc);
  }
  return map;
}
function validateEntries(map) {
  const tokens = new Set();
  for (const entry of map.entries) {
    if (
      !entry ||
      !typeGrammar.test(entry.type) ||
      !Number.isSafeInteger(entry.number) ||
      entry.number < 1 ||
      entry.token !==
        placeholderToken(
          entry.type,
          entry.number,
          map.format,
          map.typeLabels
        ) ||
      tokens.has(entry.token) ||
      !nonemptyStrings(entry.values) ||
      !Array.isArray(entry.aliases) ||
      entry.aliases.some((v) => typeof v !== 'string' || !v) ||
      (entry.standalone !== undefined && !nonemptyStrings(entry.standalone))
    ) {
      throw failure('ERR_MAP');
    }
    tokens.add(entry.token);
  }
}
function nonemptyStrings(values) {
  return (
    Array.isArray(values) &&
    values.length > 0 &&
    values.every((v) => typeof v === 'string' && v.length > 0)
  );
}
function validateDocument(doc) {
  if (
    !doc ||
    !/^[a-f0-9]{64}$/.test(doc.digest) ||
    !Array.isArray(doc.occurrences)
  ) {
    throw failure('ERR_MAP');
  }
  let end = 0;
  for (const occurrence of doc.occurrences) {
    if (
      !occurrence ||
      !Number.isSafeInteger(occurrence.start) ||
      occurrence.start < end ||
      !Number.isSafeInteger(occurrence.end) ||
      occurrence.end <= occurrence.start ||
      typeof occurrence.raw !== 'string' ||
      typeof occurrence.token !== 'string' ||
      !occurrence.token ||
      occurrence.end - occurrence.start !== occurrence.token.length
    ) {
      throw failure('ERR_MAP');
    }
    end = occurrence.end;
  }
}

export function serializeRestoreMap(map, format = 'lino') {
  validateRestoreMap(map);
  if (format === 'json') {
    return `${JSON.stringify(map, null, 2)}\n`;
  }
  if (format !== 'lino') {
    throw failure('ERR_CONFIG');
  }
  const text = encodeLinoObject(map);
  if (text.isWellFormed()) {
    return text;
  }
  // The legacy envelope preserves isolated UTF-16 code units via JSON escapes.
  return `${new Link(restoreMapKind, [new Link(JSON.stringify(map))]).toString()}\n`;
}
export function parseRestoreMap(text) {
  try {
    if (typeof text !== 'string' || Buffer.byteLength(text) > maxMapBytes) {
      throw failure('ERR_MAP');
    }
    if (text.trimStart().startsWith('{')) {
      return validateRestoreMap(JSON.parse(text));
    }
    if (!legacyLino.test(text)) {
      return validateRestoreMap(decodeLinoObject(text, maxMapBytes));
    }
    const links = new Parser({
      maxInputSize: maxMapBytes,
      maxDepth: 8,
    }).parse(text);
    if (
      links.length !== 1 ||
      links[0].id !== restoreMapKind ||
      links[0].values.length !== 1 ||
      links[0].values[0].values.length
    ) {
      throw failure('ERR_MAP');
    }
    return validateRestoreMap(JSON.parse(links[0].values[0].id));
  } catch {
    throw failure('ERR_MAP');
  }
}
export const readRestoreMap = async (path) =>
  parseRestoreMap(await readTextFile(path, maxMapBytes));
export async function writeRestoreMap(
  path,
  map,
  { format = /\.json$/i.test(path) ? 'json' : 'lino', replace = false } = {}
) {
  await atomicWrite(path, serializeRestoreMap(map, format), { replace });
}
export function rejectRestoreMap(text) {
  if (
    /"kind"\s*:\s*"sensitive-data-restore-map"|\(["\x27`]?sensitive-data-restore-map["\x27`]?\s*:|(?:^|[\s(])["\x27`]?kind["\x27`]?\s+["\x27`]?sensitive-data-restore-map(?=["\x27`\s)]|$)/.test(
      text
    )
  ) {
    throw failure('ERR_PRIVATE_MAP');
  }
}
export function restore(text, map) {
  if (typeof text !== 'string') {
    throw failure('ERR_INPUT');
  }
  validateRestoreMap(map);
  const document = map.documents.find(
    (doc) => doc.digest === documentDigest(text)
  );
  if (document) {
    let cursor = 0;
    const parts = [];
    for (const occurrence of document.occurrences) {
      if (text.slice(occurrence.start, occurrence.end) !== occurrence.token) {
        throw failure('ERR_MAP');
      }
      parts.push(text.slice(cursor, occurrence.start), occurrence.raw);
      cursor = occurrence.end;
    }
    return parts.join('') + text.slice(cursor);
  }
  const entries = new Map(
    map.entries.map((entry) => [entry.token, entry.values[0]])
  );
  if (!entries.size) {
    return text;
  }
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${[...entries.keys()]
      .sort((a, b) => b.length - a.length)
      .map(escapePattern)
      .join('|')})(?![\\p{L}\\p{N}_-])`,
    'gu'
  );
  return text.replace(pattern, (token) => entries.get(token));
}

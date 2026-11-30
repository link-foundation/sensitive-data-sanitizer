import { createHash } from 'node:crypto';
import { failure } from './detection.js';
import { createMatcher, regexAnchors } from './known-matcher.js';
import { personalSource, sourceRegex } from './personal-variants.js';
import { projectText } from './projection.js';

// Caller-owned frozen arrays remain compatible with maps, streams and fakes.
// Weak keys allow the caller to release all values and compiled expressions.
const compiled = new WeakMap();
const partsOf = new WeakMap();
const reusableParts = new Map();
const releaseParts = new FinalizationRegistry(({ digest, reference }) => {
  if (reusableParts.get(digest) === reference) {
    reusableParts.delete(digest);
  }
});
export const isCompiledKnown = (entries) => compiled.has(entries);
export const projectedKnown = (entries) => compiled.get(entries)?.projected;

// Per-entry matching options, also accepted as compileKnown
// defaults for entries that do not set them.
export const entryFlags = [
  'properCase',
  'identifiers',
  'transliterate',
  'opaqueTokens',
];
const compileOptions = new Set(['warm', ...entryFlags]);
const validFlag = (flag, value) =>
  flag === 'opaqueTokens'
    ? value === 'scan' || value === 'skip'
    : typeof value === 'boolean';
export const validEntryFlags = (entry) =>
  entryFlags.every(
    (flag) => entry[flag] === undefined || validFlag(flag, entry[flag])
  );

function buildPart(entry) {
  const source = personalSource(entry.value, entry.type, entry);
  const anchors = regexAnchors(source);
  return {
    anchors,
    pattern: undefined,
    warmed: false,
    regex() {
      this.pattern ??= sourceRegex(source, entry.type, entry, Boolean(anchors));
      return this.pattern;
    },
  };
}

function retainPart(entry, key) {
  // Only live compiled entries own these parts. Lookup keys contain no raw
  // caller text and are removed when their part is collected.
  const digest = createHash('sha256').update(key).digest('base64url');
  let part = reusableParts.get(digest)?.deref();
  if (!part) {
    part = buildPart(entry);
    const reference = new WeakRef(part);
    reusableParts.set(digest, reference);
    releaseParts.register(part, { digest, reference });
  }
  partsOf.set(entry, part);
}

const buildMatcher = (entries) =>
  createMatcher(entries.map((entry) => partsOf.get(entry) ?? buildPart(entry)));

/**
 * The prefilter and lazily compiled expressions of a known list.
 * Compiled lists keep theirs; a plain array gets a matcher for one call.
 */
export const knownMatcher = (entries) =>
  compiled.get(entries)?.matcher ?? buildMatcher(entries);

function readOptions(lists) {
  const last = lists.at(-1);
  if (last === undefined || Array.isArray(last)) {
    return { lists, options: {} };
  }
  if (
    last === null ||
    typeof last !== 'object' ||
    Object.keys(last).some(
      (key) => !compileOptions.has(key) || !validFlag(key, last[key])
    )
  ) {
    throw failure('ERR_CONFIG');
  }
  return { lists: lists.slice(0, -1), options: last };
}

function copyEntry(entry, options) {
  if (
    !entry ||
    typeof entry.value !== 'string' ||
    !entry.value ||
    typeof entry.type !== 'string' ||
    !/^[A-Z][A-Z0-9_]{0,63}$/.test(entry.type) ||
    !validEntryFlags(entry)
  ) {
    throw failure('ERR_CONFIG');
  }
  const copy = { type: entry.type, value: entry.value };
  for (const flag of entryFlags) {
    const value = entry[flag] ?? options[flag];
    if (value !== undefined) {
      copy[flag] = value;
    }
  }
  return Object.freeze(copy);
}

export function compileKnown(...args) {
  const { lists, options } = readOptions(args);
  if (lists.some((list) => !Array.isArray(list))) {
    throw failure('ERR_CONFIG');
  }
  const values = new Map();
  for (const entry of lists.flat()) {
    const copy = copyEntry(entry, options);
    values.set(
      JSON.stringify([
        copy.type,
        copy.value,
        // Undefined enables the default surname policy; false opts out.
        copy.properCase,
        copy.identifiers ?? false,
        copy.transliterate ?? false,
        copy.opaqueTokens ?? 'scan',
      ]),
      copy
    );
  }
  const entries = Object.freeze([...values.values()]);
  for (const [key, entry] of values) {
    retainPart(entry, key);
  }
  const matcher = buildMatcher(entries);
  if (options.warm) {
    matcher.warm();
  }
  const projected = entries.map((entry) => ({
    ...entry,
    value: projectText(entry.value).text,
  }));
  const changed = projected.some(
    (entry, i) => entry.value !== entries[i].value
  );
  compiled.set(entries, {
    matcher,
    projected: changed
      ? compileKnown(projected, options.warm ? { warm: true } : {})
      : entries,
  });
  return entries;
}

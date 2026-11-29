import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodeLinoObject } from '../../src/lino-object.js';

// Run with the path to package/src/readable.js from the unpacked 1.2.0 tarball.
const referencePath = process.argv[2];
assert.ok(referencePath, 'Pass the unpacked codec 1.2.0 readable.js path');
const reference = await import(pathToFileURL(resolve(referencePath)).href);

const strings = [
  '',
  'ordinary',
  'a b',
  'a\nb',
  'a\rb',
  'a\tb',
  'a\x00b',
  '🧪',
  '"',
  "'",
  '`',
  '"\'`',
  '\'"``',
  '\uFEFF',
  'a:b',
  'a(b',
  "I'm well",
  'k/☀',
];
const values = [
  null,
  true,
  false,
  0,
  -1,
  33,
  Number.MIN_VALUE,
  3e100,
  ...strings,
  {},
  [],
];
const specimens = [
  ...values.map((value) => ({ value })),
  ...strings.flatMap((key) =>
    values.map((value) => ({
      [key]: { nesting: [value, { same: value }, value] },
    }))
  ),
];

for (const specimen of specimens) {
  for (const input of [
    reference.encode(specimen),
    reference.encodeLine(specimen),
  ]) {
    const expected = reference.decode(input, {
      rejectDuplicateKeys: true,
      maxDepth: 32,
    });
    assert.deepEqual(decodeLinoObject(input, 1024 * 1024), expected, input);
  }
}
console.log(`Compared ${2 * specimens.length} readable documents.`);

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { URL, pathToFileURL } from 'node:url';
import { Parser } from 'links-notation';
import { sensitiveGrammar } from '../../src/sensitive-grammar.js';
import { sensitiveOntology } from '../../src/sensitive-ontology.js';

const [unpackedRelease] = process.argv.slice(2);
assert.ok(unpackedRelease, 'Pass the unpacked meta-ontology package directory');
const release = pathToFileURL(`${resolve(unpackedRelease)}/`);
const { loadKernel } = await import(new URL('src/kernel.mjs', release));
const catalog = JSON.parse(await readFile(new URL('catalog.json', release)));
const kernel = await loadKernel();
const anchors = ['property', 'someone', 'identity'];
const catalogIds = new Set(catalog.concepts.map(({ id }) => id));
for (const name of anchors) {
  assert.ok(catalogIds.has(`meta-ontology:${name}`), name);
}
const network = [
  'type: type type',
  'concept: type concept',
  ...anchors.map((name) => `${name}: concept ${name}`),
  sensitiveOntology,
].join('\n');
const lint = kernel.run({ command: 'lint', network });
assert.equal(lint.clean, true, JSON.stringify(lint));
for (const { id, values } of new Parser().parse(sensitiveOntology)) {
  if (!sensitiveGrammar.rules.has(id)) {
    continue;
  }
  const goal = `${id}: ${values.map((value) => value.id).join(' ')}`;
  const proof = kernel.run({ command: 'prove', network, goal });
  assert.equal(proof.verdict, 'proven', JSON.stringify(proof));
}
console.log(
  'Verified grammar concepts against the released meta-ontology catalog and kernel'
);

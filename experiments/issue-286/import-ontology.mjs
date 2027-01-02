import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { URL } from 'node:url';
import { loadCatalog, openCatalog } from 'meta-ontology-kernel/catalog';
import { loadKernel } from 'meta-ontology-kernel';

const catalog = openCatalog(await loadCatalog());
const edges = catalog.document.relationships
  .filter(
    ({ kind, provenance }) =>
      kind === 'narrower' && provenance.source_uri.endsWith('/redaction.lino')
  )
  .map(({ from, to }) => [catalog.find(from).name, catalog.find(to).name]);

// Check the exported hierarchy independently in the release's WASM kernel.
const kernel = await loadKernel();
const network = edges.map(([a, b]) => `${a} (narrower ${b})`).join('\n');
for (const [child, parent] of edges) {
  const goal = `${child} (narrower ${parent})`;
  const proof = kernel.run({ command: 'prove', network, goal });
  assert.equal(proof.verdict, 'proven', JSON.stringify(proof));
}

const target = new URL('../../src/vendor/meta-ontology.json', import.meta.url);
if (process.argv.includes('--write')) {
  await writeFile(
    target,
    `[\n${edges.map(([a, b]) => `  ["${a}", "${b}"]`).join(',\n')}\n]\n`
  );
}
assert.deepEqual(JSON.parse(await readFile(target, 'utf8')), edges);
console.log(
  `Checked ${edges.length} redaction relationships against the kernel and catalog`
);

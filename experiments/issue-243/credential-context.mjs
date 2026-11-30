import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

const source = resolve(process.argv[2] ?? '.', 'src/context.js');
const { detectContext } = await import(pathToFileURL(source));
const value = 'xx-private-value';
for (const unit of ['a-', 'a.', 'ab-']) {
  const text = `${unit.repeat(Math.ceil((256 * 1024) / unit.length))}\npassword=${value}\n`;
  const start = performance.now();
  const found = [];
  detectContext(
    text,
    ({ start, end }) => found.push(text.slice(start, end)),
    true
  );
  assert.deepEqual(found, [value]);
  console.log(
    `${JSON.stringify(unit)} ${(performance.now() - start).toFixed(1)} ms`
  );
}

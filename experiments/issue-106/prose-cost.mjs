import { performance } from 'node:perf_hooks';
// Finite probe: bounded-probe.js supplies a 128 MiB heap, 1 MiB stack and a
// two-second matching deadline. Run directly for measurements only.
import { detectProperNames } from '../../src/proper-names.js';
const options = { properNames: 'capitalized' };
const sizes = [50000, 100000, 200000];
const samples = [];
detectProperNames('текст Acme', () => {}, options);
process.send?.('ready');
const start = performance.now();
for (const size of sizes) {
  const before = performance.now();
  const tokens = {
    word: 'a'.repeat(size),
    dotted: 'a.'.repeat(size / 2),
    dots: `a${'.'.repeat(size)}a`,
    hyphens: 'A-'.repeat(size / 2),
    quote: `«${'a'.repeat(size)}`,
    slashes: `a${'/'.repeat(size)}a`,
    tabs: `A${'\t'.repeat(size)}x`,
  };
  for (const [name, token] of Object.entries(tokens)) {
    const tokenStart = performance.now();
    detectProperNames(`текст ${token}`, () => {}, options);
    if (process.env.TRACE_PROSE_COST === '1') {
      console.error(name, size, performance.now() - tokenStart);
    }
  }
  samples.push({ size, milliseconds: performance.now() - before });
}
console.log(
  JSON.stringify({
    maxBytes: sizes.at(-1),
    milliseconds: performance.now() - start,
    samples,
  })
);

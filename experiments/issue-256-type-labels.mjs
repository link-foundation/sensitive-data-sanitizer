// Reproduces issue 256: custom display labels for canonical placeholder types.
import {
  createRestoreMap,
  createSanitizer,
  isPlaceholderToken,
  parseRestoreMap,
  restore,
  serializeRestoreMap,
} from '../src/index.js';

const value = 'Copperfoil Studio';
const map = createRestoreMap({
  format: '[[Example_{Type}_{n}]]',
  typeLabels: { ORGANIZATION: 'Company' },
});
const sanitizer = createSanitizer({
  profile: 'documents',
  publicKnowledge: false,
  knownPersonal: [{ type: 'ORGANIZATION', value }],
  transformation: { mode: 'placeholder', map },
});
const result = await sanitizer.sanitize(`Client: ${value}.`);
console.log(result.text, map.entries[0].type, map.entries[0].token);
for (const kind of ['lino', 'json']) {
  const saved = serializeRestoreMap(map, kind);
  const parsed = parseRestoreMap(saved);
  console.log(kind, JSON.stringify(parsed.typeLabels), restore(result.text, parsed));
  console.log(restore('Answer about [[Example_Company_1]]', parsed));
}
console.log(
  isPlaceholderToken('[[Example_Company_1]]', {
    format: '[[Example_{Type}_{n}]]',
    typeLabels: { ORGANIZATION: 'Company' },
  })
);

// Issue 262: does a block whose only findings are ENCODED_LIMIT fail with
// ERR_RESIDUAL under Hive Mind's credentials-only sync policy?
import { createSyncSanitizer } from '../../src/credentials-entry.js';

const policy = {
  credentialsOnly: true,
  preserveEncoding: true,
  transformation: { mode: process.argv[2] ?? 'hive-mask' },
  transformations: { PRIVATE_KEY: { mode: 'redact' } },
};
const s = createSyncSanitizer(policy);
const samples = {
  percent: 'before ' + '%20'.repeat(3000) + ' after',
  base64: 'x ' + 'QUJD'.repeat(40000) + ' y',
  hex: 'h ' + 'ab12'.repeat(50000) + ' z',
};
for (const [name, text] of Object.entries(samples)) {
  const findings = s.inspect(text).map((f) => `${f.type}:${f.start}-${f.end}`);
  try {
    const out = s.sanitize(text);
    console.log(name, findings, 'OK', out.text.length, JSON.stringify(out.text.slice(0, 80)));
  } catch (e) {
    console.log(name, findings, 'FAIL', e.code, e.stage, JSON.stringify(e.findingCounts));
  }
}

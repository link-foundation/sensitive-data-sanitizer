#!/usr/bin/env node
import { readFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (
  args[0] !== 'stdin' ||
  !args.includes('--validate=false') ||
  !args.includes('--analyze=false') ||
  !args.includes('--no-allow-signatures') ||
  args[args.indexOf('--output') + 1] !== '-' ||
  Object.keys(process.env).some((key) => key.startsWith('BETTERLEAKS_'))
) {
  process.exit(3);
}
const text = readFileSync(0, 'utf8');
const value = 'external-private-value';
const findings = text.includes(value) ? [{ match: { value } }] : [];
process.stdout.write(
  JSON.stringify({
    schema_version: '1',
    findings,
    scan: {
      state: text === 'incomplete' ? 'partial' : 'complete',
      num_findings: findings.length,
    },
  })
);

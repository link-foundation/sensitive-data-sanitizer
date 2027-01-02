// Print the current inventory for review. Never automatically accept additions.
import { ESLint } from 'eslint';
import { grammarPolicy } from '../../eslint-rules/grammar-policy.js';

const inventory = {};
const policy = grammarPolicy({}, (path, id) => {
  (inventory[path] ??= []).push(id);
});
const scanner = new ESLint({
  overrideConfigFile: true,
  overrideConfig: {
    plugins: { local: { rules: { inventory: policy } } },
    rules: { 'local/inventory': 'error' },
  },
});
const reports = await scanner.lintFiles([
  'src/**/*.{js,mjs,cjs}',
  'bin/**/*.{js,mjs,cjs}',
]);
if (reports.some((r) => r.errorCount)) {
  throw new Error('Inventory could not parse all runtime files');
}
console.log(
  JSON.stringify(
    Object.fromEntries(
      Object.keys(inventory)
        .sort()
        .map((path) => [path, inventory[path].sort()])
    ),
    null,
    2
  )
);

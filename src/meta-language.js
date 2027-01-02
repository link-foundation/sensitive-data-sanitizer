// The package root initializes the programming-language WASM runtime with
// top-level await. Load its synchronous grammar module for both public entry
// points until the package exports it (link-foundation/meta-language#286).
import { createRequire } from 'node:module';
import { fileURLToPath, URL } from 'node:url';

const entry = import.meta.resolve('meta-language');
const grammar = createRequire(import.meta.url)(
  fileURLToPath(new URL('grammar.js', entry))
);
export const { GrammarBuilder, compileGrammar } = grammar;

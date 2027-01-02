import { describe, expect } from 'test-anywhere';
import { itUnless, sandboxed } from './helpers/skip.js';

async function lint(code, inventory = {}, record) {
  const { Linter } = await import('eslint');
  const { grammarPolicy } = await import('../eslint-rules/grammar-policy.js');
  const policy = grammarPolicy(inventory, record);
  return new Linter()
    .verify(
      code,
      {
        plugins: { local: { rules: { policy } } },
        rules: { 'local/policy': 'error' },
      },
      { filename: 'src/example.js' }
    )
    .map((message) => message.messageId);
}
describe('grammar migration guard', () => {
  itUnless(sandboxed)(
    'rejects new expressions, PEGs and hardcoded dictionaries',
    async () => {
      const cases = [
        ['const value=/abc/u;', 'regex'],
        ['new RegExp(source);', 'regex'],
        ['text.match("abc");', 'regex'],
        ['import parser from "peggy";', 'peg'],
        ['require("pegjs/lib/parser");', 'peg'],
        ['import("ohm-js");', 'peg'],
        ['const words="a b c d e f g h i j k".split(" ");', 'list'],
        ['const words=["a","b","c","d","e","f","g","h","i","j","k"];', 'list'],
      ];
      for (const [input, id] of cases) {
        expect(await lint(input)).toEqual([id]);
      }
      expect(await lint("match('terminal', text, start);")).toEqual([]);
      expect(await lint("grammar.terminal('unit',charClass('a-z'));")).toEqual(
        []
      );
    }
  );
  itUnless(sandboxed)(
    'allows formatting but rejects substitutions and duplication',
    async () => {
      const baseline = {};
      await lint('const old=/old/;', {}, (path, id) => {
        baseline[path] = [id];
      });
      expect(await lint('const old = /old/;', baseline)).toEqual([]);
      expect(await lint('const changed=/new/;', baseline)).toEqual(['regex']);
      expect(await lint('const more=[/old/,/old/];', baseline)).toEqual([
        'regex',
      ]);
    }
  );
});

import { createHash } from 'node:crypto';
import { relative } from 'node:path';
import baseline from './grammar-baseline.json' with { type: 'json' };

const generators = new Set([
  'pegjs',
  'peg.js',
  'peggy',
  '@pegjs/parser',
  'ohm-js',
  'nearley-pegjs',
]);
const literal = (node) => typeof node?.value === 'string';
const nameOf = (callee) =>
  callee?.name ?? callee?.property?.name ?? callee?.property?.value;

function dependency(context, node, source) {
  const name = source?.value ?? source?.quasis?.[0]?.value.cooked;
  if (
    typeof name === 'string' &&
    [...generators].some((pkg) => name === pkg || name.startsWith(`${pkg}/`))
  ) {
    context.report({ node, messageId: 'peg' });
  }
}

// Keep an inventory by source path and token sequence. A removal cannot buy
// an unrelated new regex, and duplicating a legacy expression is an error.
export function grammarPolicy(inventory = baseline, record) {
  return {
    meta: {
      type: 'problem',
      schema: [],
      messages: {
        regex:
          'Use a meta-language production for recognition. Move literal search to indexOf.',
        peg: 'Use the meta-language grammar runtime for parsing.',
        list: 'Move large hardcoded vocabularies into reviewed data or a Links Notation ontology.',
      },
    },
    create(context) {
      const path = relative(context.cwd, context.filename).replaceAll(
        '\\',
        '/'
      );
      const allowed = [...(inventory[path] ?? [])];
      const check = (node, kind) => {
        const tokens = context.sourceCode
          .getTokens(node)
          .map((token) => token.value);
        const id = createHash('sha256')
          .update(JSON.stringify(tokens))
          .digest('hex')
          .slice(0, 20);
        const index = allowed.indexOf(id);
        if (record) {
          record(path, id);
        } else if (index < 0) {
          context.report({ node, messageId: kind });
        } else {
          allowed.splice(index, 1);
        }
      };
      const invocation = (node) => {
        const name = nameOf(node.callee);
        if (name === 'require') {
          dependency(context, node, node.arguments[0]);
        }
        if (['RegExp', 'regex', 'regexp'].includes(name)) {
          check(node, 'regex');
        }
        if (
          node.callee.type === 'MemberExpression' &&
          ['search', 'match', 'matchAll'].includes(name) &&
          literal(node.arguments[0])
        ) {
          check(node, 'regex');
        }
        const source = node.callee.object;
        if (
          name === 'split' &&
          literal(source) &&
          literal(node.arguments[0]) &&
          source.value.split(node.arguments[0].value).length > 10
        ) {
          check(node, 'list');
        }
      };
      return {
        Literal(node) {
          if (node.regex) {
            check(node, 'regex');
          }
        },
        CallExpression: invocation,
        NewExpression: invocation,
        ImportDeclaration(node) {
          dependency(context, node, node.source);
        },
        ImportExpression(node) {
          dependency(context, node, node.source);
        },
        ExportNamedDeclaration(node) {
          dependency(context, node, node.source);
        },
        ExportAllDeclaration(node) {
          dependency(context, node, node.source);
        },
        ArrayExpression(node) {
          if (node.elements.filter(literal).length > 10) {
            check(node, 'list');
          }
        },
        ObjectExpression(node) {
          if (node.properties.filter((p) => literal(p.value)).length > 10) {
            check(node, 'list');
          }
        },
        SwitchStatement(node) {
          if (node.cases.filter((c) => literal(c.test)).length > 10) {
            check(node, 'list');
          }
        },
      };
    },
  };
}
export default grammarPolicy();

// The published meta-language IR describes full grammars. This adapter uses
// its deterministic choice semantics but returns an end offset for matches
// inside a larger string. It allocates no tree. The grammar is trusted
// application code.
export function compilePrefixes(grammar) {
  const rules = new Map(
    [...grammar.rules].map(([name, { expression }]) => [
      name,
      compile(expression),
    ])
  );
  return rules;

  function compile(expression) {
    switch (expression.kind) {
      case 'ref':
        return (text, start) => rules.get(expression.name)(text, start);
      case 'literal':
        return (text, start) =>
          text.startsWith(expression.value, start)
            ? start + expression.value.length
            : -1;
      case 'charClass':
        return characterTerminal(alphabetOf(expression));
      case 'seq': {
        const parts = expression.items.map(compile);
        return (text, start) => {
          for (const part of parts) {
            start = part(text, start);
            if (start < 0) {
              break;
            }
          }
          return start;
        };
      }
      case 'choice': {
        const parts = expression.items.map(compile);
        return (text, start) => {
          for (const part of parts) {
            const end = part(text, start);
            if (end >= 0) {
              return end;
            }
          }
          return -1;
        };
      }
      case 'optional': {
        const match = compile(expression.item);
        return (text, start) => Math.max(start, match(text, start));
      }
      case 'repeat0':
      case 'repeat1': {
        const required = expression.kind === 'repeat1';
        if (expression.item.kind === 'charClass') {
          return characterRun(alphabetOf(expression.item), required);
        }
        const match = compile(expression.item);
        return (text, start) => {
          let cursor = start;
          let end;
          while ((end = match(text, cursor)) > cursor) {
            cursor = end;
          }
          return required && cursor === start ? -1 : cursor;
        };
      }
      default:
        throw new TypeError(
          `Unsupported grammar expression: ${expression.kind}`
        );
    }
  }
}

function alphabetOf({ value, negated }) {
  return negated ? `^${value}` : value;
}

function characterTerminal(alphabet) {
  const terminal = new RegExp(`[${alphabet}]`, 'uy');
  return (text, start) => {
    terminal.lastIndex = start;
    return terminal.test(text) ? terminal.lastIndex : -1;
  };
}

const CHARACTER_RUN_CHUNK = 4096;

function characterRun(alphabet, required) {
  // Node.js 22 and 24 can exhaust the regex stack even for ASCII ranges
  // when a Unicode regex sees a two-byte input. Repeat in bounded chunks
  // and continue at the sticky match's UTF-16 end.
  const terminal = new RegExp(`[${alphabet}]{1,${CHARACTER_RUN_CHUNK}}`, 'uy');
  return (text, start) => {
    let cursor = start;
    terminal.lastIndex = cursor;
    while (terminal.test(text)) {
      const end = terminal.lastIndex;
      if (end - cursor < CHARACTER_RUN_CHUNK) {
        return end;
      }
      cursor = end;
    }
    return required && cursor === start ? -1 : cursor;
  };
}

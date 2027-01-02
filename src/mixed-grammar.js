import { GrammarBuilder } from './meta-language.js';
import { compilePrefixes } from './grammar-prefix.js';
import { characters } from './credential-grammar.js';

const { charClass, literal, repeat0, repeat1, choice, seq } = GrammarBuilder;
const gap = repeat0(charClass(' \\t\\r\\n'));
const quotes = "'`" + '"';
const hex = '0-9a-fA-F';
const grammar = new GrammarBuilder('join')
  .terminal('join', seq(gap, literal('+'), gap, charClass(quotes)))
  .terminal('fence', choice(repeat1(literal('`')), repeat1(literal('~'))))
  .terminal('hex', seq(literal('x'), characters(hex, 2, true)))
  .terminal('unicode', seq(literal('u'), characters(hex, 4, true)))
  .terminal('scalar', seq(literal('u{'), repeat1(charClass(hex)), literal('}')))
  .terminal('continuation', choice(literal('\r\n'), charClass('\\r\\n')))
  .terminal(
    'punctuation',
    charClass('\\x21-\\x2f\\x3a-\\x40\\x5b-\\x60\\x7b-\\x7e')
  );
const rules = compilePrefixes(grammar.build());
const match = (name, text, start) => rules.get(name)(text, start);
const escapes = new Map([
  ['n', '\n'],
  ['r', '\r'],
  ['t', '\t'],
  ['v', '\v'],
  ['b', '\b'],
  ['f', '\f'],
  ['0', '\0'],
]);

function escapeAt(text, start) {
  const next = match('continuation', text, start);
  if (next > start) {
    return { end: next, value: '' };
  }
  for (const rule of ['hex', 'unicode', 'scalar']) {
    const end = match(rule, text, start);
    if (end > start) {
      const scalar = rule === 'scalar';
      const digits = text.slice(start + (scalar ? 2 : 1), end - Number(scalar));
      const point = Number.parseInt(digits, 16);
      if (point <= 0x10ffff) {
        return { end, value: String.fromCodePoint(point) };
      }
    }
  }
  return { end: start + 1, value: escapes.get(text[start]) ?? text[start] };
}

// Read static source only. Never evaluate interpolation or call a JS parser
// on executable code. A malformed literal does not suppress the surface scan.
function stringAt(text, start) {
  const quote = text[start];
  let at = start + 1;
  let from = at;
  let value = '';
  while (at < text.length) {
    const c = text[at];
    if (c === quote) {
      return {
        end: at + 1,
        value: value + text.slice(from, at),
        changed: from !== start + 1,
      };
    }
    if (quote === '`' ? text.startsWith('${', at) : c === '\n' || c === '\r') {
      break;
    }
    if (c === '\\') {
      const escape = escapeAt(text, at + 1);
      value += text.slice(from, at) + escape.value;
      at = from = escape.end;
    } else {
      at++;
    }
  }
  return { end: at };
}

function expressionAt(text, start) {
  const first = stringAt(text, start);
  if (first.value === undefined) {
    return first;
  }
  let { end, value } = first;
  let next;
  while ((next = match('join', text, end)) > end) {
    const part = stringAt(text, next - 1);
    if (part.value === undefined) {
      break;
    }
    value += part.value;
    end = part.end;
  }
  if (end === first.end) {
    if (!first.changed) {
      return { end };
    }
    if (text[start] === '"') {
      // JSON content has its own reversible codec and source envelope.
      try {
        JSON.parse(text.slice(start, end));
        return { end };
      } catch {
        /* JS only */
      }
    }
  }
  return { end, value };
}

function* strings(text, quote) {
  let at = 0;
  while ((at = text.indexOf(quote, at)) >= 0) {
    if (quote === '`' && text.startsWith('```', at)) {
      at = match('fence', text, at);
      continue;
    }
    const { value, end } = expressionAt(text, at);
    if (value) {
      const inset = Number(text[end - 1] === quote);
      yield {
        start: at + inset,
        end: end - inset,
        text: value,
        encoding: 'javascript',
      };
    }
    at = end;
  }
}

// Split at Markdown fences so a dangling quote in the surrounding log
// cannot consume an opening template delimiter inside a code block.
function* sections(text) {
  let from = 0;
  let fence = '';
  for (let line = 0; line < text.length;) {
    const lf = text.indexOf('\n', line);
    const end = lf < 0 ? text.length : lf;
    let marker = line;
    while (marker - line < 3 && text[marker] === ' ') {
      marker++;
    }
    const stop = match('fence', text, marker);
    if (
      stop - marker >= 3 &&
      (!fence ||
        (text.startsWith(fence, marker) && !text.slice(stop, end).trim()))
    ) {
      yield { from, end: line };
      from = end + 1;
      fence = fence ? '' : text.slice(marker, stop);
    }
    line = end + 1;
  }
  if (from < text.length) {
    yield { from, end: text.length };
  }
}

// Markdown permits backslash escapes for ASCII punctuation. Reassemble
// escaped link destinations without conflating unrelated prose on a line.
function* destinations(text) {
  let at = 0;
  while ((at = text.indexOf('](', at)) >= 0) {
    const start = at + 2;
    at = start;
    let value = '';
    while (at < text.length && text[at] !== ')' && text[at].trim()) {
      if (text[at] === '\\' && match('punctuation', text, at + 1) > 0) {
        at++;
      }
      value += text[at++];
    }
    if (text[at] === ')' && value.length < at - start) {
      yield { start, end: at, text: value, encoding: 'markdown' };
    }
  }
}

export function* mixedRuns(text) {
  if (!text.includes('+') && !text.includes('\\')) {
    return;
  }
  if (text.includes('](')) {
    yield* destinations(text);
  }
  if (!text.includes("'") && !text.includes('"') && !text.includes('`')) {
    return;
  }
  for (const { from, end } of sections(text)) {
    const section = text.slice(from, end);
    for (const quote of quotes) {
      for (const run of strings(section, quote)) {
        yield { ...run, start: from + run.start, end: from + run.end };
      }
    }
  }
}

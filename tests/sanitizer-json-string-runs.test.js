import { it, expect } from 'test-anywhere';
import { decodedRuns } from '../src/encoded.js';
import { jsonStringRuns } from '../src/json-string-runs.js';

it('matches complete nonempty literals, retaining source offsets', () => {
  const literals = ['', 'a"b', '\\', '🧠\r\n', '\\"x"'].map((value) =>
    JSON.stringify(value)
  );
  const text = `[${literals.join(',')}]`;
  expect([...jsonStringRuns(text, 8192)]).toEqual(
    literals.slice(1).map((literal) => ({
      index: text.indexOf(literal),
      0: literal,
    }))
  );
});

it('bounds the raw JSON length and resumes after the real closing quote', () => {
  const boundary = JSON.stringify('\n'.repeat(4095));
  const oversized = JSON.stringify(`"${'\n'.repeat(4095)}"%`);
  const next = JSON.stringify('next\n');
  const text = `${boundary} ${oversized} ${next}`;
  expect(boundary.length).toBe(8192);
  expect([...jsonStringRuns(text, 8192)]).toEqual([
    { index: 0, 0: boundary },
    { index: text.lastIndexOf(next), 0: next },
  ]);
  expect([...jsonStringRuns(`"unterminated\n${next}`, 8192)]).toEqual([
    { index: 14, 0: next },
  ]);
});

it('keeps JSON quotes outside the candidate-budget fallback span', () => {
  const text = JSON.stringify(Array(4097).fill('a\n'));
  const limited = [...decodedRuns(text)].filter((run) => run.limited);
  expect(limited.length).toBe(1);
  const { start, end } = limited[0];
  expect(text.slice(start - 1, end + 1)).toBe('"a\\n"');
  expect(
    JSON.parse(`${text.slice(0, start)}[REDACTED]${text.slice(end)}`).at(-1)
  ).toBe('[REDACTED]');
});

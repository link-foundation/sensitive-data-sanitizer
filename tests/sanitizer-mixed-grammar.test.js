import { describe, expect, it } from 'test-anywhere';
import {
  sanitize,
  inspect,
  createSanitizer,
  createGrammarDetector,
} from '../src/index.js';
import { sanitize as credentials } from '../src/credentials-entry.js';
import { GrammarBuilder } from '../src/meta-language.js';
import { decodedRuns } from '../src/encoded.js';

const { seq, literal, ref, choice, repeat1, charClass } = GrammarBuilder;
const grammar = new GrammarBuilder('box')
  .rule(
    'box',
    seq(literal('box('), choice(ref('box'), ref('item')), literal(')'))
  )
  .terminal('item', repeat1(charClass('a-z')))
  .build();
const spec = { grammar, capture: 'item', type: 'INTERNAL' };
const mask = '[REDACTED]';

describe('recursive mixed grammars', () => {
  it('re-enters Markdown through a fenced JSON log and a static JS expression', async () => {
    const wrap = (code) =>
      [
        '🙂 start `',
        '~~~json',
        JSON.stringify({ code, id: 3 }),
        '~~~',
        'tail',
      ].join('\n');
    const input = wrap(
      "const md = '# Title\\n\\n[contact](alex\\\\@' + 'corp.example)';"
    );
    const expected = wrap(`const md = '${mask}';`);
    const events = [];
    const debug = (e) => {
      if (e.event === 'mixed-grammar') {
        events.push(e);
      }
    };
    expect(sanitize(input, { debug }).text).toBe(expected);
    expect(events.slice(0, 3).map((e) => [e.encoding, e.depth])).toEqual([
      ['json-content', 0],
      ['javascript', 1],
      ['markdown', 2],
    ]);
    expect(JSON.stringify(events).includes('alex')).toBe(false);
    const engine = createSanitizer({
      secretlint: false,
      publicKnowledge: false,
    });
    expect((await engine.sanitize(input)).text).toBe(expected);
  });
  it('repeats the same production past the opaque codec depth bound', () => {
    let source = "'alex@'+'corp.example'";
    for (let i = 0; i < 11; i++) {
      source = JSON.stringify(source);
    }
    expect(
      [...decodedRuns(source)].some(
        (run) => run.text === 'alex@corp.example' && run.depth >= 10
      )
    ).toBe(true);
    expect(sanitize(source).text.includes('alex')).toBe(false);
  });
  it('recognizes static escapes, joins and multiline templates inside arbitrary text', () => {
    for (const source of [
      "'alex\\x40corp.example'",
      '"alex\\u{40}" + "corp.example"',
      '`alex@` +\n `corp.example`',
      '\'alex@\' + "corp.example"',
    ]) {
      const input = `🙂 malformed {[ ${source} ; tail`;
      const finding = inspect(input).find((f) => f.rule === 'encoded');
      expect(input.slice(finding.start, finding.end).includes('alex')).toBe(
        true
      );
      expect(sanitize(input).text.includes('alex')).toBe(false);
      expect(sanitize(input, { decode: false }).text).toBe(input);
    }
    const benign = "`hello ${user}` + 'again'";
    expect(sanitize(benign).text).toBe(benign);
  });
  it('applies credentials-only and async detector policies in nested hosts', async () => {
    const input = "'box(' + 'quiet)'";
    const detector = createGrammarDetector({ ...spec, category: 'credential' });
    expect(credentials(input, { detectors: [detector] }).text).toBe(
      `'${mask}'`
    );
    const engine = createSanitizer({
      secretlint: false,
      publicKnowledge: false,
      detectors: [
        {
          id: 'async',
          async detect(text) {
            return detector.detect(text);
          },
        },
      ],
    });
    expect((await engine.sanitize(input)).text).toBe(`'${mask}'`);
  });
  it('masks excessive work and never evaluates JavaScript', () => {
    const large = `'alex@' + '${'a'.repeat(8200)}.example'`;
    expect(inspect(large).some((f) => f.rule === 'encoded-limit')).toBe(true);
    const input = '`hello ${throwIfCalled()}`';
    expect(sanitize(input).text).toBe(input);
  });
});

describe('meta-language detectors', () => {
  it('uses recursive productions, arbitrary semantic checks and UTF-16 offsets', () => {
    const detector = createGrammarDetector({
      ...spec,
      accept: (value) => value !== 'public',
    });
    const input = '🙂box(box(quiet)) box(public)';
    expect(sanitize(input, { detectors: [detector] }).text).toBe(
      `🙂box(box(${mask})) box(public)`
    );
    expect(inspect(input, { detectors: [detector] })[0].start).toBe(
      input.indexOf('quiet')
    );
  });
  it('rejects unknown captures and fails closed on engine errors', () => {
    expect(() =>
      createGrammarDetector({ ...spec, capture: 'missing' })
    ).toThrow();
    for (const accept of [() => undefined, async () => true]) {
      const detector = createGrammarDetector({ ...spec, accept });
      expect(() => sanitize('box(quiet)', { detectors: [detector] })).toThrow();
    }
    const reject = createGrammarDetector({
      ...spec,
      accept: () => {
        throw new Error('private');
      },
    });
    expect(() => sanitize('box(quiet)', { detectors: [reject] })).toThrow();
  });
});

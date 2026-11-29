import { describe, expect, it } from 'test-anywhere';
import { compileKnown, inspect, sanitize } from '../src/index.js';

const person = (value) => ({ type: 'PERSON', value });
const names = (...values) =>
  compileKnown(values.map(person), { identifiers: true, transliterate: true });
const spans = (text, knownPersonal, options = {}) =>
  inspect(text, { knownOnly: true, knownPersonal, ...options })
    .filter(({ type }) => type === 'PERSON')
    .map(({ start, end }) => text.slice(start, end));

describe('transliterated forms of listed Russian names', () => {
  it('matches every singular and plural surface in prose and identifiers', () => {
    const known = names('Тютюнник');
    const latin = [
      'Tyutyunnik',
      'Tyutyunnika',
      'Tyutyunniku',
      'Tyutyunnikom',
      'Tyutyunnike',
      'Tyutyunniki',
      'Tyutyunnikov',
      'Tyutyunnikam',
      'Tyutyunnikami',
      'Tyutyunnikakh',
    ];
    const text = latin.join(', ');
    expect(spans(text, known)).toEqual(latin);
    expect(
      spans(latin.map((word) => `${word.toLowerCase()}_call`).join(' '), known)
    ).toEqual(latin.map((word) => word.toLowerCase()));
    expect(
      spans(text, compileKnown([person('Тютюнник')], { transliterate: true }))
    ).toEqual(latin);
    expect(spans(text, [person('Тютюнник')])).toEqual([]);
  });

  it('matches reordered full names and both scripts in structured fields', () => {
    const known = names('Тютюнник Евсей');
    expect(
      spans('От Евсея Тютюнника. From Evseya Tyutyunnika.', known)
    ).toEqual(['Евсея Тютюнника', 'Evseya Tyutyunnika']);
    expect(spans('a_EvseyaTyutyunnika_case and Tiutiunniku E.', known)).toEqual(
      ['EvseyaTyutyunnika', 'Tiutiunniku E.']
    );
    const input = '{"givenName":"Evseya","lastName":"Tjutjunnika"}';
    expect(spans(input, known, { structured: 'json' })).toEqual([
      'Evseya',
      'Tjutjunnika',
    ]);
  });

  it('matches surname genders, noun plurals and irregular given names', () => {
    expect(
      spans(
        'Pryazhkinoy. Rabinovichi. Kukshina, kukshinoy_case. Polskaya. Kukshin.',
        names(
          'Пряжкина Велимира Остаповна',
          'Пряжкина',
          'Рабинович',
          'Кукшин',
          'Польский'
        )
      )
    ).toEqual([
      'Pryazhkinoy',
      'Rabinovichi',
      'Kukshina',
      'kukshinoy',
      'Polskaya',
      'Kukshin',
    ]);
    expect(
      spans('Kukshin, Kukshinoi; Polskogo.', names('Кукшина', 'Польская'))
    ).toEqual(['Kukshin', 'Kukshinoi', 'Polskogo']);
    expect(
      spans(
        'Pavla Ivanova. Lva Shvedova. Lvov Shvedovykh.',
        names('Иванов Павел', 'Шведов Лев')
      )
    ).toEqual(['Pavla Ivanova', 'Lva Shvedova']);
    expect(spans('rabinovicha_case', names('Rabinovicha'))).toEqual([
      'rabinovicha',
    ]);
  });
});

describe('opaque tokens in known PERSON identifier matching', () => {
  const entries = ['Кукшин Евлампий', 'Кукшин', 'Cafe'].map(person);
  const flags = { identifiers: true, transliterate: true };
  const token = (part) =>
    `resp_9xQrT3bZ0a${part}7Qx_kd-PLm2Vb8nQe4WsZr1tYhUoK0a`;

  it('skips title, lower and mixed case matches in base64url and hex when enabled', () => {
    const known = compileKnown(entries, { ...flags, opaqueTokens: 'skip' });
    const random = [
      ...[
        '3kukshinQ',
        'Kukshin',
        'KuKsHiN',
        'KUKshin',
        'kukshin',
        'kUkShIn',
      ].map(token),
      'd392c1ab25f932d9213f7Cafe6ea47b3a0450bca879c20c7',
    ].join(' ');
    expect(spans(random, known)).toEqual([]);
    expect(spans(token('Kukshin'), compileKnown(entries, flags))).toEqual([
      'Kukshin',
    ]);
    expect(
      spans(token('Kukshin').repeat(2200), known, { maxFindings: 1 })
    ).toEqual([]);
  });

  it('keeps ordinary code, deliberate mixed case, escapes and exact secrets', () => {
    const known = compileKnown(entries, { ...flags, opaqueTokens: 'skip' });
    const ordinary = 'const kukshinCase = 1; const XMLKukshinCase = 1; КуКшИн';
    expect(spans(ordinary, known)).toEqual(['kukshin', 'Kukshin', 'КуКшИн']);
    for (const escape of ['%4B', String.raw`\u004B`]) {
      const concealed = `${escape}ukshin`;
      const text = token(concealed);
      expect(spans(text, known)).toEqual([concealed]);
      expect(
        spans(JSON.stringify({ id: text }), known, { structured: 'json' })
          .length
      ).toBe(1);
    }
    const exact = token('Kukshin');
    expect(
      spans(
        exact,
        compileKnown([person(exact)], { ...flags, opaqueTokens: 'skip' })
      )
    ).toEqual([exact]);
    expect(
      sanitize(exact, {
        knownOnly: true,
        knownPersonal: known,
        knownSecrets: [exact],
      }).text
    ).toBe('[REDACTED]');
    expect(
      spans(exact, [{ ...person('Кукшин'), ...flags, opaqueTokens: 'skip' }])
    ).toEqual([]);
    expect(
      spans(
        exact,
        compileKnown([{ ...person('Кукшин'), opaqueTokens: 'scan' }], {
          ...flags,
          opaqueTokens: 'skip',
        })
      )
    ).toEqual(['Kukshin']);
    expect(() => compileKnown(entries, { opaqueTokens: true })).toThrow();
  });
});

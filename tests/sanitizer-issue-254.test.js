import { describe, expect, it } from 'test-anywhere';
import {
  compileKnown,
  createSanitizer,
  createSyncSanitizer,
  inspect,
  sanitize,
} from '../src/index.js';
import { inspect as inspectCredentials } from '../src/credentials-entry.js';
import { knownMatcher } from '../src/compiled-known.js';

const placeholder = { mode: 'placeholder', map: false, credentials: true };
const keep = { ...placeholder, existing: 'keep' };
const documents = {
  profile: 'documents',
  properNames: 'capitalized',
  strict: true,
  vocabulary: { personalAttributes: [] },
};
const spans = (text, options, rule) =>
  inspect(text, options)
    .filter((finding) => finding.rule === rule)
    .map(({ start, end }) => text.slice(start, end));

describe('issue 249: credential placeholders in JSON', () => {
  const a = '9f2c4e1a7b3d5f6087e9c1b2a4d6f8e0'.repeat(2);
  const b = '0a1b2c3d4e5f60718293a4b5c6d7e8f9'.repeat(2);
  const plain = JSON.stringify({ request_sha256: a, prompt_sha256: b });
  const expected =
    '{"request_sha256":"Credential-1","prompt_sha256":"Credential-2"}';

  it('publishes both ordinary JSON text and JSON embedded in a log string', async () => {
    expect(sanitize(plain, { transformation: placeholder }).text).toBe(
      expected
    );
    const wrap = (value) =>
      JSON.stringify({ level: 'warn', msg: `request failed: ${value}` });
    const options = { transformation: placeholder, structured: 'json' };
    expect(createSyncSanitizer(options).sanitize(wrap(plain)).text).toBe(
      wrap(expected)
    );
    expect((await createSanitizer(options).sanitize(wrap(plain))).text).toBe(
      wrap(expected)
    );
  });

  it('keeps reserved values while still detecting a real neighboring credential', () => {
    const options = { transformation: keep };
    const input = '{"a":"Credential-1","workspace_id":"x"}';
    expect(sanitize(input, options).text).toBe(input);
    expect(
      inspectCredentials(input, options).some(
        ({ rule }) => rule === 'gitleaks/generic-api-key'
      )
    ).toBe(false);
    expect(
      sanitize(`{"a":"Credential-1","request_api_key":"${b}"}`, options).text
    ).toBe('{"a":"Credential-1","request_api_key":"Credential-2"}');
    expect(
      spans(`Credential-1, "${b}"`, options, 'gitleaks/generic-api-key')
    ).toEqual([b]);
    expect(
      spans(
        input,
        { ...options, knownSecrets: ['workspace_id'] },
        'known-secret'
      )
    ).toEqual(['workspace_id']);
    const format = 'Token-{n}-{Type}';
    expect(
      sanitize(plain, { transformation: { ...placeholder, format } }).text
    ).toBe(
      '{"request_sha256":"Token-1-Credential","prompt_sha256":"Token-2-Credential"}'
    );
  });
});

describe('issue 250: sentence-final periods in name spans', () => {
  const cases = [
    [
      'Работал в компании Ромашка. С января 2025 года работает в другой.',
      'organization-cue',
      'Ромашка',
    ],
    [
      'Учился в университет Звёздный. Потом работал.',
      'education-type',
      'университет Звёздный',
    ],
    ['ООО Ромашка Плюс. Далее.', 'organization-legal-form', 'ООО Ромашка Плюс'],
    ['ООО Ромашка Плюс. Далее.', 'organization-core', 'Ромашка Плюс'],
    ['Worked at Acme.', 'document-at-employer', 'Acme'],
    ['Внедрил стартап Звёздный.', 'document-employer-prefix', 'Звёздный'],
    ['Менеджер в Acme.', 'vocabulary-role', 'Acme'],
    [
      'Работал как инженер в Ромашка. Потом ушёл.',
      'document-role-employer',
      'Ромашка',
    ],
    [
      'graduated from Ivybridge. Next came work.',
      'document-school-context',
      'Ivybridge',
    ],
    ['Based in Acme Town. Later moved.', 'location-label', 'Acme Town'],
    ['Education: Cambridge.', 'education-label', 'Cambridge'],
    ['Training: Cambridge.', 'education-training', 'Cambridge'],
    ['Компания: Ромашка. Далее.', 'employer-label', 'Ромашка'],
    [
      'Встретился с соискателем Ромашка. Потом ушёл.',
      'vocabulary-cue',
      'Ромашка',
    ],
    [
      'университет И. И. Петрова. Далее.',
      'education-type',
      'университет И. И. Петрова',
    ],
    ['ООО Acme.Co. Later moved.', 'organization-legal-form', 'ООО Acme.Co'],
    ['ООО Acme.Co.\r\nLater moved.', 'organization-legal-form', 'ООО Acme.Co'],
  ];
  for (const [input, rule, expected] of cases) {
    it(`ends ${rule} at the name in ${input}`, () => {
      expect(
        spans(
          input,
          {
            ...documents,
            properNames: undefined,
            vocabulary:
              rule === 'employer-label' ? undefined : documents.vocabulary,
          },
          rule
        )
      ).toEqual([expected]);
    });
  }

  it('publishes both original sentences in redact and placeholder modes', async () => {
    const engine = await createSanitizer({
      ...documents,
      transformation: keep,
    });
    for (const [input, marker, prefix, suffix] of [
      [
        cases[0][0],
        'Organization',
        'Работал в компании ',
        '. С января 2025 года работает в другой.',
      ],
      [cases[1][0], 'Education', 'Учился в ', '. Потом работал.'],
      [cases[2][0], 'Organization', '', '. Далее.'],
    ]) {
      expect(sanitize(input, documents).text).toBe(
        `${prefix}[REDACTED]${suffix}`
      );
      for (const transformation of [placeholder, keep]) {
        expect(sanitize(input, { ...documents, transformation }).text).toBe(
          `${prefix}${marker}-1${suffix}`
        );
      }
      expect((await engine.sanitize(input)).text).toBe(
        `${prefix}${marker}-1${suffix}`
      );
    }
  });

  it('preserves periods in prose adjacent to dated employers and inside quoted names', () => {
    const dates = '2020 - 2021';
    const options = { profile: 'documents' };
    for (const suffix of [`Later (${dates})`, `Later, ${dates}`]) {
      expect(sanitize(`Manager, Acme. ${suffix}`, options).text).toBe(
        `Manager, [REDACTED]. ${suffix}`
      );
    }
    expect(
      spans(
        `Manager, «Acme. Holdings» (${dates})`,
        options,
        'organization-experience'
      )
    ).toEqual(['«Acme. Holdings»']);
  });
});

describe('issue 251: placeholder indexes are outside numeric findings', () => {
  it('preserves month and year text after a generated name in every Russian month', () => {
    for (const month of 'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(
      ' '
    )) {
      const input = `Звонил Пестряков ${month} 2025 года.`;
      for (const transformation of [
        placeholder,
        keep,
        { ...placeholder, format: '{Type}::{n}' },
      ]) {
        const token = transformation.format ? 'Person::1' : 'Person-1';
        expect(sanitize(input, { ...documents, transformation }).text).toBe(
          `${token} ${month} 2025 года.`
        );
      }
    }
  });

  it('keeps prior tokens and still finds complete neighboring dates, ages and numbers', async () => {
    const config = { strict: true, transformation: keep };
    const text = 'Person-1 января 2025 года. Age-2 год. Person-12 34 123456.';
    expect(spans(text, config, 'strict-date')).toEqual([]);
    expect(spans(text, config, 'strict-age')).toEqual([]);
    expect(spans(text, config, 'strict-number')).toEqual(['123456']);
    const input = 'Person-1 3 января 2025 года. Age-2, 25 лет.';
    const engine = await createSanitizer(config);
    expect((await engine.sanitize(input)).text).toBe(
      'Person-1 Date-1 года. Age-2, Age-3.'
    );
    expect(sanitize('Age-2 год', config).text).toBe('Age-2 год');
    const numberFirst = { ...keep, format: 'Index-{n} год {Type}-2025' };
    expect(
      spans(
        'Index-7 год Person-2025, 25 лет',
        {
          strict: true,
          transformation: numberFirst,
        },
        'strict-age'
      )
    ).toEqual(['25 лет']);
    expect(
      spans(
        'Born Person-1 January 2025; Born Person-2 3 January 2025.',
        config,
        'birth-context'
      )
    ).toEqual(['3 January 2025']);
  });

  it('does not let the document rules use an index as a birth year or postal code', () => {
    const options = {
      profile: 'documents',
      transformation: { ...keep, format: '{n} {Type}' },
    };
    for (const input of ['д.р. 1/02/2025 Person', 'индекс 123456 Person']) {
      expect(inspect(input, options)).toEqual([]);
      expect(sanitize(input, options).text).toBe(input);
    }
    expect(sanitize('д.р. 1/02/2024, 2025 Person.', options).text).toBe(
      'д.р. 1 Date, 2025 Person.'
    );
  });
});

describe('issue 252: reuse compiled known entry matchers across lists', () => {
  it('retains matching, projections, overlap and flag-specific behavior across subsets', () => {
    const a = { type: 'PERSON', value: 'Пряжкин Евлампий' };
    const b = { type: 'PERSON', value: 'Пряжкин' };
    const c = { type: 'ORGANIZATION', value: 'Zeta\u00a0Works' };
    const settings = { identifiers: true, transliterate: true };
    const all = compileKnown([a, b, c], { ...settings, warm: true });
    const fromCompiled = compileKnown([all[0]], [all[1], all[2]]);
    const fromValues = compileKnown([{ ...a }, { ...b }, { ...c }], settings);
    const input = 'Пряжкин Евлампий, note_EvlampiyPryazhkin, Zeta Works';
    for (const subset of [fromCompiled, fromValues]) {
      expect(knownMatcher(subset).created()).toBe(3);
      expect(
        inspect(input, { knownOnly: true, knownPersonal: subset })
      ).toEqual(inspect(input, { knownOnly: true, knownPersonal: all }));
    }
    const plain = compileKnown([{ ...a }]);
    expect(knownMatcher(plain).created()).toBe(0);
    expect(
      spans(
        'note_EvlampiyPryazhkin',
        { knownOnly: true, knownPersonal: plain },
        'known-personal'
      )
    ).toEqual([]);
    expect(
      spans(
        'note_EvlampiyPryazhkin',
        { knownOnly: true, knownPersonal: fromValues },
        'known-personal'
      ).length
    ).toBeGreaterThan(0);
  });
});

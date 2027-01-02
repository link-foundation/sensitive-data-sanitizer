import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'test-anywhere';
import {
  sanitize,
  inspect,
  createSanitizer,
  sanitizePayload,
  createStreamingRestorer,
  createRestoreMap,
} from '../src/index.js';
import { decodeTextInput, encodeTextOutput } from '../src/files.js';

// Synthetic analogues. Each row names the upstream report and preserves
// surrounding text unless the report only constrains a sensitive span.
const mask = '[REDACTED]';
const secret = 'GlassRiver' + '123x';
const key = `AKIA${'X2Q4'.repeat(4)}`;
const gcp = `AIza${'F9aX2'.repeat(7)}`;
const azure = Buffer.from(
  'synthetic storage bucket material '.repeat(2)
).toString('base64');
const encode = (s) => Buffer.from(s).toString('base64url');
const jwt = [
  encode('{"alg":"RS256"}'),
  encode('{"as":"ims-na1","exp":0}'),
  encode('example-only'),
].join('.');
const mail = 'alice.jones@corp.example';
const tab =
  '{"availableTabs":[{"tabId":123456789,"title":"New Tab"}],"tabGroupId":2025550148}';
const cases = [
  [
    'Presidio 1063',
    'BIOMARKERS IN CANCER: AN INTRODUCTORY GUIDE FOR ADVOCATES\nINTERVENTION D3 H1 A1 B43',
    [],
  ],
  ['DataFog 158', tab, [], { structured: 'json' }],
  [
    'Phileas 76',
    'Filed in the District Court of Baltimore City on Monday. Appeal to the Supreme Court of West Virginia. Filed in the Wisconsin Supreme Court. United States District Court for the Eastern District of Wisconsin. Superior Court of California, County of Los Angeles. Before the Supreme Court of the United States.',
    [],
  ],
  ['Gitleaks 1052', 'PublicKeyToken=a88a5c672034fd89', []],
  ['Gitleaks 1833', `password='${secret}%'`, [`${secret}%`]],
  [
    'Gitleaks 539 / git-secrets 194',
    `AccountKey=${azure}; key=${gcp}`,
    [azure, gcp],
  ],
  ['TruffleHog 4908', `token ${jwt} end`, [jwt]],
  ['Titus 430', key, [key]],
  [
    'Titus 403',
    `process.env.AWS_SECRET_ACCESS_KEY || '${secret.repeat(3).slice(0, 40)}'`,
    [secret.repeat(3).slice(0, 40)],
  ],
  [
    'Titus 403 Python',
    `os.environ.get('AWS_SECRET_ACCESS_KEY', '${secret.repeat(3).slice(0, 40)}')`,
    [secret.repeat(3).slice(0, 40)],
  ],
  [
    'privacy-filter 11 birth label',
    '生年月日：1989年4月23日',
    ['1989年4月23日'],
  ],
  [
    'privacy-filter 11 birthday',
    '私の誕生日は1989年4月23日です。',
    ['1989年4月23日'],
  ],
  ['scrubadub 7', 'cheers,Evan', ['Evan']],
  [
    'ripsecrets 38',
    `key "transfer" { algorithm hmac-sha256; secret "${secret}"; };`,
    [secret],
  ],
  [
    'ripsecrets 118',
    'PGSQLPassword rootpw\nLDAPBindPW r00tPaSsw0rD\nMYSQLPassword rootpw',
    ['rootpw', 'r00tPaSsw0rD'],
  ],
  ['whispers 108', 'password: $ecret', ['$ecret']],
  [
    'Veil 7',
    `Please email ${mail} about it`,
    [mail],
    { knownPersonal: [{ value: 'alice', type: 'PERSON' }] },
  ],
  [
    'OpenTelemetry 54696',
    `https://api.example.org/path?password=${secret}&count=3`,
    [secret],
  ],
  ...[
    'prod-01.west.logic.azure.com:443',
    'env.01.environment.api.powerplatform.com/powerautomate/automations/direct/cu/1',
  ].map((host, i) => [
    `Betterleaks 290 variant ${i}`,
    `https://${host}/workflows/${'a'.repeat(32)}/triggers/manual/paths/invoke?api-version=1&sp=%2Ftriggers%2Fmanual%2Frun&sv=1.0&sig=${secret}`,
    [secret],
  ]),
  ...[
    'NIF 123456789',
    'Cartão de Cidadão 00000000 0 ZZ 4',
    'INPS 1234567890',
    'INPS 12345678AB',
    'INAIL 12345678',
    'C.I. n. AB1234567',
    'Tessera Sanitaria 80380000123456789012',
  ].map((s, i) => [
    `Presidio ${i < 2 ? 2392 : 2616} variant ${i}`,
    s,
    [s.slice(s.search(/(?:\d|AB)/u))],
  ]),
];
describe('ranked open text reports', () => {
  for (const [id, input, values, options] of cases) {
    it(id, () => {
      const expected = values.reduce(
        (s, value) => s.replaceAll(value, mask),
        input
      );
      expect(sanitize(input, options).text).toBe(expected);
    });
  }
  it('privacy-filter 11 and 13 preserve protection across name contexts', () => {
    for (const s of ['Alice', 'Alice Trump']) {
      expect(
        sanitize(`${s} password is ${secret}`).text.endsWith(
          `password is ${mask}`
        )
      ).toBe(true);
    }
    const birth = sanitize('山田太郎は1990年1月2日生まれです。').text;
    expect(birth).toBe(`${mask}は${mask}生まれです。`);
    expect(
      sanitize('Alice was born on 1990-01-02.').text.includes('1990-01-02')
    ).toBe(false);
  });
  it('Veil 4 protects PEM bodies at line, quote and whitespace boundaries', () => {
    const body = Buffer.from(secret.repeat(6)).toString('base64');
    for (const prefix of ['', 'tool\n', ' ', '"']) {
      const label = 'PRIVATE' + ' KEY';
      const input = `${prefix}-----BEGIN ${label}-----\n${body}\n-----END ${label}-----`;
      expect(sanitize(input).text.includes(body)).toBe(false);
    }
  });
  it('Secretlint 19 and OpenTelemetry 53778 scan byte values', () => {
    const payload = Buffer.from(`password=${secret}`).toString('base64');
    const input = JSON.stringify({
      bytesValue: payload,
      body: { bytesValue: payload },
    });
    expect(sanitize(input, { structured: 'json' }).text).toBe(
      input.replaceAll(payload, mask)
    );
  });
  it('Betterleaks 221 retains both UTF-16 byte orders', () => {
    for (const endian of ['utf-16le', 'utf-16be']) {
      const bytes = encodeTextOutput(`\uFEFF${key}`, endian);
      const { text, encoding } = decodeTextInput(bytes);
      expect(encoding).toBe(endian);
      expect(encodeTextOutput(sanitize(text).text, encoding)).toEqual(
        encodeTextOutput(`\uFEFF${mask}`, endian)
      );
    }
  });
  it('detect-secrets 896 reports the actual YAML block line', () => {
    const input = `${'\n'.repeat(36)}inlineScript: |\n  echo ok\n  password=${secret}`;
    expect(
      inspect(input).find((f) => f.start === input.indexOf(secret))?.line
    ).toBe(39);
  });
  it('detect-secrets 458 scans each YAML value independently', () => {
    const guid = ['9ab36539', 'beec', '493d', '8fac', 'ac00833cbc5a'].join('-');
    const fields = {
      PASSWORD: secret,
      OPSGENIE_API_KEY: guid,
      OPSGENIE_API_KEY_URL: `https://api.example.org/path?apiKey=${guid}`,
      SLACK_WEBHOOK: [
        'https://hooks.slack.com',
        'services',
        'T00000000',
        'B00000000',
        secret.repeat(2),
      ].join('/'),
      SLACK_API_KEY: `xoxb-${secret.repeat(3)}`,
      OKTA_CLIENT_ID: secret.repeat(2),
      ANODOT_TOKEN: secret.repeat(2),
      GITHUB_TOKEN: secret.repeat(3),
    };
    for (const [label, value] of Object.entries(fields)) {
      const output = sanitize(`env:\n  ${label}: ${value}`).text;
      expect([secret, guid].some((v) => output.includes(v))).toBe(false);
    }
  });
  it('redact-pii 34 replaces even private IPs with the requested marker', async () => {
    const engine = createSanitizer({
      secretlint: false,
      publicKnowledge: false,
      transformation: () => '{{IP_ADDRESS}}',
    });
    expect((await engine.sanitize('192.168.0.1')).text).toBe('{{IP_ADDRESS}}');
  });
  it('PasteGuard 283 keeps each streamed JSON fragment well formed', () => {
    const cursor = createStreamingRestorer(createRestoreMap()).open();
    const parts = [
      cursor.write('asap 🚀\uD83D'),
      cursor.write('\uDE80"}'),
      cursor.finish(),
    ];
    expect(
      parts.every((s) =>
        Array.from(s).every(
          (c) =>
            c.length > 1 || c.charCodeAt(0) < 0xd800 || c.charCodeAt(0) > 0xdfff
        )
      )
    ).toBe(true);
    expect(parts.join('')).toBe('asap 🚀🚀"}');
  });
});

describe('recursive path reports', () => {
  const check = (input, paths, expected) => {
    const options = { structured: 'json', sensitiveFields: paths };
    expect(JSON.parse(sanitize(JSON.stringify(input), options).text)).toEqual(
      expected
    );
  };
  it('fast-redact 5, 65 and 27 include root and nested arrays', () => {
    const record = (value) => ({
      authorization: value,
      x: { firstName: value },
      y: { a: { firstName: value } },
      z: { c: { h: { firstName: value } } },
      creditcards: [{ tokens: [{ tokenValue: value, lastFour: 'tail' }] }],
    });
    check(
      record('quiet'),
      ['**.authorization', '**.firstName', 'creditcards.*.tokens.*.tokenValue'],
      record(mask)
    );
  });
  it('pino 25 covers every samples array, leaving unrelated IDs alone', () => {
    const sample = (runId) => ({ samples: [{ runId, a: '123' }] });
    const doc = (id) => ({
      ...sample(id),
      a: { b: { c: sample(id) }, array: [sample(id)] },
      rows: [sample(id)],
      runId: 2,
    });
    check(doc(2), ['**.samples.*.runId'], doc(mask));
  });
  it('OpenTelemetry 53356 and 55128 reach span links, maps and slices', () => {
    const span = (v) => ({
      links: [{ attributes: { private: v, items: [{ private: v }] } }],
      private: 'public',
    });
    check(span('quiet'), ['links.**.private'], span(mask));
  });
});

describe('context and path boundaries', () => {
  it('retains explicit secrets, uppercase substitutions and real names', () => {
    const token = 'a88a5c672034fd89';
    expect(
      sanitize(`PublicKeyToken=${token}`, { knownSecrets: [token] }).text
    ).toBe(`PublicKeyToken=${mask}`);
    expect(sanitize('password: $PASSWORD').text).toBe('password: $PASSWORD');
    expect(
      sanitize('John Smith appeared in the Wisconsin Supreme Court.').text
    ).toBe(`${mask} appeared in the Wisconsin Supreme Court.`);
  });
  it('identifies AWS fallback credentials by provider', () => {
    const value = secret.repeat(3).slice(0, 40);
    expect(
      inspect(`process.env.AWS_SECRET_ACCESS_KEY ?? "${value}"`).some(
        (f) => f.rule === 'aws'
      )
    ).toBe(true);
  });
  it('keeps exact paths in JSONL and does not widen allow lists', () => {
    const row = JSON.stringify({
      a: { b: [{ TagItem: 'safe', tagItem: 'quiet', mail }] },
      other: { tagItem: 'safe' },
    });
    const input = [row, row].join('\n');
    const options = {
      structured: 'jsonl',
      sensitiveFields: ['**.a.**.tagItem'],
      exactFields: true,
    };
    expect(sanitize(input, options).text).toBe(
      input.replaceAll('quiet', mask).replaceAll(mail, mask)
    );
    expect(
      sanitize('{"wrapper":{"mail":"quiet"}}', {
        structured: 'json',
        allowedFields: ['**.mail'],
      }).text.includes('quiet')
    ).toBe(false);
  });
});

describe('additional ranked reproductions', () => {
  it('privacy-filter 13 keeps passwords protected across all chart surnames', () => {
    const surnames = [
      'Bernard Richard Dubois Simon Laurent Arnault Durand Michel Moreau Robert Martin Macron',
      'Müller Weber Becker Hoffmann Merkel Schmidt Fischer Wagner Schulz Schneider Meyer Scholz',
      'Russo Ferrari Gallo Bianchi Romano Meloni Rossi Ricci Dal Esposito Berlusconi Colombo',
      'Garcia Sanchez Gonzalez Gomez Fernandez Lopez Rodriguez Martinez Iglesias Martin Perez',
      'Smith Johnson Williams Brown Anderson Wilson Garcia Musk Davis Jones Miller Zuckerberg Bezos Trump',
    ];
    for (const surname of new Set(surnames.join(' ').split(' '))) {
      expect(
        sanitize(`Alice ${surname} password is ${secret}`).text.endsWith(mask)
      ).toBe(true);
    }
  });
  it('Presidio 1262 keeps whitespace outside French names', () => {
    expect(sanitize("Je m'appelle Thomas Moulin").text).toBe(
      `Je m'appelle ${mask}`
    );
  });
  it('scrubadub 5 retains dates that describe a meeting', () => {
    const text = 'Meet on May 31, 2026 at 14:00.';
    expect(sanitize(text).text).toBe(text);
  });
  it('Betterleaks 107 covers the entire GitHub installation token', () => {
    const part = `ey${'a_b-0'.repeat(6)}`;
    const token = `ghs_12345_${part}.${part}.${'b-9_'.repeat(8)}`;
    expect(sanitize(token).text).toBe(mask);
    expect(
      sanitize(`https://${token}@github.com/demo/repo`).text.includes(part)
    ).toBe(false);
  });
  it('Betterleaks 503 distinguishes server SDK and mobile keys', () => {
    const uuid = ['9ab36539', 'beec', '493d', '8fac', 'ac00833cbc5a'].join('-');
    expect(sanitize(`sdk-${uuid} mob-${uuid}`).text).toBe(
      `${mask} mob-${uuid}`
    );
  });
  it('TruffleHog 849 treats both Secret maps as sensitive', () => {
    const doc = (a, b) =>
      `apiVersion: v1\nkind: Secret\nmetadata:\n  name: demo\nstringData:\n  user: ${a}\ndata:\n  label: ${b}\n---\nkind: ConfigMap\ndata:\n  label: quiet`;
    expect(sanitize(doc('quiet', 'YWRtaW4=')).text).toBe(doc(mask, mask));
  });
  it('Gitleaks 1073 distinguishes assembly metadata from private assignments', () => {
    const value = secret.repeat(3);
    for (const label of [
      'Key',
      'Token',
      'KeyToken',
      'PublicKey',
      'PublicToken',
      'PublicKeyToken',
    ]) {
      const ref = (v) =>
        `<Reference Include="Demo.Core, Version=1.2.34, ${label}=${v}">`;
      expect(sanitize(ref(value)).text).toBe(
        ref(label.startsWith('Public') ? value : mask)
      );
    }
  });
  it('Gitleaks 1728 keeps only a reviewed sealed value at its declared position', () => {
    const ciphertext = Buffer.from('synthetic-ciphertext'.repeat(20)).toString(
      'base64'
    );
    const doc = `kind: SealedSecret\nspec:\n  encryptedData:\n    password: ${ciphertext}\n`;
    const input = `${doc}---\npassword: ${secret}`;
    const exempt = (f) =>
      f.start === doc.indexOf(ciphertext) && f.value === ciphertext;
    expect(sanitize(input, { exempt }).text).toBe(
      `${doc}---\npassword: ${mask}`
    );
  });
  it('OpenTelemetry 52050 covers OpenSearch and ES attribute strings', () => {
    for (const engine of ['opensearch', 'elasticsearch']) {
      const row = (value) =>
        JSON.stringify({
          'db.system.name': engine,
          'db.statement': value,
          'db.query.text': JSON.stringify({
            query: { term: { email: value } },
          }),
        });
      expect(sanitize(row(mail), { structured: 'json' }).text).toBe(row(mask));
    }
  });
  it('pino 36 leaves the source object intact under overlapping paths', async () => {
    const doc = (v) => ({ a: { b: { token: v }, x: v } });
    const input = doc('quiet');
    const output = await sanitizePayload(input, {
      sanitizerOptions: {
        structured: 'json',
        secretlint: false,
        publicKnowledge: false,
        sensitiveFields: ['*.*.token', 'a.x'],
      },
    });
    expect(output).toEqual(doc(mask));
    expect(input).toEqual(doc('quiet'));
  });
  it('Titus 403 handles shell substitution defaults', () => {
    const value = secret.repeat(3).slice(0, 40);
    const input = `export AWS_SECRET_ACCESS_KEY=\${AWS_SECRET_ACCESS_KEY:-${value}}`;
    expect(
      inspect(input).some(
        (f) => f.rule === 'aws' && input.slice(f.start, f.end) === value
      )
    ).toBe(true);
  });
});

describe('identifier and envelope controls', () => {
  it('validates Portuguese checksums before assigning national types', () => {
    for (const [type, value] of [
      ['PT_NIF', 'NIF 123456789'],
      ['PT_CC', 'CC 00000000 0 ZZ 4'],
    ]) {
      expect(inspect(value).some((f) => f.type === type)).toBe(true);
      expect(
        inspect(`${value.slice(0, -1)}3`).some((f) => f.type === type)
      ).toBe(false);
    }
  });
  it('preserves JSON quoting and YAML block boundaries on Kubernetes secrets', () => {
    const doc = (v) => JSON.stringify({ kind: 'Secret', data: { user: v } });
    for (const structured of [undefined, 'json', 'jsonl']) {
      expect(sanitize(doc('quiet'), { structured }).text).toBe(doc(mask));
    }
    const block =
      'kind: Secret\nstringData:\n  code: |\n    quiet\n  second: "quiet"\n';
    expect(sanitize(block).text).toBe(
      `kind: Secret\nstringData:\n  code: ${mask}\n  second: "${mask}"\n`
    );
  });
});

describe('serialization and metadata reports', () => {
  const payload = (input, sensitiveFields) =>
    sanitizePayload(input, {
      sanitizerOptions: {
        structured: 'json',
        secretlint: false,
        publicKnowledge: false,
        sensitiveFields,
      },
    });
  it('fast-redact 52 keeps distinct source values in nested arrays', async () => {
    const doc = (...values) => ({ a: [{ b: values.map((c) => ({ c })) }] });
    const input = doc(1, 2, 3);
    expect(await payload(input, ['a.*.b.*.c'])).toEqual(doc(mask, mask, mask));
    expect(input).toEqual(doc(1, 2, 3));
  });
  it('pino 24 and 33 serialize getter-only and symbol-backed responses without writes', async () => {
    const state = Symbol('internal');
    class Response {
      constructor() {
        this[state] = { authorization: secret };
      }
      get headers() {
        return this[state];
      }
    }
    const response = new Response();
    Object.defineProperty(response, 'data', {
      get: () => 'quiet',
      enumerable: true,
    });
    const input = { message: 'failed', response };
    expect(
      await payload(input, ['*.headers.authorization', 'response.data'])
    ).toEqual({
      message: 'failed',
      response: { data: mask },
    });
    expect(response.data).toBe('quiet');
    expect(response.headers.authorization).toBe(secret);
  });
  it('detect-secrets 595 keeps Kubernetes references and masks Secret values', () => {
    const yaml = (v) =>
      [
        'kind: Ingress',
        'metadata:',
        '  annotations:',
        '    nginx.ingress.kubernetes.io/auth-secret: basic-auth',
        'spec:',
        '  tls:',
        '    - secretName: ingress-tls',
        '---',
        'existingSecret: test-certificate',
        '---',
        'kind: Secret',
        'stringData:',
        `  existingSecret: ${v}`,
      ].join('\n');
    expect(sanitize(yaml('quiet')).text).toBe(yaml(mask));
    expect(sanitize(`existingSecret: ${key}`).text).toBe(
      `existingSecret: ${mask}`
    );
  });
  it('detect-secrets 384 keeps notebook image attachments while scanning adjacent fields', () => {
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const notebook = (v) =>
      JSON.stringify({
        attachments: { 'image.png': { 'image/png': png } },
        cell_type: 'markdown',
        source: [
          '![image.png](attachment:image.png)',
          `data:image/png;base64,${png}`,
        ],
        password: v,
      });
    expect(sanitize(notebook(secret), { structured: 'json' }).text).toBe(
      notebook(mask)
    );
  });
  it('detect-secrets 868 handles notebook padding through 1,000 spaces', () => {
    const row = (v) =>
      `${Array.from(
        { length: 10 },
        (_, i) => `${' '.repeat(100 * (i + 1))}"value",`
      ).join('\n')}\npassword=${v}`;
    expect(sanitize(row(secret)).text).toBe(row(mask));
  });
});

describe('redact-pii report controls', () => {
  it('36 covers complete surnames with unusual capitalization', () => {
    for (const name of [
      'Herbert Hoover',
      'Herbert Williams',
      'Tim TImmons',
      'Jim Timmons',
      'John Smith',
      'Jane Smith',
    ]) {
      expect(sanitize(name).text).toBe(mask);
    }
  });
  it('39 and 71 retain decimal fractions and UUIDs', () => {
    const text =
      'RE-HRN-BTW-13,male,age41_59,eldery_male,14,no,0.250750683890174\nID: 12345678-1234-4123-8456-123456789012';
    expect(sanitize(text).text).toBe(text);
  });
  it('40 separates phone ranges from sanitized text', () => {
    const input = 'Call +1 202 555 0148';
    expect(
      inspect(input).map(({ start, end }) => input.slice(start, end))
    ).toEqual(['+1 202 555 0148']);
    expect(sanitize(input).text).toBe(`Call ${mask}`);
  });
  it('44 masks street, unit, declared locality and ZIP code', () => {
    const input = 'I live at 123 Park Ave Apt 123 New York City, NY 10002';
    const knownPersonal = [{ type: 'LOCATION', value: 'New York City, NY' }];
    expect(sanitize(input, { knownPersonal }).text).toBe(
      `I live at ${[mask, mask, mask].join(' ')}`
    );
  });
  it('70 applies the requested name replacement', async () => {
    const engine = createSanitizer({
      secretlint: false,
      publicKnowledge: false,
      transformations: { PERSON: () => 'ANONYMOUS_PERSON' },
    });
    expect((await engine.sanitize('Dear David Johnson')).text).toBe(
      'Dear ANONYMOUS_PERSON'
    );
  });
  it('72 keeps surrounding quotes when removing a URL', () => {
    const input = '{"url":"https://corp.example/private"}';
    expect(
      sanitize(input, { structured: 'json', sensitiveFields: ['url'] }).text
    ).toBe('{"url":"[REDACTED]"}');
  });
});

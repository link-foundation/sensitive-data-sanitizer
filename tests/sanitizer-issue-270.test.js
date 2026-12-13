import { Buffer } from 'node:buffer';
import { describe, it, expect } from 'test-anywhere';
import { createSanitizer, inspect, sanitize } from '../src/index.js';
import {
  sensitiveGrammar,
  sensitivePrefixes,
} from '../src/sensitive-grammar.js';

const email = 'alex.fixture@example.net';
const phone = '+1-202-555-0148';
const github = 'ghp_' + 'a0B1c2D3e4F5g6H7';
const mixedText = `🙂 ${email}; ${phone}; ${github}`;
const mailbox = '"desk west"@example.net';
const subscriber = '+1.202.555.0148;ext=2-04';

describe('sensitive values in mixed input', () => {
  it('reports the existing value types at original UTF-16 offsets', () => {
    const findings = inspect(mixedText);
    for (const [type, value] of [
      ['EMAIL', email],
      ['PHONE', phone],
      ['SECRET', github],
    ]) {
      expect(
        findings.some(
          (finding) =>
            finding.type === type &&
            finding.start === mixedText.indexOf(value) &&
            finding.end === mixedText.indexOf(value) + value.length
        )
      ).toBe(true);
    }
    expect(sanitize(mixedText).text).toBe(
      '🙂 [REDACTED]; [REDACTED]; [REDACTED]'
    );
  });

  it('checks nested encodings in both sanitizer modes and keeps the JSON envelope', async () => {
    const payload = Buffer.from(JSON.stringify({ body: mixedText })).toString(
      'base64'
    );
    const input = JSON.stringify({ message: `data ${payload}`, next: 'ok' });
    const options = { structured: 'json', secretlint: false };
    const expected = { message: 'data [REDACTED]', next: 'ok' };
    expect(JSON.parse(sanitize(input, options).text)).toEqual(expected);
    const engine = createSanitizer(options);
    expect(JSON.parse((await engine.sanitize(input)).text)).toEqual(expected);
  });

  it('checks prose inside unknown and malformed input', () => {
    const input = `🙂 unknown-frame {[ body ${email} ; tail`;
    expect(sanitize(input).text).toBe(
      '🙂 unknown-frame {[ body [REDACTED] ; tail'
    );
  });

  it('keeps native provider rule IDs and spans in mixed text', () => {
    const alphanumeric = 'A0b1c2D3e4F5g6H7i8J9';
    const urlSafe = `_-x9${alphanumeric.repeat(5)}`;
    const hex = '123abcef4567890d'.repeat(4);
    const cases = [
      ['github', `github_pat_${alphanumeric}`],
      ['gitlab-runner', `GR1348941${urlSafe.slice(0, 20)}`],
      [
        'firebase',
        `AAAA${alphanumeric.slice(0, 10)}:APA91b${urlSafe.slice(0, 32)}`,
      ],
      ['gitlab', `glrtr-${urlSafe.slice(0, 20)}`],
      ['openai', `sk-${urlSafe.slice(0, 20)}`],
      ['anthropic', `sk-ant-api03-${urlSafe.slice(0, 20)}`],
      ['yandex', `YCAJE${urlSafe.slice(0, 20)}`],
      ['yandex', `YCAJE${urlSafe.slice(0, 35)}`],
      ['yandex', `YC${urlSafe.slice(0, 38)}`],
      ['yandex', `t1.${urlSafe.slice(0, 10)}==.${urlSafe.slice(0, 86)}=`],
      ['aws', `A3TZ${alphanumeric.slice(0, 16).toUpperCase()}`],
      ['google', `AIza${urlSafe.slice(0, 35)}`],
      ['slack', `xoxp-${alphanumeric}`],
      ['stripe', `whsec_${alphanumeric}`],
      ['sendgrid', `SG.${urlSafe.slice(0, 10)}.${urlSafe.slice(0, 23)}`],
      ['twilio', `SK${hex.slice(0, 32)}`],
      ['npm', `npm_${alphanumeric}`],
      ['pypi', `pypi-${urlSafe.slice(0, 30)}`],
      ['telegram', `123456789012:${urlSafe.slice(0, 30)}`],
      ['discord', `M${urlSafe.slice(0, 23)}.Ab03dE.${urlSafe.slice(0, 20)}`],
      ['huggingface', `hf_${alphanumeric}`],
      ['shopify', `shpat_${hex.slice(0, 32)}`],
      ['databricks', `dapi${hex.slice(0, 32)}`],
      ['square', `sq0atp-${urlSafe.slice(0, 20)}`],
      ['mailchimp', `${hex.slice(0, 32)}-us16`],
      ['digitalocean', `dopat_v1_${hex}`],
      ['vault', `hvr.${urlSafe.slice(0, 16)}`],
      ['grafana', `glsa_${urlSafe.slice(0, 20)}`],
      ['linear', `lin_api_${urlSafe.slice(0, 20)}`],
      ['notion', `ntn_${urlSafe.slice(0, 32)}`],
      ['vercel', `vercel_${urlSafe.slice(0, 20)}`],
    ];
    const input = `🙂 ${cases.map(([, value]) => value).join('; ')}`;
    const findings = inspect(input);
    for (const [rule, value] of cases) {
      const start = input.indexOf(value);
      expect(
        findings.find(
          (finding) => finding.rule === rule && finding.start === start
        )?.end
      ).toBe(start + value.length);
    }
  });
});

describe('sensitive value grammars', () => {
  it('accepts supported fragments individually and through the combined production', () => {
    const combined = sensitivePrefixes.get(sensitiveGrammar.start);
    const jwt = 'eyJabcdefghi.eyJklmnopqrs.ABCDEFGH_1';
    for (const [production, value] of [
      ['quoted_mailbox', mailbox],
      ['dot_mailbox', email],
      ['telephone_uri', `tel:${subscriber}`],
      ['github_token', github],
      ['jwt_token', jwt],
    ]) {
      const source = `🙂 ${value};`;
      expect(sensitivePrefixes.get(production)(source, 3)).toBe(
        3 + value.length
      );
      expect(combined(source, 3)).toBe(3 + value.length);
    }
  });

  it('continues a Unicode character run across chunks at its UTF-16 offsets', () => {
    const localPart = '\u{10400}'.repeat(4200);
    const input = `🙂 ${localPart}@example.net;`;
    const dotMailbox = sensitivePrefixes.get('dot_mailbox');
    expect(dotMailbox(input, 3)).toBe(input.length - 1);
    expect(dotMailbox(input, input.indexOf('@'))).toBe(-1);
  });

  it('recognizes escaped and internationalized quoted mailboxes and IP domain literals', () => {
    for (const value of [
      mailbox,
      String.raw`"nói \"x\""@vídụ.example`,
      '"a b"@[192.0.2.1]',
      '"a b"@[IPv6:2001:db8::1]',
      'alex.fixture@[192.0.2.1]',
      'alex.fixture@[IPv6:2001:db8::1]',
    ]) {
      const input = `🙂 mailto:${value}; next`;
      expect(
        inspect(input).some(
          (finding) =>
            finding.rule === 'email' &&
            input.slice(finding.start, finding.end) === value
        )
      ).toBe(true);
      expect(sanitize(input).text).toBe('🙂 mailto:[REDACTED]; next');
    }
  });

  it('consumes telephone extensions and preserves URI context and punctuation', () => {
    const input = `🙂 (tel:${subscriber}); TEL:0148;EXT=077;PHONE-CONTEXT=example.net`;
    expect(sanitize(input).text).toBe(
      '🙂 (tel:[REDACTED]); TEL:[REDACTED];PHONE-CONTEXT=example.net'
    );
    expect(
      inspect(input).some(
        (finding) =>
          finding.rule === 'tel-uri' &&
          input.slice(finding.start, finding.end) === subscriber
      )
    ).toBe(true);
    expect(sanitize('phone tel: +1 (202) 555-0148; next').text).toBe(
      'phone tel: [REDACTED]; next'
    );
  });

  it('finds compact JWS and JWE without relying on the encoded payload prefix', () => {
    const encode = (value) => Buffer.from(value).toString('base64url');
    const tokenParts = [
      [
        encode(' {"alg":"HS256"}'),
        encode('fixture'),
        encode('signature-bytes'),
      ],
      [encode('{"alg":"none"}'), encode('{"sub":"fixture"}'), ''],
      [
        encode('{"alg":"dir","enc":"A256GCM"}'),
        '',
        encode('iv-bytes'),
        encode('ciphertext'),
        encode('tag-bytes'),
      ],
    ];
    for (const parts of tokenParts) {
      const value = parts.join('.');
      const production = parts.length === 5 ? 'jwe_compact' : 'jws_compact';
      expect(sensitivePrefixes.get(production)(value, 0)).toBe(value.length);
      expect(sensitivePrefixes.get(sensitiveGrammar.start)(value, 0)).toBe(
        value.length
      );
      const input = `🙂 compact [${value}] next`;
      expect(
        inspect(input).find(
          (finding) =>
            finding.rule === 'jwt' && finding.start === input.indexOf(value)
        )?.end
      ).toBe(input.indexOf(value) + value.length);
      expect(sanitize(input).text).toBe('🙂 compact [[REDACTED]] next');
    }
  });

  it('checks a Markdown fence containing JSON with an encoded mailbox', async () => {
    let payload = mailbox;
    for (let layer = 0; layer < 4; layer++) {
      payload = Buffer.from(payload).toString('base64');
    }
    const fence = '\x60'.repeat(3);
    const source = [
      '🙂 report',
      `${fence}json`,
      JSON.stringify({ message: `begin [ ${payload} ] end`, ok: true }),
      fence,
      '',
    ].join('\n');
    const expected = source.replace(payload, '[REDACTED]');
    expect(sanitize(source).text).toBe(expected);
    const engine = createSanitizer({ secretlint: false });
    expect((await engine.sanitize(source)).text).toBe(expected);
    expect(sanitize(source, { decode: false }).text).toBe(source);
  });

  it('applies declared personal values inside mixed encoding layers', async () => {
    const name = 'Taylor Quinn';
    const options = {
      knownPersonal: [{ type: 'PERSON', value: name }],
      secretlint: false,
    };
    const base64 = Buffer.from(name).toString('base64');
    const payload = Array.from(
      base64,
      (character) => `%${character.charCodeAt(0).toString(16)}`
    ).join('');
    const source = `🙂 body "${payload}" end`;
    const expected = '🙂 body "[REDACTED]" end';
    expect(sanitize(source, options).text).toBe(expected);
    expect((await createSanitizer(options).sanitize(source)).text).toBe(
      expected
    );
  });

  it('redacts the source envelope when nested decodes reach their work limit', () => {
    let payload = mailbox;
    for (let layer = 0; layer < 12; layer++) {
      payload = Buffer.from(payload).toString('base64');
    }
    const source = `🙂 payload [ ${payload} ] end`;
    expect(
      inspect(source).some(
        (finding) =>
          finding.rule === 'encoded-limit' &&
          source.slice(finding.start, finding.end) === payload
      )
    ).toBe(true);
    expect(sanitize(source).text).toBe('🙂 payload [ [REDACTED] ] end');
  });
});

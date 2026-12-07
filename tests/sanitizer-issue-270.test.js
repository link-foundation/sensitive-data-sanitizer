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

  it('recognizes escaped and internationalized quoted mailboxes and IP domain literals', () => {
    for (const value of [
      mailbox,
      String.raw`"nói \"x\""@vídụ.example`,
      '"a b"@[192.0.2.1]',
      '"a b"@[IPv6:2001:db8::1]',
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

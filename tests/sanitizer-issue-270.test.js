import { Buffer } from 'node:buffer';
import { describe, it, expect } from 'test-anywhere';
import { createSanitizer, inspect, sanitize } from '../src/index.js';

const email = 'alex.fixture@example.net';
const phone = '+1-202-555-0148';
const github = 'ghp_' + 'a0B1c2D3e4F5g6H7';
const mixedText = `🙂 ${email}; ${phone}; ${github}`;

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

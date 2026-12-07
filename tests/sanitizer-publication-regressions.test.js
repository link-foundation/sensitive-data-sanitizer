import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'test-anywhere';
import {
  createRestoreMap,
  createSyncSanitizer,
  parseRestoreMap,
  restore,
  serializeRestoreMap,
} from '../src/index.js';
import * as credentials from '../src/credentials-entry.js';

const documents = createSyncSanitizer({
  profile: 'documents',
  properNames: 'capitalized',
  strict: true,
  transformation: { mode: 'placeholder', map: false, existing: 'keep' },
});

describe('publication regressions', () => {
  it('distinguishes UTF-8 logs from compressed and malformed bytes', () => {
    const input = Buffer.from('текст\n');
    expect(credentials.decodeUtf8Log(input)).toBe('текст\n');
    expect(credentials.decodeUtf8Log(gzipSync(input))).toBe(null);
    expect(credentials.decodeUtf8Log(Buffer.from([0xff]))).toBe(null);
    expect(credentials.decodeUtf8Log(Buffer.from([0]))).toBe(null);
  });

  it('redacts an uninspected encoding in full and reports its span', () => {
    const carrier = Buffer.alloc(200000, 147)
      .toString('base64')
      .match(/.{1,76}/g)
      .join('\n');
    const sanitizer = credentials.createSyncSanitizer({
      preserveEncoding: true,
      transformation: { mode: 'hive-mask' },
    });
    const text = `before\n${carrier}\nafter`;
    const result = sanitizer.sanitize(text);
    expect(result.text).toBe('before\n[REDACTED]\nafter');
    expect(
      result.findings.map(({ start, end, rule, type }) => ({
        start,
        end,
        rule,
        type,
      }))
    ).toEqual([
      {
        start: 7,
        end: 7 + carrier.length,
        rule: 'encoded-limit',
        type: 'ENCODED_LIMIT',
      },
    ]);
    expect(sanitizer.sanitize(result.text).text).toBe(result.text);
  });

  it('publishes a 105 MiB block with one bounded encoded span', () => {
    const encoded = '%20'.repeat(35 * 1024 * 1024);
    const input = `before ${encoded} after`;
    const sanitizer = credentials.createSyncSanitizer({
      maxInputLength: input.length,
      preserveEncoding: true,
      transformation: { mode: 'hive-mask' },
    });
    const result = sanitizer.sanitize(input);
    expect(result.text.length).toBe(23);
    expect(result.text).toBe('before [REDACTED] after');
    expect(
      result.findings.map(({ start, end, rule }) => [start, end, rule])
    ).toEqual([[7, 7 + encoded.length, 'encoded-limit']]);
  });

  it('keeps a SHA-256 checksum while detecting the same hex in credential contexts', () => {
    const digest = createHash('sha256')
      .update('synthetic artifact')
      .digest('hex');
    const checksum = JSON.stringify({ sha256: digest });
    const nested = JSON.stringify(checksum);
    for (const text of [checksum, nested]) {
      expect(credentials.sanitize(text).text).toBe(text);
      expect(
        credentials
          .sanitize(text, { knownSecrets: [digest] })
          .text.includes(digest)
      ).toBe(false);
    }
    const secret = JSON.stringify({ api_key: digest });
    expect(credentials.sanitize(secret).text.includes(digest)).toBe(false);
  });

  it('uses custom labels with canonical types and persisted restoration', () => {
    const map = createRestoreMap({
      format: '[[Example_{Type}_{n}]]',
      typeLabels: { ORGANIZATION: 'Company' },
    });
    const value = 'Copperfoil Studio';
    const result = createSyncSanitizer({
      knownPersonal: [{ type: 'ORGANIZATION', value }],
      transformation: { mode: 'placeholder', map },
    }).sanitize(value);
    expect(result.text).toBe('[[Example_Company_1]]');
    expect(map.entries[0].type).toBe('ORGANIZATION');
    expect(
      restore(result.text, parseRestoreMap(serializeRestoreMap(map)))
    ).toBe(value);
    expect(() =>
      createRestoreMap({ typeLabels: { ORGANIZATION: 'Person' } })
    ).toThrow();
  });

  it('keeps decimals, debug labels and V8 receivers readable', () => {
    for (const text of [
      'cost 64.095201',
      'ratio 0.1234567890',
      'level DEBUG',
      'PLUG',
      'XYZAG',
      '    at Object.<anonymous> (/app/src/x.test.ts:111:37)',
    ]) {
      expect(documents.sanitize(text).text).toBe(text);
    }
    expect(documents.sanitize('id 123456').text).toBe('id PostalCode-1');
    expect(documents.sanitize('ACME AG').text).toBe('Organization-1');
  });

  it('detects resume links, explicit name cues and a single international phone', () => {
    for (const text of [
      'hh.kz/resume/0123456789abcdef0123456789',
      'spb.hh.ru/resume/0123456789abcdef0123456789',
      'https://hh.ru/applicant/resumes/view?resume=0123456789abcdef0123456789',
    ]) {
      expect(documents.sanitize(text).text).toBe('Url-1');
    }
    for (const [label, name] of [
      ['Кандидатка', 'Ульяна'],
      ['Соискательница', 'Ульяна'],
      ['Candidate', 'Uliana'],
      ['Full name', 'Pestryakova'],
    ]) {
      expect(documents.sanitize(`${label}: ${name}`).text).toBe(
        `${label}: Person-1`
      );
    }
    expect(
      documents.sanitize('тел.: +7(912)345-67-89').findings.map((f) => f.rule)
    ).toEqual(['international-phone']);
  });

  it('redacts explicit gender values in text and keeps structured JSON valid', () => {
    for (const [key, value] of [
      ['sex=', '2'],
      ['sex: ', 'F'],
      ['пол: ', '2'],
      ['пол=', 'женский'],
    ]) {
      expect(documents.sanitize(`${key}${value}`).text).toBe(`${key}Gender-1`);
    }
    const structured = createSyncSanitizer({
      profile: 'documents',
      structured: 'json',
    });
    const result = JSON.parse(structured.sanitize('{"sex":2,"пол":"ж"}').text);
    expect(result).toEqual({ sex: '[REDACTED]', пол: '[REDACTED]' });
  });
});

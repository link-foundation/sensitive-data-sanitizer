import { describe, expect, it } from 'test-anywhere';
import { createSanitizer, createSyncSanitizer } from '../src/index.js';
import { createSyncSanitizer as createCredentials } from '../src/credentials-entry.js';

const documents = { profile: 'documents' };
const placeholders = { mode: 'placeholder', map: false };
const phone = '9123456789';

describe('Russian mobiles in documents (#274)', () => {
  it('redacts standalone national numbers while retaining formatted and labelled support', () => {
    const sanitizer = createSyncSanitizer({
      ...documents,
      transformation: placeholders,
    });
    for (const [input, expected] of [
      [`звонить ${phone} вечером`, 'звонить Phone-1 вечером'],
      [`${phone} — звонить вечером`, 'Phone-1 — звонить вечером'],
      [`вечером звонить ${phone}`, 'вечером звонить Phone-1'],
      [`моб. ${phone}`, 'моб. Phone-1'],
      [`звонить +7${phone}`, 'звонить Phone-1'],
      [`Телефоны: 7${phone}`, 'Телефоны: Phone-1'],
      ['звонить 912 345 67 89 вечером', 'звонить Phone-1 вечером'],
    ]) {
      expect(sanitizer.sanitize(input).text).toBe(expected);
    }
  });

  it('keeps longer tokens, isolated numbers, and measurements intact', () => {
    const sanitizer = createSyncSanitizer(documents);
    for (const input of [
      phone,
      `предыдущая строка\n${phone}\nследующая строка`,
      `request took ${phone} ns`,
      `duration: ${phone}`,
      `sha256:${phone}ab`,
      `я${phone}`,
      `${phone}я`,
      `_${phone}`,
      `${phone}_`,
      `${phone}0`,
      `6${phone}`,
      `звонить 912 345 67 89ab вечером`,
    ]) {
      expect(
        sanitizer.inspect(input).filter((f) => f.type === 'PHONE')
      ).toEqual([]);
    }
  });

  it('also redacts the phone in a structured string with the async engine', async () => {
    const sanitizer = createSanitizer({
      ...documents,
      structured: 'json',
      secretlint: false,
      transformation: placeholders,
    });
    const input = JSON.stringify({ note: `звонить ${phone} вечером` });
    expect(JSON.parse((await sanitizer.sanitize(input)).text)).toEqual({
      note: 'звонить Phone-1 вечером',
    });
  });
});

describe('sentence-initial Russian nouns (#275)', () => {
  const options = {
    ...documents,
    strict: true,
    properNames: 'capitalized',
    transformation: placeholders,
  };

  it('keeps common opening nouns, including in ordered and unordered lists', () => {
    const offered = [];
    const sanitizer = createSyncSanitizer({
      ...options,
      exempt(finding) {
        offered.push(finding);
        return false;
      },
    });
    for (const input of [
      '- Руководство командой до 10 человек;',
      'Управление отделом продаж из 7 менеджеров.',
      '- Построение отдела продаж с нуля',
      '- Обучение новых менеджеров',
      'Руководил командой из 7 менеджеров',
      'Выполнили план. Развитие команды продолжается.',
      '  2) Участие в проекте\n  • Создание команды\n  * Настроение хорошее',
      '- Обучение',
    ]) {
      expect(sanitizer.inspect(input)).toEqual([]);
      expect(sanitizer.sanitize(input).text).toBe(input);
    }
    expect(offered).toEqual([]);
  });

  it('still masks a real name in escaped structured prose', () => {
    const sanitizer = createSyncSanitizer({ ...options, structured: 'json' });
    const first = '- Руководство командой';
    const second = '- Обучение новых менеджеров';
    const input = JSON.stringify({ note: `${first} Ивана Петрова\n${second}` });
    expect(JSON.parse(sanitizer.sanitize(input).text)).toEqual({
      note: `${first} Person-1\n${second}`,
    });
  });
});

const hive = {
  credentialsOnly: true,
  preserveEncoding: true,
  transformation: { mode: 'hive-mask' },
};

describe('source in JSON logs (#276)', () => {
  it('preserves long JSON values with escaped quotes and literal percent signs', () => {
    const sanitizer = createCredentials(hive);
    const block = `let msg = "ok"; let pct = "%";\n${`${'x'.repeat(38)}\n`.repeat(205)}`;
    const line = JSON.stringify({
      type: 'item.completed',
      item: {
        type: 'command_execution',
        aggregated_output: block.repeat(6),
        exit_code: 0,
        status: 'completed',
      },
    });
    expect(sanitizer.inspect(line)).toEqual([]);
    expect(sanitizer.sanitize(line).text).toBe(line);
  });

  it('preserves source lookups in plain text and inside JSON strings', () => {
    const sanitizer = createCredentials(hive);
    const code = [
      'let token = token_result',
      '  .map_err(convert)?;',
      'let fee_token = provider',
      '  .unique_token_for_asset(asset);',
      'let token_contract = source_token',
      '  .contract_address;',
      'let token = instructions["call"]["contract"];',
      'const apiToken = await client.fetchToken();',
      'const apiToken: string = client.fetchToken();',
      'let token: Token = provider.lookup();',
      'let token: Option<String> = provider.lookup();',
      'var token = client.token;',
    ].join('\n');
    for (const text of [code, JSON.stringify({ output: code })]) {
      expect(sanitizer.inspect(text)).toEqual([]);
      expect(sanitizer.sanitize(text).text).toBe(text);
    }
  });

  it('still masks literal credentials in source and genuine percent encoding in JSON', () => {
    const secret = ['demo', 'secret123'].join('-');
    const sanitizer = createCredentials({ ...hive, knownSecrets: [secret] });
    const encoded = Array.from(
      secret,
      (char) => `%${char.charCodeAt(0).toString(16)}`
    ).join('');
    const text = JSON.stringify({
      output: `${'ok\n'.repeat(4100)}const token = "${secret}";`,
      encoded,
      status: 'completed',
    });
    const output = sanitizer.sanitize(text).text;
    expect(JSON.parse(output).status).toBe('completed');
    expect(JSON.parse(output).output.includes(secret)).toBe(false);
    expect(JSON.parse(output).encoded.includes(encoded)).toBe(false);
    expect(
      createCredentials(hive).sanitize(`const token = "${secret}";`).text
    ).not.toContain(secret);
    const typed = `const apiToken: string = "${secret}";`;
    const typedOutput = createCredentials(hive).sanitize(typed).text;
    expect(typedOutput).toContain('const apiToken: string = "');
    expect(typedOutput).not.toContain(secret);
  });

  it('keeps escaped quotes next to an oversized genuine percent run', () => {
    const sanitizer = createCredentials(hive);
    const text = JSON.stringify({
      output: `"${'%61'.repeat(2800)}"`,
      status: 'ok',
    });
    expect(JSON.parse(sanitizer.sanitize(text).text)).toEqual({
      output: '"[REDACTED]"',
      status: 'ok',
    });
  });

  it('still finds partially percent-encoded credentials containing backslashes', () => {
    const sanitizer = createCredentials({
      ...hive,
      knownSecrets: ['alpha\\Bravo42'],
    });
    const encoded = '%61lpha\\%42ravo42';
    for (const text of [encoded, JSON.stringify({ output: encoded })]) {
      expect(sanitizer.sanitize(text).text).not.toContain('%42ravo42');
    }
  });
});

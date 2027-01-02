import { detectKubernetes } from './kubernetes.js';
import { GrammarBuilder } from './meta-language.js';
import { compilePrefixes } from './grammar-prefix.js';
import { characters } from './credential-grammar.js';

const { charClass, literal, seq, choice, optional, repeat0, repeat1 } =
  GrammarBuilder;
const digit = charClass('0-9');
const digits = (count) => characters('0-9', count, true);
const letters = (count) => characters('A-Za-z', count, true);
const space = charClass(' \\t');
const gap = repeat0(space);
const separator = seq(gap, optional(charClass(':：=')), gap);
const part = seq(digit, optional(digit));
const japaneseDate = seq(
  digits(4),
  literal('年'),
  part,
  literal('月'),
  part,
  literal('日')
);
const word = charClass('A-Za-z0-9_');
const compiler = new GrammarBuilder('word')
  .terminal('word', word)
  .terminal('resourceName', repeat1(charClass('a-z0-9.-')))
  .terminal('separator', separator)
  .terminal('space', repeat1(space))
  .terminal('quoted', seq(repeat1(space), literal('"')))
  .terminal('config', repeat1(charClass(' \\t\\r\\n;"', true)))
  .terminal(
    'fallback',
    seq(
      gap,
      choice(
        literal('||'),
        literal('??'),
        seq(charClass('\'"'), gap, literal(','))
      ),
      gap,
      charClass('\'"')
    )
  )
  .terminal('shellDefault', literal(':-'))
  .terminal('awsKey', characters('a-zA-Z0-9/+=', 40, true))
  .terminal('yaml', seq(gap, literal(':'), gap))
  .terminal(
    'dollar',
    seq(literal('$'), charClass('a-z'), repeat1(charClass('a-z0-9_')))
  )
  .terminal('signoff', seq(gap, literal(','), gap))
  .terminal('name', seq(charClass('A-Z'), repeat1(charClass('a-z'))))
  .terminal('date', japaneseDate)
  .terminal('PT_NIF', digits(9))
  .terminal(
    'PT_CC',
    seq(
      digits(8),
      gap,
      digit,
      gap,
      characters('A-Za-z0-9', 2, true),
      gap,
      digit
    )
  )
  .terminal('IT_HEALTH_CARD', seq(literal('80380'), digits(15)))
  .terminal(
    'IT_INPS_COMPANY_NUMBER',
    seq(digits(8), choice(digits(2), letters(2)))
  )
  .terminal('IT_INAIL_PAT', digits(8))
  .terminal('IT_IDENTITY_CARD', seq(letters(2), digits(7)));
const rules = compilePrefixes(compiler.build());
const match = (rule, text, start) => rules.get(rule)(text, start);
const boundary = (text, index) => index < 0 || match('word', text, index) < 0;

// Use a folded search only when offsets are stable. Unicode case folding
// can change the number of UTF-16 units ahead of a match.
function* anchors(text, names, folded = text.toLowerCase()) {
  if (folded.length !== text.length) {
    yield* originalAnchors(text, names);
    return;
  }
  for (const name of names) {
    for (
      let at = folded.indexOf(name);
      at >= 0;
      at = folded.indexOf(name, at + 1)
    ) {
      if (boundary(text, at - 1)) {
        yield at + name.length;
      }
    }
  }
}
function* originalAnchors(text, names) {
  for (const name of names) {
    for (const first of new Set([
      name[0].toUpperCase(),
      name[0].toLowerCase(),
    ])) {
      for (
        let at = text.indexOf(first);
        at !== -1;
        at = text.indexOf(first, at + 1)
      ) {
        const end = at + name.length;
        if (
          boundary(text, at - 1) &&
          text.slice(at, end).toLowerCase() === name
        ) {
          yield end;
        }
      }
    }
  }
}

const configFields = [
  [['pgsqlpassword', 'mysqlpassword', 'ldapbindpw'], 'space', 'config'],
  [['secret'], 'quoted', 'config'],
  [['okta_client_id'], 'separator', 'config'],
  [['password', 'passwd'], 'yaml', 'dollar', 'yaml-password'],
  [['aws_secret_access_key'], 'shellDefault', 'awsKey', 'aws'],
  [['aws_secret_access_key'], 'fallback', 'awsKey', 'aws'],
];

export function detectConfig(text, emit) {
  detectKubernetes(text, emit);
  const folded = text.toLowerCase();
  for (const [names, prefix, value, rule = 'context'] of configFields) {
    for (const at of anchors(text, names, folded)) {
      const start = match(prefix, text, at);
      if (start <= at) {
        continue;
      }
      const end = match(value, text, start);
      if (
        end <= start ||
        (prefix === 'quoted' &&
          !text
            .slice(end, end + 16)
            .trimStart()
            .startsWith('";'))
      ) {
        continue;
      }
      if (value === 'dollar' && end < text.length && text[end].trim()) {
        continue;
      }
      if (
        value === 'awsKey' &&
        text[end] !== (prefix === 'shellDefault' ? '}' : text[start - 1])
      ) {
        continue;
      }
      emit({ start, end, category: 'credential', type: 'SECRET', rule });
    }
  }
}

const nationalFields = [
  [['nif', 'número de identificação fiscal', 'contribuinte'], 'PT_NIF'],
  [['cartão de cidadão', 'cc', 'número de documento'], 'PT_CC'],
  [['tessera sanitaria'], 'IT_HEALTH_CARD'],
  [['inps'], 'IT_INPS_COMPANY_NUMBER'],
  [['inail', 'p.a.t', 'territoriale'], 'IT_INAIL_PAT'],
  [['c.i. n.', 'c.i.'], 'IT_IDENTITY_CARD'],
];

export function beforeJapaneseBirth(text, at) {
  const end = match('date', text, at);
  return end > at && text.startsWith('生まれ', end);
}

function birth(text, at, emit) {
  const end = match('date', text, at);
  if (end > at) {
    emit({
      start: at,
      end,
      type: 'DATE_OF_BIRTH',
      category: 'personal',
      rule: 'birth-context',
      confidence: 0.9,
    });
  }
  return end;
}

// Portuguese tax identifiers use mod 11. A citizen card uses a base-36
// alphabet with alternating weights, including the two version characters.
function validIdentifier(type, value) {
  if (type === 'PT_NIF') {
    const sum = [...value.slice(0, 8)].reduce(
      (n, c, i) => n + Number(c) * (9 - i),
      0
    );
    return ((11 - (sum % 11)) % 11) % 10 === Number(value[8]);
  }
  if (type === 'PT_CC') {
    let total = 0;
    let double = true;
    for (const char of value) {
      if (!char.trim()) {
        continue;
      }
      const n = Number.parseInt(char, 36);
      total += double ? 2 * n - Number(n >= 5) * 9 : n;
      double = !double;
    }
    return total % 10 === 0;
  }
  return true;
}

export function detectPersonalGrammar(text, emit) {
  const folded = text.toLowerCase();
  for (const [names, type] of nationalFields) {
    for (const at of anchors(text, names, folded)) {
      const start = match('separator', text, at);
      const end = match(type, text, start);
      if (
        start > at &&
        end > start &&
        boundary(text, end) &&
        validIdentifier(type, text.slice(start, end))
      ) {
        emit({
          start,
          end,
          type,
          rule: 'national-format',
          category: 'personal',
          confidence: 0.9,
        });
      }
    }
  }
  for (const at of anchors(text, ['cheers', 'regards', 'thanks'], folded)) {
    const start = match('signoff', text, at);
    const end = start > at ? match('name', text, start) : -1;
    if (end > start && boundary(text, end)) {
      emit({
        start,
        end,
        type: 'PERSON',
        category: 'personal',
        rule: 'name-gazetteer',
        confidence: 0.7,
      });
    }
  }
  for (const at of anchors(text, ['誕生日は', '生年月日'], text)) {
    birth(text, match('separator', text, at), emit);
  }
  for (
    let at = text.indexOf('年', 4);
    at >= 0;
    at = text.indexOf('年', at + 1)
  ) {
    const start = at - 4;
    if (beforeJapaneseBirth(text, start)) {
      birth(text, start, emit);
    }
  }
}

// A .NET assembly's public key token is an eight-byte identifier. This
// exemption applies only to generic guesses, never to declared or typed secrets.
export function publicKeyMetadata(text, { start, end, rule }) {
  if (
    ![
      'context',
      'gitleaks/generic-api-key',
      'betterleaks/generic-api-key',
    ].includes(rule)
  ) {
    return false;
  }
  const prefix = text.slice(Math.max(0, start - 32), start).trimEnd();
  if (!prefix.endsWith('=')) {
    return false;
  }
  const key = prefix.slice(0, -1).trimEnd().toLowerCase();
  if (
    text[end] === '"' &&
    ['publickey', 'publictoken', 'publickeytoken'].some((label) =>
      key.endsWith(`, ${label}`)
    )
  ) {
    const ref = text.slice(Math.max(0, start - 512), start);
    const open = ref.lastIndexOf('<Reference Include="');
    if (
      open >= 0 &&
      !ref.slice(open + 20).includes('"') &&
      ref.slice(open).includes(', Version=')
    ) {
      return true;
    }
  }
  if (end - start !== 16) {
    return false;
  }
  return (
    ['publickeytoken', 'publickey'].some(
      (label) =>
        key.endsWith(label) && boundary(key, key.length - label.length - 1)
    ) &&
    [...text.slice(start, end)].every((c) =>
      '0123456789abcdefABCDEF'.includes(c)
    ) &&
    (end === text.length || ', \t\r\n'.includes(text[end]))
  );
}

// Ignore only generic guesses on complete Kubernetes resource references.
// Direct Secret map findings, provider tokens and known values remain active.
export function resourceReference(text, { start, end, rule }) {
  if (rule !== 'context' || end - start > 253) {
    return false;
  }
  const before = text.slice(Math.max(0, start - 80), start);
  const field = before.slice(before.lastIndexOf('\n') + 1).trim();
  if (
    !['existingSecret:', 'nginx.ingress.kubernetes.io/auth-secret:'].includes(
      field
    ) ||
    (start > 80 && !before.includes('\n'))
  ) {
    return false;
  }
  return (
    match('resourceName', text, start) === end &&
    !'.-'.includes(text[start]) &&
    !'.-'.includes(text[end - 1]) &&
    !text[end]?.trim()
  );
}

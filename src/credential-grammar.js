import { GrammarBuilder } from './meta-language.js';

const { literal, charClass, seq, choice, repeat0, repeat1, optional } =
  GrammarBuilder;
const alphanumeric = 'A-Za-z0-9';
const upperAlphanumeric = 'A-Z0-9';
const urlSafe = 'A-Za-z0-9_\\-';
const hex = 'A-Fa-f0-9';

export function characters(alphabet, minimum, exact = false) {
  const character = charClass(alphabet);
  const units = Array.from({ length: minimum }, () => character);
  if (!exact) {
    units.push(repeat0(character));
  }
  return seq(...units);
}

function variant(prefixes, body, markers = prefixes) {
  return {
    markers,
    expression: seq(choice(...prefixes.map(literal)), body),
  };
}

function token(prefixes, alphabet, minimum, exact = false) {
  return variant(prefixes, characters(alphabet, minimum, exact));
}

function bounded(alphabet, minimum, maximum) {
  return seq(
    characters(alphabet, minimum, true),
    ...Array.from({ length: maximum - minimum }, () =>
      optional(charClass(alphabet))
    )
  );
}

function credential(rule, variants, boundary = {}) {
  return {
    rule,
    name: `${rule.replaceAll('-', '_')}_token`,
    markers: [...new Set(variants.flatMap(({ markers }) => markers))],
    expression: choice(...variants.map(({ expression }) => expression)),
    ...boundary,
  };
}

const providerBoundary = /[A-Za-z0-9_-]/;
const asciiDigit = /[0-9]/;
const padding = seq(optional(literal('=')), optional(literal('=')));

function telegramStart(text, colon) {
  let start = colon;
  while (start > colon - 12 && asciiDigit.test(text[start - 1] ?? '')) {
    start--;
  }
  return colon - start >= 8 ? start : -1;
}

// Keep the evidence thresholds for truncated credentials. These productions
// describe the credential structure, without validating issuer or activity.
export const providerCredentials = [
  credential('github', [
    variant(
      ['ghs_'],
      seq(
        repeat1(charClass('0-9')),
        literal('_ey'),
        characters(urlSafe, 10),
        literal('.ey'),
        characters(urlSafe, 10),
        literal('.'),
        characters(urlSafe, 20)
      )
    ),
    token(
      ['github_pat_', 'ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_'],
      `${alphanumeric}_`,
      16
    ),
  ]),
  credential('gitlab-runner', [token(['GR1348941'], urlSafe, 16)]),
  credential(
    'firebase',
    [
      variant(
        ['AAAA'],
        seq(characters(urlSafe, 6), literal(':APA91b'), characters(urlSafe, 32))
      ),
    ],
    { leftBoundary: providerBoundary }
  ),
  credential('gitlab', [
    token(
      [
        'glpat',
        'gloas',
        'gldt',
        'glrt',
        'glrtr',
        'glcbt',
        'glptt',
        'glft',
        'glimt',
        'glagent',
        'glwt',
        'glsoat',
        'glffct',
      ].map((prefix) => `${prefix}-`),
      urlSafe,
      16
    ),
  ]),
  // The issuer's optional prefixes occupy the same alphabet as the body, so
  // the existing evidence threshold includes them on partially pasted keys.
  credential('openai', [token(['sk-'], urlSafe, 16)], {
    leftBoundary: /[A-Za-z0-9_]/,
  }),
  credential(
    'anthropic',
    [variant(['sk-ant-'], characters(urlSafe, 16), ['sk-'])],
    { leftBoundary: /[A-Za-z0-9_]/ }
  ),
  credential(
    'yandex',
    [
      variant(['AQVN'], bounded(urlSafe, 35, 38)),
      // Both YC spellings share a prefix. A valid longer body cannot have
      // the boundary that would have ended the shorter spelling.
      token(['YC'], urlSafe, 38, true),
      variant(['YCAJE'], characters(urlSafe, 20, true), ['YC']),
      variant(
        ['t1.'],
        seq(
          repeat1(charClass(urlSafe)),
          padding,
          literal('.'),
          characters(urlSafe, 86, true),
          padding
        )
      ),
    ],
    { leftBoundary: providerBoundary, rightBoundary: /[A-Za-z0-9_=-]/ }
  ),
  credential('aws', [
    token(['AKIA', 'ASIA'], upperAlphanumeric, 16, true),
    token(['A3T'], upperAlphanumeric, 17, true),
  ]),
  credential('google', [
    token(['AIza'], urlSafe, 35, true),
    token(['GOCSPX-'], urlSafe, 16),
    token(['ya29.'], urlSafe, 20),
  ]),
  credential('slack', [
    variant(
      ['xox'],
      seq(charClass('a-z'), literal('-'), characters('A-Za-z0-9\\-', 16))
    ),
    token(['xapp-', 'xwfp-'], 'A-Za-z0-9\\-', 16),
  ]),
  credential('stripe', [
    token(
      ['sk_live_', 'sk_test_', 'rk_live_', 'rk_test_', 'whsec_'],
      alphanumeric,
      16
    ),
  ]),
  credential('sendgrid', [
    variant(
      ['SG.'],
      seq(characters(urlSafe, 10), literal('.'), characters(urlSafe, 20))
    ),
  ]),
  credential('twilio', [token(['SK'], hex, 32, true)]),
  credential('npm', [token(['npm_'], alphanumeric, 20)]),
  credential('pypi', [token(['pypi-'], urlSafe, 30)]),
  credential(
    'telegram',
    [
      {
        markers: [':'],
        expression: seq(
          bounded('0-9', 8, 12),
          literal(':'),
          characters(urlSafe, 30)
        ),
      },
    ],
    { spanStart: telegramStart }
  ),
  credential('discord', [
    variant(
      ['M', 'N'],
      seq(
        characters(urlSafe, 23),
        literal('.'),
        characters(urlSafe, 6, true),
        literal('.'),
        characters(urlSafe, 20)
      ),
      []
    ),
  ]),
  credential('huggingface', [token(['hf_'], alphanumeric, 20)]),
  credential('shopify', [
    token(['shpat_', 'shpss_', 'shpca_', 'shppa_'], hex, 32, true),
  ]),
  credential('databricks', [token(['dapi'], hex, 32, true)]),
  credential('square', [token(['sq0atp-', 'sq0csp-'], urlSafe, 20)]),
  credential(
    'mailchimp',
    [
      {
        markers: ['-us'],
        expression: seq(
          characters(hex, 32, true),
          literal('-us'),
          bounded('0-9', 1, 2)
        ),
      },
    ],
    { spanStart: (_text, marker) => marker - 32, leftBoundary: /[A-Fa-f0-9]/ }
  ),
  credential('digitalocean', [
    token(['dopat_v1_', 'doo_v1_', 'dor_v1_'], hex, 64, true),
  ]),
  credential('vault', [token(['hvs.', 'hvb.', 'hvr.'], urlSafe, 16)]),
  credential('grafana', [token(['glc_', 'glsa_'], urlSafe, 20)]),
  credential(
    'launchdarkly-sdk-key',
    [
      variant(
        ['sdk-'],
        seq(
          characters(hex, 8, true),
          ...[4, 4, 4, 12].map((n) =>
            seq(literal('-'), characters(hex, n, true))
          )
        )
      ),
    ],
    { leftBoundary: providerBoundary, rightBoundary: providerBoundary }
  ),
  credential('linear', [token(['lin_api_'], urlSafe, 20)]),
  credential('notion', [token(['secret_', 'ntn_'], urlSafe, 32)]),
  credential('vercel', [token(['vercel_'], urlSafe, 20)]),
];

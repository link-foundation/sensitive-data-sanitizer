import { GrammarBuilder } from './meta-language.js';
import { compilePrefixes } from './grammar-prefix.js';
import { characters, providerCredentials } from './credential-grammar.js';

const { literal, charClass, ref, seq, choice, repeat0, repeat1, optional } =
  GrammarBuilder;
const alphanumeric = charClass(String.raw`\p{L}\p{N}`);
const addressAtom = charClass("\\p{L}\\p{N}_.!#$%&'*+/?^`{|}~\\-");
const label = seq(
  alphanumeric,
  repeat0(choice(alphanumeric, seq(repeat1(literal('-')), alphanumeric)))
);
const keyword = (value) =>
  seq(
    ...Array.from(value, (char) =>
      char.toUpperCase() === char
        ? literal(char)
        : charClass(char + char.toUpperCase())
    )
  );
const visualSeparator = charClass('().\\-');
const numberDigits = charClass('0-9');
const numberUnits = charClass('0-9().\\-');
const extension = seq(keyword(';ext='), ref('global_number'));
const jwtAlphabet = 'a-zA-Z0-9_\\-';

const grammar = new GrammarBuilder('sensitive_value')
  .nonterminal(
    'sensitive_value',
    choice(
      ref('quoted_mailbox'),
      ref('telephone_uri'),
      ref('provider_credential'),
      ref('dot_mailbox'),
      ref('jwe_compact'),
      ref('jws_compact'),
      ref('jwt_token')
    )
  )
  // RFC 5321 quoted strings and address literals, also accepting SMTPUTF8
  // non-ASCII text. The caller validates IPv4/IPv6 address literals.
  .nonterminal(
    'quoted_mailbox',
    seq(
      literal('"'),
      repeat0(
        choice(
          charClass(String.raw`\x20-\x21\x23-\x5B\x5D-\x7E\u0080-\u{10FFFF}`),
          seq(literal('\\'), charClass(String.raw`\x20-\x7E`))
        )
      ),
      literal('"@'),
      ref('address_domain')
    )
  )
  .nonterminal(
    'dot_mailbox',
    seq(repeat1(addressAtom), literal('@'), ref('address_domain'))
  )
  .terminal('address_atom', addressAtom)
  .nonterminal(
    'address_domain',
    choice(ref('domain_literal'), ref('mail_domain'))
  )
  .nonterminal(
    'domain_literal',
    seq(literal('['), repeat1(charClass('a-fA-F0-9IiPpVv.:')), literal(']'))
  )
  .nonterminal(
    'mail_domain',
    seq(ref('domain_label'), repeat1(seq(literal('.'), ref('domain_label'))))
  )
  .nonterminal('domain_label', label)
  // RFC 3966 subscriber numbers share visual separators. The scanner uses
  // the URI scheme and requires phone-context for local numbers.
  .nonterminal(
    'telephone_uri',
    seq(
      keyword('tel:'),
      choice(
        ref('international_subscriber'),
        seq(ref('local_subscriber'), ref('phone_context'))
      )
    )
  )
  .nonterminal(
    'international_subscriber',
    seq(literal('+'), ref('global_number'), optional(extension))
  )
  .nonterminal(
    'global_number',
    seq(repeat0(visualSeparator), numberDigits, repeat0(numberUnits))
  )
  .nonterminal(
    'local_subscriber',
    seq(repeat1(charClass('0-9a-fA-F#*().\\-')), optional(extension))
  )
  .nonterminal(
    'phone_context',
    seq(
      keyword(';phone-context='),
      choice(
        seq(literal('+'), ref('global_number')),
        ref('mail_domain'),
        ref('domain_label')
      )
    )
  )
  // Preserve the established detection minima for incomplete credentials.
  .nonterminal(
    'jwt_token',
    seq(
      ref('jwt_object'),
      literal('.'),
      ref('jwt_object'),
      literal('.'),
      characters(jwtAlphabet, 8)
    )
  )
  .nonterminal('jwt_object', seq(literal('eyJ'), characters(jwtAlphabet, 8)))
  .terminal('jwt_unit', charClass(jwtAlphabet))
  .terminal('jose_start', charClass('eICD'))
  .nonterminal('jwt_segment', repeat1(charClass(jwtAlphabet)))
  // RFC 7515 and RFC 7516 encode each compact component as base64url.
  // The caller distinguishes the layouts by decoding the protected header.
  .nonterminal(
    'jws_compact',
    seq(ref('jose_header'), ref('compact_field'), ref('compact_field'))
  )
  .nonterminal(
    'jwe_compact',
    seq(
      ref('jose_header'),
      ref('compact_field'),
      ref('compact_field'),
      ref('compact_field'),
      literal('.'),
      ref('jwt_segment')
    )
  )
  .nonterminal('jose_header', characters(jwtAlphabet, 12))
  .nonterminal(
    'compact_field',
    seq(literal('.'), repeat0(charClass(jwtAlphabet)))
  )
  .nonterminal(
    'provider_credential',
    choice(...providerCredentials.map(({ name }) => ref(name)))
  );

for (const { name, expression } of providerCredentials) {
  grammar.nonterminal(name, expression);
}
export const sensitiveGrammar = grammar.build();

export const sensitivePrefixes = compilePrefixes(sensitiveGrammar);

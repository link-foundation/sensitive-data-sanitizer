import { Parser } from 'links-notation';
import { providerCredentials } from './credential-grammar.js';
import narrower from './vendor/meta-ontology.json' with { type: 'json' };

// Keep parser captures, their meaning and our publication policy separate.
// The intermediate "narrower" edges come from meta-ontology's redaction.lino.
const mapping = `
parsed:
  rule
    productions quoted_mailbox dot_mailbox
    concept email_address
    type EMAIL
  rule
    productions international_subscriber local_subscriber
    concept telephone_number
    type PHONE
  rule
    productions jwt_token jws_compact jwe_compact
    concept authentication_credential
    type SECRET
  rule
    productions ${providerCredentials.map(({ name }) => name).join(' ')}
    concept provider_token
    type SECRET
policy:
  contact_channel personal
  authentication_credential credential
`;

const [parsed, policy] = new Parser().parse(mapping);
const categories = new Map(
  policy.values.map((link) => link.values.map((value) => value.id))
);

function categoryOf(concept) {
  // A concept can have multiple parents. Expand each at most once even if
  // the network contains a cycle.
  const reachable = new Set([concept]);
  for (const node of reachable) {
    if (categories.has(node)) {
      return categories.get(node);
    }
    for (const [child, parent] of narrower) {
      if (child === node) {
        reachable.add(parent);
      }
    }
  }
  throw new TypeError(`No publication policy for ${concept}`);
}

const findings = new Map();
const links = [];
for (const rule of parsed.values) {
  const [, productions, concept, type] = rule.values;
  const name = concept.values[1].id;
  const category = categoryOf(name);
  for (const { id } of productions.values.slice(1)) {
    findings.set(id, { category, type: type.values[1].id });
    links.push(`${id}: denotes ${name}`);
  }
}

export const sensitiveOntology = links.join('\n');
export function grammarFinding(production, rule) {
  if (!findings.has(production)) {
    throw new TypeError(`Unknown production ${production}`);
  }
  return { ...findings.get(production), rule };
}

import { Parser } from 'links-notation';
import { providerCredentials } from './credential-grammar.js';

// Local ontology extension. The parent concepts property, identity and
// someone are defined by the meta-ontology v0.19.0 catalog. Local concepts
// retain their own names until upstream publishes equivalent concepts.
export const sensitiveOntology = `
contact_point: property someone
authentication_credential: property identity
mailbox: contact_point identity
telephone_number: contact_point identity
provider_credential: authentication_credential identity
compact_token: authentication_credential identity
mailbox_policy: personal EMAIL
telephone_policy: personal PHONE
credential_policy: credential SECRET
quoted_mailbox: mailbox mailbox_policy
dot_mailbox: mailbox mailbox_policy
international_subscriber: telephone_number telephone_policy
local_subscriber: telephone_number telephone_policy
jwt_token: compact_token credential_policy
jws_compact: compact_token credential_policy
jwe_compact: compact_token credential_policy
${providerCredentials.map(({ name }) => `${name}: provider_credential credential_policy`).join('\n')}
`;

const links = new Parser().parse(sensitiveOntology);
const concepts = new Map(
  links.map(({ id, values }) => [id, values.map((value) => value.id)])
);

export function grammarFinding(production, rule) {
  const [, policy] = concepts.get(production);
  const [category, type] = concepts.get(policy);
  return { category, type, rule };
}

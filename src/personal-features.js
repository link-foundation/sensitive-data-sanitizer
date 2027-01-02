import { detectPersonalGrammar } from './context-grammar.js';
// Registers the personal-data detectors and fake generators. The main entry
// imports this module for its side effect; the `./credentials` entry does not,
// which keeps faker, libphonenumber and these detectors out of its start-up.
import { registerFeatures } from './features.js';
import { detectPersonal } from './personal.js';
import { detectCatalog } from './entities.js';
import { detectIdentity, fakeIdentityValue } from './identity.js';
import { detectNational } from './national.js';
import { detectPersonalContext } from './personal-context.js';
import { detectPersonalEvidence } from './personal-evidence.js';
import { detectDocumentEntities } from './document-entities.js';
import {
  detectProseAndDocuments,
  validateProperNames,
} from './proper-names.js';
import { detectStrict } from './strict.js';
import { realisticFake } from './fake.js';
import { prepareFakeText } from './fake-entities.js';
import { fakeDocumentSpans } from './specimens.js';
import { recognizedPlaceholderSpans } from './placeholders.js';

function numericView(text, options) {
  const spans = recognizedPlaceholderSpans(text, options);
  if (!spans.length) {
    return text;
  }
  // Keep offsets and prevent the sequence digits from becoming numeric
  // evidence. A separate number can still start a match immediately after it.
  const parts = [];
  let end = 0;
  for (const { numberStart, numberEnd } of spans) {
    parts.push(
      text.slice(end, numberStart),
      '#'.repeat(numberEnd - numberStart)
    );
    end = numberEnd;
  }
  return parts.join('') + text.slice(end);
}

function detectPersonalData(text, emit, options) {
  const numeric = numericView(text, options);
  detectPersonal(text, emit);
  detectProseAndDocuments(text, emit, options, (source, found, config) =>
    detectDocumentEntities(source, found, config, numeric)
  );
  detectCatalog(text, emit);
  detectIdentity(text, emit);
  detectNational(text, emit);
  detectPersonalGrammar(numeric, emit);
  detectPersonalContext(numeric, emit);
  detectPersonalEvidence(text, emit);
  detectStrict(text, emit, options, numeric);
}

registerFeatures({
  detectPersonalData,
  validateProperNames,
  realisticFake,
  prepareFakeText,
  fakeDocumentSpans,
  fakeIdentityValue,
});

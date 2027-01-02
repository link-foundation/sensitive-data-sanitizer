import { compileGrammar } from './meta-language.js';
import { failure } from './detection.js';
import { validFindingSpec } from './pattern-detector.js';

// Grammars and semantic predicates are trusted application configuration.
// The source text is always data, including in recursively decoded views.
export function createGrammarDetector(spec) {
  if (
    !spec ||
    !validFindingSpec(spec) ||
    !spec.grammar ||
    (spec.capture !== undefined &&
      (typeof spec.capture !== 'string' || !spec.capture)) ||
    (spec.accept !== undefined && typeof spec.accept !== 'function')
  ) {
    throw failure('ERR_CONFIG');
  }
  const {
    grammar,
    capture,
    accept,
    options,
    type,
    category = 'personal',
    rule = 'custom-grammar',
    confidence = 1,
  } = spec;
  let parser;
  const search = { captures: capture ? [capture] : [] };
  try {
    parser = compileGrammar(grammar, options);
    parser.findAll('', search);
  } catch {
    throw failure('ERR_CONFIG');
  }
  return {
    id: rule,
    detect(text) {
      const findings = [];
      for (const hit of parser.findAll(text, search)) {
        for (const span of capture ? hit.captures[capture] : [hit]) {
          if (
            span.end > span.start &&
            (!accept || accept(span.text, hit.tree) === true)
          ) {
            findings.push({
              start: span.start,
              end: span.end,
              type,
              category,
              rule,
              confidence,
            });
          }
        }
      }
      return findings;
    },
  };
}

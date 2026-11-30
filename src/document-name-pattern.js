import { nameSentencePeriod } from './name-syntax.js';

const quotedOrSentenceEnd = new RegExp(
  `«[^«»\\r\\n]*»|“[^“”\\r\\n]*”|"[^"\\r\\n]*"|(${nameSentencePeriod})`,
  'gu'
);

// Date-anchored experience rules establish the employer using the entire
// entry. Keep its name span within one sentence, skipping quoted names.
export function documentNameEnd(text, start, end) {
  const name = text.slice(start, end + 1);
  for (const match of name.matchAll(quotedOrSentenceEnd)) {
    if (match[1] && start + match.index < end) {
      return start + match.index;
    }
  }
  return end;
}

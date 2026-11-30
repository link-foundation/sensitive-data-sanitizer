// Leave sentence punctuation outside an unquoted name. A dot can still
// follow a one-letter initial or sit inside a word such as Acme.Co.
const letters = '\\p{L}\\p{M}*\\p{L}\\p{M}*';
const periodTail = '\\.*(?:\\s|$)';
export const namePeriod = `(?:(?<!${letters})\\.|\\.(?!${periodTail}))`;
const nameChar = (extra) => `(?:[\\p{L}\\p{M}${extra}-]|${namePeriod})`;
export const documentNameWord = (extra = '') =>
  `\\p{Lu}${nameChar(extra)}{1,47}`;

const quotedOrSentenceEnd = new RegExp(
  `«[^«»\\r\\n]*»|“[^“”\\r\\n]*”|"[^"\\r\\n]*"|((?<=${letters})\\.(?=${periodTail}))`,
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

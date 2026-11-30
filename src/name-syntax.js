// Leave sentence punctuation outside an unquoted name. A dot can still
// follow a one-letter initial or sit inside a word such as Acme.Co.
const letters = '\\p{L}\\p{M}*\\p{L}\\p{M}*';
const periodTail = '\\.*(?:\\s|$)';
export const namePeriod = `(?:(?<!${letters})\\.|\\.(?!${periodTail}))`;
export const nameSentencePeriod = `(?<=${letters})\\.(?=${periodTail})`;
const nameChar = (extra) => `(?:[\\p{L}\\p{M}${extra}-]|${namePeriod})`;
export const documentNameWord = (extra = '') =>
  `\\p{Lu}${nameChar(extra)}{1,47}`;

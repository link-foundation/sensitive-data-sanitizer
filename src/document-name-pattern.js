// Leave sentence punctuation outside an unquoted name. A dot can still
// follow a one-letter initial or sit inside a word such as Acme.Co.
export const namePeriod =
  '(?:(?<!\\p{L}\\p{M}*\\p{L}\\p{M}*)\\.|\\.(?!\\.*(?:\\s|$)))';
const nameChar = (extra) => `(?:[\\p{L}\\p{M}${extra}-]|${namePeriod})`;
export const documentNameWord = (extra = '') =>
  `\\p{Lu}${nameChar(extra)}{1,47}`;

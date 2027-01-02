// A small offline gazetteer plus script-specific name grammar. This is a
// transparent baseline, not a statistical NER model. Applications can union
// their own model with it through the required detector interface.
import firstNames from './first-names.json' with { type: 'json' };
export { firstNames };

export const nameExamples = [
  ['en', 'John Smith'],
  ['es', 'Juan García'],
  ['fr', 'Jean Dupont'],
  ['de', 'Hans Müller'],
  ['pt', 'João Silva'],
  ['ru', 'Иван Петров'],
  ['ja', '山田太郎'],
  ['zh', '张三'],
  ['zh-Hant', '張三'],
  ['ko', '김민수'],
  ['ar', 'محمد علي'],
  ['he', 'דוד כהן'],
  ['hi', 'आरव शर्मा'],
  ['tr', 'Mehmet Yılmaz'],
  ['id', 'Budi Santoso'],
  ['vi', 'Nguyễn Văn An'],
  ['th', 'สมชาย ใจดี'],
];

const givenNames = new Set(
  Object.values(firstNames).flatMap((list) => list.toLowerCase().split(' '))
);
// A familiar label is evidence only when its value also has a name shape.
// Single unfamiliar Latin words are commonly tool names or code identifiers.
export function plausiblePerson(value) {
  if (!/^[\p{L}\p{M}][\p{L}\p{M}’' -]{1,127}$/u.test(value)) {
    return false;
  }
  const words = value.split(/[ \t]+/);
  if (words.some((word) => givenNames.has(word.toLowerCase()))) {
    return true;
  }
  if (words.length >= 2 && words.length <= 4) {
    return words.every((word) => /^\p{Lu}[\p{L}\p{M}’'-]+$/u.test(word));
  }
  return /^[\p{L}\p{M}]{2,32}$/u.test(value) && !/[\p{Lu}\p{Ll}]/u.test(value);
}

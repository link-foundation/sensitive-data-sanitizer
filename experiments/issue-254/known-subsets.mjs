import { resolve } from 'node:path';
import { pathToFileURL, URL } from 'node:url';
import { performance } from 'node:perf_hooks';

const moduleUrl = process.argv[2]
  ? pathToFileURL(resolve(process.argv[2]))
  : new URL('../../src/index.js', import.meta.url);
const { compileKnown, inspect } = await import(moduleUrl);
const roots =
  'Кукш Лапт Звяг Пряж Смел Гладыш Ольхов Вершин Тютюнн Сундук Фомич Шмел Гусел Сурд Кожемяк Репейн Чернослив Брусничн Ковыл Можжевел'.split(
    ' '
  );
const endings = ['ин', 'ов', 'ев', 'ский', 'ников'];
const given = ['Евлампий', 'Григорий', 'Варлаам', 'Милослава'];
const people = roots.flatMap((root) =>
  endings.flatMap((ending) =>
    given.map((name) => ({ type: 'PERSON', value: `${root}${ending} ${name}` }))
  )
);
const subsets = Array.from({ length: 200 }, (_, index) =>
  [0, 1, 2].map((member) => people[(index * 7 + member * 131) % people.length])
);
const texts = subsets.map((subset, index) =>
  `Строка ${index}: отчёт по кандидату ${subset[0].value}, без замечаний.\n`.repeat(
    4
  )
);
const flags = { identifiers: true, transliterate: true };
const timings = {};
function measure(label, run) {
  const start = performance.now();
  const value = run();
  timings[label] = +(performance.now() - start).toFixed(1);
  return value;
}
function scan(lists) {
  return texts.reduce(
    (sum, text, index) =>
      sum +
      inspect(text, { knownOnly: true, knownPersonal: lists[index] }).length,
    0
  );
}

const directory = measure('directoryCompile', () =>
  compileKnown(people, flags)
);
const whole = texts.map(() => directory);
const candidates = measure('subsetCompile', () =>
  subsets.map((subset) => compileKnown(subset, flags))
);
const found = measure('firstSubsetScan', () => scan(candidates));
const repeated = measure('repeatSubsetScan', () => scan(candidates));
const rebuilt = measure('freshSubsetCompile', () =>
  subsets.map((subset) =>
    compileKnown(
      subset.map((entry) => ({ ...entry })),
      flags
    )
  )
);
const fresh = measure('freshSubsetScan', () => scan(rebuilt));
const directoryFound = measure('firstDirectoryScan', () => scan(whole));
const directoryAgain = measure('repeatDirectoryScan', () => scan(whole));

if (
  [found, repeated, fresh, directoryFound, directoryAgain].some(
    (n) => n !== 800
  )
) {
  throw new Error('Expected four findings per text in each run');
}
console.log(
  JSON.stringify(
    { people: people.length, texts: texts.length, found, ms: timings },
    null,
    2
  )
);

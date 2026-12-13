import { isNameForm } from './russian-names.js';
import { compiledVocabulary, defaultVocabulary } from './vocabulary.js';
import { flatRegExp } from './unicode-runs.js';
const letterWord = flatRegExp(/^\p{L}+$/u);

// Words that are capitalized by position or politeness in prose but identify
// nobody. `properNames: 'capitalized'` leaves them readable. Any word that is
// also a given name form (`Вера`, `Любовь`, `Will`) is removed from the lists,
// so a list entry can never keep a name.
const fold = (word) => word.toLowerCase().replaceAll('ё', 'е');
const words = (list) =>
  new Set(
    list
      .split(/\s+/u)
      .filter(Boolean)
      .map(fold)
      .filter((word) => !isNameForm(word))
  );

// Pronouns are capitalized anywhere in polite Russian (`благодарим Вас`).
const pronouns = words(`
  я меня мне мной мы нас нам нами ты тебя тебе тобой вы вас вам вами
  ваш ваша ваше вашего вашей вашему вашим ваши ваших
  наш наша наше нашего нашей нашему нашим наши наших
  мой моя мое моего моей моему моим мои моих
  твой твоя твое твои он она оно они его ее ему ей им ими их них нее него
  i me my mine we us our you your he him his she her they them their
`);
// Role and label words stay beside the name they introduce
// (`Кандидат Петров Иван Сергеевич` -> `Кандидат Person-1`).
const cues = words(`
  кандидат кандидатка кандидата кандидату соискатель соискательница соискателя
  сотрудник сотрудница сотрудника клиент клиентка клиента пациент пациентка
  пациента абонент абонента заявитель заявительница заявителя студент
  студентка гражданин гражданка господин госпожа коллега коллеги менеджер
  директор руководитель инженер аналитик разработчик специалист водитель врач
  candidate employee client customer patient applicant student citizen
  colleague manager director engineer developer analyst
`);
// Greetings and function words are left alone only at the start of a
// sentence, where capitalization says nothing about a name.
const sentenceWords = words(`
  здравствуйте здравствуй привет приветствую добрый доброе доброго добрая
  уважаемый уважаемая уважаемые дорогой дорогая дорогие спасибо благодарю
  благодарим пожалуйста извините простите скажите подскажите прошу просьба
  это этот эта эти тот та те то там тут здесь где когда как что кто чем
  почему зачем если но и а или да нет не ни в во на по с со к ко у о об от до
  из за для при без про после перед также тоже еще уже вот так все весь вся
  каждый сейчас сегодня вчера завтра потом затем далее итак кроме однако
  поэтому хотя возможно конечно хорошо ладно ок буду будет был была были было
  есть могу можно нужно надо готов готова готовы имею хочу работаю живу
  учусь зовут звать занимаюсь звоню пишу
  нёс перенёс принёс вёз привёз мог смог помог умер рос вырос лёг шёл пришёл
  ушёл перешёл нашёл
  hello hi hey dear thanks thank please regards sincerely best the this that
  these those a an it is are was were in on at for from to with and but or if
  when where what who why how yes no not also
`);
// Cardinal numerals also start compound quantities, as in «Двадцать три
// года». Keep the first word even when the sentence ends at the quantity.
const numerals = words(`
  ноль нуль один одна одно одни два две три четыре пять шесть семь восемь девять десять
  одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать
  восемнадцать девятнадцать двадцать тридцать сорок пятьдесят шестьдесят семьдесят
  восемьдесят девяносто сто двести триста четыреста пятьсот шестьсот семьсот
  восемьсот девятьсот тысяча миллион миллиард триллион
  одного одной двух трех четырех пяти шести семи восьми девяти десяти
  полтора полторы несколько
`);
// A finite list covers common instructions without treating all words with
// an imperative-looking ending as verbs.
const imperatives = words(`
  задай задайте спроси спросите ответь ответьте скажи говори говорите
  напиши напишите прочитай прочитайте открой откройте закрой закройте
  посмотри посмотрите проверь проверьте выбери выберите нажми нажмите
  введи введите добавь добавьте удали удалите отправь отправьте
  покажи покажите позвони позвоните сделай сделайте подожди подождите
  начни начните продолжи продолжите сохрани сохраните скопируй скопируйте
  используй используйте попробуй попробуйте дай дайте давай давайте
`);
// Past tense (`Работал`, `Звонила`, `Переехали`), first person present
// (`Работаю`, `Занимаюсь`) and third person present. A bare masculine `-л` form is also a surname shape
// (`Шагал`), so it is kept only before a lowercase word.
const pastTense = /^[а-яе]{2,}[аеиоуыя]л(?:а|о|и|ся|ась|ось|ись)$/u;
const masculinePast = /^[а-яе]{3,}[аеиуыя]л$/u;
const firstPerson = /^[а-яе]{3,}[аеуя]ю(?:сь)?$/u;
// Third person present (`Рекомендует`, `Работает`, `Говорит`, `Учатся`).
const thirdPerson =
  /^[а-яе]{2,}(?:[аеиоуюя]ет|[аеиоуюя]ют|ит|ят|[аеиуя]ется|[аеиуя]ются|ится|атся|ятся)$/u;
// Common résumé headings such as «Управление», «Руководство» and «Участие».
// Restrict this to title case so acronyms and mixed-case names stay eligible.
const deverbalNoun = /^[А-ЯЁ][а-яё]{2,}(?:ние|ство|тие)$/u;

function sentenceStart(text, start) {
  let i = start - 1;
  while (i >= 0 && /[ \t"'«„“(—–*+•-]/u.test(text[i])) {
    i--;
  }
  return (
    i < 0 ||
    /[.!?…\r\n:;]/u.test(text[i]) ||
    (text[i] === ')' &&
      /(?:^|[\r\n])[ \t]{0,32}\d{1,9}\)$/u.test(
        text.slice(Math.max(0, i - 42), i + 1)
      ))
  );
}
function nextWordLowercase(text, end) {
  return /^[ \t]+\p{Ll}/u.test(text.slice(end, end + 4));
}
const defaultCues = new Set(
  [...defaultVocabulary.roles, ...defaultVocabulary.personalLabels].map(fold)
);

// True when a word of the cue lists, including the configured `roles` and
// `personalLabels` vocabulary, is not part of a name.
export function isProseCue(word, options) {
  const lower = fold(word);
  return (
    (cues.has(lower) ||
      defaultCues.has(lower) ||
      compiledVocabulary(options?.vocabulary)?.cues.has(lower)) &&
    !isNameForm(word)
  );
}
// True for a pronoun or cue word, which identify nobody wherever they stand.
export function isCommonProseWord(word, options) {
  return pronouns.has(fold(word)) || isProseCue(word, options);
}
// Decides whether a capitalized prose token is an ordinary word of the
// sentence and not a name.
export function keepsProseWord(text, value, start, end, options) {
  if (!letterWord.test(value) || isNameForm(value)) {
    return false;
  }
  if (isCommonProseWord(value, options)) {
    return true;
  }
  if (!sentenceStart(text, start)) {
    return false;
  }
  const lower = fold(value);
  return (
    sentenceWords.has(lower) ||
    numerals.has(lower) ||
    imperatives.has(lower) ||
    deverbalNoun.test(value) ||
    pastTense.test(lower) ||
    firstPerson.test(lower) ||
    thirdPerson.test(lower) ||
    (masculinePast.test(lower) && nextWordLowercase(text, end))
  );
}

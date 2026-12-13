import { collectMatches } from './detection.js';
import {
  detectDatedEmployers,
  isDocumentTechnology,
} from './document-experience.js';
import { isDocumentShareLink } from './proper-names.js';
import { flatRegExp } from './unicode-runs.js';
import { documentNameWord } from './name-syntax.js';
import { numericMeasurement, numericNoise } from './confidence.js';
// A value-shaped e-mail; the loops stay flat on long values (#172).
const emailValue = flatRegExp(/^[^\s@]+@[^\s@]+\.[\p{L}]{2,63}$/u);

const boundary = '[\\p{L}\\p{N}_]';
const proper = '[\\p{Lu}][\\p{L}\\p{M}\\p{N}.-]{0,46}[\\p{L}\\p{M}\\p{N}]';
const name = `${proper}(?:[ \\t]+${proper}){0,5}`;
const employerName = `(?:«[^«»\\r\\n]{1,160}»|“[^“”\\r\\n]{1,160}”|"[^"\\r\\n]{1,160}"|${name})`;
const orgList = `(?:«[^«»\\r\\n]{1,160}»|${name})(?:[ \\t]*(?:,|и|and)[ \\t]+${name}){0,5}`;
const cues = new RegExp(
  `(?<!${boundary})(?:компании|опыт[ \\t]+в|проекты[ \\t]+для|[Рр]оль[ \\t]+в)[ \\t]+(${orgList})(?!${boundary})`,
  'gu'
);
const duration = new RegExp(
  `(?<!${boundary})(${name})(?=[ \\t]*\\(\\d{1,2}[ \\t]+(?:год|года|лет|years?)\\))`,
  'gu'
);
const documentShareLink = flatRegExp(
  /(?<![\p{L}\p{M}\p{N}_./@-])(?:(?:https?:\/\/)?(?:[a-z0-9-]{1,63}\.){0,3}hh\.(?:ru|kz|uz|by)\/(?:resume\/[A-Za-z0-9_-]{1,128}\/?|applicant\/resumes\/view(?=\?resume=[A-Za-z0-9_-]))|https?:\/\/[^\s/"'<>]+\/(?:[^\s/?#"'<>]{1,64}\/){0,5}[A-Za-z0-9_-]{24,128}(?:\/[^\s?&#"'<>\\]{0,64})?)(?![\p{L}\p{N}_-])(?:[?#][^\s"'<>\\)\]}]*[^\s"'<>\\)\]}.,;!])?/giu
);

// Keep context on the same line and within the current quoted log field.
function hasMobileProse(text, start, end) {
  const boundary = /\\+[nr]|[\r\n"]/u;
  const before = text
    .slice(Math.max(0, start - 128), start)
    .split(boundary)
    .at(-1);
  const after = text.slice(end, end + 128).split(boundary)[0];
  return /\p{L}/u.test(before) || /\p{L}/u.test(after);
}

export function detectDocumentExtras(text, emit, range, debug, options) {
  collectMatches(
    text,
    /(?<![\p{L}\p{M}\p{N}_+])9\d{9}(?![\p{L}\p{M}\p{N}_])/gu,
    emit,
    {
      type: 'PHONE',
      rule: 'document-mobile-bare',
      category: 'personal',
      confidence: 0.85,
    },
    0,
    (value, { index }) =>
      !numericMeasurement(text, index, index + value.length) &&
      !numericNoise(text, index) &&
      hasMobileProse(text, index, index + value.length)
  );
  for (const [type, rule, pattern, group] of [
    ['PHONE', 'document-mobile-bare', /^[ \t]*([78]9\d{9})[ \t]*\r?$/gm, 1],
    [
      'PHONE',
      'document-mobile-comma',
      /,[ \t]*([78]9\d{9})(?![\p{L}\p{N}_])/gu,
      1,
    ],
    [
      'ORGANIZATION',
      'organization-group-cue',
      new RegExp(
        `(?<!${boundary})(?:ГК|[Гг]руппа компаний)[ \\t]+${employerName}`,
        'gu'
      ),
      0,
    ],
    [
      'EDUCATION',
      'education-bracket',
      /(?<=\()(МГУ|СПбГУ|МГТУ|РГГУ|ВШЭ)(?=[,)])/gu,
      1,
    ],
    [
      'EDUCATION',
      'education-named-acronym',
      /(?<![\p{L}\p{N}_])(?:МГУ|СПбГУ|МГТУ|РГГУ|ВШЭ)[ \t]+им\.[ \t]+[А-ЯЁ][а-яё-]{2,40}/gu,
      0,
    ],
    [
      'EDUCATION',
      'education-training',
      new RegExp(
        `(?<!${boundary})(?:Обучение|Training)[ \\t]*:[ \\t]*(${documentNameWord()})`,
        'gu'
      ),
      1,
    ],
    [
      'PHONE',
      'document-mobile-context',
      /(?<![\p{L}\p{M}\p{N}_])(?:пишите|звоните|контакт)(?:[ \t]*[:,][ \t]*|[ \t]+)([78]?9\d{9})(?![\p{L}\p{M}\p{N}_])/giu,
      1,
    ],
    [
      'ORGANIZATION',
      'organization-experience-prose',
      new RegExp(`опыт[ \\t]*\\((${name})\\)`, 'gu'),
      1,
    ],
    ['ORGANIZATION', 'organization-duration', duration, 1],
    [
      'PERSON',
      'document-role',
      /(?<![\p{L}\p{N}_])(?:Соискатель|Сотрудник)[ \t]*:[ \t]*([\p{Lu}][\p{L}-]{1,47}(?:[ \t]+[\p{Lu}][\p{L}-]{1,47}){0,4})/gu,
      1,
    ],
    [
      'URL',
      'document-personal-path',
      flatRegExp(
        /(?<![\p{L}\p{N}_])(?:https?:\/\/[^\s/"<>]+)?\/(?:u|in|users?|profiles?|people|members?|home)\/[^\s?&#"<>\\]{1,128}/giu
      ),
      0,
    ],
    ['URL', 'document-share-link', documentShareLink, 0],
  ]) {
    collectMatches(
      text,
      pattern,
      emit,
      { type, rule, category: 'personal', confidence: 0.85 },
      group,
      (value) => type !== 'ORGANIZATION' || !isDocumentTechnology(value)
    );
  }
  for (const match of text.matchAll(cues)) {
    const offset = match.index + match[0].lastIndexOf(match[1]);
    for (const company of match[1].matchAll(
      new RegExp(`«[^«»\\r\\n]{1,160}»|${name}`, 'gu')
    )) {
      if (isDocumentTechnology(company[0])) {
        continue;
      }
      emit({
        start: offset + company.index,
        end: offset + company.index + company[0].length,
        type: 'ORGANIZATION',
        category: 'personal',
        rule: 'organization-cue',
        confidence: 0.85,
      });
    }
  }
  detectQueryContacts(text, emit);
  collectMatches(
    text,
    flatRegExp(/https?:\/\/[^\s"<>\\]+/gu),
    emit,
    {
      type: 'URL',
      category: 'personal',
      rule: 'document-share-path',
      confidence: 0.85,
    },
    0,
    isDocumentShareLink
  );
  detectEmployerContinuation(text, emit);
  detectDatedEmployers(text, emit, range, debug, options);
}

function detectEmployerContinuation(text, emit) {
  const continuation = new RegExp(
    `,[ \\t]*(?:потом|затем)[ \\t]+в[ \\t]+(${employerName})`,
    'uy'
  );
  for (const match of text.matchAll(
    new RegExp(
      `(?<!${boundary})[Рр]аботал[аи]?[ \\t]+в[ \\t]+(${employerName})`,
      'gu'
    )
  )) {
    continuation.lastIndex = match.index + match[0].length;
    let next = continuation.exec(text);
    if (next) {
      emitEmployer(match);
    }
    while (next) {
      emitEmployer(next);
      next = continuation.exec(text);
    }
  }
  function emitEmployer(match) {
    const end = match.index + match[0].length;
    if (!isDocumentTechnology(match[1])) {
      emit({
        start: end - match[1].length,
        end,
        type: 'ORGANIZATION',
        category: 'personal',
        rule: 'organization-continuation',
        confidence: 0.85,
      });
    }
  }
}

function detectQueryContacts(text, emit) {
  // Retain query context while decoding; standalone contacts may be public specimens.
  for (const match of text.matchAll(
    /[?&](email|phone)=([^\s&#"<>\\]{1,512})/giu
  )) {
    let value;
    try {
      value = decodeURIComponent(match[2]);
    } catch {
      continue;
    }
    const email = match[1].toLowerCase() === 'email';
    if (!(email ? emailValue : /^\+?[\d () .-]{7,40}$/).test(value)) {
      continue;
    }
    if (value === '[REDACTED]') {
      continue;
    }
    const start = match.index + match[0].length - match[2].length;
    emit({
      start,
      end: start + match[2].length,
      type: email ? 'EMAIL' : 'PHONE',
      category: 'personal',
      rule: 'label',
      confidence: 0.95,
    });
  }
}

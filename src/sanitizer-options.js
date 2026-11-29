import { URL } from 'node:url';
import { validateAllowList } from './allow-list.js';
import { entryFlags, isCompiledKnown } from './compiled-known.js';
import { failure } from './detection.js';
import { validateExempt } from './exempt.js';
import { feature } from './features.js';
import { validatePolicyControls } from './policy.js';
import { rejectRestoreMap } from './restore-map.js';
import { validateDetectors } from './sync-detectors.js';
import { validateTransforms } from './transforms.js';
import { compiledVocabulary } from './vocabulary.js';

export const publicTypes = new Set([
  'PERSON',
  'ORGANIZATION',
  'EDUCATION',
  'LOCATION',
  'EMAIL',
]);
const optionNames = new Set([
  'credentialsOnly',
  'knownOnly',
  'knownSecrets',
  'knownPersonal',
  'confirmedPersonal',
  'publicEntities',
  'findings',
  'paranoid',
  'decode',
  'maxInputLength',
  'maxFindings',
  'debug',
  'detectors',
  'secretlint',
  'publicKnowledge',
  'transformation',
  'transformations',
  'preserveEncoding',
  'verifyPublic',
  'identityMask',
  'fakeIdentity',
  'fakeValues',
  'structured',
  'structuralFields',
  'sensitiveFields',
  'minConfidence',
  'threshold',
  'profile',
  'documentEntities',
  'properNames',
  'scripts',
  'rules',
  'types',
  'fields',
  'allowCredentialDisable',
  'vocabulary',
  'strict',
  'exactFields',
  'allowedFields',
  'minConfidenceByType',
  'allowList',
  'inlineAllow',
  'exempt',
]);

export function applyProfile(options = {}) {
  if (options?.profile === 'documents') {
    return { ...options, documentEntities: options.documentEntities ?? true };
  }
  return options?.profile === 'publication'
    ? {
        ...options,
        minConfidence: options.minConfidence ?? options.threshold ?? 0.3,
        identityMask: options.identityMask ?? true,
        fakeIdentity: options.fakeIdentity ?? false,
      }
    : options;
}

function validateCollections(options) {
  for (const key of [
    'knownSecrets',
    'knownPersonal',
    'confirmedPersonal',
    'publicEntities',
    'findings',
    'detectors',
    'fakeValues',
    'structuralFields',
    'sensitiveFields',
    'allowedFields',
  ]) {
    if (options[key] !== undefined && !Array.isArray(options[key])) {
      throw failure('ERR_CONFIG');
    }
  }
  for (const key of [
    'knownSecrets',
    'fakeValues',
    'structuralFields',
    'sensitiveFields',
    'allowedFields',
  ]) {
    if (
      (options[key] ?? []).some((value) => typeof value !== 'string' || !value)
    ) {
      throw failure('ERR_CONFIG');
    }
  }
  for (const entry of [
    ...(isCompiledKnown(options.knownPersonal)
      ? []
      : (options.knownPersonal ?? [])),
    ...(options.confirmedPersonal ?? []),
  ]) {
    if (!validPersonalEntry(entry)) {
      throw failure('ERR_CONFIG');
    }
  }
}

// A `{type, value}` entry whose optional matching flags are booleans.
const validPersonalEntry = (entry) =>
  Boolean(entry) &&
  typeof entry.value === 'string' &&
  Boolean(entry.value) &&
  validType(entry.type) &&
  entryFlags.every(
    (flag) => entry[flag] === undefined || typeof entry[flag] === 'boolean'
  );

export function validatePublic(entry) {
  if (
    !entry ||
    !publicTypes.has(entry.type) ||
    typeof entry.value !== 'string' ||
    !entry.value ||
    typeof entry.source !== 'string' ||
    typeof entry.reviewedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(entry.reviewedAt)
  ) {
    throw failure('ERR_CONFIG');
  }
  const reviewedAt = new Date(entry.reviewedAt);
  if (
    Number.isNaN(reviewedAt.getTime()) ||
    reviewedAt.toISOString().slice(0, 10) !== entry.reviewedAt
  ) {
    throw failure('ERR_CONFIG');
  }
  let url;
  try {
    url = new URL(entry.source);
  } catch {
    throw failure('ERR_CONFIG');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw failure('ERR_CONFIG');
  }
}

export function validateOptions(options = {}) {
  if (
    !options ||
    typeof options !== 'object' ||
    Array.isArray(options) ||
    Object.keys(options).some((k) => !optionNames.has(k))
  ) {
    throw failure('ERR_CONFIG');
  }
  for (const key of [
    'paranoid',
    'credentialsOnly',
    'knownOnly',
    'decode',
    'secretlint',
    'publicKnowledge',
    'identityMask',
    'documentEntities',
  ]) {
    if (options[key] !== undefined && typeof options[key] !== 'boolean') {
      throw failure('ERR_CONFIG');
    }
  }
  validateConfidence(options);
  if (options.properNames !== undefined || options.scripts !== undefined) {
    feature('validateProperNames')(options);
  }
  validatePolicy(options);
  if (
    options.verifyPublic !== undefined &&
    typeof options.verifyPublic !== 'function'
  ) {
    throw failure('ERR_CONFIG');
  }
  validateExempt(options.exempt);
  validateCollections(options);
  validateAllowList(options);
  validateDetectors(options.detectors);
  validatePolicyControls(options);
  compiledVocabulary(options.vocabulary);
  validateTransforms(options);
  validateLimits(options);
  for (const entry of options.publicEntities ?? []) {
    validatePublic(entry);
  }
  return options;
}

function validateConfidence(options) {
  for (const key of ['minConfidence', 'threshold']) {
    if (
      options[key] !== undefined &&
      (typeof options[key] !== 'number' ||
        !Number.isFinite(options[key]) ||
        options[key] < 0 ||
        options[key] > 1)
    ) {
      throw failure('ERR_CONFIG');
    }
  }
  if (
    options.minConfidence !== undefined &&
    options.threshold !== undefined &&
    options.minConfidence !== options.threshold
  ) {
    throw failure('ERR_CONFIG');
  }
  const byType = options.minConfidenceByType;
  if (
    byType !== undefined &&
    (!byType ||
      typeof byType !== 'object' ||
      Array.isArray(byType) ||
      !Object.entries(byType).every(
        ([type, value]) =>
          validType(type) &&
          typeof value === 'number' &&
          value >= 0 &&
          value <= 1
      ))
  ) {
    throw failure('ERR_CONFIG');
  }
}

function validatePolicy(options) {
  for (const [key, values] of [
    ['fakeIdentity', [false, 'specimen-and-synthetic']],
    ['structured', ['json', 'jsonl']],
    ['profile', ['publication', 'documents']],
  ]) {
    if (options[key] !== undefined && !values.includes(options[key])) {
      throw failure('ERR_CONFIG');
    }
  }
}

export function validType(value) {
  return typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(value);
}

export function validateInput(text, options) {
  if (typeof text !== 'string') {
    throw failure('ERR_INPUT');
  }
  rejectRestoreMap(text);
  if (text.length > (options.maxInputLength ?? 32 * 1024 * 1024)) {
    throw failure('ERR_LIMIT');
  }
}

function validateLimits(options) {
  for (const key of ['maxInputLength', 'maxFindings']) {
    if (
      options[key] !== undefined &&
      (!Number.isSafeInteger(options[key]) || options[key] <= 0)
    ) {
      throw failure('ERR_CONFIG');
    }
  }
  if (options.debug !== undefined && typeof options.debug !== 'function') {
    throw failure('ERR_CONFIG');
  }
}

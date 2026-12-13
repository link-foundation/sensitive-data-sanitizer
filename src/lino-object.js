import { decode, encode } from 'lino-objects-codec';
import { failure } from './detection.js';

export function encodeLinoObject(object) {
  return `${encode({ obj: object, undefinedValues: 'json' })}\n`;
}

// Limit nesting before using the object codec's recursive reader. Restrict
// external files to plain trees so compact object graphs cannot enter policy.
export function decodeLinoObject(text, maxBytes) {
  if (Buffer.byteLength(text) > maxBytes) {
    throw failure('ERR_CONFIG');
  }
  let object;
  try {
    object = decode({
      notation: text,
      readableOnly: true,
      rejectDuplicateKeys: true,
      maxDepth: 32,
    });
  } catch {
    throw failure('ERR_CONFIG');
  }
  if (!object || typeof object !== 'object' || Array.isArray(object)) {
    throw failure('ERR_CONFIG');
  }
  checkPlainTree(object);
  return object;
}

function checkPlainTree(value) {
  if (!value || typeof value !== 'object') {
    if (
      value === undefined ||
      (typeof value === 'number' && !Number.isFinite(value))
    ) {
      throw failure('ERR_CONFIG');
    }
    return;
  }
  if (
    Object.getPrototypeOf(value) !==
    (Array.isArray(value) ? Array.prototype : Object.prototype)
  ) {
    throw failure('ERR_CONFIG');
  }
  for (const child of Object.values(value)) {
    checkPlainTree(child);
  }
}

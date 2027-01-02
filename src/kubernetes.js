import { createRequire } from 'node:module';

const load = createRequire(import.meta.url);

// Read source ranges directly. Never materialize YAML aliases or let a
// following ConfigMap inherit the previous document's secret policy.
export function detectKubernetes(text, emit) {
  if (
    !text.includes('kind') ||
    !text.includes('Secret') ||
    !(text.includes('data') || text.includes('stringData'))
  ) {
    return;
  }
  const { parseAllDocuments, isMap } = load('yaml');
  for (const doc of parseAllDocuments(text, {
    schema: 'failsafe',
    logLevel: 'silent',
  })) {
    if (!isMap(doc.contents) || doc.get('kind') !== 'Secret') {
      continue;
    }
    for (const { key, value } of doc.contents.items) {
      if (!['data', 'stringData'].includes(key?.value) || !isMap(value)) {
        continue;
      }
      for (const item of value.items) {
        if (item.value?.range) {
          emitScalar(text, item.value.range, emit);
        }
      }
    }
  }
}

export function secretEntry(start, end) {
  return {
    start,
    end,
    type: 'SECRET',
    category: 'credential',
    rule: 'kubernetes-secret',
    confidence: 1,
  };
}

function emitScalar(text, [start, end], emit) {
  while (end > start && ['\r', '\n'].includes(text[end - 1])) {
    end--;
  }
  if (['"', "'"].includes(text[start]) && text[end - 1] === text[start]) {
    start++;
    end--;
  }
  if (end > start && text.slice(start, end) !== '[REDACTED]') {
    emit(secretEntry(start, end));
  }
}

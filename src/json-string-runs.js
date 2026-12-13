// Keep the opening quote until its actual close, even after the string exceeds
// the decoding budget. Escaped quotes belong to the content at every length.
function* jsonStringSpans(text) {
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\r' || char === '\n') {
      start = -1;
    } else if (char === '\\' && text[i + 1] !== '\r' && text[i + 1] !== '\n') {
      i++;
    } else if (char === '"') {
      if (start < 0) {
        start = i;
      } else {
        yield { start, end: i + 1 };
        start = -1;
      }
    }
  }
}

export function* jsonStringRuns(text, maxLength) {
  for (const { start, end } of jsonStringSpans(text)) {
    if (end - start > 2 && end - start <= maxLength) {
      yield { index: start, 0: text.slice(start, end) };
    }
  }
}

// Complete JSON literals for callers whose input already has an outer bound.
export function* jsonStringLiterals(text) {
  for (const { start, end } of jsonStringSpans(text)) {
    yield text.slice(start, end);
  }
}

// Use only with patterns that cannot cross CR or LF and require the marker.
// Keep one scan for typical short inputs.
export function* candidateLines(text, marker) {
  if (text.length < 32 * 1024) {
    yield { text, start: 0 };
    return;
  }
  for (const line of text.matchAll(/[^\r\n]+/g)) {
    if (marker.test(line[0])) {
      yield { text: line[0], start: line.index };
    }
  }
}

export function* matchCandidateLines(text, pattern, marker) {
  for (const line of candidateLines(text, marker)) {
    for (const match of line.text.matchAll(pattern)) {
      match.index += line.start;
      yield match;
    }
  }
}

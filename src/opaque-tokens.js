const tokenRun = /[A-Za-z0-9+/_=-]{40,}/g;

// Random base64 commonly mixes both letter cases with digits. A hex run
// instead mixes digits and A–F in either case, without separators.
function looksOpaque(token) {
  let upper = 0;
  let lower = 0;
  let digits = 0;
  let hexLetters = 0;
  for (let i = 0; i < token.length; i++) {
    const code = token.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      digits++;
    } else if (code >= 65 && code <= 90) {
      upper++;
      hexLetters += Number(code <= 70);
    } else if (code >= 97 && code <= 122) {
      lower++;
      hexLetters += Number(code <= 102);
    }
  }
  return (
    (upper * 5 >= token.length &&
      lower * 5 >= token.length &&
      digits * 20 >= token.length) ||
    (digits + hexLetters === token.length &&
      digits * 5 >= token.length &&
      hexLetters * 5 >= token.length)
  );
}

// The caller scans only once per text view and only when an eligible name
// matches. Binary search supports the matcher's entry order, which need not
// be text order. A caller-declared value can still match a whole token.
export function opaqueTokenSegments(text) {
  const ranges = [];
  for (const match of text.matchAll(tokenRun)) {
    if (looksOpaque(match[0])) {
      ranges.push({ start: match.index, end: match.index + match[0].length });
    }
  }
  return (start, end) => {
    let low = 0;
    let high = ranges.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (ranges[middle].end <= start) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    for (let i = low; i < ranges.length && ranges[i].start < end; i++) {
      if (start > ranges[i].start || end < ranges[i].end) {
        return true;
      }
    }
    return false;
  };
}

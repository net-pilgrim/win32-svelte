export function unescapeMnemonic(text: string): string {
  let res = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "&" && text[i + 1] === "&") {
      res += "&";
      i += 2;
    } else {
      res += text[i];
      i += 1;
    }
  }
  return res;
}

export function splitMnemonic(text: string): { before: string; char: string; after: string } | null {
  let i = 0;
  while (i < text.length) {
    if (text[i] === "&") {
      if (text[i + 1] === "&") {
        i += 2;
        continue;
      } else if (i + 1 < text.length) {
        const char = text[i + 1];
        const rawBefore = text.slice(0, i);
        const rawAfter = text.slice(i + 2);
        return {
          before: unescapeMnemonic(rawBefore),
          char,
          after: unescapeMnemonic(rawAfter),
        };
      } else {
        return null;
      }
    }
    i++;
  }
  return null;
}

// On-screen text clean-up that must keep real apostrophes. Mike, 2026-12-13:
// finished videos read "theyve", "Its only $10", "Im in".

/** Removes quote marks around lines but keeps an apostrophe inside a word (they've, I'm). */
export function stripQuotesKeepApostrophes(line: string): string {
  return line
    .replace(/["“”„«»]+/g, "")
    .replace(/[‘’`]/g, "'")
    .replace(/'/g, (_m, i: number, s: string) =>
      /\p{L}/u.test(s[i - 1] ?? "") && /\p{L}/u.test(s[i + 1] ?? "") ? "'" : "",
    );
}

const CONTRACTIONS: Record<string, string> = {
  dont: "don't",
  cant: "can't",
  wont: "won't",
  isnt: "isn't",
  arent: "aren't",
  wasnt: "wasn't",
  werent: "weren't",
  doesnt: "doesn't",
  didnt: "didn't",
  havent: "haven't",
  hasnt: "hasn't",
  hadnt: "hadn't",
  couldnt: "couldn't",
  shouldnt: "shouldn't",
  wouldnt: "wouldn't",
  youre: "you're",
  youve: "you've",
  youll: "you'll",
  youd: "you'd",
  theyre: "they're",
  theyve: "they've",
  theyll: "they'll",
  theyd: "they'd",
  weve: "we've",
  ive: "I've",
  thats: "that's",
  whats: "what's",
  heres: "here's",
  theres: "there's",
  whos: "who's",
  shes: "she's",
  hes: "he's",
};

function matchCase(original: string, fixed: string): string {
  if (fixed.startsWith("I'")) return fixed;
  if (original === original.toUpperCase()) return fixed.toUpperCase();
  if (original[0] === original[0]?.toUpperCase()) return fixed[0]!.toUpperCase() + fixed.slice(1);
  return fixed;
}

/**
 * Puts apostrophes back into lines that were saved before the fix, only for
 * words that have no other meaning without one.
 */
export function restoreContractions(line: string): string {
  return line
    .replace(/\b[A-Za-z]+\b/g, (word) => {
      const fixed = CONTRACTIONS[word.toLowerCase()];
      return fixed ? matchCase(word, fixed) : word;
    })
    .replace(/\bIm\b/g, "I'm")
    .replace(/\bIll\b(?= (be|take|never|always|show|help|tell|get|do|see|go|have)\b)/g, "I'll")
    .replace(
      /\b(I|i)ts(?= (only|not|just|time|a|an|the|never|always|okay|ok|that|so|too|been|about|all|your|my|what|why|how)\b)/g,
      (_m, first: string) => `${first}t's`,
    );
}

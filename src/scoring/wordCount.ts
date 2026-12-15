/**
 * Word count for Writing answers: words are separated by spaces; hyphenated words,
 * numbers and contractions count as one word. Punctuation alone is not a word.
 */
export function countEssayWords(text: string): number {
  return text
    .split(/\s+/)
    .filter((t) => /[\p{L}\p{N}]/u.test(t)).length;
}

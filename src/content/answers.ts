/**
 * Answer text rules shared by the import, the validator and the grader.
 * - case and extra spaces are ignored
 * - spelling must be exact: only variants listed in the JSON are accepted
 * - word limits are enforced
 */

/** Unifies typographic quotes, dashes and spacing. Does not change spelling. */
export function normalizeAnswer(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const NUMBER_TOKEN = /^[£$€]?\d[\d.,:/]*(%|st|nd|rd|th|am|pm|kg|km|m|cm)?$/i;

/** Counts words in an answer. Hyphenated words count as one word; numbers are counted apart. */
export function countWords(answer: string): { words: number; numbers: number } {
  const tokens = normalizeAnswer(answer).split(' ').filter(Boolean);
  let numbers = 0;
  let words = 0;
  for (const t of tokens) {
    if (NUMBER_TOKEN.test(t)) numbers++;
    else words++;
  }
  return { words, numbers };
}

/**
 * True if the answer respects the limit, e.g. "ONE WORD ONLY" (1, false) or
 * "ONE WORD AND/OR A NUMBER" (1, true): at most `wordLimit` words plus one number.
 */
export function withinWordLimit(answer: string, wordLimit: number, allowNumber: boolean): boolean {
  const { words, numbers } = countWords(answer);
  if (words + numbers === 0) return false;
  if (allowNumber) return words <= wordLimit && numbers <= 1;
  return words + numbers <= wordLimit;
}

/**
 * Expands an answer key cell into accepted variants:
 *   "scuba-diving/scuba diving" -> ["scuba-diving", "scuba diving"]
 *   "(at) (the) reception"     -> ["at the reception", "at reception", "the reception", "reception"]
 * The first variant keeps every optional word.
 */
export function expandVariants(cell: string): string[] {
  const alternatives = cell
    .split(/\s*\/\s*|\s+OR\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const alt of alternatives) {
    for (const v of expandOptional(alt)) {
      const clean = v.replace(/\s+/g, ' ').trim();
      if (clean && !out.includes(clean)) out.push(clean);
    }
  }
  return out;
}

function expandOptional(s: string): string[] {
  const m = s.match(/\(([^()]+)\)/);
  if (!m || m.index === undefined) return [s];
  const before = s.slice(0, m.index);
  const after = s.slice(m.index + m[0].length);
  return [
    ...expandOptional(before + m[1] + after),
    ...expandOptional(before + after),
  ];
}

/** True if `given` matches one of the accepted answers (case, spaces and quote styles ignored). */
export function isAccepted(given: string, accepted: string[]): boolean {
  const g = normalizeAnswer(given);
  return g !== '' && accepted.some((a) => normalizeAnswer(a) === g);
}

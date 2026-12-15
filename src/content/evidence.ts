/**
 * Finds an evidence quote in a passage or transcript, tolerating typographic
 * differences (quotes, dashes, spacing, case). Used to highlight the justification
 * in the correction and to check imported quotes during review.
 */

export interface Range {
  start: number;
  end: number;
}

export interface EvidenceMatch {
  ranges: Range[];
  /** Every fragment of the quote was found. */
  complete: boolean;
}

function normChar(c: string): string {
  if (/[‘’ʼ`]/.test(c)) return "'";
  if (/[“”]/.test(c)) return '"';
  if (/[‐-―]/.test(c)) return '-';
  return c.toLowerCase();
}

/** Normalised text plus, for each normalised char, its index in the original. */
function normalize(text: string): { norm: string; map: number[] } {
  let norm = '';
  const map: number[] = [];
  let lastSpace = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '*') continue; // footnote markers ("Nintendo DS*") are not part of the wording
    if (/\s/.test(c)) {
      // Spacing around dashes differs between passages and answer keys ("force - countless" / "force-countless").
      const next = text.slice(i).match(/^\s*(.)/)?.[1] ?? '';
      if (norm.endsWith('-') || normChar(next) === '-') continue;
      if (!lastSpace) {
        norm += ' ';
        map.push(i);
        lastSpace = true;
      }
      continue;
    }
    norm += normChar(c);
    map.push(i);
    lastSpace = false;
  }
  return { norm, map };
}

function fragmentsOf(quote: string): string[] {
  return quote
    .replace(/…|\.\.\./g, '|')
    .split(/\||(?<=[.!?;])\s+/)
    .map((f) => f.trim().replace(/^[\s,;:-]+|[\s,;:.-]+$/g, ''))
    .filter((f) => f.length >= 12);
}

export function findEvidence(text: string, quote: string): EvidenceMatch {
  const { norm, map } = normalize(text);
  const locate = (q: string): Range | null => {
    const nq = normalize(q).norm.trim();
    if (!nq) return null;
    const at = norm.indexOf(nq);
    if (at < 0) return null;
    return { start: map[at], end: map[at + nq.length - 1] + 1 };
  };

  const whole = locate(quote.replace(/[\s.]+$/, ''));
  if (whole) return { ranges: [whole], complete: true };

  const tryFragments = (frags: string[]) => {
    const ranges: Range[] = [];
    for (const f of frags) {
      const r = locate(f);
      if (r) ranges.push(r);
    }
    ranges.sort((a, b) => a.start - b.start);
    return { ranges, complete: frags.length > 0 && ranges.length === frags.length };
  };

  const bySentence = tryFragments(fragmentsOf(quote));
  if (bySentence.complete) return bySentence;
  // Answer keys sometimes join two quotes without a full stop ("...paintings Quite simply, ...").
  // Split before capitalised words as well and keep whichever reading covers more of the quote.
  const joined = tryFragments(
    fragmentsOf(quote).flatMap((f) => f.split(/(?<=[a-z0-9,’'")])\s+(?=[A-Z][a-z])/)).map((f) => f.trim()).filter((f) => f.length >= 12),
  );
  const covered = (m: EvidenceMatch) => m.ranges.reduce((s, r) => s + r.end - r.start, 0);
  return joined.complete || covered(joined) > covered(bySentence) ? joined : bySentence;
}

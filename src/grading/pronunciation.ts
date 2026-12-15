/**
 * Pronunciation measured from the recordings by Azure AI Speech (Pronunciation Assessment),
 * combined across answers and converted to an approximate IELTS band.
 * There is no official conversion: the table below is an approximation, shown as such.
 */
import type { Grading } from './feedback.ts';
import { bandFromCriteria } from './feedback.ts';

export interface PronWord {
  word: string;
  accuracy: number;
  error: string;
}

/** Azure scores (0–100) for some speech, and how long it lasted. */
export interface PronMetrics {
  seconds: number;
  accuracy: number;
  fluency: number;
  completeness: number;
  /** Only returned for en-US. */
  prosody?: number;
  /** Azure's overall pronunciation score. */
  pron: number;
  words: PronWord[];
}

export interface PronunciationResult {
  locale: string;
  analysedAt: number;
  answers: Record<string, PronMetrics>;
  overall: PronMetrics;
  band: number;
}

/** Approximate table from Azure's overall score (PronScore) to an IELTS pronunciation band. */
export const PRON_TABLE: [minScore: number, band: number][] = [
  [95, 9], [88, 8], [80, 7], [70, 6], [58, 5], [45, 4], [30, 3], [15, 2], [0, 1],
];

export function pronunciationBand(score: number): number {
  for (const [min, band] of PRON_TABLE) if (score >= min) return band;
  return 1;
}

/** Duration-weighted average of several measurements (silent parts weigh nothing). */
export function combineMetrics(list: PronMetrics[]): PronMetrics | null {
  const parts = list.filter((m) => m.seconds > 0 && Number.isFinite(m.pron));
  const total = parts.reduce((s, m) => s + m.seconds, 0);
  if (!total) return null;
  const avg = (f: (m: PronMetrics) => number | undefined) => {
    const withValue = parts.filter((m) => f(m) !== undefined);
    const w = withValue.reduce((s, m) => s + m.seconds, 0);
    return w ? Math.round((withValue.reduce((s, m) => s + f(m)! * m.seconds, 0) / w) * 10) / 10 : undefined;
  };
  return {
    seconds: Math.round(total * 10) / 10,
    accuracy: avg((m) => m.accuracy)!,
    fluency: avg((m) => m.fluency)!,
    completeness: avg((m) => m.completeness)!,
    prosody: avg((m) => m.prosody),
    pron: avg((m) => m.pron)!,
    words: parts.flatMap((m) => m.words),
  };
}

/** Words to practise: lowest accuracy first, each word once. */
export function weakWords(m: PronMetrics, limit = 15): PronWord[] {
  const seen = new Set<string>();
  return m.words
    .filter((w) => w.accuracy < 60 || w.error === 'Mispronunciation')
    .sort((a, b) => a.accuracy - b.accuracy)
    .filter((w) => {
      const k = w.word.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, limit);
}

/** Puts the measured pronunciation band into a Speaking grading and recomputes the band on four criteria. */
export function withPronunciation(g: Grading, p: PronunciationResult, lang: 'fr' | 'en'): Grading {
  const o = p.overall;
  const words = weakWords(o, 8).map((w) => w.word);
  const justification = lang === 'fr'
    ? `Mesuré sur vos enregistrements par Azure Speech : prononciation ${o.pron}/100 (précision ${o.accuracy}, fluidité ${o.fluency}${o.prosody !== undefined ? `, prosodie ${o.prosody}` : ''}). Conversion approximative en band.${words.length ? ` Mots à travailler : ${words.join(', ')}.` : ''}`
    : `Measured from your recordings by Azure Speech: pronunciation ${o.pron}/100 (accuracy ${o.accuracy}, fluency ${o.fluency}${o.prosody !== undefined ? `, prosody ${o.prosody}` : ''}). Approximate band conversion.${words.length ? ` Words to practise: ${words.join(', ')}.` : ''}`;
  const criteria = [
    ...g.criteria.filter((c) => c.criterion !== 'pronunciation'),
    { criterion: 'pronunciation', band: p.band, justification, quotes: [] },
  ];
  const { partial: _drop, ...rest } = g;
  return { ...rest, criteria, band: bandFromCriteria(criteria) };
}

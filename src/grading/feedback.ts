/**
 * The JSON the AI grader must return, and the checks applied to it before it is shown.
 * Shared by the grading server (as the structured-output schema) and the app.
 */
import { z } from 'zod';
import { findEvidence } from '../content/evidence.ts';
import { roundHalf } from '../scoring/bands.ts';

export const AiCriterion = z.object({
  criterion: z.string().describe('The criterion key given in the rubric.'),
  band: z.number().describe('Whole band from 0 to 9.'),
  justification: z.string().describe('Why this band, referring to the candidate text.'),
  quotes: z.array(z.string()).describe('Short exact quotes copied from the candidate text that support the justification.'),
});

export const AiFeedback = z.object({
  criteria: z.array(AiCriterion).describe('Exactly one entry per criterion key in the rubric.'),
  errors: z.array(z.object({
    original: z.string().describe('Exact text copied from the candidate answer.'),
    correction: z.string(),
    explanation: z.string(),
  })).describe('The most important language errors, each corrected.'),
  priorities: z.array(z.string()).describe('Exactly three improvement priorities, most important first.'),
  improvedVersion: z.string().describe('An improved version of the whole answer in English, keeping the candidate ideas.'),
  summary: z.string().describe('Two or three sentences of overall feedback.'),
});
export type AiFeedback = z.infer<typeof AiFeedback>;

export interface CriterionScore {
  criterion: string;
  /** null when the criterion was not assessed (e.g. pronunciation from a transcript only). */
  band: number | null;
  justification?: string;
  quotes?: string[];
}

/** A graded task or Speaking test, from the AI or from the candidate's own self-assessment. */
export interface Grading {
  source: 'ai' | 'self';
  band: number;
  criteria: CriterionScore[];
  errors?: { original: string; correction: string; explanation: string }[];
  priorities?: string[];
  improvedVersion?: string;
  summary?: string;
  model?: string;
  lang?: 'fr' | 'en';
  gradedAt: number;
  /** Set when the band is computed from fewer criteria than usual (e.g. 3 of 4). */
  partial?: string;
}

/** Mean of the assessed criteria, rounded to the nearest half band. */
export function bandFromCriteria(criteria: CriterionScore[]): number {
  const bands = criteria.map((c) => c.band).filter((b): b is number => b !== null);
  if (!bands.length) return 0;
  return roundHalf(bands.reduce((a, b) => a + b, 0) / bands.length);
}

/**
 * Checks and cleans the AI answer: one entry per expected criterion, whole bands within 0–9,
 * quotes that really appear in the candidate text, exactly three priorities.
 * Throws when the answer cannot be used.
 */
export function normalizeFeedback(raw: AiFeedback, expected: string[], candidateText: string, notAssessed: string[] = []): Omit<Grading, 'source' | 'gradedAt'> {
  const criteria: CriterionScore[] = expected.map((key) => {
    if (notAssessed.includes(key)) return { criterion: key, band: null };
    const found = raw.criteria.find((c) => c.criterion.trim().toLowerCase() === key);
    if (!found) throw new Error(`The grader did not score the criterion "${key}".`);
    if (!Number.isFinite(found.band)) throw new Error(`Invalid band for "${key}".`);
    const band = Math.min(9, Math.max(0, Math.round(found.band)));
    const quotes = found.quotes.filter((q) => q.trim() && findEvidence(candidateText, q).ranges.length > 0);
    return { criterion: key, band, justification: found.justification.trim(), quotes };
  });
  const errors = raw.errors.filter((e) => e.original.trim() && findEvidence(candidateText, e.original).ranges.length > 0);
  return {
    band: bandFromCriteria(criteria),
    criteria,
    errors,
    priorities: raw.priorities.filter((p) => p.trim()).slice(0, 3),
    improvedVersion: raw.improvedVersion.trim(),
    summary: raw.summary.trim(),
  };
}

/** What the grading server answers. */
export type GradeResponse =
  | { ok: true; result: Omit<Grading, 'source' | 'gradedAt'> & { model: string } }
  | { ok: false; reason: 'no_credentials' | 'auth' | 'rate_limit' | 'refusal' | 'invalid_output' | 'bad_request' | 'unavailable' | 'error'; message: string };

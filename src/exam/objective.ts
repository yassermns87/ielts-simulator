/**
 * Shared logic for the two objective sections (Listening and Reading):
 * question index, answer storage keys, and grading.
 */
import type { Group } from '../content/schema';
import { isAccepted, withinWordLimit } from '../content/answers';

/** Answers by key: the question number, or "g<first>" for a "Choose TWO" group. */
export type AnswerMap = Record<string, string | string[]>;

export interface Highlight {
  id: string;
  start: number;
  end: number;
  note?: string;
}

/** What is saved for an objective attempt (Listening or Reading). */
export interface ObjectiveState {
  answers: AnswerMap;
  flags: number[];
  /** Highlights per part index (passage or transcript text). */
  highlights: Record<number, Highlight[]>;
  current: number;
}

export interface PartLike {
  title: string;
  groups: Group[];
}

export interface QRef {
  number: number;
  part: number;
  group: number;
}

export function groupNumbersOf(g: Group): number[] {
  if (g.type === 'chooseMany' || g.type === 'unsupported') return g.numbers;
  return g.questions.map((q) => q.number);
}

export function indexQuestions(parts: PartLike[]): QRef[] {
  const out: QRef[] = [];
  parts.forEach((p, pi) => p.groups.forEach((g, gi) => groupNumbersOf(g).forEach((n) => out.push({ number: n, part: pi, group: gi }))));
  return out.sort((a, b) => a.number - b.number);
}

export const keyFor = (g: Group, n: number) => (g.type === 'chooseMany' ? `g${g.numbers[0]}` : String(n));

export function isAnswered(g: Group, n: number, answers: AnswerMap): boolean {
  const v = answers[keyFor(g, n)];
  if (g.type === 'chooseMany') {
    const pos = g.numbers.indexOf(n);
    return Array.isArray(v) && v.length > pos;
  }
  return typeof v === 'string' && v.trim() !== '';
}

export interface QuestionResult {
  number: number;
  part: number;
  group: Group;
  /** What the candidate wrote or chose ('' if nothing). */
  given: string;
  /** Accepted answers, official first. */
  accepted: string[];
  correct: boolean;
  evidence?: string;
  explanation?: { en?: string; fr?: string; source?: 'ai' | 'human'; model?: string };
  prompt?: string;
}

export interface GradeResult {
  results: QuestionResult[];
  raw: number;
  total: number;
}

/**
 * One point per correct answer. Case and extra spaces are ignored, spelling must match an
 * accepted variant, and word limits apply. In "Choose TWO" each correct letter is worth one point
 * and the order does not matter.
 */
export function gradeObjective(parts: PartLike[], answers: AnswerMap): GradeResult {
  const results: QuestionResult[] = [];
  parts.forEach((p, pi) => {
    for (const g of p.groups) {
      if (g.type === 'unsupported') continue;
      if (g.type === 'chooseMany') {
        const chosen = (answers[keyFor(g, g.numbers[0])] as string[] | undefined) ?? [];
        const right = chosen.filter((l) => g.answers.includes(l));
        const wrong = chosen.filter((l) => !g.answers.includes(l));
        // Correct letters are credited first, then wrong ones, then blanks.
        const shown = [...right, ...wrong];
        g.numbers.forEach((n, k) => {
          results.push({
            number: n, part: pi, group: g,
            given: shown[k] ?? '',
            accepted: [...g.answers],
            correct: k < right.length,
            evidence: g.evidence,
            explanation: g.explanation,
            prompt: g.prompt,
          });
        });
        continue;
      }
      for (const q of g.questions) {
        const given = (answers[String(q.number)] as string | undefined) ?? '';
        let correct: boolean;
        if (g.type === 'gap') {
          correct = withinWordLimit(given, g.wordLimit, g.allowNumber) && isAccepted(given, q.answers);
        } else {
          correct = given !== '' && q.answers.some((a) => a.toLowerCase() === given.toLowerCase());
        }
        results.push({
          number: q.number, part: pi, group: g, given, accepted: q.answers, correct,
          evidence: q.evidence, explanation: q.explanation, prompt: q.prompt,
        });
      }
    }
  });
  results.sort((a, b) => a.number - b.number);
  return { results, raw: results.filter((r) => r.correct).length, total: results.length };
}

/** Human label of a question type, used in the result breakdown. */
export function typeLabel(g: Group): string {
  switch (g.type) {
    case 'tfng': return 'True / False / Not Given';
    case 'ynng': return 'Yes / No / Not Given';
    case 'mcq': return 'Multiple choice';
    case 'chooseMany': return `Choose ${g.numbers.length === 2 ? 'TWO' : g.numbers.length === 3 ? 'THREE' : 'several'}`;
    case 'wordBank': return 'Summary with a word list';
    case 'matching':
      if (g.options.some((o) => /^[ivx]+$/.test(o.letter))) return 'Matching headings';
      if (g.figure) return 'Map / plan labelling';
      return 'Matching';
    case 'gap':
      return {
        form: 'Form completion', notes: 'Note completion', sentences: 'Sentence completion', summary: 'Summary completion',
        table: 'Table completion', flowchart: 'Flow-chart completion', diagram: 'Diagram labelling',
      }[g.layout];
    default: return 'Other';
  }
}

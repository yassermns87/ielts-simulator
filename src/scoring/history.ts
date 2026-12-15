/**
 * History summaries: latest result per section of each test, and the overall band
 * once the four sections of the same test are finished.
 */
import type { Attempt } from '../storage/db';
import { overallBand } from './bands';

export const SECTION_ORDER = ['listening', 'reading', 'writing', 'speaking'] as const;
type S = (typeof SECTION_ORDER)[number];

export type OverallState =
  | { kind: 'ready'; band: number }
  | { kind: 'missing'; sections: S[] }
  /** A section is finished but not yet graded (Writing / Speaking without a band). */
  | { kind: 'ungraded'; sections: S[] }
  /** A section scored below band 4: no average can be given. */
  | { kind: 'below4'; sections: S[] };

export interface TestSummary {
  testId: string;
  latest: Partial<Record<S, Attempt>>;
  overall: OverallState;
  /** At least one of the four results comes from a Practice attempt. */
  includesPractice: boolean;
  lastActivity: number;
}

const finishedAt = (a: Attempt) => a.submittedAt ?? a.updatedAt;

export function summarizeTests(attempts: Attempt[]): TestSummary[] {
  const byTest = new Map<string, Attempt[]>();
  for (const a of attempts) byTest.set(a.testId, [...(byTest.get(a.testId) ?? []), a]);

  const out: TestSummary[] = [];
  for (const [testId, list] of byTest) {
    const latest: Partial<Record<S, Attempt>> = {};
    for (const s of SECTION_ORDER) {
      const done = list.filter((a) => a.section === s && a.status === 'submitted').sort((a, b) => finishedAt(b) - finishedAt(a));
      if (done[0]) latest[s] = done[0];
    }
    const missing = SECTION_ORDER.filter((s) => !latest[s]);
    const ungraded = SECTION_ORDER.filter((s) => latest[s] && latest[s]!.band === undefined);
    const below4 = SECTION_ORDER.filter((s) => latest[s] && latest[s]!.band === null);
    let overall: OverallState;
    if (missing.length) overall = { kind: 'missing', sections: missing };
    else if (ungraded.length) overall = { kind: 'ungraded', sections: ungraded };
    else if (below4.length) overall = { kind: 'below4', sections: below4 };
    else overall = { kind: 'ready', band: overallBand(SECTION_ORDER.map((s) => latest[s]!.band as number) as [number, number, number, number]) };
    out.push({
      testId,
      latest,
      overall,
      includesPractice: SECTION_ORDER.some((s) => latest[s]?.mode === 'practice'),
      lastActivity: Math.max(...list.map((a) => a.updatedAt)),
    });
  }
  return out.sort((a, b) => b.lastActivity - a.lastActivity);
}

export interface TrendPoint {
  attemptId: string;
  testId: string;
  at: number;
  /** null = below band 4. */
  band: number | null;
  mode: 'exam' | 'practice';
}

/** Graded results of one section, oldest first, for the progression chart. */
export function sectionTrend(attempts: Attempt[], section: S): TrendPoint[] {
  return attempts
    .filter((a) => a.section === section && a.status === 'submitted' && a.band !== undefined)
    .sort((a, b) => finishedAt(a) - finishedAt(b))
    .map((a) => ({ attemptId: a.id, testId: a.testId, at: finishedAt(a), band: a.band ?? null, mode: a.mode }));
}

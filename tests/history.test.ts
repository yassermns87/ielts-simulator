import { describe, expect, it } from 'vitest';
import { sectionTrend, summarizeTests } from '../src/scoring/history';
import type { Attempt } from '../src/storage/db';

let n = 0;
const at = (section: Attempt['section'], band: number | null | undefined, opts: Partial<Attempt> = {}): Attempt => ({
  id: `a${++n}`, testId: 't1', section, mode: 'exam', status: 'submitted',
  startedAt: n * 1000, updatedAt: n * 1000, submittedAt: n * 1000, band: band as number | null | undefined, ...opts,
});

describe('summarizeTests (overall band)', () => {
  it('averages the latest band of each section with the half-band rounding', () => {
    // 6.5 + 6 + 6 + 6.5 = 25 / 4 = 6.25 -> 6.5
    const s = summarizeTests([at('listening', 5), at('listening', 6.5), at('reading', 6), at('writing', 6), at('speaking', 6.5)]);
    expect(s[0].overall).toEqual({ kind: 'ready', band: 6.5 });
  });

  it('6.75 rounds to 7 and 6.125 to 6', () => {
    expect(summarizeTests([at('listening', 7), at('reading', 7), at('writing', 6.5), at('speaking', 6.5)])[0].overall).toEqual({ kind: 'ready', band: 7 });
    expect(summarizeTests([at('listening', 6), at('reading', 6.5), at('writing', 6), at('speaking', 6)])[0].overall).toEqual({ kind: 'ready', band: 6 });
  });

  it('waits for all four sections', () => {
    const s = summarizeTests([at('listening', 7), at('reading', 7), at('writing', 6.5)]);
    expect(s[0].overall).toEqual({ kind: 'missing', sections: ['speaking'] });
  });

  it('ignores attempts still in progress', () => {
    const s = summarizeTests([at('listening', 7), at('reading', 7), at('writing', 6.5), at('speaking', undefined, { status: 'in_progress' })]);
    expect(s[0].overall.kind).toBe('missing');
  });

  it('needs Writing and Speaking to be graded', () => {
    const s = summarizeTests([at('listening', 7), at('reading', 7), at('writing', undefined), at('speaking', 6)]);
    expect(s[0].overall).toEqual({ kind: 'ungraded', sections: ['writing'] });
  });

  it('gives no overall band when a section is below band 4', () => {
    const s = summarizeTests([at('listening', null), at('reading', 7), at('writing', 6), at('speaking', 6)]);
    expect(s[0].overall).toEqual({ kind: 'below4', sections: ['listening'] });
  });

  it('flags results that include a Practice attempt', () => {
    const s = summarizeTests([at('listening', 7, { mode: 'practice' }), at('reading', 7), at('writing', 6), at('speaking', 6)]);
    expect(s[0].includesPractice).toBe(true);
  });
});

describe('sectionTrend', () => {
  it('lists graded results of one section, oldest first', () => {
    const list = [at('reading', 7), at('reading', 6), at('listening', 5), at('reading', undefined)];
    expect(sectionTrend(list, 'reading').map((p) => p.band)).toEqual([7, 6]);
  });
});

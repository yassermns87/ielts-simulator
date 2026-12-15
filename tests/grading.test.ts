import { describe, expect, it } from 'vitest';
import { normalizeFeedback, bandFromCriteria, type AiFeedback } from '../src/grading/feedback';
import { countEssayWords } from '../src/scoring/wordCount';

const text = 'Nowadays many people thinks that competition is good. However, cooperation are also important for society.';

const raw: AiFeedback = {
  criteria: [
    { criterion: 'task', band: 6.4, justification: 'ok', quotes: ['competition is good', 'a quote that is not in the text'] },
    { criterion: 'Coherence', band: 7, justification: 'ok', quotes: [] },
    { criterion: 'lexical', band: 12, justification: 'ok', quotes: [] },
    { criterion: 'grammar', band: 5, justification: 'ok', quotes: ['many people thinks'] },
  ],
  errors: [
    { original: 'many people thinks', correction: 'many people think', explanation: 'agreement' },
    { original: 'invented error', correction: 'x', explanation: 'y' },
  ],
  priorities: ['one', 'two', 'three', 'four'],
  improvedVersion: ' Better text. ',
  summary: ' Fine. ',
};

describe('normalizeFeedback', () => {
  it('rounds and clamps bands, keeps only real quotes and errors, three priorities', () => {
    const r = normalizeFeedback(raw, ['task', 'coherence', 'lexical', 'grammar'], text);
    expect(r.criteria.map((c) => c.band)).toEqual([6, 7, 9, 5]);
    expect(r.criteria[0].quotes).toEqual(['competition is good']);
    expect(r.errors).toHaveLength(1);
    expect(r.priorities).toEqual(['one', 'two', 'three']);
    expect(r.band).toBe(7); // (6+7+9+5)/4 = 6.75 → 7
  });

  it('rejects an answer that misses a criterion', () => {
    expect(() => normalizeFeedback({ ...raw, criteria: raw.criteria.slice(0, 3) }, ['task', 'coherence', 'lexical', 'grammar'], text)).toThrow(/grammar/);
  });

  it('leaves out a criterion that is not assessed (pronunciation from a transcript)', () => {
    const r = normalizeFeedback(raw, ['task', 'coherence', 'lexical', 'grammar'], text, ['grammar']);
    expect(r.criteria[3].band).toBeNull();
    expect(r.band).toBe(7.5); // (6+7+9)/3 = 7.33 → 7.5
  });
});

describe('bandFromCriteria and word count', () => {
  it('averages to the nearest half band', () => {
    expect(bandFromCriteria([{ criterion: 'a', band: 6 }, { criterion: 'b', band: 6 }, { criterion: 'c', band: 7 }, { criterion: 'd', band: 6 }])).toBe(6.5);
  });
  it('counts words like the exam', () => {
    expect(countEssayWords("It's a well-known fact - in 2020, 45% rose.")).toBe(8);
    expect(countEssayWords('   ')).toBe(0);
  });
});

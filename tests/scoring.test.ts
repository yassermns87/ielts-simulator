import { describe, expect, it } from 'vitest';
import { formatBand, overallBand, rawToBand, roundHalf, writingBand } from '../src/scoring/bands';
import { gradeObjective, isAnswered, type PartLike } from '../src/exam/objective';

describe('rawToBand', () => {
  it('converts Reading scores at the thresholds', () => {
    expect(rawToBand('reading', 40)).toBe(9);
    expect(rawToBand('reading', 39)).toBe(9);
    expect(rawToBand('reading', 33)).toBe(7.5);
    expect(rawToBand('reading', 32)).toBe(7);
    expect(rawToBand('reading', 30)).toBe(7);
    expect(rawToBand('reading', 26)).toBe(6);
    expect(rawToBand('reading', 15)).toBe(5);
    expect(rawToBand('reading', 10)).toBe(4);
  });
  it('converts Listening scores at the thresholds', () => {
    expect(rawToBand('listening', 32)).toBe(7.5);
    expect(rawToBand('listening', 31)).toBe(7);
    expect(rawToBand('listening', 26)).toBe(6.5);
    expect(rawToBand('listening', 18)).toBe(5.5);
    expect(rawToBand('listening', 17)).toBe(5);
  });
  it('reports below band 4 under 10', () => {
    expect(rawToBand('reading', 9)).toBeNull();
    expect(formatBand(rawToBand('listening', 0))).toBe('Below band 4');
  });
});

describe('rounding', () => {
  it('rounds the overall band as specified', () => {
    expect(roundHalf(6.25)).toBe(6.5);
    expect(roundHalf(6.75)).toBe(7);
    expect(roundHalf(6.125)).toBe(6);
    expect(overallBand([6, 6.5, 6, 6.5])).toBe(6.5); // 6.25
    expect(overallBand([7, 6.5, 7, 6.5])).toBe(7); // 6.75
  });
  it('weights Writing Task 2 twice', () => {
    expect(writingBand(6, 7)).toBe(6.5); // (6 + 2×7) / 3 = 6.67 → 6.5
    expect(writingBand(6, 7.5)).toBe(7); // 7 exactly
  });
});

const parts: PartLike[] = [{
  title: 'Passage 1',
  groups: [
    { type: 'gap', instruction: '', layout: 'notes', wordLimit: 2, allowNumber: false, template: '[[1]] [[2]]',
      questions: [{ number: 1, answers: ['sea cucumbers'] }, { number: 2, answers: ['grain'] }] },
    { type: 'tfng', instruction: '', questions: [{ number: 3, answers: ['NOT GIVEN'] }] },
    { type: 'chooseMany', instruction: '', prompt: 'Which TWO?', numbers: [4, 5],
      options: ['A', 'B', 'C', 'D', 'E'].map((letter) => ({ letter, text: letter })), answers: ['B', 'D'] },
  ],
}];

describe('gradeObjective', () => {
  it('ignores case and spaces, enforces spelling and word limits', () => {
    const r = gradeObjective(parts, { 1: '  Sea  Cucumbers ', 2: 'grains', 3: 'NOT GIVEN', g4: ['D', 'A'] });
    expect(r.results.map((x) => x.correct)).toEqual([true, false, true, true, false]);
    expect(r.raw).toBe(3);
  });
  it('gives one point per correct letter in any order', () => {
    expect(gradeObjective(parts, { g4: ['D', 'B'] }).raw).toBe(2);
    expect(gradeObjective(parts, { g4: ['A', 'C'] }).raw).toBe(0);
  });
  it('rejects answers over the word limit', () => {
    expect(gradeObjective(parts, { 1: 'the sea cucumbers' }).raw).toBe(0);
  });
  it('counts a Choose TWO number as answered once enough letters are picked', () => {
    const g = parts[0].groups[2];
    expect(isAnswered(g, 4, { g4: ['A'] })).toBe(true);
    expect(isAnswered(g, 5, { g4: ['A'] })).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { expandVariants, isAccepted, withinWordLimit } from '../src/content/answers';
import { findEvidence } from '../src/content/evidence';
import { validateSection } from '../src/content/validate';

describe('expandVariants', () => {
  it('splits alternatives and expands optional words', () => {
    expect(expandVariants('scuba-diving/scuba diving')).toEqual(['scuba-diving', 'scuba diving']);
    expect(expandVariants('(at) (the) reception')).toEqual(['at the reception', 'at reception', 'the reception', 'reception']);
    expect(expandVariants('(quality) customer')).toEqual(['quality customer', 'customer']);
  });
});

describe('answers', () => {
  it('ignores case and extra spaces but not spelling', () => {
    expect(isAccepted('  Paint ', ['paint'])).toBe(true);
    expect(isAccepted('paints', ['paint'])).toBe(false);
    expect(isAccepted('', ['paint'])).toBe(false);
  });

  it('enforces word limits', () => {
    expect(withinWordLimit('grain', 1, false)).toBe(true);
    expect(withinWordLimit('sea cucumbers', 1, false)).toBe(false);
    expect(withinWordLimit('sea cucumbers', 2, false)).toBe(true);
    expect(withinWordLimit('4.95', 1, true)).toBe(true);
    expect(withinWordLimit('69 hectares', 1, true)).toBe(true);
    expect(withinWordLimit('scuba-diving', 1, false)).toBe(true);
  });
});

describe('findEvidence', () => {
  const text = 'The bridge was finished in record time – all the more surprising given the storms that winter.\n\nThe workers’ boots stayed dry.';
  it('finds a quote despite quote and dash styles', () => {
    const m = findEvidence(text, "The workers' boots stayed dry.");
    expect(m.complete).toBe(true);
    expect(text.slice(m.ranges[0].start, m.ranges[0].end)).toBe('The workers’ boots stayed dry');
  });
  it('finds quotes made of several sentences in a different order', () => {
    const m = findEvidence(text, "The workers' boots stayed dry. The bridge was finished in record time - all the more surprising");
    expect(m.ranges.length).toBe(2);
  });
  it('reports a quote that is not in the text', () => {
    expect(findEvidence(text, 'Nothing like this sentence appears here').ranges).toEqual([]);
  });
});

describe('validateSection', () => {
  it('flags a missing answer instead of inventing one', () => {
    const data = {
      section: 'reading', durationMinutes: 60, totalQuestions: 1,
      parts: [{ title: 'Passage 1', passage: 'The museum opened in 1950.', groups: [{
        type: 'gap', instruction: 'ONE WORD ONLY', layout: 'sentences', wordLimit: 1, allowNumber: true,
        template: 'It opened in [[1]].', questions: [{ number: 1, answers: [] }],
      }] }],
    };
    const v = validateSection('reading', data);
    expect(v.problems.some((p) => p.level === 'error' && /No answer/.test(p.message))).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { answerSteps, buildScript, spokenQuestion } from '../src/speaking/script';
import type { SpeakingSection } from '../src/content/schema';

const data: SpeakingSection = {
  section: 'speaking',
  part1: { topics: [{ questions: ['Do you like music? [Why/Why not?]', 'What music do you listen to?'] }] },
  part2: { topic: 'Describe a song you like.', bullets: ['what it is'], closing: 'and explain why.', prepSeconds: 60, speakSeconds: 120 },
  part3: { topics: [{ questions: ['Why is music important?'] }] },
};

describe('Speaking script', () => {
  it('runs Part 1, the cue card with one minute of preparation, then Part 3, in order', () => {
    const steps = buildScript(data);
    const kinds = steps.map((s) => s.kind);
    expect(kinds[0]).toBe('say');
    expect(kinds.indexOf('prep')).toBeGreaterThan(kinds.indexOf('question'));
    expect(kinds.indexOf('longTurn')).toBe(kinds.indexOf('prep') + 2);
    expect(kinds[kinds.length - 1]).toBe('end');
    const prep = steps.find((s) => s.kind === 'prep');
    expect(prep && prep.kind === 'prep' && prep.seconds).toBe(60);
  });

  it('gives one recording per answer, numbered in order', () => {
    const answers = answerSteps(buildScript(data));
    expect(answers.map((a) => [a.part, a.index])).toEqual([[1, 1], [1, 2], [2, 3], [3, 4]]);
    const long = answers.find((a) => a.kind === 'longTurn');
    expect(long && long.kind === 'longTurn' && [long.minSec, long.maxSec]).toEqual([60, 120]);
  });

  it('does not read the follow-up prompts in brackets', () => {
    expect(spokenQuestion('Do you like music? [Why/Why not?]')).toBe('Do you like music?');
  });
});

import { describe, expect, it } from 'vitest';
import { applyExplanations, describeGroup, numbersToExplain } from '../scripts/lib/explain';
import type { Group } from '../src/content/schema';

const tfng = (): Group => ({
  type: 'tfng', instruction: 'Do the following statements agree with the information?',
  questions: [
    { number: 1, prompt: 'The bridge was expected to open late.', answers: ['FALSE'], evidence: 'the bridge was finished in record time' },
    { number: 2, prompt: 'The change attracted attention.', answers: ['FALSE'], explanation: { fr: 'Écrit par moi.', source: 'human' } },
    { number: 3, prompt: 'Missing answer.', answers: [] },
  ],
});

const out = {
  explanations: [
    { number: 1, en: 'The text says it was finished early.', fr: 'Le texte dit qu’il a été terminé en avance.', doubt: '' },
    { number: 2, en: 'AI text', fr: 'Texte IA', doubt: '' },
  ],
};

describe('AI explanations', () => {
  it('only asks for questions that have an answer and no explanation', () => {
    expect(numbersToExplain(tfng(), false)).toEqual([1]);
    expect(numbersToExplain(tfng(), true)).toEqual([1, 2]);
  });

  it('marks new explanations as AI-written and never replaces one written by a person', () => {
    const g = tfng();
    const r = applyExplanations(g, out, 'claude-opus-5-5', true);
    expect(r.written).toBe(1);
    if (g.type !== 'tfng') throw new Error('type');
    expect(g.questions[0].explanation).toEqual({ en: 'The text says it was finished early.', fr: 'Le texte dit qu’il a été terminé en avance.', source: 'ai', model: 'claude-opus-5-5' });
    expect(g.questions[1].explanation?.fr).toBe('Écrit par moi.');
  });

  it('keeps earlier AI explanations unless forced', () => {
    const g = tfng();
    applyExplanations(g, out, 'm1', false);
    const again = applyExplanations(g, { explanations: [{ ...out.explanations[0], en: 'New', fr: 'Nouveau' }] }, 'm2', false);
    expect(again.written).toBe(0);
    const forced = applyExplanations(g, { explanations: [{ ...out.explanations[0], en: 'New', fr: 'Nouveau' }] }, 'm2', true);
    expect(forced.written).toBe(1);
  });

  it('turns a doubt about the answer key into an issue, without changing the answer', () => {
    const g = tfng();
    const r = applyExplanations(g, { explanations: [{ ...out.explanations[0], doubt: 'The text says he was ranked number one.' }] }, 'm', false);
    expect(r.doubts).toBe(1);
    if (g.type !== 'tfng') throw new Error('type');
    expect(g.questions[0].answers).toEqual(['FALSE']);
    expect(g.questions[0].issues?.[0]).toMatch(/doubts the answer key for Q1/);
  });

  it('explains a Choose TWO group once, at group level', () => {
    const g: Group = {
      type: 'chooseMany', instruction: 'Choose TWO letters.', prompt: 'Which TWO?', numbers: [20, 21],
      options: ['A', 'B', 'C', 'D', 'E'].map((letter) => ({ letter, text: `option ${letter}` })), answers: ['B', 'D'],
    };
    expect(numbersToExplain(g, false)).toEqual([20]);
    applyExplanations(g, { explanations: [{ number: 20, en: 'B and D are stated.', fr: 'B et D sont dits.', doubt: '' }] }, 'm', false);
    expect(g.type === 'chooseMany' && g.explanation?.source).toBe('ai');
    expect(describeGroup(g)).toContain('Official answer (any order): B, D');
  });
});

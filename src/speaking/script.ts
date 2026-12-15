/**
 * The Speaking test as a sequence of steps. Examiner lines that are not part of the test
 * content (greetings, transitions) are generic wording written for this app.
 */
import type { SpeakingSection } from '../content/schema';

export type Step =
  | { kind: 'say'; id: string; part: 1 | 2 | 3; text: string }
  | { kind: 'question'; id: string; part: 1 | 2 | 3; text: string; maxSec: number; index: number }
  | { kind: 'prep'; id: string; part: 2; seconds: number }
  | { kind: 'longTurn'; id: string; part: 2; maxSec: number; minSec: number; index: number }
  | { kind: 'end'; id: string; part: 3 };

export function buildScript(s: SpeakingSection): Step[] {
  const steps: Step[] = [];
  let index = 0;
  steps.push({ kind: 'say', id: 'intro', part: 1, text: 'Good morning. This is the speaking test. In this first part, I would like to ask you some questions about yourself.' });
  s.part1.topics.forEach((t, ti) => {
    if (t.title) steps.push({ kind: 'say', id: `p1-topic-${ti}`, part: 1, text: `Let's talk about ${t.title.toLowerCase()}.` });
    t.questions.forEach((q, qi) => steps.push({ kind: 'question', id: `p1-${ti}-${qi}`, part: 1, text: q, maxSec: 45, index: ++index }));
  });

  steps.push({
    kind: 'say', id: 'p2-intro', part: 2,
    text: "Now I'm going to give you a topic, and I'd like you to talk about it for one to two minutes. Before you talk, you'll have one minute to think about what you're going to say. You can make some notes if you wish. Here is your topic.",
  });
  steps.push({ kind: 'prep', id: 'p2-prep', part: 2, seconds: s.part2.prepSeconds });
  steps.push({ kind: 'say', id: 'p2-go', part: 2, text: "All right. Remember you have one to two minutes for this, so don't worry if I stop you. I'll tell you when the time is up. Can you start speaking now, please?" });
  steps.push({ kind: 'longTurn', id: 'p2-talk', part: 2, maxSec: s.part2.speakSeconds, minSec: 60, index: ++index });
  steps.push({ kind: 'say', id: 'p2-end', part: 2, text: 'Thank you.' });
  (s.part2.roundingOff ?? []).forEach((q, qi) => steps.push({ kind: 'question', id: `p2-r-${qi}`, part: 2, text: q, maxSec: 30, index: ++index }));

  steps.push({ kind: 'say', id: 'p3-intro', part: 3, text: "We've been talking about the topic of your talk. Now I'd like to discuss with you some more general questions related to it." });
  s.part3.topics.forEach((t, ti) => {
    if (t.title) steps.push({ kind: 'say', id: `p3-topic-${ti}`, part: 3, text: `Let's consider ${t.title.toLowerCase()}.` });
    t.questions.forEach((q, qi) => steps.push({ kind: 'question', id: `p3-${ti}-${qi}`, part: 3, text: q, maxSec: 90, index: ++index }));
  });
  steps.push({ kind: 'say', id: 'outro', part: 3, text: 'Thank you. That is the end of the speaking test.' });
  steps.push({ kind: 'end', id: 'end', part: 3 });
  return steps;
}

/** Steps where the candidate answers (one recording each). */
export const answerSteps = (steps: Step[]) =>
  steps.filter((s): s is Extract<Step, { kind: 'question' | 'longTurn' }> => s.kind === 'question' || s.kind === 'longTurn');

/** Question text as the examiner says it: "[Why/Why not?]" prompts are follow-ups, not read out. */
export const spokenQuestion = (q: string) => q.replace(/\s*\[[^\]]*\]\s*/g, ' ').trim();

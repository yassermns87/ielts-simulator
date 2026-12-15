/**
 * The content format of a test, shared by the app, the import script and the validator.
 * One folder per test: content/tests/<id>/{test,listening,reading,writing,speaking}.json
 */
import { z } from 'zod';

/** Problems flagged by the import or the reviewer. A section with issues cannot be published. */
const Issues = z.array(z.string()).optional();

export const Explanation = z.object({
  en: z.string().optional(),
  fr: z.string().optional(),
  /** "ai" = written by the AI at import (shown as such); "human" = written or edited by a person. */
  source: z.enum(['ai', 'human']).optional(),
  model: z.string().optional(),
});

export const Option = z.object({
  /** A capital letter, or a lowercase roman numeral for a list of headings (i, ii, iii...). */
  letter: z.string().regex(/^([A-Z]|[ivx]{1,5})$/),
  /** Empty for letter-only options, e.g. paragraph letters or map labels. */
  text: z.string(),
});

/** An image stored in the test folder, e.g. "images/reading-q8-10.png". */
export const Figure = z.object({ src: z.string(), alt: z.string() });

export const Question = z.object({
  number: z.number().int().min(1).max(40),
  prompt: z.string().optional(),
  /** answers[0] is the official answer; the rest are accepted variants. Empty = missing (flagged). */
  answers: z.array(z.string()),
  /** Exact quote from the passage or transcript that justifies the answer. */
  evidence: z.string().optional(),
  explanation: Explanation.optional(),
  issues: Issues,
});

const groupBase = {
  instruction: z.string(),
  title: z.string().optional(),
  figure: Figure.optional(),
  issues: Issues,
};

/** Gap filling. The template holds the text with [[n]] where question n's gap is. */
export const GapGroup = z.object({
  type: z.literal('gap'),
  ...groupBase,
  layout: z.enum(['form', 'notes', 'sentences', 'summary', 'table', 'flowchart', 'diagram']),
  wordLimit: z.number().int().min(1).max(5),
  allowNumber: z.boolean(),
  template: z.string(),
  questions: z.array(Question),
});

export const TfngGroup = z.object({ type: z.literal('tfng'), ...groupBase, questions: z.array(Question) });
export const YnngGroup = z.object({ type: z.literal('ynng'), ...groupBase, questions: z.array(Question) });

export const McqQuestion = Question.extend({ options: z.array(Option).min(2) });
export const McqGroup = z.object({ type: z.literal('mcq'), ...groupBase, questions: z.array(McqQuestion) });

/** "Choose TWO letters": one prompt, several question numbers, one point per correct letter. */
export const ChooseManyGroup = z.object({
  type: z.literal('chooseMany'),
  ...groupBase,
  prompt: z.string(),
  numbers: z.array(z.number().int().min(1).max(40)).min(2),
  options: z.array(Option).min(3),
  answers: z.array(z.string()),
  evidence: z.string().optional(),
  explanation: Explanation.optional(),
});

/** Match each question with a letter from a shared list (features, paragraphs, map labels...). */
export const MatchingGroup = z.object({
  type: z.literal('matching'),
  ...groupBase,
  optionsTitle: z.string().optional(),
  options: z.array(Option).min(2),
  reusable: z.boolean(),
  questions: z.array(Question),
});

/** Summary completion with a list of words: the answer is a letter. */
export const WordBankGroup = z.object({
  type: z.literal('wordBank'),
  ...groupBase,
  template: z.string(),
  options: z.array(Option).min(2),
  questions: z.array(Question),
});

/** Anything the import could not recognise. Never published: it must be rewritten by hand. */
export const UnsupportedGroup = z.object({
  type: z.literal('unsupported'),
  ...groupBase,
  numbers: z.array(z.number().int()),
  raw: z.string(),
});

export const Group = z.discriminatedUnion('type', [
  GapGroup, TfngGroup, YnngGroup, McqGroup, ChooseManyGroup, MatchingGroup, WordBankGroup, UnsupportedGroup,
]);

export const ListeningPart = z.object({
  title: z.string(),
  audio: z.object({ src: z.string(), start: z.number().optional(), end: z.number().optional() }).optional(),
  transcript: z.string().optional(),
  groups: z.array(Group),
  issues: Issues,
});

export const ListeningSection = z.object({
  section: z.literal('listening'),
  durationMinutes: z.number(),
  reviewMinutes: z.number(),
  /** Defaults to 40. Only demo tests set a smaller number. */
  totalQuestions: z.number().int().min(1).max(40).optional(),
  parts: z.array(ListeningPart),
  issues: Issues,
});

export const ReadingPart = z.object({
  title: z.string(),
  heading: z.string().optional(),
  subheading: z.string().optional(),
  /**
   * Paragraphs separated by a blank line. A paragraph may start with its label, e.g. "A. ".
   * A paragraph that is only "[[14]]" marks the place a heading question (14) refers to.
   */
  passage: z.string(),
  groups: z.array(Group),
  issues: Issues,
});

export const ReadingSection = z.object({
  section: z.literal('reading'),
  durationMinutes: z.number(),
  /** Defaults to 40. Only demo tests set a smaller number. */
  totalQuestions: z.number().int().min(1).max(40).optional(),
  parts: z.array(ReadingPart),
  issues: Issues,
});

export const WritingTask = z.object({
  number: z.union([z.literal(1), z.literal(2)]),
  minWords: z.number().int(),
  suggestedMinutes: z.number().int(),
  prompt: z.string(),
  figures: z.array(Figure),
  /** Text description of the chart data, sent to the AI grader with the image. */
  chartData: z.string().optional(),
  issues: Issues,
});

export const WritingSection = z.object({
  section: z.literal('writing'),
  durationMinutes: z.number(),
  tasks: z.array(WritingTask),
  issues: Issues,
});

export const SpeakingTopic = z.object({ title: z.string().optional(), questions: z.array(z.string()).min(1) });

export const SpeakingSection = z.object({
  section: z.literal('speaking'),
  part1: z.object({ topics: z.array(SpeakingTopic).min(1) }),
  part2: z.object({
    topic: z.string(),
    bullets: z.array(z.string()),
    closing: z.string(),
    prepSeconds: z.number().int(),
    speakSeconds: z.number().int(),
    roundingOff: z.array(z.string()).optional(),
  }),
  part3: z.object({ topics: z.array(SpeakingTopic).min(1) }),
  issues: Issues,
});

export const SectionReview = z.object({ status: z.enum(['draft', 'reviewed']), reviewedAt: z.string().optional() });

export const TestMeta = z.object({
  id: z.string(),
  title: z.string(),
  source: z.string().optional(),
  importedAt: z.string().optional(),
  /** Each section is published on its own, after review. */
  review: z.object({
    listening: SectionReview.optional(),
    reading: SectionReview.optional(),
    writing: SectionReview.optional(),
    speaking: SectionReview.optional(),
  }),
});

export const SECTION_SCHEMAS = {
  listening: ListeningSection,
  reading: ReadingSection,
  writing: WritingSection,
  speaking: SpeakingSection,
} as const;

export type Option = z.infer<typeof Option>;
export type Figure = z.infer<typeof Figure>;
export type Question = z.infer<typeof Question>;
export type Group = z.infer<typeof Group>;
export type GapGroup = z.infer<typeof GapGroup>;
export type McqGroup = z.infer<typeof McqGroup>;
export type ChooseManyGroup = z.infer<typeof ChooseManyGroup>;
export type MatchingGroup = z.infer<typeof MatchingGroup>;
export type WordBankGroup = z.infer<typeof WordBankGroup>;
export type ListeningSection = z.infer<typeof ListeningSection>;
export type ListeningPart = z.infer<typeof ListeningPart>;
export type ReadingSection = z.infer<typeof ReadingSection>;
export type ReadingPart = z.infer<typeof ReadingPart>;
export type WritingSection = z.infer<typeof WritingSection>;
export type WritingTask = z.infer<typeof WritingTask>;
export type SpeakingSection = z.infer<typeof SpeakingSection>;
export type TestMeta = z.infer<typeof TestMeta>;
export type SectionReview = z.infer<typeof SectionReview>;
export type AnySection = ListeningSection | ReadingSection | WritingSection | SpeakingSection;

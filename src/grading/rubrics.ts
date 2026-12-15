/**
 * Assessment criteria used by the AI grader (in its prompt) and by the self-assessment grid.
 * Descriptors are short paraphrases written for this app, not the official IELTS wording.
 */

export type WritingCriterion = 'task' | 'coherence' | 'lexical' | 'grammar';
export type SpeakingCriterion = 'fluency' | 'lexical' | 'grammar' | 'pronunciation';

export interface CriterionInfo<K extends string> {
  key: K;
  name: string;
  short: string;
  /** Band -> what a response at that band typically shows. */
  bands: Record<9 | 8 | 7 | 6 | 5 | 4, string>;
}

export const WRITING_CRITERIA = (task: 1 | 2): CriterionInfo<WritingCriterion>[] => [
  task === 1
    ? {
        key: 'task', name: 'Task Achievement', short: 'TA',
        bands: {
          9: 'Fully meets the task: a clear overview, all key features well selected, highlighted and accurately reported.',
          8: 'Covers all requirements well; key features clearly presented; only rare lapses in detail or accuracy.',
          7: 'Clear overview of main trends or stages; key features covered and highlighted, though some could be extended.',
          6: 'Addresses the task; an overview is present; key features covered but some details irrelevant, inaccurate or missing.',
          5: 'Generally addresses the task but mechanical recounting; no clear overview; key features not adequately covered; may be under length.',
          4: 'Attempts the task but misses or confuses key features; format may be inappropriate; little relevant data.',
        },
      }
    : {
        key: 'task', name: 'Task Response', short: 'TR',
        bands: {
          9: 'Fully addresses every part of the question with a fully developed, well supported position.',
          8: 'Sufficiently addresses all parts; well developed response with relevant, extended and supported ideas.',
          7: 'Addresses all parts; a clear position throughout; main ideas extended and supported, though some may over-generalise.',
          6: 'Addresses all parts, some more fully than others; relevant position but conclusions may be unclear or repetitive.',
          5: 'Addresses the task only partly; position unclear at times; ideas limited, not well developed, or repetitive.',
          4: 'Responds minimally or tangentially; position unclear; few ideas, poorly supported or irrelevant.',
        },
      },
  {
    key: 'coherence', name: 'Coherence and Cohesion', short: 'CC',
    bands: {
      9: 'Cohesion is effortless and unnoticeable; paragraphing is skilful.',
      8: 'Information sequenced logically; cohesion well managed; paragraphing sufficient and appropriate.',
      7: 'Logical organisation with clear progression; a range of linking devices, with some under- or over-use.',
      6: 'Coherent overall; linking devices effective but cohesion within or between sentences may be faulty or mechanical.',
      5: 'Some organisation but no overall progression; inadequate, inaccurate or overused linking; paragraphing may be poor.',
      4: 'Information not arranged coherently; basic linking used inaccurately or repetitively.',
    },
  },
  {
    key: 'lexical', name: 'Lexical Resource', short: 'LR',
    bands: {
      9: 'Wide range of vocabulary used naturally and precisely; very rare minor slips.',
      8: 'Wide, fluent and flexible vocabulary; skilful use of less common items; occasional inaccuracies.',
      7: 'Sufficient range for flexibility and precision; some less common items; occasional errors in word choice or spelling.',
      6: 'Adequate range for the task; attempts less common vocabulary with some inaccuracy; errors do not impede meaning.',
      5: 'Limited range, minimally adequate; noticeable errors in spelling or word formation that may cause difficulty.',
      4: 'Basic, repetitive vocabulary; limited control of word formation and spelling; errors strain the reader.',
    },
  },
  {
    key: 'grammar', name: 'Grammatical Range and Accuracy', short: 'GRA',
    bands: {
      9: 'Wide range of structures used with full flexibility and accuracy; rare slips only.',
      8: 'Wide range of structures; the majority of sentences error-free; only very occasional errors.',
      7: 'A variety of complex structures; frequent error-free sentences; good control with a few errors.',
      6: 'Mix of simple and complex forms; some errors in grammar and punctuation that rarely reduce communication.',
      5: 'Limited range; attempts complex sentences but they are less accurate; frequent errors may cause some difficulty.',
      4: 'Very limited range; rare subordinate clauses; errors predominate and punctuation is often faulty.',
    },
  },
];

export const SPEAKING_CRITERIA: CriterionInfo<SpeakingCriterion>[] = [
  {
    key: 'fluency', name: 'Fluency and Coherence', short: 'FC',
    bands: {
      9: 'Speaks fluently with only rare, content-related hesitation; fully coherent and appropriately extended.',
      8: 'Speaks fluently with occasional repetition or self-correction; develops topics coherently.',
      7: 'Speaks at length without noticeable effort; some language-related hesitation; flexible use of connectives.',
      6: 'Willing to speak at length but may lose coherence at times; some repetition, self-correction or hesitation.',
      5: 'Usually keeps going but relies on repetition, self-correction and slow speech; overuses certain connectives.',
      4: 'Cannot respond without noticeable pauses; may speak slowly; links simple sentences with repetitive connectives.',
    },
  },
  {
    key: 'lexical', name: 'Lexical Resource', short: 'LR',
    bands: {
      9: 'Full flexibility and precision on all topics; idiomatic language used naturally.',
      8: 'Wide resource used readily and flexibly; skilful use of less common and idiomatic items, occasional inaccuracy.',
      7: 'Flexible vocabulary on a variety of topics; some less common and idiomatic items; effective paraphrase.',
      6: 'Wide enough vocabulary to discuss topics at length; meaning clear despite inappropriacies; paraphrases generally.',
      5: 'Manages familiar and unfamiliar topics with limited flexibility; attempts paraphrase with mixed success.',
      4: 'Can talk about familiar topics only basically; frequent errors in word choice; rarely paraphrases.',
    },
  },
  {
    key: 'grammar', name: 'Grammatical Range and Accuracy', short: 'GRA',
    bands: {
      9: 'Full range of structures used naturally and appropriately; consistently accurate.',
      8: 'Wide range of structures used flexibly; mostly error-free sentences with occasional inappropriacies.',
      7: 'Range of complex structures with some flexibility; frequent error-free sentences, some errors persist.',
      6: 'Mix of simple and complex structures with limited flexibility; frequent mistakes in complex forms rarely impede.',
      5: 'Basic forms reasonably accurate; limited range of complex structures, which usually contain errors.',
      4: 'Basic sentence forms and some correct simple sentences; subordinate structures rare; frequent errors.',
    },
  },
  {
    key: 'pronunciation', name: 'Pronunciation', short: 'P',
    bands: {
      9: 'Full range of pronunciation features used precisely; effortless to understand; accent has no effect.',
      8: 'Wide range of features; sustains flexible intonation and stress with only occasional lapses.',
      7: 'Shows all positive features of band 6 and some of band 8.',
      6: 'Uses a range of features with mixed control; generally understood though mispronunciation reduces clarity at times.',
      5: 'Shows all positive features of band 4 and some of band 6.',
      4: 'Limited range of features; frequent mispronunciations cause some difficulty for the listener.',
    },
  },
];

/** Descriptor for any whole band 0–9 (bands below 4 share a generic text). */
export function descriptorFor<K extends string>(c: CriterionInfo<K>, band: number): string {
  const b = Math.round(band);
  if (b >= 4 && b <= 9) return c.bands[b as 4 | 5 | 6 | 7 | 8 | 9];
  return b <= 0 ? 'No assessable language, or the task was not attempted.' : 'Below band 4: very limited control; communication is often unsuccessful.';
}

/** The grid as plain text, for the AI prompt. */
export function rubricText<K extends string>(criteria: CriterionInfo<K>[]): string {
  return criteria
    .map((c) => `${c.name} (key "${c.key}"):\n${([9, 8, 7, 6, 5, 4] as const).map((b) => `  Band ${b}: ${c.bands[b]}`).join('\n')}`)
    .join('\n\n');
}

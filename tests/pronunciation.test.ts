import { describe, expect, it } from 'vitest';
import { combineMetrics, pronunciationBand, weakWords, withPronunciation, type PronMetrics, type PronunciationResult } from '../src/grading/pronunciation';
import { parseAzureResult } from '../server/azure';
import { cutPoints, encodeWav } from '../src/speaking/wav';
import type { Grading } from '../src/grading/feedback';

const m = (seconds: number, pron: number, extra: Partial<PronMetrics> = {}): PronMetrics => ({
  seconds, pron, accuracy: pron, fluency: pron, completeness: 100, words: [], ...extra,
});

describe('pronunciation band', () => {
  it('converts the overall score with the approximate table', () => {
    expect(pronunciationBand(97)).toBe(9);
    expect(pronunciationBand(88)).toBe(8);
    expect(pronunciationBand(81)).toBe(7);
    expect(pronunciationBand(70)).toBe(6);
    expect(pronunciationBand(57.9)).toBe(4);
  });

  it('averages answers by duration and ignores silent pieces', () => {
    const c = combineMetrics([m(10, 90), m(30, 70), m(0, 10)])!;
    expect(c.pron).toBe(75);
    expect(c.seconds).toBe(40);
    expect(c.prosody).toBeUndefined();
    expect(combineMetrics([m(0, 50)])).toBeNull();
  });

  it('lists each weak word once, worst first', () => {
    const words = [
      { word: 'thought', accuracy: 40, error: 'Mispronunciation' },
      { word: 'Thought', accuracy: 45, error: 'Mispronunciation' },
      { word: 'law', accuracy: 92, error: 'None' },
      { word: 'introduced', accuracy: 55, error: 'None' },
    ];
    expect(weakWords(m(10, 70, { words })).map((w) => w.word)).toEqual(['thought', 'introduced']);
  });

  it('adds the measured band to a 3-criteria AI grading and recomputes on four criteria', () => {
    const g: Grading = {
      source: 'ai', band: 7, gradedAt: 0, partial: '3 of 4 criteria (pronunciation not evaluated)',
      criteria: [
        { criterion: 'fluency', band: 7 }, { criterion: 'lexical', band: 7 }, { criterion: 'grammar', band: 7 },
        { criterion: 'pronunciation', band: null },
      ],
    };
    const p: PronunciationResult = { locale: 'en-US', analysedAt: 0, answers: {}, overall: m(60, 72, { prosody: 68 }), band: 6 };
    const r = withPronunciation(g, p, 'fr');
    expect(r.partial).toBeUndefined();
    expect(r.criteria.find((c) => c.criterion === 'pronunciation')?.band).toBe(6);
    expect(r.band).toBe(7); // (7+7+7+6)/4 = 6.75 -> 7
    expect(r.criteria.find((c) => c.criterion === 'pronunciation')?.justification).toMatch(/Azure Speech/);
  });
});

describe('Azure response', () => {
  const words = [{ Word: 'hello', AccuracyScore: 50, ErrorType: 'Mispronunciation' }, { Word: 'there', AccuracyScore: 95, ErrorType: 'None' }];
  it('reads scores placed directly on NBest[0] (REST page example)', () => {
    const r = parseAzureResult({
      RecognitionStatus: 'Success',
      NBest: [{ Display: 'Hello there.', AccuracyScore: 80, FluencyScore: 70, CompletenessScore: 100, ProsodyScore: 65, PronScore: 74, Words: words }],
    });
    expect(r.scores).toMatchObject({ accuracy: 80, fluency: 70, prosody: 65, pron: 74 });
    expect(r.scores?.words[0]).toEqual({ word: 'hello', accuracy: 50, error: 'Mispronunciation' });
  });

  it('reads scores nested in PronunciationAssessment (how-to page example)', () => {
    const r = parseAzureResult({
      RecognitionStatus: 'Success',
      NBest: [{
        Display: 'Hello there.',
        PronunciationAssessment: { AccuracyScore: 81, FluencyScore: 72, CompletenessScore: 99, PronScore: 76 },
        Words: words.map((w) => ({ Word: w.Word, PronunciationAssessment: { AccuracyScore: w.AccuracyScore, ErrorType: w.ErrorType } })),
      }],
    });
    expect(r.scores).toMatchObject({ accuracy: 81, pron: 76 });
    expect(r.scores?.prosody).toBeUndefined();
    expect(r.scores?.words).toHaveLength(2);
  });

  it('returns no scores for silence or a result without assessment', () => {
    expect(parseAzureResult({ RecognitionStatus: 'InitialSilenceTimeout' }).scores).toBeNull();
    const noScores = parseAzureResult({ RecognitionStatus: 'Success', NBest: [{ Display: 'Hello.' }] });
    expect(noScores.scores).toBeNull();
    expect(noScores.text).toBe('Hello.');
  });
});

describe('WAV pieces', () => {
  it('writes a 16 kHz mono 16-bit WAV header', () => {
    const wav = encodeWav(new Float32Array(16000));
    const v = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe('RIFF');
    expect(v.getUint16(22, true)).toBe(1); // mono
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint16(34, true)).toBe(16);
    expect(wav.length).toBe(44 + 32000);
  });

  it('cuts long speech into pieces of at most 25 s, in the quietest moment', () => {
    const rate = 1000;
    const s = new Float32Array(60 * rate).fill(0.5);
    s.fill(0, 22 * rate, 22 * rate + 100); // a short silence at 22 s
    const cuts = cutPoints(s, rate, 25);
    expect(cuts[0]).toBe(0);
    expect(cuts[cuts.length - 1]).toBe(s.length);
    for (let i = 1; i < cuts.length; i++) expect(cuts[i] - cuts[i - 1]).toBeLessThanOrEqual(25 * rate);
    expect(Math.abs(cuts[1] - 22 * rate)).toBeLessThan(100);
  });
});

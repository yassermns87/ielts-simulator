import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ArrowLeft, AudioLines, Loader2, Mic, RefreshCw } from 'lucide-react';
import type { SpeakingSection } from '../../content/schema';
import { getRecordings, saveAttempt, type Attempt } from '../../storage/db';
import { formatBand } from '../../scoring/bands';
import { formatClock } from '../../exam/useCountdown';
import { SPEAKING_CRITERIA } from '../../grading/rubrics';
import type { Grading } from '../../grading/feedback';
import { assessPronunciation, gradeSpeaking, graderHealth } from '../../grading/api';
import { combineMetrics, pronunciationBand, PRON_TABLE, weakWords, withPronunciation, type PronMetrics, type PronunciationResult } from '../../grading/pronunciation';
import { recordingToWavPieces } from '../../speaking/wav';
import { FeedbackView } from '../../grading/FeedbackView';
import { SelfAssessment } from '../../grading/SelfAssessment';
import { usePrefs } from '../../prefs/PrefsProvider';
import { answerSteps, buildScript, spokenQuestion } from '../../speaking/script';
import { EstimatedBanner } from '../writing/WritingResult';
import type { SpeakingState } from './SpeakingExam';

type Status = { kind: 'idle' } | { kind: 'grading' } | { kind: 'failed'; message: string };
type PronStatus = { kind: 'idle' } | { kind: 'running'; done: number; total: number } | { kind: 'failed'; message: string };

const TRANSCRIPT_ERRORS: Record<string, string> = {
  unsupported: 'Automatic transcription is not available in this browser.',
  'not-allowed': 'The browser did not allow speech recognition.',
  network: 'The browser speech service could not be reached.',
  'service-not-allowed': 'The browser speech service is turned off.',
};

function Score({ label, value }: { label: string; value?: number }) {
  if (value === undefined) return null;
  return (
    <li className="grid grid-cols-[8rem_1fr_3rem] items-center gap-2 text-sm">
      <span>{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <span className="block h-full rounded-full bg-series" style={{ width: `${Math.min(100, value)}%` }} />
      </span>
      <span className="text-right font-bold tabular-nums">{Math.round(value)}</span>
    </li>
  );
}

/** Pronunciation measured from the audio: band, Azure scores (0–100) and words to practise. */
function PronunciationCard({ pron, status, available, onRun, canRun }: {
  pron?: PronunciationResult; status: PronStatus; available: boolean | null; onRun: () => void; canRun: boolean;
}) {
  if (!pron && !available) return null;
  const words = pron ? weakWords(pron.overall) : [];
  return (
    <section aria-label="Pronunciation from audio" className="rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="flex items-center gap-2 font-bold"><AudioLines size={18} aria-hidden="true" /> Pronunciation (from your audio)</h3>
        {pron && <span className="rounded bg-accent-soft px-2 py-0.5 font-bold text-accent">Band {formatBand(pron.band)}</span>}
        {available && canRun && status.kind !== 'running' && (
          <button type="button" onClick={onRun} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-bold">
            <RefreshCw size={15} aria-hidden="true" /> {pron ? 'Analyse again' : 'Analyse my pronunciation'}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-muted">Your recordings are sent to Azure AI Speech for this analysis{pron ? ` (${pron.locale}${pron.overall.prosody === undefined ? ', no prosody score for this accent setting' : ''})` : ''}.</p>
      {status.kind === 'running' && (
        <p role="status" className="mt-3 inline-flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm">
          <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Analysing recording {status.done + 1} of {status.total}…
        </p>
      )}
      {status.kind === 'failed' && <p role="alert" className="mt-3 text-sm"><strong className="text-wrong">Pronunciation analysis failed.</strong> {status.message}</p>}
      {pron && (
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div>
            <p className="text-sm font-bold">Scores out of 100</p>
            <ul className="mt-2 space-y-2">
              <Score label="Overall" value={pron.overall.pron} />
              <Score label="Accuracy" value={pron.overall.accuracy} />
              <Score label="Fluency" value={pron.overall.fluency} />
              <Score label="Prosody" value={pron.overall.prosody} />
              <Score label="Completeness" value={pron.overall.completeness} />
            </ul>
            <details className="mt-3 text-xs text-muted">
              <summary className="cursor-pointer">How the band is estimated</summary>
              <p className="mt-1">There is no official conversion. This app uses an approximate table on the overall score:</p>
              <p className="mt-1">{PRON_TABLE.map(([min, b]) => `${min}+ → ${b}`).join(' · ')}</p>
            </details>
          </div>
          <div>
            <p className="text-sm font-bold">Words to practise</p>
            {words.length ? (
              <ul className="mt-2 flex flex-wrap gap-2">
                {words.map((w) => (
                  <li key={w.word} className="rounded-md border border-border bg-bg px-2 py-1 text-sm">
                    <span className="font-bold">{w.word}</span> <span className="text-muted tabular-nums">{Math.round(w.accuracy)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">No word was marked as poorly pronounced.</p>}
          </div>
        </div>
      )}
    </section>
  );
}

export function SpeakingResult({ attempt: initial, data, testTitle }: { attempt: Attempt; data: SpeakingSection; testTitle: string }) {
  const { explanationLang } = usePrefs();
  const [attempt, setAttempt] = useState(initial);
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;
  const state = (attempt.state ?? {}) as Partial<SpeakingState>;
  const [transcripts, setTranscripts] = useState<Record<string, string>>(state.transcripts ?? {});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [edited, setEdited] = useState(false);
  const [pronStatus, setPronStatus] = useState<PronStatus>({ kind: 'idle' });
  const [pronAvailable, setPronAvailable] = useState<boolean | null>(null);
  const steps = useMemo(() => answerSteps(buildScript(data)), [data]);
  const grading = state.grading;
  const started = useRef(false);

  useEffect(() => {
    let created: string[] = [];
    void getRecordings(attempt.id).then((recs) => {
      const m: Record<string, string> = {};
      for (const r of recs) m[r.stepId] = URL.createObjectURL(r.blob);
      created = Object.values(m);
      setUrls(m);
    });
    return () => created.forEach((u) => URL.revokeObjectURL(u));
  }, [attempt.id]);

  const update = useCallback(async (patch: Partial<SpeakingState>, band?: number) => {
    const cur = attemptRef.current;
    const next: Attempt = { ...cur, state: { ...(cur.state as SpeakingState), ...patch }, ...(band !== undefined ? { band } : {}) };
    attemptRef.current = next;
    setAttempt(next);
    await saveAttempt(next);
  }, []);

  const answered = steps.filter((s) => (state.durations ?? {})[s.id] !== undefined);
  const withText = answered.filter((s) => transcripts[s.id]?.trim());

  const pron = state.pronunciation;

  /** Sends each recording (as WAV pieces) to Azure Speech through the server, then combines the scores. */
  const runPronunciation = useCallback(async (): Promise<PronunciationResult | null> => {
    const recs = (await getRecordings(attemptRef.current.id)).filter((r) => (state.durations ?? {})[r.stepId] !== undefined);
    if (!recs.length) return null;
    const answersMetrics: Record<string, PronMetrics> = {};
    let locale = '';
    for (let i = 0; i < recs.length; i++) {
      setPronStatus({ kind: 'running', done: i, total: recs.length });
      let pieces;
      try {
        pieces = await recordingToWavPieces(recs[i].blob);
      } catch {
        setPronStatus({ kind: 'failed', message: 'This browser could not decode a recording for analysis.' });
        return null;
      }
      if (!pieces.length) continue;
      const r = await assessPronunciation(pieces);
      if (!r.ok) {
        setPronStatus({ kind: 'failed', message: r.message });
        return null;
      }
      locale = r.locale;
      if (r.metrics) answersMetrics[recs[i].stepId] = r.metrics;
    }
    const overall = combineMetrics(Object.values(answersMetrics));
    if (!overall) {
      setPronStatus({ kind: 'failed', message: 'No speech could be assessed in your recordings.' });
      return null;
    }
    const result: PronunciationResult = { locale, analysedAt: Date.now(), answers: answersMetrics, overall, band: pronunciationBand(overall.pron) };
    const cur = (attemptRef.current.state ?? {}) as SpeakingState;
    const g = cur.grading?.source === 'ai' ? withPronunciation(cur.grading, result, cur.grading.lang ?? explanationLang) : cur.grading;
    await update({ pronunciation: result, ...(g ? { grading: g } : {}) }, g?.band);
    setPronStatus({ kind: 'idle' });
    return result;
  }, [state.durations, update, explanationLang]);

  const runAi = useCallback(async (measured?: PronunciationResult | null) => {
    setStatus({ kind: 'grading' });
    const p = measured ?? ((attemptRef.current.state ?? {}) as SpeakingState).pronunciation ?? null;
    const r = await gradeSpeaking({
      lang: explanationLang,
      answers: withText.map((s) => ({
        part: s.part,
        question: s.kind === 'longTurn' ? `${data.part2.topic} (Part 2 long turn)` : spokenQuestion(s.text),
        transcript: transcripts[s.id],
        seconds: (state.durations ?? {})[s.id] ?? 0,
      })),
      ...(p ? { pronunciation: { band: p.band, pron: p.overall.pron, accuracy: p.overall.accuracy, fluency: p.overall.fluency, prosody: p.overall.prosody, weakWords: weakWords(p.overall).map((w) => w.word) } } : {}),
    });
    if (r.ok) {
      let g: Grading = { ...r.result, source: 'ai', lang: explanationLang, gradedAt: Date.now() };
      if (p) g = withPronunciation(g, p, explanationLang);
      await update({ grading: g, transcripts }, g.band);
      setEdited(false);
      setStatus({ kind: 'idle' });
    } else setStatus({ kind: 'failed', message: r.message });
  }, [explanationLang, withText, transcripts, data.part2.topic, state.durations, update]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void graderHealth().then(async (h) => {
      setReachable(h.reachable);
      setPronAvailable(Boolean(h.pronunciation));
      let measured: PronunciationResult | null = pron ?? null;
      if (h.reachable && h.pronunciation && !pron && answered.length) measured = await runPronunciation();
      if (h.reachable && !grading && withText.length) void runAi(measured);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showSelf = !grading || grading.source === 'self';
  const selfNeeded = status.kind === 'failed' || reachable === false || withText.length === 0 || grading?.source === 'self';

  return (
    <div>
      <Link to="/" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text"><ArrowLeft size={16} aria-hidden="true" /> All tests</Link>
      <header className="mt-4 flex flex-wrap items-center gap-3">
        <span className="grid size-11 place-items-center rounded-lg bg-accent-soft text-accent"><Mic size={24} aria-hidden="true" /></span>
        <div>
          <h1 className="text-2xl font-bold">Speaking result</h1>
          <p className="text-sm text-muted">
            {testTitle} · {new Date(attempt.submittedAt ?? attempt.updatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
            {attempt.mode === 'practice' && <span className="ml-2 rounded bg-surface-2 px-1.5 py-0.5 text-xs font-bold uppercase">Practice score</span>}
          </p>
        </div>
      </header>
      <EstimatedBanner />

      <section aria-label="Score" className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-5">
          <p className="text-sm text-muted">Speaking band (estimate)</p>
          <p className="text-4xl font-bold text-accent">{grading ? formatBand(grading.band) : '—'}</p>
          {grading?.partial && <p className="mt-1 flex items-start gap-1 text-xs text-warn"><AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />Estimate on {grading.partial}.</p>}
        </div>
        <div className="rounded-xl border border-border bg-surface p-5">
          <p className="text-sm text-muted">Answers recorded</p>
          <p className="text-4xl font-bold tabular-nums">{answered.length}<span className="text-xl text-muted"> / {steps.length}</span></p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-5">
          <p className="text-sm text-muted">Test time</p>
          <p className="text-4xl font-bold tabular-nums">{formatClock(attempt.timeUsedSec ?? 0)}</p>
          <p className="text-xs text-muted">The real test lasts 11–14 minutes</p>
        </div>
      </section>

      <section aria-labelledby="answers" className="mt-10">
        <h2 id="answers" className="text-xl font-bold">Your answers</h2>
        <p className="mt-1 max-w-[75ch] text-sm text-muted">
          Listen to each track. The transcripts were made automatically: correct any recognition mistakes before grading, without improving your wording.
        </p>
        <ol className="mt-4 space-y-4">
          {steps.map((s) => {
            const dur = (state.durations ?? {})[s.id];
            const words = transcripts[s.id]?.trim() ? transcripts[s.id].trim().split(/\s+/).length : 0;
            const err = (state.transcriptErrors ?? {})[s.id];
            return (
              <li key={s.id} className="rounded-xl border border-border bg-surface p-4">
                <p className="text-xs font-bold uppercase text-muted">Part {s.part}{s.kind === 'longTurn' ? ' · long turn' : ''}</p>
                <p className="mt-1 font-bold">{s.kind === 'longTurn' ? data.part2.topic : spokenQuestion(s.text)}</p>
                {dur === undefined ? (
                  <p className="mt-2 text-sm text-muted">Not answered.</p>
                ) : (
                  <>
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      {urls[s.id] ? (
                        <audio controls preload="metadata" src={urls[s.id]} className="h-10 min-w-64"
                          // Recordings made by MediaRecorder carry no duration: seek far once so the browser computes it.
                          onLoadedMetadata={(e) => {
                            const a = e.currentTarget;
                            if (a.duration !== Infinity) return;
                            a.ontimeupdate = () => { a.ontimeupdate = null; a.currentTime = 0; };
                            a.currentTime = 1e9;
                          }} />
                      ) : <span className="text-sm text-muted">Loading audio…</span>}
                      <span className="text-sm text-muted">{formatClock(dur)} · {words} words{dur > 0 && words ? ` · ${Math.round((words / dur) * 60)} words/min` : ''}</span>
                    </div>
                    <label className="mt-3 block text-sm font-bold">
                      Transcript
                      <textarea value={transcripts[s.id] ?? ''} rows={3} spellCheck={false}
                        onChange={(e) => { setTranscripts((t) => ({ ...t, [s.id]: e.target.value })); setEdited(true); }}
                        onBlur={() => void update({ transcripts })}
                        placeholder={err ? 'Type what you said, from the recording.' : ''}
                        className="mt-1 block w-full rounded-md border border-border bg-bg p-2 font-normal" />
                    </label>
                    {err && !transcripts[s.id]?.trim() && (
                      <p className="mt-1 text-sm text-warn">{TRANSCRIPT_ERRORS[err] ?? `Transcription failed (${err}).`} Type the transcript to have this answer assessed.</p>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="feedback" className="mt-10">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="feedback" className="text-xl font-bold">Feedback</h2>
          {reachable && withText.length > 0 && status.kind !== 'grading' && (
            <button type="button" onClick={() => void runAi()} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-bold">
              <RefreshCw size={15} aria-hidden="true" /> {grading?.source === 'ai' ? (edited ? 'Grade again with the corrected transcripts' : 'Grade again') : 'Grade with AI'}
            </button>
          )}
        </div>
        {pron ? (
          <p className="mt-2 flex items-start gap-2 rounded-lg bg-surface-2 p-3 text-sm">
            <AudioLines size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            Pronunciation is measured from your recordings by Azure Speech (the AI grader reads only the transcripts),
            so the band uses all four criteria.
          </p>
        ) : (
          <p className="mt-2 flex items-start gap-2 rounded-lg bg-surface-2 p-3 text-sm">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
            Pronunciation cannot be judged from a transcript. Without an audio analysis, pronunciation is not evaluated
            and the AI band is an estimate on the three other criteria.
            {pronAvailable === false && ' To measure it from your recordings, configure Azure Speech in .env.'}
          </p>
        )}

        <div className="mt-4 space-y-4">
          <PronunciationCard pron={pron} status={pronStatus} available={pronAvailable && reachable !== false}
            onRun={() => void runPronunciation()} canRun={answered.length > 0} />
          {pron && grading?.source === 'ai' && !grading.criteria.some((c) => c.criterion === 'pronunciation' && c.band !== null) && (
            <button type="button" onClick={() => void update({ grading: withPronunciation(grading, pron, grading.lang ?? explanationLang) }, withPronunciation(grading, pron, explanationLang).band)}
              className="rounded-lg border border-border px-3 py-1.5 text-sm font-bold">Add the measured pronunciation to the band</button>
          )}
          {status.kind === 'grading' && (
            <p role="status" className="inline-flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2">
              <Loader2 size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Grading your Speaking test… this can take a minute.
            </p>
          )}
          {status.kind === 'failed' && (
            <p role="alert" className="rounded-lg border border-wrong p-3 text-sm"><strong className="text-wrong">AI grading failed.</strong> {status.message} Your recordings and transcripts are kept: you can assess yourself with the band grid.</p>
          )}
          {reachable === false && <p className="text-sm">The grading server is not running, so there is no AI feedback. Start the app with <code className="font-mono">npm run dev</code>, or use the band grid.</p>}
          {withText.length === 0 && answered.length > 0 && <p className="text-sm">No transcript is available. Type your transcripts above for AI feedback, or use the band grid.</p>}
          {grading && <FeedbackView grading={grading} criteria={SPEAKING_CRITERIA} candidateText={withText.map((s) => transcripts[s.id]).join('\n\n')} candidateLabel="Your transcripts" />}
          {showSelf && selfNeeded && status.kind !== 'grading' && (
            <SelfAssessment criteria={SPEAKING_CRITERIA}
              initial={grading ?? (pron ? { source: 'self', band: 0, gradedAt: 0, criteria: [{ criterion: 'pronunciation', band: pron.band }] } : undefined)}
              intro={pron
                ? 'Listen to your recordings, then choose the band that best matches them for each criterion. Pronunciation starts at the band measured from your audio; you can change it.'
                : 'Listen to your recordings, then choose the band that best matches them for each criterion. You can judge your pronunciation here because you can hear yourself.'}
              onSave={(g) => void update({ grading: g }, g.band)} />
          )}
        </div>
      </section>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ArrowLeft, Loader2, PenLine, RefreshCw } from 'lucide-react';
import type { WritingSection } from '../../content/schema';
import { saveAttempt, type Attempt } from '../../storage/db';
import { formatBand, writingBand } from '../../scoring/bands';
import { formatClock } from '../../exam/useCountdown';
import { countEssayWords } from '../../scoring/wordCount';
import { WRITING_CRITERIA } from '../../grading/rubrics';
import type { Grading } from '../../grading/feedback';
import { gradeWriting, graderHealth } from '../../grading/api';
import { FeedbackView } from '../../grading/FeedbackView';
import { SelfAssessment } from '../../grading/SelfAssessment';
import { usePrefs } from '../../prefs/PrefsProvider';
import type { WritingState } from './WritingExam';

type TaskKey = '1' | '2';
type Status = { kind: 'idle' } | { kind: 'grading' } | { kind: 'failed'; message: string };

export function EstimatedBanner() {
  return (
    <p role="note" className="mt-4 flex items-center gap-2 rounded-lg border-2 border-warn px-4 py-2 font-bold text-warn">
      <AlertTriangle size={18} aria-hidden="true" /> Estimated band, not an official IELTS score.
    </p>
  );
}

export function WritingResult({ attempt: initialAttempt, data, testTitle }: { attempt: Attempt; data: WritingSection; testTitle: string }) {
  const { explanationLang } = usePrefs();
  const [attempt, setAttempt] = useState(initialAttempt);
  const state = (attempt.state ?? {}) as Partial<WritingState>;
  const texts = state.texts ?? { 1: '', 2: '' };
  const grading = state.grading ?? {};
  const [status, setStatus] = useState<Record<TaskKey, Status>>({ 1: { kind: 'idle' }, 2: { kind: 'idle' } });
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
  const started = useRef(false);
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;

  /** Stores one task's grading and the Writing estimate once both tasks are graded. */
  const store = useCallback(async (task: TaskKey, g: Grading) => {
    const cur = attemptRef.current;
    const st = (cur.state ?? {}) as WritingState;
    const all = { ...(st.grading ?? {}), [task]: g };
    const band = all[1] && all[2] ? writingBand(all[1].band, all[2].band) : undefined;
    const next: Attempt = { ...cur, state: { ...st, grading: all }, band };
    attemptRef.current = next;
    setAttempt(next);
    await saveAttempt(next);
  }, []);

  const runAi = useCallback(async (task: TaskKey) => {
    const text = texts[task];
    if (!text.trim()) return;
    setStatus((s) => ({ ...s, [task]: { kind: 'grading' } }));
    const r = await gradeWriting({ testId: attempt.testId, task: Number(task) as 1 | 2, response: text, lang: explanationLang });
    if (r.ok) {
      await store(task, { ...r.result, source: 'ai', lang: explanationLang, gradedAt: Date.now() });
      setStatus((s) => ({ ...s, [task]: { kind: 'idle' } }));
    } else {
      setStatus((s) => ({ ...s, [task]: { kind: 'failed', message: r.message } }));
    }
  }, [texts, attempt.testId, explanationLang, store]);

  // Grade automatically the first time the result is opened, if the server can.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // A task left empty scores 0 on every criterion.
    void (async () => {
      for (const t of ['1', '2'] as TaskKey[]) {
        if (!texts[t].trim() && !grading[t]) {
          await store(t, { source: 'self', band: 0, gradedAt: Date.now(), criteria: WRITING_CRITERIA(Number(t) as 1 | 2).map((c) => ({ criterion: c.key, band: 0 })), summary: 'No answer was written.' });
        }
      }
    })();
    void graderHealth().then((h) => {
      setAiAvailable(h.reachable);
      if (!h.reachable) return;
      for (const t of ['1', '2'] as TaskKey[]) if (!grading[t] && texts[t].trim()) void runAi(t);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const both = grading[1] && grading[2];
  const estimate = both ? writingBand(grading[1]!.band, grading[2]!.band) : null;

  return (
    <div>
      <Link to="/" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft size={16} aria-hidden="true" /> All tests
      </Link>
      <header className="mt-4 flex flex-wrap items-center gap-3">
        <span className="grid size-11 place-items-center rounded-lg bg-accent-soft text-accent"><PenLine size={24} aria-hidden="true" /></span>
        <div>
          <h1 className="text-2xl font-bold">Writing result</h1>
          <p className="text-sm text-muted">
            {testTitle} · {new Date(attempt.submittedAt ?? attempt.updatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
            {attempt.mode === 'practice' && <span className="ml-2 rounded bg-surface-2 px-1.5 py-0.5 text-xs font-bold uppercase">Practice score</span>}
          </p>
        </div>
      </header>
      <EstimatedBanner />

      <section aria-label="Score" className="mt-6 grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-5 sm:col-span-1">
          <p className="text-sm text-muted">Writing band (estimate)</p>
          <p className="text-4xl font-bold text-accent">{estimate !== null ? formatBand(estimate) : '—'}</p>
          <p className="text-xs text-muted">(Task 1 + 2 × Task 2) ÷ 3, to the nearest half band</p>
        </div>
        {data.tasks.map((t) => {
          const g = grading[String(t.number) as TaskKey];
          return (
            <div key={t.number} className="rounded-xl border border-border bg-surface p-5">
              <p className="text-sm text-muted">Task {t.number}</p>
              <p className="text-4xl font-bold">{g ? formatBand(g.band) : '—'}</p>
              <p className="text-xs text-muted">{countEssayWords(texts[String(t.number) as TaskKey])} words · minimum {t.minWords}</p>
            </div>
          );
        })}
        <div className="rounded-xl border border-border bg-surface p-5">
          <p className="text-sm text-muted">Time used</p>
          <p className="text-4xl font-bold tabular-nums">{formatClock(attempt.timeUsedSec ?? 0)}</p>
          <p className="text-xs text-muted">of {formatClock(data.durationMinutes * 60)}</p>
        </div>
      </section>

      {aiAvailable === false && (
        <p className="mt-4 rounded-lg border border-border bg-surface p-3 text-sm">
          The grading server is not running, so there is no AI feedback. Your answers are saved: use the band grid below,
          or start the app with <code className="font-mono">npm run dev</code> and open this page again.
        </p>
      )}

      {data.tasks.map((t) => {
        const k = String(t.number) as TaskKey;
        const g = grading[k];
        const st = status[k];
        const criteria = WRITING_CRITERIA(t.number);
        return (
          <section key={t.number} aria-labelledby={`task-${t.number}`} className="mt-10">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id={`task-${t.number}`} className="text-xl font-bold">Task {t.number}</h2>
              {g && <span className="rounded bg-accent-soft px-2 py-0.5 font-bold text-accent">Band {formatBand(g.band)}</span>}
              {g?.source === 'ai' && g.lang && g.lang !== explanationLang && (
                <span className="text-sm text-muted">Feedback in {g.lang === 'fr' ? 'French' : 'English'}.</span>
              )}
              {aiAvailable && texts[k].trim() && st.kind !== 'grading' && (
                <button type="button" onClick={() => void runAi(k)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-bold">
                  <RefreshCw size={15} aria-hidden="true" /> {g?.source === 'ai' ? 'Grade again' : 'Grade with AI'}
                </button>
              )}
            </div>
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-muted">Task question</summary>
              <p className="mt-2 max-w-[75ch] whitespace-pre-wrap">{t.prompt}</p>
            </details>

            {!texts[k].trim() ? (
              <p className="mt-4 text-muted">No answer was written for this task (band 0).</p>
            ) : (
              <div className="mt-4 space-y-4">
                {st.kind === 'grading' && (
                  <p role="status" className="inline-flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2">
                    <Loader2 size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Grading Task {t.number}… this can take a minute.
                  </p>
                )}
                {st.kind === 'failed' && (
                  <p role="alert" className="rounded-lg border border-wrong p-3 text-sm">
                    <strong className="text-wrong">AI grading failed.</strong> {st.message} Your answer is kept: you can assess it with the band grid below.
                  </p>
                )}
                {g && <FeedbackView grading={g} criteria={criteria} candidateText={texts[k]} />}
                {(!g || g.source === 'self') && st.kind !== 'grading' && (aiAvailable === false || st.kind === 'failed' || g?.source === 'self') && (
                  <>
                    {!g && (
                      <details open className="rounded-xl border border-border bg-bg p-4">
                        <summary className="cursor-pointer font-bold">Your answer ({countEssayWords(texts[k])} words)</summary>
                        <p className="mt-3 whitespace-pre-wrap font-serif leading-relaxed">{texts[k]}</p>
                      </details>
                    )}
                    <SelfAssessment criteria={criteria} initial={g} onSave={(x) => void store(k, x)}
                      intro="Read your answer, then choose the band that best matches it for each criterion." />
                  </>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

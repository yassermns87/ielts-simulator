import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, CheckCircle2, PenLine } from 'lucide-react';
import type { WritingSection } from '../../content/schema';
import { saveAttempt, type Attempt } from '../../storage/db';
import { useCountdown } from '../../exam/useCountdown';
import { ExamTopBar, useExamFont } from '../../exam/ExamTopBar';
import { QuestionNavBar } from '../../exam/QuestionNavBar';
import { SubmitDialog } from '../../exam/SubmitDialog';
import { SplitPane } from '../../exam/SplitPane';
import { ZoomableImage } from '../../exam/ZoomableImage';
import { countEssayWords } from '../../scoring/wordCount';
import type { Grading } from '../../grading/feedback';

/** What a Writing attempt saves. */
export interface WritingState {
  texts: Record<'1' | '2', string>;
  current: 1 | 2;
  /** Seconds spent on each task (time with that task open). */
  timeOnTask: Record<'1' | '2', number>;
  grading?: Partial<Record<'1' | '2', Grading>>;
}

interface Props {
  attempt: Attempt;
  data: WritingSection;
  testTitle: string;
}

export function WritingExam({ attempt, data, testTitle }: Props) {
  const navigate = useNavigate();
  const practice = attempt.mode === 'practice';
  const saved = (attempt.state ?? {}) as Partial<WritingState>;
  const [texts, setTexts] = useState<Record<'1' | '2', string>>(saved.texts ?? { 1: '', 2: '' });
  const [current, setCurrent] = useState<1 | 2>(saved.current ?? 1);
  const [timeOnTask, setTimeOnTask] = useState<Record<'1' | '2', number>>(saved.timeOnTask ?? { 1: 0, 2: 0 });
  const [tab, setTab] = useState<'left' | 'right'>('right');
  const [paused, setPaused] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [font, fontIndex, changeFont] = useExamFont();
  const submitted = useRef(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const duration = data.durationMinutes * 60;
  const task = data.tasks.find((t) => t.number === current) ?? data.tasks[0];
  const key = String(current) as '1' | '2';

  const stateRef = useRef<WritingState>({ texts, current, timeOnTask });
  stateRef.current = { texts, current, timeOnTask };
  const remainingRef = useRef(attempt.remainingSec ?? duration);

  const persist = useCallback(async (extra: Partial<Attempt> = {}) => {
    await saveAttempt({ ...attempt, state: stateRef.current, remainingSec: remainingRef.current, ...extra });
    setSavedAt(Date.now());
  }, [attempt]);

  const submit = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    await persist({ status: 'submitted', submittedAt: Date.now(), timeUsedSec: duration - remainingRef.current });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    navigate(`/result/${attempt.id}`, { replace: true });
  }, [persist, duration, navigate, attempt.id]);

  const remaining = useCountdown(attempt.remainingSec ?? duration, !paused, () => void submit());
  remainingRef.current = remaining;

  // Time spent on the open task (for the 20 / 40 minute advice).
  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => setTimeOnTask((t) => ({ ...t, [key]: t[key] + 1 })), 1000);
    return () => window.clearInterval(id);
  }, [paused, key]);

  // Autosave: shortly after typing stops, every 5 s, and when the page is hidden.
  useEffect(() => {
    if (submitted.current) return;
    const t = window.setTimeout(() => void persist(), 600);
    return () => window.clearTimeout(t);
  }, [texts, current, persist]);
  useEffect(() => {
    const id = window.setInterval(() => !submitted.current && void persist(), 5000);
    const hide = () => !submitted.current && void persist();
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [persist]);

  const go = (n: number) => {
    setCurrent(n === 2 ? 2 : 1);
    setTab('right');
    requestAnimationFrame(() => editorRef.current?.focus());
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); go(2); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const words = countEssayWords(texts[key]);
  const enough = words >= task.minWords;
  const minutes = Math.floor(timeOnTask[key] / 60);
  const overTime = minutes >= task.suggestedMinutes;
  const shortTasks = data.tasks.filter((t) => countEssayWords(texts[String(t.number) as '1' | '2']) < t.minWords);

  return (
    <div className="flex h-dvh flex-col bg-bg" style={{ fontSize: font }}>
      <ExamTopBar icon={PenLine} title="Writing" subtitle={testTitle} remaining={remaining} paused={paused}
        mode={attempt.mode} fontIndex={fontIndex} onFont={changeFont}
        onPause={practice ? () => setPaused((p) => !p) : undefined}
        onSubmit={() => setConfirming(true)}>
        <span className="text-xs text-muted" aria-live="polite">{savedAt ? 'Saved' : ''}</span>
      </ExamTopBar>

      <div className="relative flex min-h-0 flex-1">
        <SplitPane tab={tab} onTab={setTab} leftLabel={`Task ${current}`} rightLabel="Your answer"
          left={
            <article className="mx-auto max-w-[75ch] px-5 py-6">
              <p className="font-sans text-sm font-bold uppercase tracking-wide text-muted">Writing Task {current}</p>
              <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-sm">
                You should spend about <strong>{task.suggestedMinutes} minutes</strong> on this task.
                Write at least <strong>{task.minWords} words</strong>.
              </p>
              <div className="mt-4 whitespace-pre-wrap font-serif leading-relaxed">{task.prompt}</div>
              {task.figures.map((f) => (
                <ZoomableImage key={f.src} src={`/content/tests/${attempt.testId}/${f.src}`} alt={f.alt} className="mt-4" />
              ))}
            </article>
          }
          right={
            <div className="flex h-full min-h-[60vh] flex-col px-5 py-6">
              <label htmlFor="essay" className="font-sans font-bold">Task {current} answer</label>
              <textarea id="essay" ref={editorRef} value={texts[key]}
                onChange={(e) => setTexts((t) => ({ ...t, [key]: e.target.value }))}
                // No spell checking, correction or suggestions, as in the real test.
                spellCheck={false} autoCorrect="off" autoCapitalize="off" autoComplete="off"
                data-gramm="false" data-gramm_editor="false" data-enable-grammarly="false" data-lt-active="false"
                className="mt-2 min-h-0 flex-1 resize-none rounded-lg border-2 border-border bg-surface p-4 leading-relaxed text-text focus:border-accent" />
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" aria-live="polite">
                <span className={`inline-flex items-center gap-1 font-bold ${enough ? 'text-correct' : 'text-text'}`}>
                  {enough ? <CheckCircle2 size={16} aria-hidden="true" /> : null}
                  Words: {words}
                </span>
                <span className="text-muted">{enough ? `Minimum of ${task.minWords} reached` : `${task.minWords - words} more to reach ${task.minWords}`}</span>
                <span className={`ml-auto ${overTime ? 'inline-flex items-center gap-1 text-warn' : 'text-muted'}`}>
                  {overTime && <AlertTriangle size={15} aria-hidden="true" />}
                  {minutes} min on this task (suggested {task.suggestedMinutes})
                </span>
              </div>
            </div>
          } />

        {paused && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-bg">
            <div className="text-center">
              <p className="text-xl font-bold">Paused</p>
              <button type="button" autoFocus onClick={() => setPaused(false)} className="mt-4 rounded-lg bg-accent px-5 py-2 font-bold text-on-accent">Resume</button>
            </div>
          </div>
        )}
      </div>

      <QuestionNavBar
        parts={data.tasks.map((t) => ({ title: `Task ${t.number}`, numbers: [t.number] }))}
        current={current}
        isAnswered={(n) => countEssayWords(texts[String(n) as '1' | '2']) > 0}
        flagged={new Set()}
        onGo={go}
        onToggleFlag={() => {}}
        hideFlag />

      <SubmitDialog open={confirming}
        unanswered={data.tasks.filter((t) => !texts[String(t.number) as '1' | '2'].trim()).map((t) => t.number)}
        flagged={[]}
        unansweredLabel="task"
        note={shortTasks.length ? `Under the minimum length: ${shortTasks.map((t) => `Task ${t.number} (${countEssayWords(texts[String(t.number) as '1' | '2'])}/${t.minWords} words)`).join(', ')}.` : undefined}
        onCancel={() => setConfirming(false)} onConfirm={() => { setConfirming(false); void submit(); }} />
    </div>
  );
}

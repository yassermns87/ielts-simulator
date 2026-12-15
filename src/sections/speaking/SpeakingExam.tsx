import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, Eye, EyeOff, Mic, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import type { SpeakingSection } from '../../content/schema';
import { saveAttempt, saveRecording, type Attempt } from '../../storage/db';
import { ExamTopBar, useExamFont } from '../../exam/ExamTopBar';
import { QuestionNavBar } from '../../exam/QuestionNavBar';
import { AnswerRecorder, LiveTranscriber, openMic, problemOf, speak, voicesReady, type MicProblem } from '../../speaking/media';
import { answerSteps, buildScript, spokenQuestion, type Step } from '../../speaking/script';
import type { Grading } from '../../grading/feedback';
import type { PronunciationResult } from '../../grading/pronunciation';

/** What a Speaking attempt saves (audio tracks are stored separately, one per answer). */
export interface SpeakingState {
  stepIndex: number;
  transcripts: Record<string, string>;
  /** Why a transcript is missing, per answer (e.g. "unsupported", "network"). */
  transcriptErrors: Record<string, string>;
  durations: Record<string, number>;
  notes: string;
  elapsedSec: number;
  grading?: Grading;
  /** Pronunciation measured from the recordings (Azure Speech), when configured. */
  pronunciation?: PronunciationResult;
}

type Phase = 'ready' | 'speaking' | 'answering' | 'prep' | 'saving' | 'error';

/** Countdown to a deadline; calls onDone once when it reaches zero. */
function useDeadline(deadline: number | null, onDone: () => void): number | null {
  const [now, setNow] = useState(() => Date.now());
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (deadline === null) return;
    let fired = false;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (!fired && t >= deadline) { fired = true; doneRef.current(); }
    }, 200);
    return () => window.clearInterval(id);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function SpeakingExam({ attempt, data, testTitle }: { attempt: Attempt; data: SpeakingSection; testTitle: string }) {
  const navigate = useNavigate();
  const practice = attempt.mode === 'practice';
  const steps = useMemo(() => buildScript(data), [data]);
  const answers = useMemo(() => answerSteps(steps), [steps]);
  const saved = (attempt.state ?? {}) as Partial<SpeakingState>;

  const [stepIndex, setStepIndex] = useState(Math.min(saved.stepIndex ?? 0, steps.length - 1));
  const [transcripts, setTranscripts] = useState<Record<string, string>>(saved.transcripts ?? {});
  const [transcriptErrors, setTranscriptErrors] = useState<Record<string, string>>(saved.transcriptErrors ?? {});
  const [durations, setDurations] = useState<Record<string, number>>(saved.durations ?? {});
  const [notes, setNotes] = useState(saved.notes ?? '');
  const [phase, setPhase] = useState<Phase>('ready');
  const [problem, setProblem] = useState<MicProblem | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [answerStartedAt, setAnswerStartedAt] = useState<number | null>(null);
  const [live, setLive] = useState('');
  const [showText, setShowText] = useState(practice);
  const [noVoice, setNoVoice] = useState(false);
  const [font, fontIndex, changeFont] = useExamFont();

  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<AnswerRecorder | null>(null);
  const trRef = useRef<LiveTranscriber | null>(null);
  const cancelSpeech = useRef<() => void>(() => {});
  const runRef = useRef(0);
  const finishing = useRef(false);
  const submitted = useRef(false);
  const elapsedRef = useRef(saved.elapsedSec ?? 0);

  const step: Step = steps[stepIndex];
  const stateNow = (): SpeakingState => ({ stepIndex, transcripts, transcriptErrors, durations, notes, elapsedSec: elapsedRef.current });
  const stateRef = useRef(stateNow);
  stateRef.current = stateNow;

  const persist = useCallback((extra: Partial<Attempt> = {}, override: Partial<SpeakingState> = {}) =>
    saveAttempt({ ...attempt, state: { ...stateRef.current(), ...override }, remainingSec: undefined, ...extra }), [attempt]);

  // Test time (only while the test runs).
  useEffect(() => {
    if (phase === 'ready' || phase === 'error') return;
    const id = window.setInterval(() => { elapsedRef.current += 1; }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => { void persist(); }, [stepIndex, transcripts, notes, persist]);
  useEffect(() => {
    const hide = () => !submitted.current && void persist();
    window.addEventListener('pagehide', hide);
    return () => window.removeEventListener('pagehide', hide);
  }, [persist]);

  // Release the microphone and stop the voice when leaving.
  useEffect(() => () => {
    runRef.current++;
    cancelSpeech.current();
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  const submit = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    await persist({ status: 'submitted', submittedAt: Date.now(), timeUsedSec: elapsedRef.current });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    navigate(`/result/${attempt.id}`, { replace: true });
  }, [persist, navigate, attempt.id]);

  const next = useCallback(() => {
    setDeadline(null);
    setStepIndex((i) => Math.min(i + 1, steps.length - 1));
  }, [steps.length]);

  const say = useCallback(async (text: string, run: number) => {
    setPhase('speaking');
    const s = speak(text);
    cancelSpeech.current = s.cancel;
    await s.done;
    return runRef.current === run;
  }, []);

  const startAnswer = useCallback((maxSec: number) => {
    const stream = streamRef.current;
    if (!stream) return;
    finishing.current = false;
    const rec = new AnswerRecorder(stream);
    const tr = new LiveTranscriber(setLive);
    recRef.current = rec;
    trRef.current = tr;
    setLive('');
    rec.start();
    tr.start();
    setAnswerStartedAt(Date.now());
    setDeadline(Date.now() + maxSec * 1000);
    setPhase('answering');
  }, []);

  /** Stops the answer, saves the track and transcript, then moves on. */
  const finishAnswer = useCallback(async () => {
    if (finishing.current || (step.kind !== 'question' && step.kind !== 'longTurn')) return;
    finishing.current = true;
    setDeadline(null);
    setPhase('saving');
    const [{ blob, durationSec }, text] = await Promise.all([recRef.current!.stop(), trRef.current!.stop()]);
    const err = trRef.current!.error;
    await saveRecording({ attemptId: attempt.id, stepId: step.id, blob, mime: blob.type, durationSec });
    setTranscripts((t) => ({ ...t, [step.id]: text }));
    setDurations((d) => ({ ...d, [step.id]: durationSec }));
    setTranscriptErrors((e) => {
      const n = { ...e };
      if (err && !text) n[step.id] = err; else delete n[step.id];
      return n;
    });
    next();
  }, [step, attempt.id, next]);

  /** Discards the answer in progress and runs the step again (the examiner repeats the question). */
  const restartStep = async () => {
    runRef.current++;
    cancelSpeech.current();
    if (recRef.current) await recRef.current.stop();
    if (trRef.current) await trRef.current.stop();
    finishing.current = false;
    setDeadline(null);
    void runStep(stepIndex);
  };

  const runStep = useCallback(async (i: number) => {
    const run = ++runRef.current;
    const s = steps[i];
    if (s.kind === 'say') {
      if (await say(s.text, run)) next();
    } else if (s.kind === 'question') {
      if (await say(spokenQuestion(s.text), run)) startAnswer(s.maxSec);
    } else if (s.kind === 'prep') {
      setPhase('prep');
      setDeadline(Date.now() + s.seconds * 1000);
    } else if (s.kind === 'longTurn') {
      startAnswer(s.maxSec);
    } else {
      setPhase('saving');
      await submit();
    }
  }, [steps, say, next, startAnswer, submit]);

  // Each new step runs once the test has started.
  const started = phase !== 'ready' && phase !== 'error';
  useEffect(() => {
    if (started) void runStep(stepIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex]);

  const left = useDeadline(deadline, () => {
    if (step.kind === 'prep') next();
    else void finishAnswer();
  });

  /** The click that starts the test also unlocks speech and audio in the browser. */
  const begin = async () => {
    setProblem(null);
    try {
      streamRef.current ??= await openMic();
    } catch (e) {
      setProblem(problemOf(e));
      setPhase('error');
      return;
    }
    setNoVoice(!(await voicesReady()));
    setPhase('speaking');
    void runStep(stepIndex);
  };

  // ------------------------------------------------------------ view
  const inPart2 = step.part === 2 && ['p2-intro', 'p2-prep', 'p2-go', 'p2-talk'].includes(step.id);
  const answered = (n: number) => {
    const a = answers.find((x) => x.index === n);
    return !!a && durations[a.id] !== undefined;
  };
  const navParts = ([1, 2, 3] as const).map((p) => ({ title: `Part ${p}`, numbers: answers.filter((a) => a.part === p).map((a) => a.index) })).filter((p) => p.numbers.length);
  const currentNumber = (step.kind === 'question' || step.kind === 'longTurn') ? step.index
    : answers.find((a) => steps.indexOf(a) > stepIndex)?.index ?? answers[answers.length - 1]?.index ?? 1;
  const minLeft = step.kind === 'longTurn' && answerStartedAt ? Math.max(0, step.minSec - Math.floor((Date.now() - answerStartedAt) / 1000)) : 0;
  const canFinish = phase === 'answering' && (practice || step.kind !== 'longTurn' || minLeft === 0);
  const clockNote = phase === 'answering' ? 'to answer' : phase === 'prep' ? 'to prepare' : phase === 'speaking' ? 'examiner speaking' : undefined;
  const questionText = step.kind === 'question' ? step.text : step.kind === 'say' ? step.text : null;

  return (
    <div className="flex h-dvh flex-col bg-bg" style={{ fontSize: font }}>
      <ExamTopBar icon={Mic} title="Speaking" subtitle={testTitle} remaining={phase === 'answering' || phase === 'prep' ? left : null}
        clockNote={clockNote} paused={false} urgency={[20, 10]} mode={attempt.mode} fontIndex={fontIndex} onFont={changeFont}
        onSubmit={() => { if (window.confirm('End the Speaking test now? Questions not answered yet will be left out.')) void submit(); }}>
        <span className="rounded-md bg-surface-2 px-2 py-1 text-sm font-bold">Part {step.part}</span>
      </ExamTopBar>

      <main className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-5 py-8">
          {/* Examiner */}
          <section aria-label="Examiner" className="rounded-xl border border-border bg-surface p-5">
            <div className="flex items-center gap-3">
              <span className={`grid size-10 place-items-center rounded-full ${phase === 'speaking' ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted'}`}>
                <Volume2 size={20} aria-hidden="true" />
              </span>
              <div className="flex-1">
                <p className="font-bold">Examiner</p>
                <p className="text-sm text-muted" aria-live="polite">
                  {phase === 'speaking' ? 'Speaking…' : phase === 'answering' ? 'Listening to you' : phase === 'prep' ? 'Waiting while you prepare' : phase === 'saving' ? 'Saving your answer…' : ''}
                </p>
              </div>
              {questionText && (
                <button type="button" onClick={() => setShowText((s) => !s)} aria-pressed={showText}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-sm font-bold">
                  {showText ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />} {showText ? 'Hide text' : 'Show text'}
                </button>
              )}
            </div>
            {questionText && (showText || noVoice) && (
              <p className="mt-3 text-[1.15em] leading-relaxed">{step.kind === 'question' ? spokenQuestion(questionText) : questionText}</p>
            )}
            {noVoice && <p className="mt-2 text-sm text-warn">No English voice in this browser: read the examiner’s words above.</p>}
          </section>

          {/* Part 2 cue card and notes */}
          {inPart2 && (
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <section aria-label="Cue card" className="rounded-xl border-2 border-text bg-surface p-5">
                <p className="font-bold">{data.part2.topic}</p>
                <p className="mt-3">You should say:</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">{data.part2.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
                {data.part2.closing && <p className="mt-2">{data.part2.closing}</p>}
              </section>
              <label className="flex flex-col rounded-xl border border-border bg-surface p-4">
                <span className="font-bold">Your notes</span>
                <span className="text-sm text-muted">{step.kind === 'prep' ? 'You have one minute to make notes.' : 'Your notes stay here while you talk.'}</span>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} readOnly={step.kind !== 'prep'} spellCheck={false}
                  className="mt-2 min-h-40 flex-1 rounded-md border border-border bg-bg p-2" autoFocus={step.kind === 'prep'} />
              </label>
            </div>
          )}

          {/* Candidate */}
          {(phase === 'answering' || phase === 'prep' || phase === 'saving') && (
            <section aria-label="Your answer" className="mt-5 rounded-xl border border-border bg-surface p-5">
              {phase === 'prep' && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="font-bold">Preparation time</p>
                  <button type="button" onClick={next} className="ml-auto rounded-lg border border-border px-3 py-1.5 text-sm font-bold">I'm ready to speak</button>
                </div>
              )}
              {phase === 'answering' && (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-2 font-bold text-wrong">
                      <span className="size-3 animate-pulse rounded-full bg-wrong motion-reduce:animate-none" aria-hidden="true" /> Recording
                    </span>
                    {step.kind === 'longTurn' && minLeft > 0 && !practice && (
                      <span className="text-sm text-muted">Keep talking: you can finish in {minLeft} s.</span>
                    )}
                    <div className="ml-auto flex gap-2">
                      {(step.kind === 'question' && step.part !== 2) && (
                        <button type="button" onClick={restartStep} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-bold">
                          <RotateCcw size={15} aria-hidden="true" /> {practice ? 'Restart answer' : 'Repeat the question'}
                        </button>
                      )}
                      <button type="button" onClick={() => void finishAnswer()} disabled={!canFinish}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-1.5 text-sm font-bold text-on-accent disabled:opacity-50">
                        <Square size={14} aria-hidden="true" /> I've finished
                      </button>
                    </div>
                  </div>
                  {practice && (
                    <p className="mt-3 min-h-12 rounded-md bg-surface-2 p-2 text-sm text-muted" aria-live="off">
                      {live || 'Live transcript appears here if your browser supports it…'}
                    </p>
                  )}
                </>
              )}
              {phase === 'saving' && <p className="text-muted">Saving your answer…</p>}
            </section>
          )}
        </div>

        {(phase === 'ready' || phase === 'error') && (
          <div className="absolute inset-0 z-30 grid place-items-center bg-bg/95 p-6">
            <div className="max-w-md text-center">
              <Mic size={32} aria-hidden="true" className="mx-auto text-accent" />
              {phase === 'error' && problem ? (
                <div role="alert" className="mt-3 rounded-lg border-2 border-wrong p-4 text-left">
                  <p className="flex items-center gap-2 font-bold text-wrong"><AlertTriangle size={18} aria-hidden="true" /> Microphone not available</p>
                  <p className="mt-1 text-sm">{problem.message}</p>
                </div>
              ) : (
                <>
                  <p className="mt-2 text-xl font-bold">{stepIndex > 0 ? 'Continue the Speaking test' : 'Ready for the Speaking test'}</p>
                  <p className="mt-1 text-muted">The examiner will speak first. Answer when the recording starts, then press “I've finished”.</p>
                </>
              )}
              <button type="button" autoFocus onClick={begin} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 font-bold text-on-accent">
                <Play size={18} aria-hidden="true" /> {phase === 'error' ? 'Try again' : stepIndex > 0 ? 'Continue' : 'Start'}
              </button>
            </div>
          </div>
        )}
      </main>

      <QuestionNavBar parts={navParts} current={currentNumber} isAnswered={answered} flagged={new Set()}
        onGo={() => {}} onToggleFlag={() => {}} hideFlag readOnly />
    </div>
  );
}

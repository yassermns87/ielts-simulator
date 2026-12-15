import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { CheckCheck, FastForward, Headphones, NotebookPen, Pause, Play, RotateCcw, SkipForward, X } from 'lucide-react';
import type { ListeningSection } from '../../content/schema';
import { saveAttempt, type Attempt } from '../../storage/db';
import { rawToBand } from '../../scoring/bands';
import { gradeObjective, indexQuestions, isAnswered, type AnswerMap, type ObjectiveState } from '../../exam/objective';
import { formatClock, useCountdown } from '../../exam/useCountdown';
import { ExamTopBar, useExamFont } from '../../exam/ExamTopBar';
import { QuestionNavBar } from '../../exam/QuestionNavBar';
import { SubmitDialog } from '../../exam/SubmitDialog';
import { GroupView } from '../../exam/GroupView';
import { useVolume, VolumeSlider } from '../../exam/volume';

type Phase = 'listening' | 'review';

/** What a Listening attempt saves, on top of the shared objective state. */
export interface ListeningState extends ObjectiveState {
  phase: Phase;
  /** Part whose recording is playing (or was last played). */
  playing: number;
  /** Position in that recording, in seconds. */
  audioTime: number;
  reviewRemaining: number;
  notes: string;
}

interface Props {
  attempt: Attempt;
  data: ListeningSection;
  testTitle: string;
}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function ListeningExam({ attempt, data, testTitle }: Props) {
  const navigate = useNavigate();
  const practice = attempt.mode === 'practice';
  const saved = (attempt.state ?? {}) as Partial<ListeningState>;
  const reviewSec = data.reviewMinutes * 60;
  const refs = useMemo(() => indexQuestions(data.parts), [data]);

  const [answers, setAnswers] = useState<AnswerMap>(saved.answers ?? {});
  const [flags, setFlags] = useState<number[]>(saved.flags ?? []);
  const [notes, setNotes] = useState(saved.notes ?? '');
  const [current, setCurrent] = useState<number>(saved.current ?? refs[0]?.number ?? 1);
  const [phase, setPhase] = useState<Phase>(saved.phase ?? 'listening');
  const [playing, setPlaying] = useState(saved.playing ?? 0);
  const [audioTime, setAudioTime] = useState(saved.audioTime ?? 0);
  const [durations, setDurations] = useState<(number | null)[]>(() => data.parts.map(() => null));
  const [needsGesture, setNeedsGesture] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [check, setCheck] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [volume, setVolume] = useVolume();
  const [font, fontIndex, changeFont] = useExamFont();
  const audioRef = useRef<HTMLAudioElement>(null);
  const resumeAt = useRef<number | null>(saved.audioTime ?? null);
  const submitted = useRef(false);

  const src = (i: number) => {
    const a = data.parts[i]?.audio;
    return a ? `/content/tests/${attempt.testId}/${a.src}` : '';
  };
  const bounds = (i: number) => {
    const a = data.parts[i]?.audio;
    const d = durations[i];
    return { start: a?.start ?? 0, end: a?.end ?? d ?? null };
  };

  // Durations of every recording, for the overall clock.
  useEffect(() => {
    data.parts.forEach((p, i) => {
      if (!p.audio) return;
      const a = new Audio();
      a.preload = 'metadata';
      a.onloadedmetadata = () => setDurations((d) => d.map((x, k) => (k === i ? a.duration : x)));
      a.src = src(i);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // ------------------------------------------------------------ the shown part
  const ref = refs.find((r) => r.number === current) ?? refs[0];
  const viewPart = ref?.part ?? 0;
  const part = data.parts[viewPart];
  const groupOf = useCallback((n: number) => {
    const r = refs.find((x) => x.number === n);
    return r ? data.parts[r.part].groups[r.group] : undefined;
  }, [refs, data]);
  const answered = useCallback((n: number) => {
    const g = groupOf(n);
    return g ? isAnswered(g, n, answers) : false;
  }, [groupOf, answers]);

  // ------------------------------------------------------------ clock
  const reviewLeft = useCountdown(saved.reviewRemaining ?? reviewSec, phase === 'review' && !userPaused, () => void submit());
  const remaining = useMemo(() => {
    if (phase === 'review') return reviewLeft;
    let total = reviewSec;
    for (let i = playing; i < data.parts.length; i++) {
      const { start, end } = bounds(i);
      if (!data.parts[i].audio) continue;
      if (end === null) return null;
      total += i === playing ? Math.max(0, end - Math.max(audioTime, start)) : end - start;
    }
    return Math.round(total);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, reviewLeft, playing, audioTime, durations, data, reviewSec]);
  const remainingRef = useRef(remaining);
  remainingRef.current = remaining;

  const totalPlanned = useMemo(() => {
    let t = reviewSec;
    for (let i = 0; i < data.parts.length; i++) {
      const { start, end } = bounds(i);
      if (data.parts[i].audio && end !== null) t += end - start;
    }
    return t;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durations, data, reviewSec]);

  // ------------------------------------------------------------ saving
  const stateNow = useCallback((): ListeningState => ({
    answers, flags, highlights: {}, current, phase, playing,
    audioTime: audioRef.current?.currentTime ?? audioTime,
    reviewRemaining: phase === 'review' ? reviewLeft : reviewSec,
    notes,
  }), [answers, flags, current, phase, playing, audioTime, reviewLeft, reviewSec, notes]);

  // The audio position changes several times a second: read the latest state through a ref,
  // so the periodic save below keeps a stable timer instead of being restarted on every update.
  const stateRef = useRef(stateNow);
  stateRef.current = stateNow;
  const persist = useCallback((extra: Partial<Attempt> = {}) =>
    saveAttempt({ ...attempt, state: stateRef.current(), remainingSec: remainingRef.current ?? attempt.remainingSec, ...extra }),
  [attempt]);

  const submit = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    audioRef.current?.pause();
    const { raw, total } = gradeObjective(data.parts, stateRef.current().answers);
    await persist({
      status: 'submitted', submittedAt: Date.now(), raw,
      timeUsedSec: Math.max(0, Math.round(totalPlanned - (remainingRef.current ?? 0))),
      band: total === 40 ? rawToBand('listening', raw) : undefined,
    });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    navigate(`/result/${attempt.id}`, { replace: true });
  }, [data, persist, totalPlanned, navigate, attempt.id]);

  useEffect(() => {
    if (submitted.current) return;
    const t = window.setTimeout(() => void persist(), 400);
    return () => window.clearTimeout(t);
  }, [answers, flags, current, phase, playing, notes, persist]);
  useEffect(() => {
    const id = window.setInterval(() => !submitted.current && void persist(), 2000);
    const hide = () => !submitted.current && void persist();
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [persist]);

  // ------------------------------------------------------------ audio
  const tryPlay = useCallback(() => {
    const a = audioRef.current;
    if (!a || phase !== 'listening') return;
    a.play().then(() => setNeedsGesture(false), () => setNeedsGesture(true));
  }, [phase]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  /** Moves to the next recording, or to the 2-minute check when the last one ends. */
  const finishPart = useCallback(() => {
    const next = data.parts.findIndex((p, i) => i > playing && p.audio);
    if (next >= 0) {
      setPlaying(next);
      setAudioTime(0);
      resumeAt.current = null;
      // The question page follows the recording, as in the real test.
      const first = refs.find((r) => r.part === next);
      if (first) setCurrent(first.number);
    } else {
      setPhase('review');
    }
  }, [data, playing, refs]);

  // Start or resume playback whenever the playing part changes.
  useEffect(() => {
    if (phase !== 'listening') return;
    const a = audioRef.current;
    if (!a) return;
    if (!data.parts[playing]?.audio) {
      finishPart();
      return;
    }
    a.src = src(playing);
    a.volume = volume;
    a.load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, phase]);

  const onLoaded = () => {
    const a = audioRef.current!;
    const { start } = bounds(playing);
    a.currentTime = resumeAt.current && resumeAt.current > start ? resumeAt.current : start;
    resumeAt.current = null;
    if (!userPaused) tryPlay();
  };

  const onTimeUpdate = () => {
    const a = audioRef.current!;
    setAudioTime(a.currentTime);
    const { end } = bounds(playing);
    if (data.parts[playing]?.audio?.end !== undefined && end !== null && a.currentTime >= end) {
      a.pause();
      finishPart();
    }
  };

  // Exam mode: the recording cannot be paused (e.g. by a media key).
  const onPause = () => {
    const a = audioRef.current!;
    if (!practice && phase === 'listening' && !a.ended && !submitted.current && !needsGesture) void a.play().catch(() => setNeedsGesture(true));
  };

  const togglePractice = () => {
    const a = audioRef.current;
    if (userPaused) {
      setUserPaused(false);
      if (phase === 'listening') a?.play().catch(() => setNeedsGesture(true));
    } else {
      setUserPaused(true);
      a?.pause();
    }
  };

  const seekBy = (d: number) => {
    const a = audioRef.current;
    if (!a) return;
    const { start, end } = bounds(playing);
    a.currentTime = Math.min(end ?? a.duration, Math.max(start, a.currentTime + d));
  };

  const playPart = (i: number) => {
    setPhase('listening');
    setUserPaused(false);
    if (i === playing) {
      const a = audioRef.current;
      if (a) { a.currentTime = bounds(i).start; void a.play().catch(() => setNeedsGesture(true)); }
    } else {
      resumeAt.current = null;
      setPlaying(i);
    }
    const first = refs.find((r) => r.part === i);
    if (first) setCurrent(first.number);
  };

  // ------------------------------------------------------------ navigation
  const goTo = useCallback((n: number) => {
    const g = groupOf(n);
    const target = g?.type === 'chooseMany' ? g.numbers[0] : n;
    setCurrent(n);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = document.getElementById(`q-${target}`) ?? document.querySelector<HTMLElement>(`[data-q="${target}"]`);
      el?.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
      el?.focus({ preventScroll: true });
    }));
  }, [groupOf]);

  const toggleFlag = useCallback(() => {
    setFlags((f) => (f.includes(current) ? f.filter((x) => x !== current) : [...f, current].sort((a, b) => a - b)));
  }, [current]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      const i = refs.findIndex((r) => r.number === current);
      if (e.key === 'ArrowRight' && refs[i + 1]) { e.preventDefault(); goTo(refs[i + 1].number); }
      if (e.key === 'ArrowLeft' && refs[i - 1]) { e.preventDefault(); goTo(refs[i - 1].number); }
      if (e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFlag(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [refs, current, goTo, toggleFlag]);

  const onAnswer = (key: string, value: string | string[]) => {
    setAnswers((a) => ({ ...a, [key]: value }));
    const n = Number(key.replace(/^g/, ''));
    if (Number.isFinite(n)) setCurrent(n);
  };

  const feedback = useMemo(() => {
    if (!practice || !check) return undefined;
    const byNum = new Map(gradeObjective(data.parts, answers).results.map((r) => [r.number, r.correct]));
    return (n: number) => (answered(n) ? byNum.get(n) ?? null : null);
  }, [practice, check, data, answers, answered]);

  const navParts = data.parts.map((_, pi) => ({ title: `Part ${pi + 1}`, numbers: refs.filter((r) => r.part === pi).map((r) => r.number) }));
  const unanswered = refs.map((r) => r.number).filter((n) => !answered(n));
  const partNumbers = navParts[viewPart]?.numbers ?? [];
  const { start: pStart, end: pEnd } = bounds(playing);
  const pct = pEnd ? Math.min(100, Math.max(0, ((audioTime - pStart) / (pEnd - pStart)) * 100)) : 0;
  const clockNote = phase === 'review' ? 'to check your answers' : `Part ${playing + 1} recording`;

  return (
    <div className="flex h-dvh flex-col bg-bg" style={{ fontSize: font }}>
      <ExamTopBar icon={Headphones} title="Listening" subtitle={testTitle} remaining={remaining} clockNote={clockNote}
        paused={userPaused} mode={attempt.mode} fontIndex={fontIndex} onFont={changeFont}
        onPause={practice ? togglePractice : undefined}
        onSubmit={() => setConfirming(true)}>
        <button type="button" onClick={() => setShowNotes((s) => !s)} aria-expanded={showNotes}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-bold">
          <NotebookPen size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Notes</span>
        </button>
        {practice && (
          <button type="button" onClick={() => setCheck((c) => !c)} aria-pressed={check}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-bold ${check ? 'border-accent bg-accent-soft' : 'border-border'}`}>
            <CheckCheck size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Check answers</span>
          </button>
        )}
      </ExamTopBar>

      {/* Audio strip: progress of the current recording, volume only in Exam mode. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-surface-2 px-3 py-2 sm:px-4">
        <audio ref={audioRef} preload="auto" onLoadedMetadata={onLoaded} onTimeUpdate={onTimeUpdate}
          onEnded={finishPart} onPause={onPause}
          onError={() => setAudioError(`The recording for Part ${playing + 1} could not be loaded.`)} />
        <p className="text-sm font-bold" aria-live="polite">
          {phase === 'review'
            ? 'Recording finished. Check your answers.'
            : `Part ${playing + 1} of ${data.parts.length}${userPaused ? ' · paused' : ''}`}
        </p>
        {phase === 'listening' && (
          <div className="flex min-w-40 flex-1 items-center gap-2">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-border" role="progressbar" aria-label={`Part ${playing + 1} recording`}
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
              <span className="block h-full bg-accent" style={{ width: `${pct}%` }} />
            </span>
            <span className="text-xs tabular-nums text-muted">
              {formatClock(audioTime - pStart)}{pEnd ? ` / ${formatClock(pEnd - pStart)}` : ''}
            </span>
          </div>
        )}
        {practice && (
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" onClick={togglePractice} className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-sm font-bold">
              {userPaused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}{userPaused ? 'Play' : 'Pause'}
            </button>
            <button type="button" onClick={() => seekBy(-10)} disabled={phase !== 'listening'} aria-label="Back 10 seconds"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-sm font-bold disabled:opacity-40">
              <RotateCcw size={15} aria-hidden="true" />10s
            </button>
            <button type="button" onClick={() => seekBy(10)} disabled={phase !== 'listening'} aria-label="Forward 10 seconds"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-sm font-bold disabled:opacity-40">
              <FastForward size={15} aria-hidden="true" />10s
            </button>
            <label className="ml-1 inline-flex items-center gap-1 text-sm">
              <span className="sr-only">Replay a part</span>
              <select value="" onChange={(e) => e.target.value !== '' && playPart(Number(e.target.value))}
                className="rounded-md border border-border bg-surface px-2 py-1">
                <option value="">Replay part…</option>
                {data.parts.map((p, i) => p.audio && <option key={i} value={i}>{p.title}</option>)}
              </select>
            </label>
            {phase === 'listening' && (
              <button type="button" onClick={() => { audioRef.current?.pause(); finishPart(); }}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-sm font-bold">
                <SkipForward size={15} aria-hidden="true" /> Next part
              </button>
            )}
          </div>
        )}
        <VolumeSlider value={volume} onChange={setVolume} className="ml-auto" />
      </div>
      {audioError && <p role="alert" className="bg-wrong px-4 py-1.5 text-sm font-bold text-bg">{audioError}</p>}

      <div className="relative flex min-h-0 flex-1">
        <main className="min-h-0 flex-1 overflow-y-auto"
          onFocusCapture={(e) => {
            const q = (e.target as Element).closest<HTMLElement>('[data-q]');
            if (q?.dataset.q) setCurrent(Number(q.dataset.q));
          }}>
          <div className="mx-auto max-w-[80ch] px-5 py-6">
            <h2 className="font-sans text-lg font-bold">
              {part.title} <span className="font-normal text-muted">· Questions {partNumbers[0]}–{partNumbers[partNumbers.length - 1]}</span>
            </h2>
            {viewPart !== playing && phase === 'listening' && (
              <p className="mt-2 rounded-md border border-warn px-3 py-1.5 text-sm text-warn">
                You are looking at {part.title}. The recording is playing Part {playing + 1}.{' '}
                <button type="button" className="font-bold underline" onClick={() => {
                  const first = refs.find((r) => r.part === playing);
                  if (first) goTo(first.number);
                }}>Go to Part {playing + 1}</button>
              </p>
            )}
            <div className="mt-4">
              {part.groups.map((g, gi) => (
                <GroupView key={gi} group={g} answers={answers} onAnswer={onAnswer} feedback={feedback}
                  assetUrl={(s) => `/content/tests/${attempt.testId}/${s}`} />
              ))}
            </div>
          </div>
        </main>

        {showNotes && (
          <aside aria-label="My notes" className="absolute inset-y-0 right-0 z-30 flex w-80 max-w-full flex-col border-l border-border bg-surface p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">My notes</h2>
              <button type="button" onClick={() => setShowNotes(false)} aria-label="Close notes"><X size={18} aria-hidden="true" /></button>
            </div>
            <label className="mt-2 flex flex-1 flex-col text-sm text-muted">
              Notes are saved with your attempt and are not marked.
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} spellCheck={false}
                className="mt-2 flex-1 rounded-md border border-border bg-bg p-2 text-text" />
            </label>
          </aside>
        )}

        {needsGesture && phase === 'listening' && !userPaused && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-bg/95">
            <div className="max-w-md text-center">
              <Headphones size={32} aria-hidden="true" className="mx-auto text-accent" />
              <p className="mt-2 text-xl font-bold">Ready to listen</p>
              <p className="mt-1 text-muted">
                {audioTime > 1 ? `The recording continues from Part ${playing + 1}, where you stopped.` : 'The recording starts when you press the button. You will hear it once only.'}
              </p>
              <button type="button" autoFocus onClick={tryPlay} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 font-bold text-on-accent">
                <Play size={18} aria-hidden="true" /> {audioTime > 1 ? 'Continue the recording' : 'Start the recording'}
              </button>
            </div>
          </div>
        )}
      </div>

      <QuestionNavBar parts={navParts} current={current} isAnswered={answered} flagged={new Set(flags)}
        onGo={goTo} onToggleFlag={toggleFlag} feedback={feedback} />

      <SubmitDialog open={confirming} unanswered={unanswered} flagged={flags}
        onCancel={() => setConfirming(false)} onConfirm={() => { setConfirming(false); void submit(); }} />
    </div>
  );
}

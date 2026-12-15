import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { BookOpen, CheckCheck, StickyNote, X } from 'lucide-react';
import type { ReadingSection } from '../../content/schema';
import { saveAttempt, type Attempt } from '../../storage/db';
import { rawToBand } from '../../scoring/bands';
import {
  gradeObjective, indexQuestions, isAnswered, type AnswerMap, type Highlight, type ObjectiveState,
} from '../../exam/objective';
import { useCountdown } from '../../exam/useCountdown';
import { ExamTopBar, useExamFont } from '../../exam/ExamTopBar';
import { QuestionNavBar } from '../../exam/QuestionNavBar';
import { SubmitDialog } from '../../exam/SubmitDialog';
import { PassageText } from '../../exam/PassageText';
import { GroupView, LetterSelect, QNum } from '../../exam/GroupView';
import { SplitPane } from '../../exam/SplitPane';

interface Props {
  attempt: Attempt;
  data: ReadingSection;
  testTitle: string;
}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function ReadingExam({ attempt, data, testTitle }: Props) {
  const navigate = useNavigate();
  const saved = (attempt.state ?? {}) as Partial<ObjectiveState>;
  const [answers, setAnswers] = useState<AnswerMap>(saved.answers ?? {});
  const [flags, setFlags] = useState<number[]>(saved.flags ?? []);
  const [highlights, setHighlights] = useState<Record<number, Highlight[]>>(saved.highlights ?? {});
  const refs = useMemo(() => indexQuestions(data.parts), [data]);
  const [current, setCurrent] = useState<number>(saved.current ?? refs[0]?.number ?? 1);
  const [tab, setTab] = useState<'left' | 'right'>('left');
  const [paused, setPaused] = useState(false);
  const [check, setCheck] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [font, fontIndex, changeFont] = useExamFont();
  const submitted = useRef(false);
  const practice = attempt.mode === 'practice';
  const duration = data.durationMinutes * 60;

  const ref = refs.find((r) => r.number === current) ?? refs[0];
  const partIndex = ref?.part ?? 0;
  const part = data.parts[partIndex];
  const groupOf = useCallback((n: number) => {
    const r = refs.find((x) => x.number === n);
    return r ? data.parts[r.part].groups[r.group] : undefined;
  }, [refs, data]);
  const answered = useCallback((n: number) => {
    const g = groupOf(n);
    return g ? isAnswered(g, n, answers) : false;
  }, [groupOf, answers]);

  // ------------------------------------------------------------ saving
  const remainingRef = useRef(attempt.remainingSec ?? duration);
  const persist = useCallback((extra: Partial<Attempt> = {}) => {
    const state: ObjectiveState = { answers, flags, highlights, current };
    return saveAttempt({ ...attempt, state, remainingSec: remainingRef.current, ...extra });
  }, [attempt, answers, flags, highlights, current]);

  const submit = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    const { raw, total } = gradeObjective(data.parts, answers);
    const used = duration - remainingRef.current;
    await persist({
      status: 'submitted', submittedAt: Date.now(), raw, timeUsedSec: used,
      band: total === 40 ? rawToBand('reading', raw) : undefined,
    });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    navigate(`/result/${attempt.id}`, { replace: true });
  }, [data, answers, duration, persist, navigate, attempt.id]);

  const remaining = useCountdown(attempt.remainingSec ?? duration, !paused, () => void submit());
  remainingRef.current = remaining;

  useEffect(() => {
    if (submitted.current) return;
    const t = window.setTimeout(() => void persist(), 400);
    return () => window.clearTimeout(t);
  }, [persist]);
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

  // ------------------------------------------------------------ navigation
  const goTo = useCallback((n: number) => {
    const g = groupOf(n);
    const target = g?.type === 'chooseMany' ? g.numbers[0] : n;
    setCurrent(n);
    setTab('right');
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
      if (!e.altKey || paused) return;
      const i = refs.findIndex((r) => r.number === current);
      if (e.key === 'ArrowRight' && refs[i + 1]) { e.preventDefault(); goTo(refs[i + 1].number); }
      if (e.key === 'ArrowLeft' && refs[i - 1]) { e.preventDefault(); goTo(refs[i - 1].number); }
      if (e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFlag(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [refs, current, goTo, toggleFlag, paused]);

  const onAnswer = (key: string, value: string | string[]) => {
    setAnswers((a) => ({ ...a, [key]: value }));
    // The question being answered becomes the current one (also when focus events are not fired).
    const n = Number(key.replace(/^g/, ''));
    if (Number.isFinite(n)) setCurrent(n);
  };

  // Practice mode: instant correction of answered questions.
  const feedback = useMemo(() => {
    if (!practice || !check) return undefined;
    const byNum = new Map(gradeObjective(data.parts, answers).results.map((r) => [r.number, r.correct]));
    return (n: number) => (answered(n) ? byNum.get(n) ?? null : null);
  }, [practice, check, data, answers, answered]);

  const navParts = data.parts.map((_, pi) => ({ title: `Part ${pi + 1}`, numbers: refs.filter((r) => r.part === pi).map((r) => r.number) }));
  const unanswered = refs.map((r) => r.number).filter((n) => !answered(n));
  const partNumbers = navParts[partIndex]?.numbers ?? [];
  const allNotes = Object.entries(highlights).flatMap(([pi, list]) => list.filter((h) => h.note).map((h) => ({ part: Number(pi), h })));

  const headingSlot = (n: number) => {
    const g = groupOf(n);
    if (!g || g.type !== 'matching') return <span className="font-sans text-muted">Question {n}</span>;
    const value = (answers[String(n)] as string | undefined) ?? '';
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border-2 border-dashed border-border bg-surface p-2 font-sans">
        <QNum n={n} /><span className="text-[0.9em] text-muted">Heading for this section</span>
        <LetterSelect n={n} options={g.options} value={value} onChange={(v) => onAnswer(String(n), v)} />
      </div>
    );
  };

  const assetUrl = (src: string) => `/content/tests/${attempt.testId}/${src}`;

  return (
    <div className="flex h-dvh flex-col bg-bg" style={{ fontSize: font }}>
      <ExamTopBar icon={BookOpen} title="Reading" subtitle={testTitle} remaining={remaining} paused={paused}
        mode={attempt.mode} fontIndex={fontIndex} onFont={changeFont}
        onPause={practice ? () => setPaused((p) => !p) : undefined}
        onSubmit={() => setConfirming(true)}>
        <button type="button" onClick={() => setShowNotes((s) => !s)} aria-expanded={showNotes}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-bold">
          <StickyNote size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Notes </span>({allNotes.length})
        </button>
        {practice && (
          <button type="button" onClick={() => setCheck((c) => !c)} aria-pressed={check}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-bold ${check ? 'border-accent bg-accent-soft' : 'border-border'}`}>
            <CheckCheck size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Check answers</span>
          </button>
        )}
      </ExamTopBar>

      <div className="relative flex min-h-0 flex-1">
        <SplitPane tab={tab} onTab={setTab} leftLabel={`Passage ${partIndex + 1}`} rightLabel="Questions"
          left={
            <article className="mx-auto max-w-[70ch] px-5 py-6">
              <p className="font-sans text-sm font-bold uppercase tracking-wide text-muted">Reading Passage {partIndex + 1}</p>
              {part.heading && <h2 className="mt-1 font-serif text-[1.5em] font-bold leading-tight">{part.heading}</h2>}
              {part.subheading && <p className="mt-2 font-serif italic text-muted">{part.subheading}</p>}
              <PassageText className="mt-5" text={part.passage}
                highlights={highlights[partIndex] ?? []}
                onHighlightsChange={(h) => setHighlights((all) => ({ ...all, [partIndex]: h }))}
                renderMarker={headingSlot} />
            </article>
          }
          right={
            <div className="mx-auto max-w-[75ch] px-5 py-6"
              onFocusCapture={(e) => {
                const q = (e.target as Element).closest<HTMLElement>('[data-q]');
                if (q?.dataset.q) setCurrent(Number(q.dataset.q));
              }}>
              <h2 className="mb-4 font-sans text-lg font-bold">
                Questions {partNumbers[0]}–{partNumbers[partNumbers.length - 1]}
              </h2>
              {part.groups.map((g, gi) => (
                <GroupView key={gi} group={g} answers={answers} onAnswer={onAnswer} feedback={feedback} assetUrl={assetUrl} />
              ))}
            </div>
          } />

        {showNotes && (
          <aside aria-label="My notes" className="absolute inset-y-0 right-0 z-30 w-80 max-w-full overflow-y-auto border-l border-border bg-surface p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">My notes</h2>
              <button type="button" onClick={() => setShowNotes(false)} aria-label="Close notes"><X size={18} aria-hidden="true" /></button>
            </div>
            {allNotes.length === 0 && <p className="mt-3 text-sm text-muted">Select text in a passage, then choose “Add note”.</p>}
            <ul className="mt-3 space-y-3">
              {allNotes.map(({ part: pi, h }) => (
                <li key={h.id}>
                  <button type="button" className="w-full rounded-md border border-border p-2 text-left text-sm hover:bg-surface-2"
                    onClick={() => {
                      const first = refs.find((r) => r.part === pi);
                      if (first) setCurrent(first.number);
                      setTab('left');
                      setShowNotes(false);
                      requestAnimationFrame(() => document.getElementById(`hl-${h.id}`)?.focus());
                    }}>
                    <span className="block text-xs text-muted">Passage {pi + 1}: “{data.parts[pi].passage.slice(h.start, Math.min(h.end, h.start + 60))}{h.end - h.start > 60 ? '…' : ''}”</span>
                    <span className="mt-1 block whitespace-pre-wrap">{h.note}</span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        )}

        {paused && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-bg">
            <div className="text-center">
              <p className="text-xl font-bold">Paused</p>
              <p className="mt-1 text-muted">The text is hidden while the timer is stopped.</p>
              <button type="button" autoFocus onClick={() => setPaused(false)} className="mt-4 rounded-lg bg-accent px-5 py-2 font-bold text-on-accent">Resume</button>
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

export function ExamLoadError({ message, back }: { message: string; back: string }) {
  return (
    <div className="grid h-dvh place-items-center p-6 text-center">
      <div>
        <p className="font-bold">{message}</p>
        <Link to={back} className="mt-3 inline-block text-accent underline">Back</Link>
      </div>
    </div>
  );
}

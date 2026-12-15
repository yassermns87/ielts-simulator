import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Clock, Minus, Pause, Play, Plus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { formatClock } from './useCountdown';

const FONT_SIZES = ['0.95rem', '1.0625rem', '1.1875rem', '1.3125rem'];
const FONT_KEY = 'hall40.examFont';

/** Text size of the exam content, remembered between sessions. */
export function useExamFont(): [string, number, (step: number) => void] {
  const [i, setI] = useState(() => {
    const v = Number(localStorage.getItem(FONT_KEY));
    return Number.isInteger(v) && v >= 0 && v < FONT_SIZES.length ? v : 1;
  });
  const change = (step: number) =>
    setI((cur) => {
      const next = Math.min(FONT_SIZES.length - 1, Math.max(0, cur + step));
      localStorage.setItem(FONT_KEY, String(next));
      return next;
    });
  return [FONT_SIZES[i], i, change];
}

interface Props {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  /** Seconds left; null while unknown (e.g. audio durations still loading). */
  remaining: number | null;
  /** Small text after the clock, e.g. "Part 2 recording" or "Check your answers". */
  clockNote?: string;
  paused: boolean;
  /** Seconds left at which the clock turns amber, then red. Default 10 and 5 minutes. */
  urgency?: [number, number];
  mode: 'exam' | 'practice';
  fontIndex: number;
  onFont: (step: number) => void;
  onPause?: () => void;
  onSubmit: () => void;
  children?: ReactNode;
}

/** Always-visible exam header: section title, timer with 10 and 5 minute alerts, tools and Submit. */
export function ExamTopBar({ icon: Icon, title, subtitle, remaining, clockNote, paused, urgency = [600, 300], mode, fontIndex, onFont, onPause, onSubmit, children }: Props) {
  const [alert, setAlert] = useState<string | null>(null);
  const last = useRef(remaining);

  useEffect(() => {
    if (remaining === null) return;
    for (const mark of [600, 300]) {
      // Only a countdown crossing the mark triggers an alert, not a jump (e.g. into the check phase).
      if (last.current !== null && last.current > mark && remaining <= mark && remaining > 0 && last.current - remaining <= 5) {
        setAlert(`${mark / 60} minutes remaining`);
        const t = window.setTimeout(() => setAlert(null), 8000);
        last.current = remaining;
        return () => window.clearTimeout(t);
      }
    }
    last.current = remaining;
  }, [remaining]);

  const timeCls = remaining === null ? 'text-text' : remaining <= urgency[1] ? 'text-wrong' : remaining <= urgency[0] ? 'text-warn' : 'text-text';
  const clock = remaining === null ? '--:--' : formatClock(remaining);

  return (
    <header className="relative z-20 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-surface px-3 py-2 sm:gap-x-4 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
          <Icon size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 leading-tight">
          <h1 className="font-bold">{title}</h1>
          <p className="truncate text-xs text-muted">
            {subtitle}
            {mode === 'practice' && <span className="ml-2 rounded bg-surface-2 px-1.5 py-0.5 font-bold uppercase">Practice</span>}
          </p>
        </div>
      </div>

      <div className={`flex items-center gap-1.5 font-bold tabular-nums ${timeCls}`} aria-label={`Time remaining ${clock}`}>
        <Clock size={18} aria-hidden="true" />
        <span className="text-lg">{clock}</span>
        {clockNote && <span className="text-sm font-normal text-muted">{clockNote}</span>}
        {paused && <span className="text-sm font-normal text-muted">(paused)</span>}
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {children}
        <div role="group" aria-label="Text size" className="flex items-center rounded-lg border border-border">
          <button type="button" onClick={() => onFont(-1)} disabled={fontIndex === 0} aria-label="Smaller text" className="px-2 py-1.5 disabled:opacity-40">
            <Minus size={16} aria-hidden="true" />
          </button>
          <span className="px-1 text-sm max-sm:hidden" aria-hidden="true">Aa</span>
          <button type="button" onClick={() => onFont(1)} disabled={fontIndex === FONT_SIZES.length - 1} aria-label="Larger text" className="px-2 py-1.5 disabled:opacity-40">
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>
        {onPause && (
          <button type="button" onClick={onPause} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-bold">
            {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
            <span className="max-sm:sr-only">{paused ? 'Resume' : 'Pause'}</span>
          </button>
        )}
        <button type="button" onClick={onSubmit} className="rounded-lg bg-accent px-4 py-1.5 text-sm font-bold text-on-accent">
          Submit
        </button>
      </div>

      <div role="alert" className="pointer-events-none absolute left-1/2 top-full mt-2 -translate-x-1/2">
        {alert && (
          <p className="rounded-lg border border-warn bg-surface px-4 py-2 font-bold text-warn shadow-lg">
            <Clock size={16} aria-hidden="true" className="mr-1.5 inline" />{alert}
          </p>
        )}
      </div>
    </header>
  );
}

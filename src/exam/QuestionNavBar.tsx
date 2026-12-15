import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react';

export interface NavPart {
  title: string;
  numbers: number[];
}

interface Props {
  parts: NavPart[];
  current: number;
  isAnswered: (n: number) => boolean;
  flagged: Set<number>;
  onGo: (n: number) => void;
  onToggleFlag: () => void;
  /** Optional per-question result shown in practice mode: true = correct, false = wrong. */
  feedback?: (n: number) => boolean | null;
  /** Hides the "mark for review" button (Writing has only two tasks). */
  hideFlag?: boolean;
  /** Progress display only (Speaking: questions come in order and cannot be revisited). */
  readOnly?: boolean;
}

function useWide(query: string) {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const f = () => setOn(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [query]);
  return on;
}

/**
 * The signature element: one cell per question. State is shown by shape as well as colour:
 * answered = filled, unanswered = outline, current = thick ring, marked for review = flag corner.
 * On very wide screens all 40 cells are shown; otherwise the current part is expanded and
 * the other parts are summarised (click to jump there).
 */
export function QuestionNavBar({ parts, current, isAnswered, flagged, onGo, onToggleFlag, feedback, hideFlag, readOnly }: Props) {
  const all = parts.flatMap((p) => p.numbers);
  // Few items (e.g. the two Writing tasks) always fit: never summarise parts then.
  const wide = useWide('(min-width: 1680px)') || all.length <= 12;
  const idx = all.indexOf(current);
  const go = (d: number) => {
    const n = all[idx + d];
    if (n !== undefined) onGo(n);
  };
  const isFlagged = flagged.has(current);

  return (
    <nav aria-label="Questions" className="z-20 border-t border-border bg-surface">
      <div className="flex items-center gap-2 px-2 py-2 sm:px-3">
        {!hideFlag && <button type="button" onClick={onToggleFlag} aria-pressed={isFlagged} aria-keyshortcuts="Alt+F"
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-2 text-sm font-bold ${isFlagged ? 'border-warn text-warn' : 'border-border text-muted'}`}>
          <Flag size={16} aria-hidden="true" fill={isFlagged ? 'currentColor' : 'none'} />
          <span className="max-sm:sr-only">Review {current}</span>
        </button>}

        <ol className="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto py-1">
          {parts.map((p) => {
            const done = p.numbers.filter(isAnswered).length;
            const here = p.numbers.includes(current);
            const flags = p.numbers.filter((n) => flagged.has(n)).length;
            if (!wide && !here) {
              const target = p.numbers.find((n) => !isAnswered(n)) ?? p.numbers[0];
              return (
                <li key={p.title} className="shrink-0">
                  <button type="button" onClick={() => onGo(target)}
                    className="rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs">
                    <span className="font-bold">{p.title}</span>{' '}
                    <span className="text-muted">{done} of {p.numbers.length} answered{flags ? `, ${flags} to review` : ''}</span>
                  </button>
                </li>
              );
            }
            return (
              <li key={p.title} className="flex shrink-0 items-center gap-1">
                <span className="mr-1 whitespace-nowrap text-xs font-bold text-muted">
                  {p.title} <span className="font-normal">{done}/{p.numbers.length}</span>
                </span>
                <ol className="flex gap-1">
                  {p.numbers.map((n) => {
                    const answered = isAnswered(n);
                    const isCurrent = n === current;
                    const fb = feedback?.(n);
                    const state = [answered ? 'answered' : 'not answered', flagged.has(n) ? 'marked for review' : '', fb === true ? 'correct' : fb === false ? 'wrong' : '']
                      .filter(Boolean).join(', ');
                    return (
                      <li key={n}>
                        <button type="button" onClick={() => onGo(n)} disabled={readOnly}
                          aria-label={`Question ${n}, ${state}`}
                          aria-current={isCurrent ? 'step' : undefined}
                          className={[
                            'relative grid size-8 place-items-center rounded-md text-sm tabular-nums',
                            fb === false ? 'bg-wrong font-bold text-bg'
                              : fb === true ? 'bg-correct font-bold text-bg'
                              : answered ? 'bg-accent font-bold text-on-accent' : 'border border-border bg-bg text-text',
                            isCurrent ? 'ring-[3px] ring-text ring-offset-2 ring-offset-surface' : '',
                          ].join(' ')}>
                          {n}
                          {flagged.has(n) && (
                            <span aria-hidden="true" className="absolute -right-1 -top-1 size-3 rotate-45 border-2 border-surface bg-warn" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </li>
            );
          })}
        </ol>

        <div className={`flex shrink-0 gap-1 ${readOnly ? 'hidden' : ''}`}>
          <button type="button" onClick={() => go(-1)} disabled={idx <= 0} aria-label="Previous question" aria-keyshortcuts="Alt+ArrowLeft"
            className="grid size-9 place-items-center rounded-lg border border-border disabled:opacity-40">
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => go(1)} disabled={idx >= all.length - 1} aria-label="Next question" aria-keyshortcuts="Alt+ArrowRight"
            className="grid size-9 place-items-center rounded-lg bg-accent text-on-accent disabled:opacity-40">
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </nav>
  );
}

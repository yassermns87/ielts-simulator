import { useRef, useState, type ReactNode } from 'react';

const KEY = 'hall40.split';

/**
 * Two independently scrolling panes with a draggable (and keyboard-movable) separator.
 * Below the lg breakpoint, tabs show one pane at a time.
 */
export function SplitPane({ left, right, leftLabel, rightLabel, tab, onTab }: {
  left: ReactNode;
  right: ReactNode;
  leftLabel: string;
  rightLabel: string;
  tab: 'left' | 'right';
  onTab: (t: 'left' | 'right') => void;
}) {
  const [pct, setPct] = useState(() => {
    const v = Number(localStorage.getItem(KEY));
    return v >= 25 && v <= 75 ? v : 50;
  });
  const box = useRef<HTMLDivElement>(null);
  const set = (v: number) => {
    const c = Math.round(Math.min(75, Math.max(25, v)));
    setPct(c);
    localStorage.setItem(KEY, String(c));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const r = box.current!.getBoundingClientRect();
      set(((ev.clientX - r.left) / r.width) * 100);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const tabCls = (on: boolean) => `flex-1 py-2.5 text-sm font-bold border-b-2 ${on ? 'border-accent text-text' : 'border-transparent text-muted'}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="tablist" aria-label="View" className="flex border-b border-border bg-surface lg:hidden">
        <button type="button" role="tab" aria-selected={tab === 'left'} onClick={() => onTab('left')} className={tabCls(tab === 'left')}>{leftLabel}</button>
        <button type="button" role="tab" aria-selected={tab === 'right'} onClick={() => onTab('right')} className={tabCls(tab === 'right')}>{rightLabel}</button>
      </div>
      <div ref={box} className="flex min-h-0 flex-1" style={{ ['--left' as string]: `${pct}%` }}>
        <section aria-label={leftLabel} className={`min-h-0 overflow-y-auto lg:block lg:w-[var(--left)] ${tab === 'left' ? 'w-full' : 'hidden'}`}>
          {left}
        </section>
        <div role="separator" aria-orientation="vertical" aria-label="Resize panes" aria-valuenow={pct} aria-valuemin={25} aria-valuemax={75}
          tabIndex={0} onPointerDown={onPointerDown}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); set(pct - 5); }
            if (e.key === 'ArrowRight') { e.preventDefault(); set(pct + 5); }
          }}
          className="hidden w-2 shrink-0 cursor-col-resize touch-none items-center justify-center border-x border-border bg-surface-2 hover:bg-accent-soft lg:flex">
          <span aria-hidden="true" className="h-10 w-0.5 rounded bg-muted" />
        </div>
        <section aria-label={rightLabel} className={`min-h-0 flex-1 overflow-y-auto lg:block ${tab === 'right' ? 'w-full' : 'hidden'}`}>
          {right}
        </section>
      </div>
    </div>
  );
}

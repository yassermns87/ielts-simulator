import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Highlighter, StickyNote, Trash2, X } from 'lucide-react';
import type { Highlight } from './objective';
import type { Range } from '../content/evidence';

interface Props {
  text: string;
  /** Personal highlights. Omit onHighlightsChange to make the text read-only. */
  highlights?: Highlight[];
  onHighlightsChange?: (h: Highlight[]) => void;
  /** Evidence ranges shown in the correction. */
  marks?: Range[];
  /** Renders a "[[n]]" paragraph (where a heading question sits). */
  renderMarker?: (n: number) => ReactNode;
  className?: string;
}

interface Para {
  start: number;
  text: string;
}

function paragraphsOf(text: string): Para[] {
  const out: Para[] = [];
  let at = 0;
  for (const p of text.split('\n\n')) {
    out.push({ start: at, text: p });
    at += p.length + 2;
  }
  return out;
}

/** Character offset in the full text for a DOM position inside a segment. */
function offsetOf(node: Node, off: number): number | null {
  const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element);
  const seg = el?.closest<HTMLElement>('[data-o]');
  if (!seg) return null;
  const base = Number(seg.dataset.o);
  if (node.nodeType === Node.TEXT_NODE) return base + off;
  return base + (off > 0 ? (seg.textContent ?? '').length : 0);
}

const newId = () => Math.random().toString(36).slice(2, 10);

type Popover =
  | { kind: 'new'; start: number; end: number; x: number; y: number; noting: boolean }
  | { kind: 'edit'; id: string; x: number; y: number; noting: boolean };

/**
 * Passage or transcript text, in a serif font with short lines.
 * Select text to highlight it or attach a personal note; click a highlight to edit or remove it.
 */
export function PassageText({ text, highlights = [], onHighlightsChange, marks = [], renderMarker, className = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pop, setPop] = useState<Popover | null>(null);
  const [note, setNote] = useState('');
  const editable = !!onHighlightsChange;

  useEffect(() => {
    if (!pop) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as Element).closest('[data-popover]')) setPop(null);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setPop(null);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [pop]);

  const onSelect = () => {
    if (!editable) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!ref.current?.contains(range.commonAncestorContainer)) return;
    const a = offsetOf(range.startContainer, range.startOffset);
    const b = offsetOf(range.endContainer, range.endOffset);
    if (a === null || b === null || a === b) return;
    const rect = range.getBoundingClientRect();
    setNote('');
    setPop({ kind: 'new', start: Math.min(a, b), end: Math.max(a, b), x: rect.left + rect.width / 2, y: rect.top, noting: false });
  };

  const addHighlight = (start: number, end: number, noteText?: string) => {
    const overlapping = highlights.filter((h) => h.start < end && h.end > start);
    const merged: Highlight = {
      id: newId(),
      start: Math.min(start, ...overlapping.map((h) => h.start)),
      end: Math.max(end, ...overlapping.map((h) => h.end)),
    };
    const notes = [...overlapping.map((h) => h.note), noteText].filter(Boolean);
    if (notes.length) merged.note = notes.join('\n');
    onHighlightsChange!([...highlights.filter((h) => !overlapping.includes(h)), merged].sort((x, y) => x.start - y.start));
    window.getSelection()?.removeAllRanges();
    setPop(null);
  };

  const openEdit = (h: Highlight, el: HTMLElement) => {
    if (!editable) return;
    const r = el.getBoundingClientRect();
    setNote(h.note ?? '');
    setPop({ kind: 'edit', id: h.id, x: r.left + r.width / 2, y: r.top, noting: false });
  };

  const paras = paragraphsOf(text);

  const renderPara = (p: Para) => {
    const marker = p.text.match(/^\[\[(\d+)\]\]$/);
    if (marker) return renderMarker ? <div key={p.start} className="my-3">{renderMarker(Number(marker[1]))}</div> : null;
    const ps = p.start;
    const pe = p.start + p.text.length;
    const label = /^[A-Z]\.\s/.test(p.text) ? ps + 2 : null;
    const cuts = new Set<number>([ps, pe]);
    if (label) cuts.add(label);
    for (const r of [...highlights, ...marks]) {
      if (r.start > ps && r.start < pe) cuts.add(r.start);
      if (r.end > ps && r.end < pe) cuts.add(r.end);
    }
    const pts = [...cuts].sort((x, y) => x - y);
    const nodes: ReactNode[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const seg = text.slice(a, b);
      const h = highlights.find((x) => x.start <= a && x.end >= b);
      const m = marks.some((x) => x.start <= a && x.end >= b);
      const cls = [
        a === ps && label !== null ? 'font-sans font-bold' : '',
        h ? 'bg-highlight text-text rounded-sm' : '',
        m ? 'bg-highlight text-text outline outline-2 outline-offset-1 outline-accent rounded-sm' : '',
      ].join(' ');
      if (h && editable) {
        const first = h.start === a || (a === ps && h.start < ps);
        nodes.push(
          <mark key={a} data-o={a} id={first ? `hl-${h.id}` : undefined} className={`${cls} cursor-pointer`}
            role={first ? 'button' : undefined} tabIndex={first ? 0 : undefined}
            aria-label={first ? `Highlighted text${h.note ? `, note: ${h.note}` : ''}. Press Enter to edit.` : undefined}
            onClick={(e) => openEdit(h, e.currentTarget)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEdit(h, e.currentTarget); } }}>
            {seg}
          </mark>,
        );
        if (h.note && h.end === b) nodes.push(<StickyNote key={`n${a}`} size={14} className="mx-0.5 inline align-super text-accent" aria-hidden="true" />);
      } else if (m) {
        nodes.push(<mark key={a} data-o={a} data-evidence className={cls}>{seg}</mark>);
      } else {
        nodes.push(<span key={a} data-o={a} className={cls}>{seg}</span>);
      }
    }
    return <p key={p.start} className="mb-4">{nodes}</p>;
  };

  return (
    <div ref={ref} onMouseUp={onSelect} onKeyUp={(e) => e.shiftKey && onSelect()}
      className={`font-serif leading-relaxed ${className}`}>
      {paras.map(renderPara)}

      {pop && (
        <div data-popover role="dialog" aria-label={pop.kind === 'new' ? 'Highlight options' : 'Edit highlight'}
          style={{ left: Math.max(8, Math.min(pop.x - 140, window.innerWidth - 290)), top: Math.max(8, pop.y - (pop.noting ? 150 : 52)) }}
          className="fixed z-50 w-[280px] rounded-lg border border-border bg-surface p-2 font-sans text-sm shadow-xl">
          {pop.noting ? (
            <form onSubmit={(e) => {
              e.preventDefault();
              if (pop.kind === 'new') addHighlight(pop.start, pop.end, note.trim() || undefined);
              else {
                onHighlightsChange!(highlights.map((h) => (h.id === pop.id ? { ...h, note: note.trim() || undefined } : h)));
                setPop(null);
              }
            }}>
              <label className="block font-bold">Your note
                <textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} rows={3}
                  className="mt-1 block w-full rounded-md border border-border bg-bg p-1.5 font-normal" />
              </label>
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setPop(null)} className="rounded-md border border-border px-2 py-1">Cancel</button>
                <button type="submit" className="rounded-md bg-accent px-2 py-1 font-bold text-on-accent">Save note</button>
              </div>
            </form>
          ) : (
            <div className="flex gap-1">
              {pop.kind === 'new' ? (
                <button type="button" autoFocus onClick={() => addHighlight(pop.start, pop.end)} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 font-bold hover:bg-surface-2">
                  <Highlighter size={16} aria-hidden="true" /> Highlight
                </button>
              ) : (
                <button type="button" autoFocus onClick={() => { onHighlightsChange!(highlights.filter((h) => h.id !== pop.id)); setPop(null); }}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 font-bold hover:bg-surface-2">
                  <Trash2 size={16} aria-hidden="true" /> Remove
                </button>
              )}
              <button type="button" onClick={() => setPop({ ...pop, noting: true })} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 font-bold hover:bg-surface-2">
                <StickyNote size={16} aria-hidden="true" /> {pop.kind === 'edit' && note ? 'Edit note' : 'Add note'}
              </button>
              <button type="button" onClick={() => setPop(null)} aria-label="Close" className="ml-auto rounded-md px-2 py-1.5 hover:bg-surface-2">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

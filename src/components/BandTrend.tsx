import { useState } from 'react';
import type { TrendPoint } from '../scoring/history';
import { formatBand } from '../scoring/bands';

// Close to the rendered card width, so the 10-unit labels stay readable once scaled.
const W = 260;
const H = 150;
const PAD = { l: 30, r: 12, t: 12, b: 26 };
const Y_MIN = 3; // "below band 4" is drawn on this line
const Y_MAX = 9;

const fmtDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/**
 * Band over attempts for one section. One series: no legend; Practice results are hollow
 * markers (shape, not colour). Hover or focus a point to read it. The attempts table on the
 * same page is the table view of this data.
 */
export function BandTrend({ points, label, titleOf }: { points: TrendPoint[]; label: string; titleOf: (testId: string) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const x = (i: number) => (points.length === 1 ? (PAD.l + W - PAD.r) / 2 : PAD.l + (i * (W - PAD.l - PAD.r)) / (points.length - 1));
  const y = (b: number | null) => PAD.t + ((Y_MAX - (b ?? Y_MIN)) * (H - PAD.t - PAD.b)) / (Y_MAX - Y_MIN);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.band).toFixed(1)}`).join(' ');
  const h = hover !== null ? points[hover] : null;
  const last = points[points.length - 1];

  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img"
        aria-label={`${label}: ${points.length} graded results, latest band ${last ? formatBand(last.band) : 'none'}.`}>
        {[4, 5, 6, 7, 8, 9].map((b) => (
          <g key={b}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(b)} y2={y(b)} stroke="var(--c-border)" strokeWidth={1} />
            <text x={PAD.l - 6} y={y(b)} dy="0.32em" textAnchor="end" fontSize="10" fill="var(--c-muted)">{b}</text>
          </g>
        ))}
        <text x={PAD.l - 6} y={y(null)} dy="0.32em" textAnchor="end" fontSize="10" fill="var(--c-muted)">&lt;4</text>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(null)} y2={y(null)} stroke="var(--c-border)" strokeWidth={1} strokeDasharray="2 3" />
        {points.length > 1 && <path d={path} fill="none" stroke="var(--c-series)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="var(--c-muted)" strokeWidth={1} strokeDasharray="3 3" />}
        {points.map((p, i) => (
          <g key={p.attemptId}>
            <circle cx={x(i)} cy={y(p.band)} r={5} strokeWidth={2}
              stroke={p.mode === 'practice' ? 'var(--c-series)' : 'var(--c-surface)'}
              fill={p.mode === 'practice' ? 'var(--c-surface)' : 'var(--c-series)'} />
            {/* Larger invisible hit target, focusable for keyboard users. */}
            <circle cx={x(i)} cy={y(p.band)} r={14} fill="transparent" tabIndex={0}
              aria-label={`${fmtDate(p.at)}, ${titleOf(p.testId)}, band ${formatBand(p.band)}${p.mode === 'practice' ? ', practice' : ''}`}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)} onBlur={() => setHover(null)} className="cursor-pointer focus:outline-none" />
          </g>
        ))}
        {points.length > 0 && (
          <>
            <text x={x(0)} y={H - 6} textAnchor={points.length === 1 ? 'middle' : 'start'} fontSize="10" fill="var(--c-muted)">{fmtDate(points[0].at)}</text>
            {points.length > 1 && <text x={x(points.length - 1)} y={H - 6} textAnchor="end" fontSize="10" fill="var(--c-muted)">{fmtDate(last.at)}</text>}
          </>
        )}
      </svg>
      {h && hover !== null && (
        <div role="status" className="pointer-events-none absolute z-10 w-max max-w-56 -translate-x-1/2 -translate-y-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs shadow-lg"
          style={{ left: `${Math.min(75, Math.max(25, (x(hover) / W) * 100))}%`, top: `${(y(h.band) / H) * 100}%`, marginTop: -10 }}>
          <p className="font-bold">Band {formatBand(h.band)}{h.mode === 'practice' && <span className="font-normal text-muted"> · Practice</span>}</p>
          <p className="text-muted">{fmtDate(h.at)} · {titleOf(h.testId)}</p>
        </div>
      )}
    </figure>
  );
}

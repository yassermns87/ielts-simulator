import { useState } from 'react';
import { Bot, ClipboardCheck, Copy, Lightbulb } from 'lucide-react';
import type { CriterionInfo } from './rubrics';
import type { Grading } from './feedback';
import { findEvidence, type Range } from '../content/evidence';

/** Candidate text with the corrected errors highlighted. */
export function MarkedText({ text, marks }: { text: string; marks: Range[] }) {
  const sorted = [...marks].sort((a, b) => a.start - b.start).filter((r, i, all) => i === 0 || r.start >= all[i - 1].end);
  const out: React.ReactNode[] = [];
  let at = 0;
  sorted.forEach((r, i) => {
    if (r.start > at) out.push(text.slice(at, r.start));
    out.push(<mark key={i} className="rounded-sm bg-highlight text-text underline decoration-wrong decoration-2 underline-offset-2">{text.slice(r.start, r.end)}</mark>);
    at = r.end;
  });
  out.push(text.slice(at));
  return <div className="whitespace-pre-wrap font-serif leading-relaxed">{out}</div>;
}

/** Feedback for one graded task: band per criterion with quotes, corrected errors, priorities, improved version. */
export function FeedbackView<K extends string>({ grading, criteria, candidateText, candidateLabel = 'Your answer' }: {
  grading: Grading;
  criteria: CriterionInfo<K>[];
  candidateText: string;
  candidateLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const errorMarks = (grading.errors ?? []).flatMap((e) => findEvidence(candidateText, e.original).ranges.slice(0, 1));

  return (
    <div className="space-y-5">
      <p className="inline-flex items-center gap-1.5 text-sm text-muted">
        {grading.source === 'ai' ? <Bot size={16} aria-hidden="true" /> : <ClipboardCheck size={16} aria-hidden="true" />}
        {grading.source === 'ai' ? `AI feedback (${grading.model ?? 'Claude'})` : 'Self-assessed with the band grid'}
        {grading.partial && <> · band from {grading.partial}</>}
      </p>

      {grading.summary && <p className="max-w-[75ch]">{grading.summary}</p>}

      <ul className="grid gap-3 md:grid-cols-2">
        {criteria.map((c) => {
          const s = grading.criteria.find((x) => x.criterion === c.key);
          return (
            <li key={c.key} className="rounded-xl border border-border bg-bg p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h4 className="font-bold">{c.name}</h4>
                <span className="text-2xl font-bold tabular-nums text-accent">{s?.band === null || s === undefined ? '—' : s.band}</span>
              </div>
              {s?.band === null && <p className="mt-1 text-sm text-warn">Not assessed (not evaluated).</p>}
              {s?.justification && <p className="mt-2 text-sm">{s.justification}</p>}
              {s?.quotes && s.quotes.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {s.quotes.map((q, i) => (
                    <li key={i}><blockquote className="border-l-4 border-accent pl-2 font-serif text-sm italic">“{q}”</blockquote></li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      {grading.priorities && grading.priorities.length > 0 && (
        <section aria-label="Priorities">
          <h4 className="flex items-center gap-1.5 font-bold"><Lightbulb size={18} aria-hidden="true" /> Three priorities to improve</h4>
          <ol className="mt-2 list-decimal space-y-1 pl-6">{grading.priorities.map((p, i) => <li key={i}>{p}</li>)}</ol>
        </section>
      )}

      {grading.errors && grading.errors.length > 0 && (
        <section aria-label="Corrected errors">
          <h4 className="font-bold">Corrected errors</h4>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-muted">
                <tr><th scope="col" className="py-1 pr-3">You wrote</th><th scope="col" className="py-1 pr-3">Correction</th><th scope="col" className="py-1">Why</th></tr>
              </thead>
              <tbody>
                {grading.errors.map((e, i) => (
                  <tr key={i} className="border-t border-border align-top">
                    <td className="py-2 pr-3"><span className="sr-only">Wrong: </span><span className="text-wrong line-through decoration-1">{e.original}</span></td>
                    <td className="py-2 pr-3 font-bold text-correct"><span className="sr-only">Correct: </span>{e.correction}</td>
                    <td className="py-2">{e.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <details className="rounded-xl border border-border bg-bg p-4" open={grading.source === 'self'}>
        <summary className="cursor-pointer font-bold">{candidateLabel}</summary>
        <div className="mt-3"><MarkedText text={candidateText} marks={errorMarks} /></div>
      </details>

      {grading.improvedVersion && (
        <details className="rounded-xl border border-border bg-bg p-4">
          <summary className="cursor-pointer font-bold">Improved version</summary>
          <div className="mt-3 whitespace-pre-wrap font-serif leading-relaxed">{grading.improvedVersion}</div>
          <button type="button" onClick={() => { void navigator.clipboard.writeText(grading.improvedVersion!); setCopied(true); }}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1 text-sm font-bold">
            <Copy size={14} aria-hidden="true" /> {copied ? 'Copied' : 'Copy'}
          </button>
        </details>
      )}
    </div>
  );
}

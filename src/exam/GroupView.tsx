import { Fragment, type ReactNode } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { Group, Option } from '../content/schema';
import { keyFor, type AnswerMap } from './objective';
import { ZoomableImage } from './ZoomableImage';

export interface GroupViewProps {
  group: Group;
  answers: AnswerMap;
  onAnswer: (key: string, value: string | string[]) => void;
  /** Practice mode instant check: true = correct, false = wrong, null = not shown. */
  feedback?: (n: number) => boolean | null;
  assetUrl: (src: string) => string;
}

/** Correct / wrong mark: icon and text, never colour alone. */
export function Verdict({ ok }: { ok: boolean }) {
  return ok ? (
    <span className="inline-flex items-center gap-1 font-sans text-sm font-bold text-correct"><CheckCircle2 size={16} aria-hidden="true" />Correct</span>
  ) : (
    <span className="inline-flex items-center gap-1 font-sans text-sm font-bold text-wrong"><XCircle size={16} aria-hidden="true" />Wrong</span>
  );
}

function Fb({ n, feedback }: { n: number; feedback?: (n: number) => boolean | null }) {
  const v = feedback?.(n);
  return v === null || v === undefined ? null : <Verdict ok={v} />;
}

export const QNum = ({ n }: { n: number }) => (
  <span className="mr-2 inline-grid h-7 min-w-7 place-items-center rounded-md bg-text px-1 font-sans text-sm font-bold text-bg">{n}</span>
);

/** Renders a template: "- " list items, "| a | b |" tables, flow-chart boxes, and [[n]] slots. */
export function TemplateView({ template, layout, slot }: { template: string; layout?: string; slot: (n: number) => ReactNode }) {
  const inline = (s: string) =>
    s.split(/(\[\[\d+\]\])/).map((part, i) => {
      const m = part.match(/^\[\[(\d+)\]\]$/);
      return m ? <Fragment key={i}>{slot(Number(m[1]))}</Fragment> : <Fragment key={i}>{part}</Fragment>;
    });

  // Arrow glyphs between flow-chart boxes are drawn by the layout, not kept as lines.
  const lines = template.split('\n').filter((l) => !/^[-\s]*[↓→⬇➔▼]+\s*$/.test(l));
  const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length; ) {
    if (lines[i].startsWith('|')) {
      const raw: string[] = [];
      while (i < lines.length && lines[i].startsWith('|')) raw.push(lines[i++]);
      // Markdown convention: a "|---|---|" row under the first row makes it a header row.
      const isSep = (l: string) => /^\|[\s:|-]+\|$/.test(l) && l.includes('-');
      const hasHeader = raw.length > 1 && isSep(raw[1]);
      const rows = raw.filter((l) => !isSep(l)).map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      const head = hasHeader ? rows.shift()! : null;
      blocks.push(
        // Narrower answer boxes inside tables, so wide tables fit the column.
        <div key={i} className="my-3 overflow-x-auto [&_input]:w-28 [&_select]:max-w-44">
          <table className="w-full border-collapse text-left">
            {head && (
              <thead>
                <tr>{head.map((c, ci) => <th key={ci} scope="col" className="border border-border bg-surface-2 px-3 py-2 font-bold">{inline(c)}</th>)}</tr>
              </thead>
            )}
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>{r.map((c, ci) => <td key={ci} className="border border-border px-3 py-2 align-top">{inline(c)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else if (layout === 'flowchart') {
      const steps: string[] = [];
      while (i < lines.length && !lines[i].startsWith('|')) steps.push(lines[i++].replace(/^- /, ''));
      blocks.push(
        <ol key={i} className="my-3 flex flex-col items-center gap-0">
          {steps.map((s, si) => (
            <li key={si} className="flex flex-col items-center">
              {si > 0 && <span aria-hidden="true" className="my-1 text-muted">↓</span>}
              <span className="block max-w-xl rounded-lg border-2 border-border bg-bg px-4 py-2 text-center">{inline(s)}</span>
            </li>
          ))}
        </ol>,
      );
    } else if (lines[i].startsWith('- ')) {
      const items: string[] = [];
      while (i < lines.length && lines[i].startsWith('- ')) items.push(lines[i++].slice(2));
      blocks.push(<ul key={i} className="my-1 list-disc space-y-2 pl-6">{items.map((it, k) => <li key={k}>{inline(it)}</li>)}</ul>);
    } else {
      const line = lines[i++];
      if (line.trim()) blocks.push(<p key={i} className="my-2">{inline(line)}</p>);
    }
  }
  return <div className="leading-loose">{blocks}</div>;
}

function OptionsBox({ options, title }: { options: Option[]; title?: string }) {
  return (
    <div className="my-3 rounded-lg border border-border bg-bg p-3">
      {title && <p className="mb-1 font-bold">{title}</p>}
      <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {options.map((o) => (
          <li key={o.letter} className="flex gap-2"><strong className="w-7 shrink-0">{o.letter}</strong><span>{o.text}</span></li>
        ))}
      </ul>
    </div>
  );
}

export function LetterSelect({ n, options, value, onChange }: { n: number; options: Option[]; value: string; onChange: (v: string) => void }) {
  return (
    <select id={`q-${n}`} data-q={n} aria-label={`Question ${n}`} value={value} onChange={(e) => onChange(e.target.value)}
      className={`rounded-md border-2 bg-surface px-2 py-1 font-sans text-[0.95em] ${value ? 'border-accent' : 'border-border'}`}>
      <option value="">{n} — choose</option>
      {options.map((o) => (
        <option key={o.letter} value={o.letter}>{o.letter}{o.text ? ` — ${o.text.length > 70 ? `${o.text.slice(0, 67)}…` : o.text}` : ''}</option>
      ))}
    </select>
  );
}

export function GroupView({ group: g, answers, onAnswer, feedback, assetUrl }: GroupViewProps) {
  const val = (n: number) => (answers[keyFor(g, n)] as string | undefined) ?? '';

  const gapInput = (n: number) => (
    <span className="mx-1 inline-flex items-center gap-1 align-baseline" data-q={n}>
      <label htmlFor={`q-${n}`} className="sr-only">Question {n}</label>
      <input id={`q-${n}`} value={val(n)} onChange={(e) => onAnswer(String(n), e.target.value)}
        placeholder={String(n)} spellCheck={false} autoComplete="off" autoCorrect="off" autoCapitalize="off"
        className={`w-40 rounded-md border-2 bg-surface px-2 py-0.5 text-center font-sans text-[0.95em] placeholder:font-bold placeholder:text-muted ${val(n) ? 'border-accent' : 'border-border'}`} />
      <Fb n={n} feedback={feedback} />
    </span>
  );

  const selectSlot = (n: number, options: Option[]) => (
    <span className="mx-1 inline-flex items-center gap-1 align-baseline">
      <LetterSelect n={n} options={options} value={val(n)} onChange={(v) => onAnswer(String(n), v)} />
      <Fb n={n} feedback={feedback} />
    </span>
  );

  return (
    <section className="mb-8" aria-label={`Questions ${g.type === 'chooseMany' || g.type === 'unsupported' ? g.numbers.join(', ') : g.questions.map((q) => q.number).join(', ')}`}>
      <p className="whitespace-pre-line font-sans text-[0.9em] text-muted">{g.instruction}</p>
      {g.figure && <ZoomableImage src={assetUrl(g.figure.src)} alt={g.figure.alt} className="my-3" />}
      {'title' in g && g.title && <h3 className="mt-3 text-center font-bold">{g.title}</h3>}

      {g.type === 'gap' && <TemplateView template={g.template} layout={g.layout} slot={gapInput} />}

      {g.type === 'wordBank' && (
        <>
          <TemplateView template={g.template} slot={(n) => selectSlot(n, g.options)} />
          <OptionsBox options={g.options} />
        </>
      )}

      {(g.type === 'tfng' || g.type === 'ynng') && (
        <ol className="mt-3 space-y-4">
          {g.questions.map((q) => {
            const choices = g.type === 'tfng' ? ['TRUE', 'FALSE', 'NOT GIVEN'] : ['YES', 'NO', 'NOT GIVEN'];
            return (
              <li key={q.number} data-q={q.number}>
                <fieldset>
                  <legend className="flex"><QNum n={q.number} /><span>{q.prompt}</span></legend>
                  <div className="mt-2 flex flex-wrap items-center gap-2 pl-9">
                    {choices.map((c, ci) => (
                      <label key={c} className={`cursor-pointer rounded-md border-2 px-3 py-1 font-sans text-[0.9em] font-bold has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent ${val(q.number) === c ? 'border-accent bg-accent-soft' : 'border-border'}`}>
                        <input type="radio" className="sr-only" name={`q${q.number}`} id={ci === 0 ? `q-${q.number}` : undefined}
                          checked={val(q.number) === c} onChange={() => onAnswer(String(q.number), c)} />
                        {c}
                      </label>
                    ))}
                    <Fb n={q.number} feedback={feedback} />
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ol>
      )}

      {g.type === 'mcq' && (
        <ol className="mt-3 space-y-5">
          {g.questions.map((q) => (
            <li key={q.number} data-q={q.number}>
              <fieldset>
                <legend className="flex"><QNum n={q.number} /><span>{q.prompt}</span></legend>
                <div className="mt-2 space-y-1.5 pl-9">
                  {q.options.map((o, oi) => (
                    <label key={o.letter} className={`flex cursor-pointer gap-2 rounded-md border-2 px-3 py-1.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent ${val(q.number) === o.letter ? 'border-accent bg-accent-soft' : 'border-transparent'}`}>
                      <input type="radio" className="sr-only" name={`q${q.number}`} id={oi === 0 ? `q-${q.number}` : undefined}
                        checked={val(q.number) === o.letter} onChange={() => onAnswer(String(q.number), o.letter)} />
                      <strong className="font-sans">{o.letter}</strong><span>{o.text}</span>
                    </label>
                  ))}
                  <Fb n={q.number} feedback={feedback} />
                </div>
              </fieldset>
            </li>
          ))}
        </ol>
      )}

      {g.type === 'chooseMany' && (() => {
        const key = keyFor(g, g.numbers[0]);
        const chosen = (answers[key] as string[] | undefined) ?? [];
        const max = g.numbers.length;
        return (
          <fieldset className="mt-3" data-q={g.numbers[0]}>
            <legend className="flex flex-wrap items-center">
              {g.numbers.map((n) => <QNum key={n} n={n} />)}<span>{g.prompt}</span>
            </legend>
            <p className="mt-1 pl-1 font-sans text-[0.85em] text-muted">Choose {max} letters ({chosen.length}/{max} chosen).</p>
            <div className="mt-2 space-y-1.5">
              {g.options.map((o, oi) => {
                const on = chosen.includes(o.letter);
                return (
                  <label key={o.letter} className={`flex cursor-pointer gap-2 rounded-md border-2 px-3 py-1.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent ${on ? 'border-accent bg-accent-soft' : 'border-transparent'} ${!on && chosen.length >= max ? 'opacity-60' : ''}`}>
                    <input type="checkbox" className="sr-only" id={oi === 0 ? `q-${g.numbers[0]}` : undefined} checked={on}
                      disabled={!on && chosen.length >= max}
                      onChange={() => onAnswer(key, on ? chosen.filter((l) => l !== o.letter) : [...chosen, o.letter].sort())} />
                    <strong className="font-sans">{o.letter}</strong><span>{o.text}</span>
                  </label>
                );
              })}
            </div>
            <div className="mt-1 flex gap-3">{g.numbers.map((n) => <Fb key={n} n={n} feedback={feedback} />)}</div>
          </fieldset>
        );
      })()}

      {g.type === 'matching' && (
        <>
          {g.options.some((o) => o.text) && <OptionsBox options={g.options} title={g.optionsTitle} />}
          {g.reusable && !/more than once/i.test(g.instruction) && <p className="font-sans text-[0.85em] text-muted">You may use any letter more than once.</p>}
          <ol className="mt-3 space-y-3">
            {g.questions.map((q) => (
              <li key={q.number} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex flex-1 basis-64"><QNum n={q.number} />
                  <span>{q.prompt ?? (g.figure ? 'Label on the figure' : 'Section marked in the passage')}</span>
                </span>
                {selectSlot(q.number, g.options)}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, Bot, CheckCircle2, MinusCircle, RotateCcw, XCircle, type LucideIcon } from 'lucide-react';
import type { Group } from '../../content/schema';
import { findEvidence } from '../../content/evidence';
import { formatBand } from '../../scoring/bands';
import { gradeObjective, typeLabel, type AnswerMap, type ObjectiveState, type PartLike, type QuestionResult } from '../../exam/objective';
import { formatClock } from '../../exam/useCountdown';
import { PassageText } from '../../exam/PassageText';
import { startAttempt, type Attempt } from '../../storage/db';
import { usePrefs } from '../../prefs/PrefsProvider';

export interface ResultPart extends PartLike {
  /** Passage (Reading) or transcript (Listening) where the evidence is highlighted. */
  text?: string;
  textLabel: string;
}

interface Props {
  attempt: Attempt;
  parts: ResultPart[];
  section: 'reading' | 'listening';
  icon: LucideIcon;
  testTitle: string;
  durationSec: number;
  /** Extra tools per part in the correction (e.g. replay audio in Listening). */
  partTools?: (partIndex: number) => ReactNode;
}

function optionText(g: Group, n: number, letter: string): string {
  if (!letter) return '';
  let opts: { letter: string; text: string }[] = [];
  if (g.type === 'mcq') opts = g.questions.find((q) => q.number === n)?.options ?? [];
  else if ('options' in g) opts = g.options;
  const o = opts.find((x) => x.letter === letter);
  return o?.text ? `${letter} — ${o.text}` : letter;
}

const isLetterType = (g: Group) => ['mcq', 'matching', 'wordBank', 'chooseMany'].includes(g.type);

function Status({ r }: { r: QuestionResult }) {
  if (r.correct) return <span className="inline-flex items-center gap-1 font-bold text-correct"><CheckCircle2 size={18} aria-hidden="true" />Correct</span>;
  if (!r.given) return <span className="inline-flex items-center gap-1 font-bold text-wrong"><MinusCircle size={18} aria-hidden="true" />Not answered</span>;
  return <span className="inline-flex items-center gap-1 font-bold text-wrong"><XCircle size={18} aria-hidden="true" />Wrong</span>;
}

function Bar({ label, got, total }: { label: string; got: number; total: number }) {
  const pct = total ? Math.round((got / total) * 100) : 0;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
      <span className="truncate text-sm">{label}</span>
      <span className="text-sm font-bold tabular-nums">{got}/{total}</span>
      <span className="col-span-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <span className={`block h-full rounded-full ${pct < 50 ? 'bg-wrong' : pct < 75 ? 'bg-warn' : 'bg-correct'}`} style={{ width: `${pct}%` }} />
      </span>
    </li>
  );
}

export function ObjectiveResult({ attempt, parts, section, icon: Icon, testTitle, durationSec, partTools }: Props) {
  const navigate = useNavigate();
  const { explanationLang, setExplanationLang } = usePrefs();
  const answers = ((attempt.state ?? {}) as Partial<ObjectiveState>).answers ?? ({} as AnswerMap);
  const { results, raw, total } = useMemo(() => gradeObjective(parts, answers), [parts, answers]);
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const passageRef = useRef<HTMLDivElement>(null);

  const byPart = parts.map((p, pi) => {
    const rs = results.filter((r) => r.part === pi);
    return { label: p.title, got: rs.filter((r) => r.correct).length, total: rs.length };
  });
  const typeMap = new Map<string, { got: number; total: number }>();
  for (const r of results) {
    const k = typeLabel(r.group);
    const v = typeMap.get(k) ?? { got: 0, total: 0 };
    v.total++;
    if (r.correct) v.got++;
    typeMap.set(k, v);
  }
  const byType = [...typeMap.entries()].sort((a, b) => a[1].got / a[1].total - b[1].got / b[1].total);

  const shown = errorsOnly ? results.filter((r) => !r.correct) : results;
  const sel = results.find((r) => r.number === selected) ?? null;
  const selPart = sel ? parts[sel.part] : null;
  const marks = sel?.evidence && selPart?.text ? findEvidence(selPart.text, sel.evidence).ranges : [];

  useEffect(() => {
    if (!sel) return;
    const el = passageRef.current?.querySelector('[data-evidence]');
    el?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [sel]);

  const retake = async () => {
    const a = await startAttempt(attempt.testId, section, attempt.mode, durationSec);
    navigate(`/exam/${attempt.testId}/${section}?attempt=${a.id}`);
  };

  const label = section === 'reading' ? 'Reading' : 'Listening';

  return (
    <div>
      <Link to="/" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft size={16} aria-hidden="true" /> All tests
      </Link>

      <header className="mt-4 flex flex-wrap items-center gap-3">
        <span className="grid size-11 place-items-center rounded-lg bg-accent-soft text-accent"><Icon size={24} aria-hidden="true" /></span>
        <div>
          <h1 className="text-2xl font-bold">{label} result</h1>
          <p className="text-sm text-muted">
            {testTitle} · {new Date(attempt.submittedAt ?? attempt.updatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
            {attempt.mode === 'practice' && <span className="ml-2 rounded bg-surface-2 px-1.5 py-0.5 text-xs font-bold uppercase">Practice score</span>}
          </p>
        </div>
      </header>

      <section aria-label="Score" className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-5">
          <p className="text-sm text-muted">Band</p>
          <p className="text-4xl font-bold text-accent">{total === 40 ? formatBand(attempt.band ?? null) : '—'}</p>
          {total !== 40 && <p className="text-xs text-muted">No band: demo test with {total} question(s).</p>}
        </div>
        <div className="rounded-xl border border-border bg-surface p-5">
          <p className="text-sm text-muted">Raw score</p>
          <p className="text-4xl font-bold tabular-nums">{raw}<span className="text-xl text-muted"> / {total}</span></p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-5">
          <p className="text-sm text-muted">Time used</p>
          <p className="text-4xl font-bold tabular-nums">{formatClock(attempt.timeUsedSec ?? 0)}</p>
          <p className="text-xs text-muted">of {formatClock(durationSec)}</p>
        </div>
      </section>
      <p className="mt-2 text-xs text-muted">The band conversion is indicative: real thresholds vary slightly from one test version to another.</p>

      <section aria-labelledby="breakdown" className="mt-6 grid gap-4 md:grid-cols-2">
        <h2 id="breakdown" className="sr-only">Breakdown</h2>
        <div className="rounded-xl border border-border bg-surface p-5">
          <h3 className="font-bold">By part</h3>
          <ul className="mt-3 space-y-3">{byPart.map((p) => <Bar key={p.label} {...p} />)}</ul>
        </div>
        <div className="rounded-xl border border-border bg-surface p-5">
          <h3 className="font-bold">By question type <span className="font-normal text-muted">(weakest first)</span></h3>
          <ul className="mt-3 space-y-3">{byType.map(([k, v]) => <Bar key={k} label={k} {...v} />)}</ul>
        </div>
      </section>

      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" onClick={retake} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 font-bold text-on-accent">
          <RotateCcw size={16} aria-hidden="true" /> Retake this test
        </button>
        <Link to="/history" className="rounded-lg border border-border bg-surface px-4 py-2 font-bold">History</Link>
      </div>

      <section aria-labelledby="correction" className="mt-10">
        <div className="flex flex-wrap items-center gap-4">
          <h2 id="correction" className="text-xl font-bold">Correction</h2>
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} className="size-4 accent-[var(--c-accent)]" />
            My errors only ({results.filter((r) => !r.correct).length})
          </label>
          <label className="ml-auto inline-flex items-center gap-2 text-sm">
            Explanations
            <select value={explanationLang} onChange={(e) => setExplanationLang(e.target.value as 'fr' | 'en')}
              className="rounded-md border border-border bg-surface px-2 py-1">
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>

        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <ol className="space-y-3">
            {shown.length === 0 && <li className="text-muted">No errors. Well done.</li>}
            {shown.map((r) => {
              const g = r.group;
              const exp = r.explanation?.[explanationLang] ?? null;
              const other = r.explanation?.[explanationLang === 'fr' ? 'en' : 'fr'];
              const correctText = isLetterType(g) ? r.accepted.map((a) => optionText(g, r.number, a)).join(' / ') : r.accepted[0];
              const variants = !isLetterType(g) && r.accepted.length > 1 ? r.accepted.slice(1) : [];
              const isSel = selected === r.number;
              const snippet = r.evidence && parts[r.part].text ? findEvidence(parts[r.part].text!, r.evidence).ranges[0] : undefined;
              return (
                <li key={r.number} className={`rounded-xl border bg-surface p-4 ${isSel ? 'border-accent ring-2 ring-accent' : 'border-border'}`}>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="grid h-7 min-w-7 place-items-center rounded-md bg-text px-1 text-sm font-bold text-bg">{r.number}</span>
                    <Status r={r} />
                    <span className="text-xs text-muted">{parts[r.part].title} · {typeLabel(g)}</span>
                  </div>
                  {r.prompt && <p className="mt-2">{r.prompt}</p>}
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                    <dt className="text-muted">Your answer</dt>
                    <dd className={r.correct ? 'font-bold text-correct' : 'font-bold text-wrong'}>
                      {r.given ? (isLetterType(g) ? optionText(g, r.number, r.given) : r.given) : '(no answer)'}
                    </dd>
                    <dt className="text-muted">Correct answer</dt>
                    <dd className="font-bold">{correctText || '—'}</dd>
                    {variants.length > 0 && (<><dt className="text-muted">Also accepted</dt><dd>{variants.join(', ')}</dd></>)}
                  </dl>
                  {(exp || other) && r.explanation?.source === 'ai' && (
                    <p className="mt-2 inline-flex items-center gap-1 text-xs text-muted">
                      <Bot size={13} aria-hidden="true" />{explanationLang === 'fr' ? 'Explication rédigée par l’IA' : 'Explanation written by AI'}
                    </p>
                  )}
                  {exp ? <p className="mt-1 text-sm">{exp}</p>
                    : other ? <p className="mt-1 text-sm"><span className="text-muted">({explanationLang === 'fr' ? 'English only' : 'en français seulement'})</span> {other}</p>
                    : r.evidence ? <p className="mt-2 text-sm text-muted">{explanationLang === 'fr'
                        ? 'Pas d’explication écrite pour cette question : le passage justificatif est surligné ci-dessous.'
                        : 'No written explanation for this question: the supporting text is highlighted below.'}</p>
                    : null}
                  {r.evidence && (
                    <>
                      {snippet && parts[r.part].text && (
                        <p className="mt-2 rounded-md bg-surface-2 p-2 font-serif text-sm leading-relaxed lg:hidden">
                          …{parts[r.part].text!.slice(Math.max(0, snippet.start - 80), snippet.start)}
                          <mark className="rounded bg-highlight px-0.5 text-text">{parts[r.part].text!.slice(snippet.start, snippet.end)}</mark>
                          {parts[r.part].text!.slice(snippet.end, snippet.end + 80)}…
                        </p>
                      )}
                      {!snippet && <blockquote className="mt-2 border-l-4 border-border pl-3 font-serif text-sm italic">{r.evidence}</blockquote>}
                      <button type="button" onClick={() => setSelected(r.number)} aria-pressed={isSel}
                        className="mt-2 hidden rounded-md border border-border px-3 py-1 text-sm font-bold hover:bg-surface-2 lg:inline-block">
                        Show in {parts[r.part].textLabel.toLowerCase()}
                      </button>
                    </>
                  )}
                  {partTools?.(r.part)}
                </li>
              );
            })}
          </ol>

          <div className="hidden lg:block">
            <div ref={passageRef} className="sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto rounded-xl border border-border bg-surface p-5">
              {selPart ? (
                <>
                  <p className="font-sans text-sm font-bold text-muted">
                    {selPart.title.startsWith(selPart.textLabel) ? selPart.title : `${selPart.textLabel} · ${selPart.title}`} · evidence for question {sel!.number}
                  </p>
                  {selPart.text
                    ? <PassageText className="mt-3 max-w-[70ch]" text={selPart.text} marks={marks}
                        renderMarker={(n) => <span className="rounded border border-dashed border-border px-2 py-0.5 font-sans text-sm text-muted">Section {n}</span>} />
                    : <p className="mt-3 text-muted">No text available for this part.</p>}
                  {sel!.evidence && marks.length === 0 && <p className="mt-2 text-sm text-warn">The evidence quote could not be located in the text.</p>}
                </>
              ) : (
                <p className="text-muted">Choose “Show in {parts[0]?.textLabel.toLowerCase() ?? 'text'}” on a question to see the highlighted evidence here.</p>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

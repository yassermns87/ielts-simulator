import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Save, XCircle } from 'lucide-react';
import { SECTION_INFO, isSection } from '../../sections';
import type { AnySection, Group, ListeningSection, ReadingSection, SpeakingSection, WritingSection } from '../../content/schema';
import { groupLabel, validateSection, type Problem } from '../../content/validate';
import { findEvidence } from '../../content/evidence';
import { assetUrl, reviewApi } from './api';

type Path = (string | number)[];

function setIn<T>(obj: T, path: Path, value: unknown): T {
  const copy = structuredClone(obj) as Record<string | number, unknown>;
  let cur = copy as Record<string | number, unknown>;
  for (let i = 0; i < path.length - 1; i++) cur = cur[path[i]] as Record<string | number, unknown>;
  const last = path[path.length - 1];
  if (value === undefined) delete cur[last];
  else cur[last] = value;
  return copy as T;
}

function getIn(obj: unknown, path: Path): unknown {
  return path.reduce<unknown>((acc, k) => (acc as Record<string | number, unknown>)?.[k], obj);
}

export function ReviewSection() {
  const { testId = '', section } = useParams();
  const [draft, setDraft] = useState<AnySection | null>(null);
  const [status, setStatus] = useState<'draft' | 'reviewed'>('draft');
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!isSection(section)) return;
    reviewApi.getSection(testId, section).then(
      (r) => { setDraft(r.data); setStatus(r.review.status); setDirty(false); },
      (e: Error) => setMessage({ kind: 'error', text: e.message }),
    );
  }, [testId, section]);

  useEffect(load, [load]);

  const result = useMemo(() => (draft && isSection(section) ? validateSection(section, draft) : null), [draft, section]);

  if (!isSection(section)) return <p>Unknown section.</p>;
  if (!reviewApi.available) return <p>Review works only with the development server (npm run dev).</p>;

  const edit = (path: Path, value: unknown) => {
    setDraft((d) => (d ? setIn(d, path, value) : d));
    setDirty(true);
    setMessage(null);
  };

  /** "Mark as checked": removes one issue the reviewer has verified against the PDF. */
  const resolve = (issuePath: Path) => {
    if (!draft) return;
    const listPath = issuePath.slice(0, -1);
    const list = (getIn(draft, listPath) as string[]).filter((_, i) => i !== issuePath[issuePath.length - 1]);
    edit(listPath, list.length ? list : undefined);
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await reviewApi.saveSection(testId, section, draft);
      setDirty(false);
      setStatus('draft');
      setMessage({ kind: 'ok', text: 'Saved. The section is a draft again until you publish it.' });
    } catch (e) {
      setMessage({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const publish = async (to: 'reviewed' | 'draft') => {
    setBusy(true);
    try {
      await reviewApi.publish(testId, section, to);
      setStatus(to);
      setMessage({ kind: 'ok', text: to === 'reviewed' ? 'Published: the section now appears on the Tests page.' : 'Unpublished.' });
    } catch (e) {
      setMessage({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const { label, icon: Icon } = SECTION_INFO[section];
  const errors = result?.errorCount ?? 0;
  const ctx: Ctx = { testId, edit, resolve, problems: result?.problems ?? [] };

  return (
    <div>
      <Link to="/review" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft size={16} aria-hidden="true" /> All tests
      </Link>

      {/* Sticky action bar: state, counts, save and publish. */}
      <div className="sticky top-0 z-10 -mx-4 mt-3 border-b border-border bg-bg/95 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-3">
          <Icon size={22} aria-hidden="true" className="text-accent" />
          <h1 className="text-xl font-bold">{label} <span className="font-normal text-muted">· {testId}</span></h1>
          <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-sm font-bold ${status === 'reviewed' ? 'text-correct' : 'text-muted'}`}>
            {status === 'reviewed' ? <CheckCircle2 size={15} aria-hidden="true" /> : null}
            {status === 'reviewed' ? 'Published' : 'Draft'}
          </span>
          <span className="text-sm">
            <span className={errors ? 'font-bold text-wrong' : 'text-correct'}>{errors} error{errors === 1 ? '' : 's'}</span>
            <span className="text-muted"> · {result?.warningCount ?? 0} warning(s)</span>
          </span>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={save} disabled={!dirty || busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-bold disabled:opacity-50">
              <Save size={16} aria-hidden="true" /> Save changes
            </button>
            {status === 'reviewed' ? (
              <button type="button" onClick={() => publish('draft')} disabled={busy}
                className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-bold">Unpublish</button>
            ) : (
              <button type="button" onClick={() => publish('reviewed')} disabled={busy || dirty || errors > 0}
                title={errors > 0 ? 'Fix every error first' : dirty ? 'Save your changes first' : undefined}
                className="rounded-lg bg-accent px-3 py-2 text-sm font-bold text-on-accent disabled:opacity-50">Publish section</button>
            )}
          </div>
        </div>
        {message && (
          <p role="status" className={`mt-2 text-sm ${message.kind === 'ok' ? 'text-correct' : 'text-wrong'}`}>{message.text}</p>
        )}
      </div>

      {!draft && !message && <p className="mt-6 text-muted">Loading…</p>}
      {result && result.problems.length > 0 && <ProblemSummary problems={result.problems} />}

      {draft?.section === 'reading' && <ReadingReview data={draft} ctx={ctx} />}
      {draft?.section === 'listening' && <ListeningReview data={draft} ctx={ctx} />}
      {draft?.section === 'writing' && <WritingReview data={draft} ctx={ctx} />}
      {draft?.section === 'speaking' && <SpeakingReview data={draft} ctx={ctx} />}
    </div>
  );
}

interface Ctx {
  testId: string;
  edit: (path: Path, value: unknown) => void;
  resolve: (issuePath: Path) => void;
  problems: Problem[];
}

function ProblemSummary({ problems }: { problems: Problem[] }) {
  const errors = problems.filter((p) => p.level === 'error');
  const warnings = problems.filter((p) => p.level === 'warning');
  return (
    <details open={errors.length > 0} className="mt-4 rounded-xl border border-border bg-surface p-4">
      <summary className="cursor-pointer font-bold">Problems to check ({problems.length})</summary>
      <ul className="mt-3 space-y-1 text-sm">
        {[...errors, ...warnings].map((p, i) => (
          <li key={i} className="flex gap-2">
            {p.level === 'error'
              ? <XCircle size={16} className="mt-0.5 shrink-0 text-wrong" aria-label="Error" />
              : <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" aria-label="Warning" />}
            <span><span className="text-muted">{p.where}:</span> {p.message}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Issues flagged by the import, each with a "Mark as checked" button. */
function Issues({ issues, path, ctx }: { issues?: string[]; path: Path; ctx: Ctx }) {
  if (!issues?.length) return null;
  return (
    <ul className="mt-2 space-y-1">
      {issues.map((msg, i) => (
        <li key={i} className="flex flex-wrap items-center gap-2 rounded-md border border-wrong/40 bg-wrong/5 px-3 py-2 text-sm">
          <XCircle size={16} className="shrink-0 text-wrong" aria-hidden="true" />
          <span className="flex-1"><span className="sr-only">Issue: </span>{msg}</span>
          <button type="button" onClick={() => ctx.resolve([...path, i])}
            className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-xs font-bold">
            <Check size={14} aria-hidden="true" /> Mark as checked
          </button>
        </li>
      ))}
    </ul>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <section className="mt-4 rounded-xl border border-border bg-surface p-4">{children}</section>;
}

/** Renders [[n]] gap markers as numbered chips. */
function WithGaps({ text, className = '' }: { text: string; className?: string }) {
  const parts = text.split(/(\[\[\d+\]\])/);
  return (
    <div className={`whitespace-pre-wrap ${className}`}>
      {parts.map((p, i) => {
        const m = p.match(/^\[\[(\d+)\]\]$/);
        return m ? (
          <span key={i} className="mx-0.5 inline-block min-w-[3.5rem] rounded border border-accent bg-accent-soft px-1.5 text-center font-sans text-sm font-bold text-accent">{m[1]}</span>
        ) : <span key={i}>{p}</span>;
      })}
    </div>
  );
}

function EvidenceView({ evidence, source, path, ctx }: { evidence?: string; source?: string; path: Path; ctx: Ctx }) {
  const match = evidence && source ? findEvidence(source, evidence) : null;
  const state = !evidence ? 'none' : !source ? 'nosource' : !match?.ranges.length ? 'missing' : match.complete ? 'found' : 'partial';
  const r = match?.ranges[0];
  return (
    <div className="mt-2">
      <label className="block text-xs font-bold text-muted">
        Evidence quote{' '}
        <span className={state === 'found' ? 'text-correct' : state === 'partial' || state === 'none' ? 'text-warn' : state === 'missing' ? 'text-wrong' : ''}>
          {{ found: '· found in the text', partial: '· partly found', missing: '· NOT found in the text', none: '· none', nosource: '' }[state]}
        </span>
        <textarea value={evidence ?? ''} rows={2}
          onChange={(e) => ctx.edit(path, e.target.value || undefined)}
          className="mt-1 block w-full rounded-md border border-border bg-bg p-2 font-normal text-text" />
      </label>
      {r && source && (
        <p className="mt-1 rounded-md bg-surface-2 p-2 font-serif text-sm leading-relaxed">
          …{source.slice(Math.max(0, r.start - 90), r.start)}
          <mark className="rounded bg-highlight px-0.5 text-text">{source.slice(r.start, r.end)}</mark>
          {source.slice(r.end, r.end + 90)}…
        </p>
      )}
    </div>
  );
}

type Expl = { en?: string; fr?: string; source?: 'ai' | 'human'; model?: string } | undefined;

/** Explanation in both languages. Editing it marks it as written by a person (never rewritten by the AI). */
function ExplanationInput({ value, path, ctx }: { value: Expl; path: Path; ctx: Ctx }) {
  const set = (lang: 'en' | 'fr', text: string) => {
    const next = { ...(value ?? {}), [lang]: text || undefined, source: 'human' as const };
    delete next.model;
    ctx.edit(path, next.en || next.fr ? next : undefined);
  };
  return (
    <details className="mt-2" open={!!value}>
      <summary className="cursor-pointer text-xs font-bold text-muted">
        Explanation {value?.source === 'ai' ? <span className="rounded bg-accent-soft px-1.5 py-0.5 text-accent">written by AI: check it</span> : value ? '(written by a person)' : '(none)'}
      </summary>
      <div className="mt-1 grid gap-2 md:grid-cols-2">
        {(['fr', 'en'] as const).map((lang) => (
          <label key={lang} className="block text-xs font-bold text-muted">
            {lang === 'fr' ? 'Français' : 'English'}
            <textarea value={value?.[lang] ?? ''} rows={3} onChange={(e) => set(lang, e.target.value)}
              className="mt-1 block w-full rounded-md border border-border bg-bg p-2 font-normal text-text" />
          </label>
        ))}
      </div>
    </details>
  );
}

function AnswersInput({ answers, path, ctx }: { answers: string[]; path: Path; ctx: Ctx }) {
  return (
    <label className="block text-xs font-bold text-muted">
      Accepted answers <span className="font-normal">(official first, variants separated by |)</span>
      <input value={answers.join(' | ')}
        onChange={(e) => ctx.edit(path, e.target.value.split('|').map((s) => s.trim()).filter(Boolean))}
        className={`mt-1 block w-full rounded-md border bg-bg p-2 font-normal text-text ${answers.length ? 'border-border' : 'border-wrong'}`} />
    </label>
  );
}

function GroupReview({ g, base, source, ctx }: { g: Group; base: Path; source?: string; ctx: Ctx }) {
  return (
    <Card>
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="font-bold">{groupLabel(g)}</h3>
        <span className="rounded bg-surface-2 px-2 py-0.5 text-xs text-muted">
          {g.type}{g.type === 'gap' ? ` · ${g.layout} · max ${g.wordLimit} word(s)${g.allowNumber ? ' + number' : ''}` : ''}
        </span>
      </div>
      {g.instruction && <p className="mt-1 whitespace-pre-line text-sm text-muted">{g.instruction}</p>}
      <Issues issues={g.issues} path={[...base, 'issues']} ctx={ctx} />
      {g.figure && (
        <img src={assetUrl(ctx.testId, g.figure.src)} alt={g.figure.alt} className="figure-light mt-3 max-h-96 w-auto" />
      )}
      {'title' in g && g.title && <p className="mt-3 font-bold">{g.title}</p>}
      {(g.type === 'gap' || g.type === 'wordBank') && (
        <>
          <WithGaps text={g.template} className="mt-2 rounded-md border border-border bg-bg p-3 font-serif text-sm" />
          <details className="mt-1">
            <summary className="cursor-pointer text-xs font-bold text-muted">Edit the text</summary>
            <label className="mt-1 block text-xs text-muted">
              One line per item. [[n]] marks the gap of question n, “- ” starts a list item, “| a | b |” is a table row.
              <textarea value={g.template} rows={Math.min(16, g.template.split('\n').length + 2)}
                onChange={(e) => ctx.edit([...base, 'template'], e.target.value)}
                className="mt-1 block w-full rounded-md border border-border bg-bg p-2 font-mono text-xs text-text" />
            </label>
          </details>
        </>
      )}
      {'options' in g && (
        <div className="mt-3">
          {g.type === 'matching' && g.optionsTitle && <p className="text-sm font-bold">{g.optionsTitle}</p>}
          <ul className="grid gap-x-6 text-sm sm:grid-cols-2">
            {g.options.map((o) => <li key={o.letter}><strong>{o.letter}</strong> {o.text}</li>)}
          </ul>
          {g.type === 'matching' && g.reusable && <p className="text-xs text-muted">Letters may be used more than once.</p>}
        </div>
      )}
      {g.type === 'unsupported' && <pre className="mt-2 whitespace-pre-wrap rounded-md bg-surface-2 p-3 text-xs">{g.raw}</pre>}
      {g.type === 'chooseMany' && (
        <div className="mt-3 border-t border-border pt-3">
          <p className="font-bold">{g.numbers.join(' & ')}. {g.prompt}</p>
          <AnswersInput answers={g.answers} path={[...base, 'answers']} ctx={ctx} />
          <EvidenceView evidence={g.evidence} source={source} path={[...base, 'evidence']} ctx={ctx} />
          <ExplanationInput value={g.explanation} path={[...base, 'explanation']} ctx={ctx} />
        </div>
      )}
      {'questions' in g && (
        <ol className="mt-3 space-y-4">
          {g.questions.map((q, qi) => {
            const qPath = [...base, 'questions', qi];
            return (
              <li key={q.number} className="border-t border-border pt-3">
                <p><strong className="mr-2 text-accent">{q.number}</strong>{q.prompt ?? <span className="text-muted">(no text: see the gap or the figure)</span>}</p>
                {'options' in q && Array.isArray(q.options) && (
                  <ul className="ml-6 text-sm">{(q.options as { letter: string; text: string }[]).map((o) => <li key={o.letter}><strong>{o.letter}</strong> {o.text}</li>)}</ul>
                )}
                <Issues issues={q.issues} path={[...qPath, 'issues']} ctx={ctx} />
                <div className="mt-2"><AnswersInput answers={q.answers} path={[...qPath, 'answers']} ctx={ctx} /></div>
                <EvidenceView evidence={q.evidence} source={source} path={[...qPath, 'evidence']} ctx={ctx} />
                <ExplanationInput value={q.explanation} path={[...qPath, 'explanation']} ctx={ctx} />
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

function ReadingReview({ data, ctx }: { data: ReadingSection; ctx: Ctx }) {
  return (
    <>
      <Issues issues={data.issues} path={['issues']} ctx={ctx} />
      {data.parts.map((p, pi) => (
        <div key={pi} className="mt-8">
          <h2 className="text-lg font-bold">{p.title}{p.heading && <span className="font-normal"> — {p.heading}</span>}</h2>
          {p.subheading && <p className="text-sm italic text-muted">{p.subheading}</p>}
          <Issues issues={p.issues} path={['parts', pi, 'issues']} ctx={ctx} />
          <details className="mt-2 rounded-xl border border-border bg-surface p-4">
            <summary className="cursor-pointer font-bold">Passage text</summary>
            <WithGaps text={p.passage} className="mt-2 max-w-[75ch] font-serif leading-relaxed" />
          </details>
          {p.groups.map((g, gi) => <GroupReview key={gi} g={g} base={['parts', pi, 'groups', gi]} source={p.passage} ctx={ctx} />)}
        </div>
      ))}
    </>
  );
}

function ListeningReview({ data, ctx }: { data: ListeningSection; ctx: Ctx }) {
  return (
    <>
      <Issues issues={data.issues} path={['issues']} ctx={ctx} />
      {data.parts.map((p, pi) => (
        <div key={pi} className="mt-8">
          <h2 className="text-lg font-bold">{p.title}</h2>
          <Issues issues={p.issues} path={['parts', pi, 'issues']} ctx={ctx} />
          {p.audio ? (
            <audio controls preload="none" src={assetUrl(ctx.testId, p.audio.src)} className="mt-2 w-full max-w-xl">
              <track kind="captions" />
            </audio>
          ) : <p className="mt-2 text-sm text-wrong">No audio for this part.</p>}
          {p.transcript && (
            <details className="mt-2 rounded-xl border border-border bg-surface p-4">
              <summary className="cursor-pointer font-bold">Transcript</summary>
              <p className="mt-2 max-w-[75ch] whitespace-pre-wrap font-serif leading-relaxed">{p.transcript}</p>
            </details>
          )}
          {p.groups.map((g, gi) => <GroupReview key={gi} g={g} base={['parts', pi, 'groups', gi]} source={p.transcript} ctx={ctx} />)}
        </div>
      ))}
    </>
  );
}

function WritingReview({ data, ctx }: { data: WritingSection; ctx: Ctx }) {
  return (
    <>
      <Issues issues={data.issues} path={['issues']} ctx={ctx} />
      {data.tasks.map((t, ti) => (
        <Card key={ti}>
          <h2 className="text-lg font-bold">Task {t.number} <span className="text-sm font-normal text-muted">· at least {t.minWords} words · about {t.suggestedMinutes} min</span></h2>
          <Issues issues={t.issues} path={['tasks', ti, 'issues']} ctx={ctx} />
          <p className="mt-2 max-w-[75ch] whitespace-pre-wrap">{t.prompt}</p>
          {t.figures.map((f) => <img key={f.src} src={assetUrl(ctx.testId, f.src)} alt={f.alt} className="figure-light mt-3 max-h-[28rem] w-auto" />)}
          {t.number === 1 && (
            <label className="mt-3 block text-xs font-bold text-muted">
              Chart data for the AI grader (optional, describe the figures in words)
              <textarea value={t.chartData ?? ''} rows={3} onChange={(e) => ctx.edit(['tasks', ti, 'chartData'], e.target.value || undefined)}
                className="mt-1 block w-full rounded-md border border-border bg-bg p-2 font-normal text-text" />
            </label>
          )}
        </Card>
      ))}
    </>
  );
}

function SpeakingReview({ data, ctx }: { data: SpeakingSection; ctx: Ctx }) {
  return (
    <>
      <Issues issues={data.issues} path={['issues']} ctx={ctx} />
      <Card>
        <h2 className="text-lg font-bold">Part 1 · Introduction and interview</h2>
        {data.part1.topics.map((t, i) => (
          <ol key={i} className="mt-2 list-decimal space-y-1 pl-6">{t.questions.map((q) => <li key={q}>{q}</li>)}</ol>
        ))}
      </Card>
      <Card>
        <h2 className="text-lg font-bold">Part 2 · Cue card <span className="text-sm font-normal text-muted">· {data.part2.prepSeconds}s preparation · up to {data.part2.speakSeconds}s</span></h2>
        <div className="mt-2 max-w-xl rounded-lg border border-border bg-bg p-4">
          <p className="font-bold">{data.part2.topic}</p>
          <p className="mt-2">You should say:</p>
          <ul className="list-disc pl-6">{data.part2.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
          {data.part2.closing && <p className="mt-1">{data.part2.closing}</p>}
        </div>
      </Card>
      <Card>
        <h2 className="text-lg font-bold">Part 3 · Discussion</h2>
        {data.part3.topics.map((t, i) => (
          <ol key={i} className="mt-2 list-decimal space-y-1 pl-6">{t.questions.map((q) => <li key={q}>{q}</li>)}</ol>
        ))}
      </Card>
    </>
  );
}

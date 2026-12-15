import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { listTests, type TestEntry } from '../content/loader';
import { SECTIONS, SECTION_INFO, type Section } from '../sections';
import { getSectionSummary, type SectionSummary } from '../storage/db';
import { StatusBadge } from '../components/StatusBadge';

type Summaries = Record<string, SectionSummary>;
const key = (testId: string, section: Section) => `${testId}/${section}`;

export function Home() {
  const [tests] = useState(() => listTests());
  const [summaries, setSummaries] = useState<Summaries>({});

  useEffect(() => {
    let cancelled = false;
    const pairs = tests.flatMap((t) => SECTIONS.map((s) => [t.id, s] as const));
    Promise.all(pairs.map(async ([id, s]) => [key(id, s), await getSectionSummary(id, s)] as const)).then((entries) => {
      if (!cancelled) setSummaries(Object.fromEntries(entries));
    });
    return () => { cancelled = true; };
  }, [tests]);

  return (
    <>
      <h1 className="text-2xl font-bold">Practice tests</h1>
      <p className="mt-1 max-w-[70ch] text-muted">
        Each test has four separate sections. Take them in any order: every section has its own timer, saving and results.
      </p>

      {tests.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-border bg-surface p-6 text-muted">
          No reviewed test yet. Import a test, then approve it on the Content review page.
        </p>
      ) : (
        <ul className="mt-8 space-y-6">
          {tests.map((test) => (
            <li key={test.id}>
              <TestCard test={test} summaries={summaries} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function TestCard({ test, summaries }: { test: TestEntry; summaries: Summaries }) {
  return (
    <section aria-labelledby={`t-${test.id}`} className="rounded-xl border border-border bg-surface p-5">
      <h2 id={`t-${test.id}`} className="text-lg font-bold">{test.title}</h2>
      {test.source && <p className="text-sm text-muted">{test.source}</p>}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SECTIONS.map((s) => (
          <li key={s}>
            <SectionTile testId={test.id} section={s} available={test.sections.includes(s)} summary={summaries[key(test.id, s)]} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SectionTile({ testId, section, available, summary }: {
  testId: string; section: Section; available: boolean; summary?: SectionSummary;
}) {
  const { label, icon: Icon, duration, shape } = SECTION_INFO[section];
  const last = summary?.lastSubmitted;
  const body = (
    <>
      <div className="flex items-center gap-2">
        <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent">
          <Icon size={20} aria-hidden="true" />
        </span>
        <span className="font-bold">{label}</span>
      </div>
      <p className="mt-3 text-sm text-muted">{duration}<br />{shape}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        {available ? <StatusBadge status={summary?.status ?? 'not_started'} /> : <span className="text-sm text-muted">Content not imported</span>}
        {last && (
          <span className="text-sm">
            Band <strong>{last.band ?? '—'}</strong>
            {last.raw !== undefined && <span className="text-muted"> · {last.raw}/40</span>}
            {last.mode === 'practice' && <span className="ml-1 rounded bg-surface-2 px-1.5 py-0.5 text-xs text-muted">Practice</span>}
          </span>
        )}
      </div>
    </>
  );

  const base = 'block h-full rounded-lg border border-border p-4';
  return available ? (
    <Link to={`/test/${testId}/${section}`} className={`${base} bg-bg hover:border-accent`}>{body}</Link>
  ) : (
    <div aria-disabled="true" className={`${base} bg-bg opacity-70`}>{body}</div>
  );
}

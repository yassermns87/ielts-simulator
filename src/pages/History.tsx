import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CircleDashed, Trash2 } from 'lucide-react';
import { deleteAttempt, getAllAttempts, type Attempt } from '../storage/db';
import { testTitle } from '../content/loader';
import { SECTION_INFO } from '../sections';
import { formatBand } from '../scoring/bands';
import { SECTION_ORDER, sectionTrend, summarizeTests, type OverallState } from '../scoring/history';
import { formatClock } from '../exam/useCountdown';
import { BandTrend } from '../components/BandTrend';

const fmtDateTime = (t: number) => new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const names = (s: readonly string[]) => s.map((x) => SECTION_INFO[x as keyof typeof SECTION_INFO].label).join(', ');

function overallText(o: OverallState): string {
  switch (o.kind) {
    case 'ready': return '';
    case 'missing': return `Finish ${names(o.sections)} to get the overall band.`;
    case 'ungraded': return `Grade ${names(o.sections)} (AI or band grid) to get the overall band.`;
    case 'below4': return `${names(o.sections)} scored below band 4: no overall band can be given.`;
  }
}

export function History() {
  const [attempts, setAttempts] = useState<Attempt[] | null>(null);
  const load = useCallback(() => { void getAllAttempts().then(setAttempts); }, []);
  useEffect(load, [load]);

  if (!attempts) return <p className="text-muted">Loading…</p>;

  const summaries = summarizeTests(attempts);
  const remove = async (a: Attempt) => {
    if (!window.confirm(`Delete this ${SECTION_INFO[a.section].label} attempt from ${fmtDateTime(a.updatedAt)}? This cannot be undone.`)) return;
    await deleteAttempt(a.id);
    load();
  };

  return (
    <>
      <h1 className="text-2xl font-bold">History</h1>
      <p className="mt-1 max-w-[70ch] text-muted">Your attempts on this device. Bands are estimates, not official IELTS scores.</p>

      {attempts.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-border bg-surface p-6 text-muted">
          No attempt yet. <Link to="/" className="text-accent underline">Choose a test</Link> to start.
        </p>
      ) : (
        <>
          <section aria-labelledby="overall" className="mt-8">
            <h2 id="overall" className="text-lg font-bold">Overall band by test</h2>
            <p className="text-sm text-muted">The mean of the four section bands (latest result of each), rounded to the nearest half band.</p>
            <ul className="mt-4 grid gap-4 lg:grid-cols-2">
              {summaries.map((s) => (
                <li key={s.testId} className="rounded-xl border border-border bg-surface p-5">
                  <div className="flex flex-wrap items-start gap-4">
                    <div className="flex-1">
                      <h3 className="font-bold">{testTitle(s.testId)}</h3>
                      <p className="text-xs text-muted">Last activity {fmtDateTime(s.lastActivity)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted">Overall</p>
                      <p className="text-3xl font-bold text-accent">{s.overall.kind === 'ready' ? formatBand(s.overall.band) : '—'}</p>
                      {s.overall.kind === 'ready' && s.includesPractice && <p className="text-xs text-muted">includes Practice scores</p>}
                    </div>
                  </div>
                  <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
                    {SECTION_ORDER.map((sec) => {
                      const a = s.latest[sec];
                      const Icon = SECTION_INFO[sec].icon;
                      return (
                        <div key={sec} className="rounded-lg bg-bg p-2">
                          <dt className="flex items-center justify-center gap-1 text-xs text-muted"><Icon size={13} aria-hidden="true" />{SECTION_INFO[sec].label}</dt>
                          <dd className="mt-1 font-bold">
                            {a ? (a.band === undefined ? <span className="text-sm text-muted">to grade</span> : formatBand(a.band)) : <span className="text-muted">—</span>}
                            {a?.mode === 'practice' && <span className="block text-[10px] font-normal uppercase text-muted">Practice</span>}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                  {s.overall.kind !== 'ready' && <p className="mt-3 text-sm text-muted">{overallText(s.overall)}</p>}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="progress" className="mt-10">
            <h2 id="progress" className="text-lg font-bold">Progress by section</h2>
            <p className="text-sm text-muted">Each point is a graded attempt, oldest on the left. Filled point: Exam mode. Hollow point: Practice.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {SECTION_ORDER.map((sec) => {
                const pts = sectionTrend(attempts, sec);
                const Icon = SECTION_INFO[sec].icon;
                const latest = pts[pts.length - 1];
                return (
                  <section key={sec} aria-label={`${SECTION_INFO[sec].label} progress`} className="rounded-xl border border-border bg-surface p-4">
                    <div className="flex items-baseline justify-between">
                      <h3 className="flex items-center gap-1.5 font-bold"><Icon size={16} aria-hidden="true" className="text-accent" />{SECTION_INFO[sec].label}</h3>
                      {latest && <span className="text-sm text-muted">latest <strong className="text-text">{formatBand(latest.band)}</strong></span>}
                    </div>
                    {pts.length ? <div className="mt-2"><BandTrend points={pts} label={`${SECTION_INFO[sec].label} bands`} titleOf={testTitle} /></div>
                      : <p className="mt-6 pb-6 text-center text-sm text-muted">No graded attempt yet.</p>}
                  </section>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="attempts" className="mt-10">
            <h2 id="attempts" className="text-lg font-bold">All attempts</h2>
            <div className="mt-3 overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-border text-muted">
                  <tr>
                    {['Date', 'Test', 'Section', 'Mode', 'Score', 'Band', 'Time', ''].map((h) => <th key={h} scope="col" className="px-4 py-2.5 font-bold">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {attempts.map((a) => {
                    const Icon = SECTION_INFO[a.section].icon;
                    const done = a.status === 'submitted';
                    return (
                      <tr key={a.id} className="border-b border-border last:border-0">
                        <td className="px-4 py-2.5 whitespace-nowrap">{fmtDateTime(a.submittedAt ?? a.updatedAt)}</td>
                        <td className="px-4 py-2.5">{testTitle(a.testId)}</td>
                        <td className="px-4 py-2.5"><span className="inline-flex items-center gap-1.5"><Icon size={15} aria-hidden="true" />{SECTION_INFO[a.section].label}</span></td>
                        <td className="px-4 py-2.5">{a.mode === 'practice' ? 'Practice' : 'Exam'}</td>
                        <td className="px-4 py-2.5 tabular-nums">{a.raw !== undefined ? `${a.raw}/40` : '—'}</td>
                        <td className="px-4 py-2.5 font-bold">{done ? (a.band === undefined ? <span className="font-normal text-muted">to grade</span> : formatBand(a.band)) : <span className="inline-flex items-center gap-1 font-normal text-warn"><CircleDashed size={14} aria-hidden="true" />In progress</span>}</td>
                        <td className="px-4 py-2.5 tabular-nums">{a.timeUsedSec !== undefined ? formatClock(a.timeUsedSec) : '—'}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center justify-end gap-2">
                            {done
                              ? <Link to={`/result/${a.id}`} className="font-bold text-accent underline">Result</Link>
                              : <Link to={`/test/${a.testId}/${a.section}`} className="font-bold text-accent underline">Resume</Link>}
                            <button type="button" onClick={() => void remove(a)} aria-label={`Delete ${SECTION_INFO[a.section].label} attempt of ${fmtDateTime(a.updatedAt)}`}
                              className="grid size-8 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-wrong">
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

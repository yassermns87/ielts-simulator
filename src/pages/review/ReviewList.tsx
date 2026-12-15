import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, CheckCircle2, CircleDashed, XCircle } from 'lucide-react';
import { SECTIONS, SECTION_INFO } from '../../sections';
import { reviewApi, type ReviewTestRow } from './api';

export function ReviewList() {
  const [rows, setRows] = useState<ReviewTestRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!reviewApi.available) return;
    reviewApi.listTests().then(setRows, (e: Error) => setError(e.message));
  }, []);

  return (
    <>
      <h1 className="text-2xl font-bold">Content review</h1>
      <p className="mt-1 max-w-[70ch] text-muted">
        Check every imported question and answer, then publish each section. A section with errors cannot be published.
        Nothing missing is ever filled in automatically: fix it here or in the JSON file.
      </p>

      {!reviewApi.available && (
        <p className="mt-6 rounded-lg border border-border bg-surface p-4">
          Review works only with the development server: run <code className="font-mono">npm run dev</code>.
        </p>
      )}
      {error && <p role="alert" className="mt-6 text-wrong">{error}</p>}
      {reviewApi.available && !rows && !error && <p className="mt-6 text-muted">Loading…</p>}

      {rows && (
        <div className="mt-6 overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[720px] text-left text-sm">
            <caption className="sr-only">Imported tests and the review state of each section</caption>
            <thead className="border-b border-border text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Test</th>
                {SECTIONS.map((s) => (
                  <th key={s} scope="col" className="px-4 py-3 font-bold">{SECTION_INFO[s].label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="border-b border-border last:border-0">
                  <th scope="row" className="px-4 py-3 font-normal">
                    <span className="font-bold">{t.title}</span>
                    <span className="block text-xs text-muted">{t.id}</span>
                  </th>
                  {SECTIONS.map((s) => {
                    const v = t.sections[s];
                    if (!v) return <td key={s} className="px-4 py-3 text-muted">Not imported</td>;
                    const published = t.review[s]?.status === 'reviewed';
                    return (
                      <td key={s} className="px-4 py-3">
                        <Link to={`/review/${t.id}/${s}`} className="block rounded-md p-1 hover:bg-surface-2">
                          <span className={`flex items-center gap-1.5 font-bold ${published ? 'text-correct' : 'text-text'}`}>
                            {published ? <CheckCircle2 size={16} aria-hidden="true" /> : <CircleDashed size={16} aria-hidden="true" />}
                            {published ? 'Published' : 'Draft'}
                          </span>
                          <span className="mt-0.5 flex gap-3 text-xs">
                            {v.errors > 0 ? (
                              <span className="flex items-center gap-1 text-wrong"><XCircle size={13} aria-hidden="true" />{v.errors} error{v.errors > 1 ? 's' : ''}</span>
                            ) : (
                              <span className="text-correct">No errors</span>
                            )}
                            {v.warnings > 0 && (
                              <span className="flex items-center gap-1 text-warn"><AlertTriangle size={13} aria-hidden="true" />{v.warnings} warning{v.warnings > 1 ? 's' : ''}</span>
                            )}
                          </span>
                        </Link>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-sm text-muted">
        Import more tests with <code className="font-mono">npm run import -- --cambridge sources --audio-dir sources/L</code>.
      </p>
    </>
  );
}

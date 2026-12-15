import { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { descriptorFor, type CriterionInfo } from './rubrics';
import { bandFromCriteria, type Grading } from './feedback';
import { formatBand } from '../scoring/bands';

/**
 * Self-assessment with the band grid, used when AI grading is unavailable.
 * The candidate picks a band per criterion and reads what that band means.
 */
export function SelfAssessment<K extends string>({ criteria, initial, notAssessed = [], onSave, intro }: {
  criteria: CriterionInfo<K>[];
  initial?: Grading;
  /** Criteria left out of the band (e.g. pronunciation cannot be judged from a text). */
  notAssessed?: K[];
  onSave: (g: Grading) => void;
  intro?: string;
}) {
  const start = Object.fromEntries(criteria.map((c) => [c.key, initial?.criteria.find((x) => x.criterion === c.key)?.band ?? 6])) as Record<K, number>;
  const [bands, setBands] = useState<Record<K, number>>(start);
  const scored = criteria.map((c) => ({ criterion: c.key, band: notAssessed.includes(c.key) ? null : bands[c.key] }));
  const band = bandFromCriteria(scored);

  return (
    <section aria-label="Self-assessment" className="rounded-xl border border-border bg-surface p-5">
      <h3 className="flex items-center gap-2 font-bold"><ClipboardCheck size={18} aria-hidden="true" /> Self-assessment with the band grid</h3>
      {intro && <p className="mt-1 text-sm text-muted">{intro}</p>}
      <div className="mt-4 space-y-4">
        {criteria.map((c) => {
          const off = notAssessed.includes(c.key);
          return (
            <div key={c.key} className={off ? 'opacity-60' : ''}>
              <label className="flex flex-wrap items-center gap-3">
                <span className="min-w-64 font-bold">{c.name}</span>
                {off ? <span className="text-sm text-muted">Not assessed</span> : (
                  <select value={bands[c.key]} onChange={(e) => setBands((b) => ({ ...b, [c.key]: Number(e.target.value) }))}
                    className="rounded-md border border-border bg-bg px-2 py-1">
                    {[9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((b) => <option key={b} value={b}>Band {b}</option>)}
                  </select>
                )}
              </label>
              {!off && <p className="mt-1 text-sm text-muted">{descriptorFor(c, bands[c.key])}</p>}
            </div>
          );
        })}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-border pt-4">
        <p>Estimated band: <strong className="text-xl">{formatBand(band)}</strong> <span className="text-sm text-muted">(self-assessed)</span></p>
        <button type="button" onClick={() => onSave({ source: 'self', band, criteria: scored, gradedAt: Date.now(), ...(notAssessed.length ? { partial: `${criteria.length - notAssessed.length} of ${criteria.length} criteria` } : {}) })}
          className="ml-auto rounded-lg bg-accent px-4 py-2 font-bold text-on-accent">Save my assessment</button>
      </div>
    </section>
  );
}

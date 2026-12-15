/** Browser client of the grading server (server/index.ts), reached through the /api proxy. */
import type { GradeResponse } from './feedback';
import { combineMetrics, type PronMetrics } from './pronunciation';

export interface GraderHealth {
  reachable: boolean;
  credentials: boolean;
  model?: string;
  /** Azure Speech is configured for pronunciation. */
  pronunciation?: boolean;
  locale?: string;
}

export async function graderHealth(): Promise<GraderHealth> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (!res.ok) return { reachable: false, credentials: false };
    const body = await res.json();
    return { reachable: true, credentials: Boolean(body.credentials), model: body.model, pronunciation: Boolean(body.pronunciation), locale: body.locale };
  } catch {
    return { reachable: false, credentials: false };
  }
}

export type PronResponse =
  | { ok: true; locale: string; metrics: PronMetrics | null }
  | { ok: false; reason: string; message: string };

/** Hosts limit request size (Vercel: 4.5 MB), so audio is sent in batches of about 3 MB. */
const MAX_BATCH_CHARS = 3_000_000;

/** Sends one answer (as WAV pieces) to the server, which asks Azure Speech, then combines the batches. */
export async function assessPronunciation(pieces: { wav: string; durationSec: number }[]): Promise<PronResponse> {
  const batches: { wav: string; durationSec: number }[][] = [];
  for (const p of pieces) {
    const last = batches[batches.length - 1];
    if (last && last.reduce((n, x) => n + x.wav.length, 0) + p.wav.length <= MAX_BATCH_CHARS) last.push(p);
    else batches.push([p]);
  }
  const metrics: PronMetrics[] = [];
  let locale = '';
  for (const batch of batches) {
    try {
      const res = await fetch('/api/pronunciation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pieces: batch }) });
      if (!res.ok && res.status !== 400) return { ok: false, reason: 'unavailable', message: 'The grading server is not running.' };
      const r = (await res.json()) as PronResponse;
      if (!r.ok) return r;
      locale = r.locale;
      if (r.metrics) metrics.push(r.metrics);
    } catch {
      return { ok: false, reason: 'unavailable', message: 'The grading server is not running.' };
    }
  }
  return { ok: true, locale, metrics: combineMetrics(metrics) };
}

export async function gradeSpeaking(body: {
  lang: 'fr' | 'en';
  answers: { part: 1 | 2 | 3; question: string; transcript: string; seconds: number }[];
  pronunciation?: { band: number; pron: number; accuracy: number; fluency: number; prosody?: number; weakWords: string[] };
}): Promise<GradeResponse> {
  try {
    const res = await fetch('/api/grade/speaking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok && res.status !== 400) return { ok: false, reason: 'unavailable', message: 'The grading server is not running. Start the app with `npm run dev`.' };
    return (await res.json()) as GradeResponse;
  } catch {
    return { ok: false, reason: 'unavailable', message: 'The grading server is not running. Start the app with `npm run dev`.' };
  }
}

export async function gradeWriting(body: { testId: string; task: 1 | 2; response: string; lang: 'fr' | 'en' }): Promise<GradeResponse> {
  try {
    const res = await fetch('/api/grade/writing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok && res.status !== 400) {
      return { ok: false, reason: 'unavailable', message: 'The grading server is not running. Start the app with `npm run dev`.' };
    }
    return (await res.json()) as GradeResponse;
  } catch {
    return { ok: false, reason: 'unavailable', message: 'The grading server is not running. Start the app with `npm run dev`.' };
  }
}

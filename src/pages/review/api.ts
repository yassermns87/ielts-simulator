/** Client for the dev-server content API (vite-content-plugin.ts). Only available with `npm run dev`. */
import type { Section } from '../../sections';
import type { AnySection, SectionReview } from '../../content/schema';
import type { Problem } from '../../content/validate';

export interface ReviewTestRow {
  id: string;
  title: string;
  source?: string;
  review: Partial<Record<Section, SectionReview>>;
  sections: Record<Section, { errors: number; warnings: number } | null>;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/__content${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body as T;
}

export const reviewApi = {
  available: import.meta.env.DEV,
  listTests: () => call<ReviewTestRow[]>('/tests'),
  getSection: (testId: string, section: Section) =>
    call<{ data: AnySection; problems: Problem[]; review: SectionReview }>(
      `/section?testId=${encodeURIComponent(testId)}&section=${section}`,
    ),
  saveSection: (testId: string, section: Section, data: AnySection) =>
    call<{ problems: Problem[] }>('/section', { method: 'POST', body: JSON.stringify({ testId, section, data }) }),
  publish: (testId: string, section: Section, status: 'reviewed' | 'draft') =>
    call<{ ok: true }>('/publish', { method: 'POST', body: JSON.stringify({ testId, section, status }) }),
};

/** Public URL of a file stored in a test folder (images, audio). */
export const assetUrl = (testId: string, src: string) => `/content/tests/${testId}/${src}`;

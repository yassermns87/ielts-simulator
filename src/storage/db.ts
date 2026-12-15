import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Section } from '../sections';

export type Mode = 'exam' | 'practice';

/** One attempt at one section of one test. Sections never share an attempt. */
export interface Attempt {
  id: string;
  testId: string;
  section: Section;
  mode: Mode;
  status: 'in_progress' | 'submitted';
  startedAt: number;
  updatedAt: number;
  submittedAt?: number;
  /** Seconds left on the clock when last saved (used to resume). */
  remainingSec?: number;
  timeUsedSec?: number;
  /** Raw score out of 40 (Listening / Reading). */
  raw?: number;
  /** Band score; null when it could not be estimated. */
  band?: number | null;
  /** Section-specific state: answers, flags, notes, highlights, recordings... */
  state?: unknown;
}

/** One Speaking answer: one audio track per question. */
export interface Recording {
  /** `${attemptId}:${stepId}` */
  key: string;
  attemptId: string;
  stepId: string;
  blob: Blob;
  mime: string;
  durationSec: number;
  createdAt: number;
}

interface Hall40DB extends DBSchema {
  attempts: {
    key: string;
    value: Attempt;
    indexes: { byTestSection: [string, string] };
  };
  recordings: {
    key: string;
    value: Recording;
    indexes: { byAttempt: string };
  };
}

let dbPromise: Promise<IDBPDatabase<Hall40DB>> | null = null;

function db() {
  dbPromise ??= openDB<Hall40DB>('hall40', 2, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        const store = database.createObjectStore('attempts', { keyPath: 'id' });
        store.createIndex('byTestSection', ['testId', 'section']);
      }
      if (oldVersion < 2) {
        const rec = database.createObjectStore('recordings', { keyPath: 'key' });
        rec.createIndex('byAttempt', 'attemptId');
      }
    },
  });
  return dbPromise;
}

export async function saveRecording(r: Omit<Recording, 'key' | 'createdAt'>): Promise<void> {
  await (await db()).put('recordings', { ...r, key: `${r.attemptId}:${r.stepId}`, createdAt: Date.now() });
}

export async function getRecordings(attemptId: string): Promise<Recording[]> {
  return (await db()).getAllFromIndex('recordings', 'byAttempt', attemptId);
}

async function deleteRecordings(attemptId: string): Promise<void> {
  const d = await db();
  for (const r of await d.getAllFromIndex('recordings', 'byAttempt', attemptId)) await d.delete('recordings', r.key);
}

export async function getAttempts(testId: string, section: Section): Promise<Attempt[]> {
  const list = await (await db()).getAllFromIndex('attempts', 'byTestSection', [testId, section]);
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getAllAttempts(): Promise<Attempt[]> {
  const list = await (await db()).getAll('attempts');
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveAttempt(attempt: Attempt): Promise<void> {
  await (await db()).put('attempts', { ...attempt, updatedAt: Date.now() });
}

export async function getAttempt(id: string): Promise<Attempt | undefined> {
  return (await db()).get('attempts', id);
}

export async function deleteAttempt(id: string): Promise<void> {
  await (await db()).delete('attempts', id);
  await deleteRecordings(id);
}

/** Starts a new attempt. Only one attempt per test and section can be in progress: older ones are removed. */
export async function startAttempt(testId: string, section: Section, mode: Mode, durationSec: number): Promise<Attempt> {
  for (const a of await getAttempts(testId, section)) if (a.status === 'in_progress') await deleteAttempt(a.id);
  const now = Date.now();
  const attempt: Attempt = {
    id: `${testId}-${section}-${now.toString(36)}`,
    testId, section, mode,
    status: 'in_progress',
    startedAt: now,
    updatedAt: now,
    remainingSec: durationSec,
  };
  await saveAttempt(attempt);
  return attempt;
}

export type SectionStatus = 'not_started' | 'in_progress' | 'completed';

export interface SectionSummary {
  status: SectionStatus;
  lastSubmitted?: Attempt;
  inProgress?: Attempt;
}

export async function getSectionSummary(testId: string, section: Section): Promise<SectionSummary> {
  const attempts = await getAttempts(testId, section);
  const inProgress = attempts.find((a) => a.status === 'in_progress');
  const lastSubmitted = attempts.find((a) => a.status === 'submitted');
  const status: SectionStatus = inProgress ? 'in_progress' : lastSubmitted ? 'completed' : 'not_started';
  return { status, inProgress, lastSubmitted };
}

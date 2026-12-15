import { SECTIONS, type Section } from '../sections';
import type { TestMeta } from './schema';

/**
 * Tests are discovered from /content/tests/<id>/ at build time.
 * Adding a folder adds a test: no code change is needed.
 * A section appears in the app only once it is published (reviewed) on the Content review page.
 */
export interface TestEntry {
  id: string;
  title: string;
  source?: string;
  /** Published sections only. */
  sections: Section[];
}

const metaFiles = import.meta.glob<TestMeta>('/content/tests/*/test.json', { eager: true, import: 'default' });
const sectionFiles = import.meta.glob<unknown>('/content/tests/*/{listening,reading,writing,speaking}.json', {
  import: 'default',
});

const folderOf = (path: string) => path.split('/')[3];

export function listTests(): TestEntry[] {
  const tests: TestEntry[] = [];
  for (const [path, meta] of Object.entries(metaFiles)) {
    const id = folderOf(path); // the folder name is the id, so URLs always match the disk
    const sections = SECTIONS.filter(
      (s) => meta.review?.[s]?.status === 'reviewed' && `/content/tests/${id}/${s}.json` in sectionFiles,
    );
    if (sections.length === 0) continue;
    tests.push({ id, title: meta.title, source: meta.source, sections });
  }
  return tests.sort((a, b) => a.title.localeCompare(b.title, 'en', { numeric: true }));
}

/** Title of any test folder, published or not (history keeps old attempts). */
export function testTitle(id: string): string {
  const meta = metaFiles[`/content/tests/${id}/test.json`];
  return meta?.title ?? id;
}

export function getTest(id: string): TestEntry | undefined {
  return listTests().find((t) => t.id === id);
}

export async function loadSectionFile(testId: string, section: Section): Promise<unknown> {
  const loader = sectionFiles[`/content/tests/${testId}/${section}.json`];
  if (!loader) throw new Error(`No ${section}.json in test "${testId}"`);
  return loader();
}

/** Adds AI explanations to the Listening / Reading files of one test folder, then sets those sections to draft. */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ListeningSection, ReadingSection, TestMeta } from '../../src/content/schema.ts';
import { explainSection } from './explain.ts';

export async function explainTest(root: string, id: string, sections: ('listening' | 'reading')[], force: boolean) {
  const dir = join(root, id);
  const metaPath = join(dir, 'test.json');
  const meta = TestMeta.parse(JSON.parse(await readFile(metaPath, 'utf8')));
  console.log(`\n■ ${id} — ${meta.title}`);
  for (const section of sections) {
    const file = join(dir, `${section}.json`);
    if (!existsSync(file)) continue;
    const schema = section === 'reading' ? ReadingSection : ListeningSection;
    const parsed = schema.safeParse(JSON.parse(await readFile(file, 'utf8')));
    if (!parsed.success) {
      console.log(`  ${section}: invalid file, skipped (fix it on the review page)`);
      continue;
    }
    console.log(`  ${section}: writing explanations…`);
    const stats = await explainSection(parsed.data, { force, log: (s) => console.log(s) });
    if (stats.written === 0) {
      console.log(`    nothing added${stats.failed.length ? `, ${stats.failed.length} group(s) failed` : ' (already explained)'}`);
      continue;
    }
    await writeFile(file, `${JSON.stringify(parsed.data, null, 2)}\n`, 'utf8');
    const wasPublished = meta.review[section]?.status === 'reviewed';
    meta.review[section] = { status: 'draft' };
    await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    console.log(`    → ${stats.written} explanation(s), ${stats.doubts} answer-key doubt(s) flagged, ${stats.failed.length} group(s) failed; ${stats.inputTokens} input / ${stats.outputTokens} output tokens.`);
    console.log(`    → ${wasPublished ? 'Section moved back to draft: review and publish it again.' : 'Review the section before publishing it.'}`);
  }
}

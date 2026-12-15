/**
 * Checks every test in content/tests. Exit code 1 if a PUBLISHED section has errors.
 * Usage: node scripts/validate-content.ts [--verbose]
 */
import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { validateSection, type Section } from '../src/content/validate.ts';
import { TestMeta } from '../src/content/schema.ts';

const ROOT = 'content/tests';
const verbose = process.argv.includes('--verbose');
const SECTIONS: Section[] = ['listening', 'reading', 'writing', 'speaking'];
let failed = false;

for (const id of (await readdir(ROOT)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
  const metaPath = join(ROOT, id, 'test.json');
  if (!existsSync(metaPath)) continue;
  const meta = TestMeta.safeParse(JSON.parse(await readFile(metaPath, 'utf8')));
  if (!meta.success) {
    console.log(`${id}: test.json is invalid — ${meta.error.issues.map((i) => i.message).join('; ')}`);
    failed = true;
    continue;
  }
  const cells: string[] = [];
  const details: string[] = [];
  for (const s of SECTIONS) {
    const file = join(ROOT, id, `${s}.json`);
    if (!existsSync(file)) {
      cells.push(`${s}: —`);
      continue;
    }
    const v = validateSection(s, JSON.parse(await readFile(file, 'utf8')));
    const published = meta.data.review[s]?.status === 'reviewed';
    if (published && v.errorCount) failed = true;
    cells.push(`${s}: ${published ? 'published' : 'draft'}${v.errorCount ? ` ✗${v.errorCount}` : ' ✓'}${v.warningCount ? ` ⚠${v.warningCount}` : ''}`);
    if (verbose) for (const p of v.problems) details.push(`   ${p.level === 'error' ? '✗' : '⚠'} [${s}] ${p.where}: ${p.message}`);
  }
  console.log(`${id.padEnd(20)} ${cells.join('  ')}`);
  for (const d of details) console.log(d);
}
process.exit(failed ? 1 : 0);

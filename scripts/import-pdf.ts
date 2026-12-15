/**
 * Imports PDF tests into content/tests/<id>/ as draft JSON, ready for review.
 *
 * One test:
 *   node scripts/import-pdf.ts --id cam19-t1 --title "Cambridge IELTS 19 – Test 1" \
 *     --listening L.pdf --reading R.pdf --writing W.pdf --speaking S.pdf --audio-dir sources/L
 *
 * Every Cambridge PDF found in a folder (named "Cambridge IELTS 19 Academic Reading Test 1 ..."):
 *   node scripts/import-pdf.ts --cambridge sources --audio-dir sources/L
 *
 * A section already published is never overwritten unless --force is given.
 * Nothing is invented: what the PDF lacks is listed as an issue for the review page.
 */
import { parseArgs } from 'node:util';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { extractPdf, type PdfImage } from './lib/pdf-text.ts';
import { encodePng } from './lib/png.ts';
import { importListening, importReading, importSpeaking, importWriting, type ImportEnv } from './import/sections.ts';
import { validateSection, type Section } from '../src/content/validate.ts';
import type { TestMeta } from '../src/content/schema.ts';
import { explainTest } from './lib/explain-test.ts';
import { FatalExplainError } from './lib/explain.ts';

const SECTIONS: Section[] = ['listening', 'reading', 'writing', 'speaking'];

const { values: args } = parseArgs({
  options: {
    id: { type: 'string' },
    title: { type: 'string' },
    source: { type: 'string' },
    listening: { type: 'string' },
    reading: { type: 'string' },
    writing: { type: 'string' },
    speaking: { type: 'string' },
    'audio-dir': { type: 'string' },
    cambridge: { type: 'string' },
    out: { type: 'string', default: 'content/tests' },
    force: { type: 'boolean', default: false },
    // Also write AI explanations for Listening and Reading (needs Claude credentials).
    explain: { type: 'boolean', default: false },
  },
});

interface Job {
  id: string;
  title: string;
  source?: string;
  files: Partial<Record<Section, string>>;
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

async function cambridgeJobs(dir: string): Promise<Job[]> {
  const jobs = new Map<string, Job>();
  for (const f of await walk(dir)) {
    const m = f.match(/Cambridge IELTS (\d+) Academic (Listening|Reading|Writing|Speaking) Test (\d+)[^\\/]*\.pdf$/i);
    if (!m) continue;
    const id = `cam${m[1]}-t${m[3]}`;
    const job = jobs.get(id) ?? { id, title: `Cambridge IELTS ${m[1]} – Test ${m[3]}`, source: `Cambridge IELTS ${m[1]} Academic, Test ${m[3]}`, files: {} };
    job.files[m[2].toLowerCase() as Section] = f;
    jobs.set(id, job);
  }
  return [...jobs.values()].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

async function audioIndex(dir: string | undefined): Promise<string[]> {
  if (!dir || !existsSync(dir)) return [];
  return (await walk(dir)).filter((f) => /\.(mp3|m4a|ogg|wav|aac)$/i.test(f));
}

async function runJob(job: Job, audioFiles: string[]) {
  const dir = join(args.out!, job.id);
  await mkdir(dir, { recursive: true });
  const metaPath = join(dir, 'test.json');
  const meta: TestMeta = existsSync(metaPath)
    ? JSON.parse(await readFile(metaPath, 'utf8'))
    : { id: job.id, title: job.title, review: {} };
  meta.title = job.title;
  if (job.source) meta.source = job.source;
  meta.importedAt = new Date().toISOString().slice(0, 10);

  const env: ImportEnv = {
    saveImage(img: PdfImage, name: string) {
      mkdirSync(join(dir, 'images'), { recursive: true });
      const file = `images/${name}.png`;
      writeFileSync(join(dir, file), encodePng(img.width, img.height, img.kind, img.data));
      return file;
    },
    findAudio(url: string, part: number) {
      const name = decodeURIComponent(url.split('/').pop() ?? '');
      const idPrefix = name.match(/^(\d+)-/)?.[1];
      const hit = audioFiles.find((f) => {
        const base = f.split(/[\\/]/).pop()!;
        return base === name || (idPrefix !== undefined && base.startsWith(`${idPrefix}-`));
      });
      if (!hit) return null;
      mkdirSync(join(dir, 'audio'), { recursive: true });
      const file = `audio/part${part}${extname(hit).toLowerCase()}`;
      pendingCopies.push(copyFile(hit, join(dir, file)));
      return file;
    },
  };
  const pendingCopies: Promise<void>[] = [];

  console.log(`\n■ ${job.id} — ${job.title}`);
  for (const section of SECTIONS) {
    const file = job.files[section];
    if (!file) continue;
    if (meta.review[section]?.status === 'reviewed' && !args.force) {
      console.log(`  ${section.padEnd(9)} skipped: already published (use --force to re-import)`);
      continue;
    }
    const pdf = await extractPdf(file, { withImages: section !== 'speaking' });
    const data =
      section === 'reading' ? importReading(pdf, env)
      : section === 'listening' ? importListening(pdf, env)
      : section === 'writing' ? importWriting(pdf, env)
      : importSpeaking(pdf);
    await writeFile(join(dir, `${section}.json`), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    meta.review[section] = { status: 'draft' };
    const v = validateSection(section, data);
    const status = v.errorCount === 0 ? 'ready for review' : `${v.errorCount} error(s) to fix`;
    console.log(`  ${section.padEnd(9)} ${status}, ${v.warningCount} warning(s)`);
    for (const p of v.problems.filter((x) => x.level === 'error').slice(0, 6)) console.log(`     ✗ ${p.where}: ${p.message}`);
    if (v.errorCount > 6) console.log(`     … and ${v.errorCount - 6} more (see the review page)`);
  }
  await Promise.all(pendingCopies);
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

  if (args.explain) {
    const imported = (['listening', 'reading'] as const).filter((s) => job.files[s] && meta.review[s]?.status !== 'reviewed');
    if (imported.length) await explainTest(args.out!, job.id, [...imported], false);
  }
}

async function main() {
  const audioFiles = await audioIndex(args['audio-dir']);
  let jobs: Job[];
  if (args.cambridge) {
    jobs = await cambridgeJobs(args.cambridge);
    if (!jobs.length) throw new Error(`No Cambridge PDF found in ${args.cambridge}`);
  } else {
    if (!args.id || !args.title) throw new Error('Give --id and --title (or --cambridge <folder>).');
    const files: Job['files'] = {};
    for (const s of SECTIONS) if (args[s]) files[s] = args[s];
    if (!Object.keys(files).length) throw new Error('Give at least one of --listening, --reading, --writing, --speaking.');
    jobs = [{ id: args.id, title: args.title, source: args.source, files }];
  }
  for (const job of jobs) await runJob(job, audioFiles);
  console.log('\nDone. Open the Content review page to check and publish each section.');
}

main().catch((e) => {
  if (e instanceof FatalExplainError) {
    console.error(`Import done, but explanations stopped: ${e.message}`);
    process.exit(1);
  }
  console.error(`Import failed: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});

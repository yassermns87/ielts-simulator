/**
 * Attaches newly added Listening recordings to tests that were already imported, without re-importing
 * (so manual review fixes are kept). For each part flagged "Audio file missing: <name>", it looks in
 * sources/ (all subfolders) for a file with the same name or the same numeric ID prefix
 * (e.g. "156064-..."), copies it to content/tests/<id>/audio/partN.<ext> and clears the issue.
 * The section stays a draft: check it on the Content review page, then publish it.
 *
 *   npm run attach-audio            (or: npm run attach-audio -- --sources other/folder)
 */
import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';

const { values: args } = parseArgs({
  options: { sources: { type: 'string', default: 'sources' }, root: { type: 'string', default: 'content/tests' } },
});
const ROOT = args.root!;

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (/\.(mp3|m4a|ogg|wav|aac)$/i.test(e.name)) out.push(p);
  }
  return out;
}

interface Part { audio?: { src: string }; issues?: string[] }

const audioFiles = existsSync(args.sources!) ? await walk(args.sources!) : [];
let attached = 0;
let stillMissing = 0;
for (const id of (await readdir(ROOT)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
  const file = join(ROOT, id, 'listening.json');
  if (!existsSync(file)) continue;
  const data = JSON.parse(await readFile(file, 'utf8')) as { parts: Part[] };
  let changed = false;
  for (let i = 0; i < data.parts.length; i++) {
    const p = data.parts[i];
    const issue = p.issues?.find((m) => /^Audio file missing: /.test(m));
    if (!issue) continue;
    const wanted = issue.match(/missing: (\S+)/)![1];
    const prefix = wanted.match(/^(\d+)-/)?.[1];
    const hit = audioFiles.find((f) => basename(f) === wanted || (prefix !== undefined && basename(f).startsWith(`${prefix}-`)));
    if (!hit) {
      stillMissing++;
      continue;
    }
    await mkdir(join(ROOT, id, 'audio'), { recursive: true });
    const src = `audio/part${i + 1}${extname(hit).toLowerCase()}`;
    await copyFile(hit, join(ROOT, id, src));
    p.audio = { src };
    p.issues = p.issues!.filter((m) => m !== issue);
    if (!p.issues.length) delete p.issues;
    changed = true;
    attached++;
    console.log(`  ${id} Part ${i + 1} ← ${basename(hit)}`);
  }
  if (changed) await writeFile(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}
console.log(`\n${attached} recording(s) attached, ${stillMissing} still missing.`);
if (attached) console.log('Check the Listening sections on the Content review page, then publish them.');

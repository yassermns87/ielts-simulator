/**
 * Dev-server API used by the Content review page to read, correct and publish test files.
 * It only exists while `npm run dev` runs, listens on this computer, and only touches content/tests.
 */
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { SECTION_SCHEMAS, TestMeta } from './src/content/schema.ts';
import { validateSection, type Section } from './src/content/validate.ts';

const ROOT = join(process.cwd(), 'content', 'tests');
const SECTIONS: Section[] = ['listening', 'reading', 'writing', 'speaking'];
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
};

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 20 * 1024 * 1024) throw new Error('Body too large');
    chunks.push(c as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const readJson = async (path: string) => JSON.parse(await readFile(path, 'utf8'));
const writeJson = (path: string, data: unknown) => writeFile(path, `${JSON.stringify(data, null, 2)}\n`, 'utf8');

function checkIds(testId: unknown, section?: unknown): { testId: string; section?: Section } {
  if (typeof testId !== 'string' || !SAFE_ID.test(testId)) throw new Error('Invalid test id');
  if (section !== undefined && !SECTIONS.includes(section as Section)) throw new Error('Invalid section');
  return { testId, section: section as Section | undefined };
}

/** Production build: copies each test's audio and images next to the app (dist/content/tests/<id>/...). */
export function contentAssets(): Plugin {
  return {
    name: 'hall40-content-assets',
    apply: 'build',
    async closeBundle() {
      if (!existsSync(ROOT)) return;
      const { cp } = await import('node:fs/promises');
      for (const id of await readdir(ROOT)) {
        for (const sub of ['audio', 'images']) {
          const from = join(ROOT, id, sub);
          if (existsSync(from)) await cp(from, join(process.cwd(), 'dist', 'content', 'tests', id, sub), { recursive: true });
        }
      }
    },
  };
}

export function contentApi(): Plugin {
  return {
    name: 'hall40-content-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__content', async (req, res) => {
        try {
          const url = new URL(req.url ?? '/', 'http://localhost');

          if (req.method === 'GET' && url.pathname === '/tests') {
            await mkdir(ROOT, { recursive: true });
            const out = [];
            for (const id of (await readdir(ROOT)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
              const metaPath = join(ROOT, id, 'test.json');
              if (!existsSync(metaPath)) continue;
              const meta = await readJson(metaPath);
              const sections: Record<string, { errors: number; warnings: number } | null> = {};
              for (const s of SECTIONS) {
                const file = join(ROOT, id, `${s}.json`);
                if (!existsSync(file)) { sections[s] = null; continue; }
                const v = validateSection(s, await readJson(file));
                sections[s] = { errors: v.errorCount, warnings: v.warningCount };
              }
              out.push({ id, title: meta.title, source: meta.source, review: meta.review ?? {}, sections });
            }
            return send(res, 200, out);
          }

          if (req.method === 'GET' && url.pathname === '/section') {
            const { testId, section } = checkIds(url.searchParams.get('testId'), url.searchParams.get('section'));
            const file = join(ROOT, testId, `${section}.json`);
            if (!existsSync(file)) return send(res, 404, { error: 'Section file not found' });
            const data = await readJson(file);
            const meta = await readJson(join(ROOT, testId, 'test.json'));
            return send(res, 200, { data, problems: validateSection(section!, data).problems, review: meta.review?.[section!] ?? { status: 'draft' } });
          }

          if (req.method === 'POST' && url.pathname === '/section') {
            const body = (await readBody(req)) as { testId?: unknown; section?: unknown; data?: unknown };
            const { testId, section } = checkIds(body.testId, body.section);
            const parsed = SECTION_SCHEMAS[section!].safeParse(body.data);
            if (!parsed.success) return send(res, 400, { error: `Invalid format: ${parsed.error.issues[0]?.message}` });
            const dir = join(ROOT, testId);
            await writeJson(join(dir, `${section}.json`), parsed.data);
            // Any edit sends the section back to draft: it must be reviewed again before publication.
            const metaPath = join(dir, 'test.json');
            const meta = await readJson(metaPath);
            meta.review = { ...(meta.review ?? {}), [section!]: { status: 'draft' } };
            await writeJson(metaPath, meta);
            return send(res, 200, { problems: validateSection(section!, parsed.data).problems });
          }

          if (req.method === 'POST' && url.pathname === '/publish') {
            const body = (await readBody(req)) as { testId?: unknown; section?: unknown; status?: unknown };
            const { testId, section } = checkIds(body.testId, body.section);
            if (body.status !== 'reviewed' && body.status !== 'draft') return send(res, 400, { error: 'Invalid status' });
            const dir = join(ROOT, testId);
            if (body.status === 'reviewed') {
              const v = validateSection(section!, await readJson(join(dir, `${section}.json`)));
              if (v.errorCount > 0) return send(res, 409, { error: `${v.errorCount} error(s) remain: fix them before publishing.` });
            }
            const metaPath = join(dir, 'test.json');
            const meta = TestMeta.partial().parse(await readJson(metaPath));
            meta.review = {
              ...(meta.review ?? {}),
              [section!]: body.status === 'reviewed' ? { status: 'reviewed', reviewedAt: new Date().toISOString().slice(0, 10) } : { status: 'draft' },
            };
            await writeJson(metaPath, meta);
            return send(res, 200, { ok: true });
          }

          send(res, 404, { error: 'Not found' });
        } catch (e) {
          send(res, 500, { error: e instanceof Error ? e.message : 'Server error' });
        }
      });
    },
  };
}

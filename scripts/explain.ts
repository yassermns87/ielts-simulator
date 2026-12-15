/**
 * Adds AI-written explanations (English + French) to Listening and Reading questions.
 *
 *   npm run explain -- --id cam19-t1                 one test (both sections)
 *   npm run explain -- --id cam19-t1 --section reading
 *   npm run explain -- --all                         every test
 *   add --force to rewrite earlier AI explanations (explanations written by a person are kept)
 *
 * A section that receives explanations goes back to draft: review it, then publish it again.
 * Needs ANTHROPIC_API_KEY in .env (or `ant auth login`).
 */
import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { EXPLAIN_MODEL, FatalExplainError } from './lib/explain.ts';
import { explainTest } from './lib/explain-test.ts';

const ROOT = 'content/tests';

async function main() {
  const { values: args } = parseArgs({
    options: {
      id: { type: 'string' },
      all: { type: 'boolean', default: false },
      section: { type: 'string' },
      force: { type: 'boolean', default: false },
    },
  });
  const sections = args.section ? [args.section] : ['listening', 'reading'];
  if (!sections.every((s) => s === 'listening' || s === 'reading')) throw new Error('--section must be listening or reading');
  let ids: string[];
  if (args.all) ids = (await readdir(ROOT)).filter((d) => existsSync(join(ROOT, d, 'test.json'))).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  else if (args.id) ids = [args.id];
  else throw new Error('Give --id <test> or --all.');
  console.log(`Writing explanations with ${EXPLAIN_MODEL}${args.force ? ' (rewriting earlier AI explanations)' : ''}.`);
  for (const id of ids) await explainTest(ROOT, id, sections as ('listening' | 'reading')[], args.force!);
  console.log('\nDone. Check the explanations and any flagged doubts on the Content review page.');
}

main().catch((e) => {
  console.error(e instanceof FatalExplainError ? `Stopped: ${e.message}` : `Failed: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});

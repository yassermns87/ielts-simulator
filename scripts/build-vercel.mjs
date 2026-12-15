/**
 * Produces a Vercel "Build Output API" bundle in .vercel/output (run after `npm run build`):
 * - static/  : the built web app (dist)
 * - functions/api.func : the grading API as one bundled JavaScript file (no TypeScript at runtime)
 * - config.json : routes (/api/* → the function, other paths → the single-page app)
 * Keys (ANTHROPIC_API_KEY, AZURE_SPEECH_*) are set as Environment Variables in the Vercel project.
 */
import { build } from 'vite';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const OUT = '.vercel/output';
const FN = `${OUT}/functions/api.func`;
if (!existsSync('dist/index.html')) throw new Error('Run `npm run build` first (dist/ is missing).');

rmSync(OUT, { recursive: true, force: true });
cpSync('dist', `${OUT}/static`, { recursive: true });

await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: 'server/vercel.ts',
    outDir: FN,
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: { output: { format: 'esm', entryFileNames: 'index.mjs', codeSplitting: false } },
  },
});

writeFileSync(`${FN}/.vc-config.json`, JSON.stringify({
  runtime: 'nodejs22.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  shouldAddHelpers: false,
  // AI grading can take a while; raise this if your Vercel plan allows longer functions.
  maxDuration: Number(process.env.API_MAX_DURATION || 60),
}, null, 2));
writeFileSync(`${FN}/package.json`, JSON.stringify({ type: 'module' }));
// The grader reads test files (Writing prompts and charts) from content/tests.
if (existsSync('content/tests')) {
  mkdirSync(`${FN}/content`, { recursive: true });
  // JSON files and images only: the function never needs the audio.
  cpSync('content/tests', `${FN}/content/tests`, {
    recursive: true,
    filter: (src) => !/[\\/]audio([\\/]|$)/.test(src.replace(/^content[\\/]tests/, '')),
  });
}

writeFileSync(`${OUT}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    { handle: 'filesystem' },
    { src: '^/api/(.*)$', dest: '/api?__path=$1' },
    { src: '^/(.*)$', dest: '/index.html' },
  ],
}, null, 2));

console.log(`Vercel output ready in ${OUT}`);

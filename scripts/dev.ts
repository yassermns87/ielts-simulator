/** Starts the web app (Vite) and the grading server together. Usage: npm run dev */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';

const node = process.execPath;
const children: ChildProcess[] = [
  spawn(node, ['node_modules/vite/bin/vite.js', ...process.argv.slice(2)], { stdio: 'inherit' }),
  spawn(node, [...(existsSync('.env') ? ['--env-file=.env'] : []), 'server/index.ts'], { stdio: 'inherit' }),
];

const stop = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const c of children) c.on('exit', (code) => { if (code) console.error(`A process exited with code ${code}`); });

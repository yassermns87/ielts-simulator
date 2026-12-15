/**
 * Local grading server: `npm run server` (reads .env), or started with the app by `npm run dev`.
 * Listens on 127.0.0.1 only; the Vite dev server and `vite preview` forward /api to it.
 * On Vercel the same handler runs as a serverless function (server/vercel.ts).
 */
import { createServer } from 'node:http';
import { AZURE_LOCALE, azureConfigured, credentialsConfigured, handle, MODEL } from './app.ts';

const PORT = Number(process.env.GRADER_PORT || 8787);

createServer((req, res) => void handle(req, res)).listen(PORT, '127.0.0.1', () => {
  console.log(`Grading server on http://127.0.0.1:${PORT} (model ${MODEL}, credentials ${credentialsConfigured() ? 'set' : 'NOT set: AI grading will fall back to self-assessment'}; pronunciation ${azureConfigured() ? `Azure Speech ${AZURE_LOCALE}` : 'not configured'})`);
});

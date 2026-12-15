/**
 * The grading API (Claude for Writing and Speaking, Azure Speech for pronunciation).
 * One request handler, used by the local server (server/index.ts) and by the Vercel function
 * (server/vercel.ts). API keys are read from the environment and never sent to the browser.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { credentialsConfigured, MODEL } from './claude.ts';
import { gradeWriting, type WritingRequest } from './gradeWriting.ts';
import { gradeSpeaking, type SpeakingRequest } from './gradeSpeaking.ts';
import { assessPiece, AzureError, AZURE_LOCALE, azureConfigured } from './azure.ts';
import { combineMetrics } from '../src/grading/pronunciation.ts';

/** Vercel rejects bodies over 4.5 MB; the client splits audio into smaller requests. */
const MAX_BODY = 4 * 1024 * 1024;

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  // Some hosts (Vercel) may already have parsed the body.
  const pre = (req as IncomingMessage & { body?: unknown }).body;
  if (pre !== undefined) return typeof pre === 'string' ? JSON.parse(pre || '{}') : pre;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error('Request too large');
    chunks.push(c as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return send(res, 200, { ok: true, model: MODEL, credentials: credentialsConfigured(), pronunciation: azureConfigured(), locale: AZURE_LOCALE });
    }
    if (req.method === 'POST' && url.pathname === '/api/grade/writing') {
      return send(res, 200, await gradeWriting((await readJson(req)) as WritingRequest));
    }
    if (req.method === 'POST' && url.pathname === '/api/grade/speaking') {
      return send(res, 200, await gradeSpeaking((await readJson(req)) as SpeakingRequest));
    }
    if (req.method === 'POST' && url.pathname === '/api/pronunciation') {
      if (!azureConfigured()) return send(res, 200, { ok: false, reason: 'no_credentials', message: 'Azure Speech is not configured: set AZURE_SPEECH_KEY and AZURE_SPEECH_ENDPOINT (or AZURE_SPEECH_REGION) on the server.' });
      const body = (await readJson(req)) as { pieces?: { wav: string; durationSec: number }[] };
      const pieces = Array.isArray(body.pieces) ? body.pieces : [];
      if (!pieces.length || pieces.length > 8) return send(res, 400, { ok: false, reason: 'bad_request', message: 'Send 1 to 8 audio pieces.' });
      const results = [];
      try {
        for (const p of pieces) {
          const wav = Buffer.from(String(p.wav), 'base64');
          // 16 kHz × 16-bit mono = 32 000 bytes per second; Azure accepts at most 30 s with assessment.
          if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.length > 44 + 30 * 32000) {
            return send(res, 400, { ok: false, reason: 'bad_request', message: 'Each piece must be a WAV file of at most 30 seconds.' });
          }
          const m = await assessPiece(wav, Number(p.durationSec) || (wav.length - 44) / 32000);
          if (m) results.push(m);
        }
      } catch (e) {
        if (e instanceof AzureError) return send(res, 200, { ok: false, reason: e.reason, message: e.message });
        throw e;
      }
      return send(res, 200, { ok: true, locale: AZURE_LOCALE, metrics: combineMetrics(results) });
    }
    send(res, 404, { ok: false, reason: 'bad_request', message: 'Not found' });
  } catch (e) {
    send(res, 400, { ok: false, reason: 'bad_request', message: e instanceof Error ? e.message : 'Bad request' });
  }
}

export { MODEL, credentialsConfigured, azureConfigured, AZURE_LOCALE };

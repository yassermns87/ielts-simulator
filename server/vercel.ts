/** Entry point of the Vercel function (bundled by scripts/build-vercel.mjs). */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handle } from './app.ts';

/**
 * Every /api/* request is routed to this one function. If the platform passes the rewritten
 * URL ("/api?__path=health") instead of the original one, rebuild "/api/health".
 */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.searchParams.get('__path');
  if (url.pathname === '/api' && path !== null) {
    url.searchParams.delete('__path');
    req.url = `/api/${path}${url.search}`;
  }
  return handle(req, res);
}

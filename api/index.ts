import type { IncomingMessage, ServerResponse } from 'node:http';
import { getServerRuntime } from '../server/runtime';

/**
 * Vercel Serverless Function entry point for all `/api/*` routes.
 * Rewrites in `vercel.json` direct every `/api/(.*)` request here so the Vite SPA
 * frontend and full Express backend deploy together on Vercel (never static-only).
 */
export default function handler(req: IncomingMessage, res: ServerResponse): void {
  // Ensure rewritten paths preserve the `/api` prefix expected by Express routes
  if (req.url && !req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }

  const { app } = getServerRuntime();
  app(req as unknown as Parameters<typeof app>[0], res as unknown as Parameters<typeof app>[1]);
}

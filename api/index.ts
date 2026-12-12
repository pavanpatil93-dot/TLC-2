import type { IncomingMessage, ServerResponse } from 'node:http';
import { getServerRuntime } from '../server/runtime.js';

/**
 * Vercel Serverless Function entry point for all `/api/*` routes.
 * Rewrites in `vercel.json` direct every `/api/(.*)` request here so the Vite SPA
 * frontend and full Express backend deploy together on Vercel (never static-only).
 */
export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const rawUrl = req.url || '/';
  const parsedUrl = new URL(rawUrl, 'http://localhost');
  const ogPath = parsedUrl.searchParams.get('__og_path');
  const apiPath = parsedUrl.searchParams.get('__api_path');

  if (ogPath) {
    req.url = `/api/og/page${ogPath.startsWith('/') ? ogPath : `/${ogPath}`}`;
  } else if (apiPath !== null) {
    parsedUrl.searchParams.delete('__api_path');
    const qs = parsedUrl.searchParams.toString();
    const cleanSubPath = apiPath.replace(/^\/+/, '');
    req.url = `/api/${cleanSubPath}${qs ? `?${qs}` : ''}`;
  } else if (req.url && !req.url.startsWith('/api')) {
    // Ensure rewritten paths preserve the `/api` prefix expected by Express routes
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }

  const { app } = getServerRuntime();
  app(req as unknown as Parameters<typeof app>[0], res as unknown as Parameters<typeof app>[1]);
}

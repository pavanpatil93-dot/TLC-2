import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { getServerRuntime } from './server/runtime.js';
import { buildOgMetadataForRoutePath, injectOgMetaIntoHtml } from './server/og.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const { config, app, db, masterSheet } = getServerRuntime();

  app.post('/intake/share', (_req, res) => {
    res.redirect(303, '/intake/share?receiving=1');
  });

  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get(['/property/:slug', '/properties/:slug', '/projects/:slug', '/commercial/:slug'], async (req, res, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        if (!fs.existsSync(indexPath)) {
          next();
          return;
        }
        let html = fs.readFileSync(indexPath, 'utf8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        const ogMeta = await buildOgMetadataForRoutePath(req.path, req, config, db, masterSheet);
        if (ogMeta) {
          html = injectOgMetaIntoHtml(html, ogMeta);
          if (ogMeta.robots || ogMeta.noIndex) {
            res.setHeader('X-Robots-Tag', ogMeta.robots || 'noindex');
          }
        }
        const statusCode = ogMeta?.httpStatus ?? 200;
        res.status(statusCode).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');

    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
      })
    );

    // SPA fallback with server-side Open Graph & SEO injection for shareable pages
    app.get('/{*splat}', async (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(503).send('Production build not found. Run npm run build first.');
        return;
      }
      try {
        const ogMeta = await buildOgMetadataForRoutePath(req.path, req, config, db, masterSheet);
        if (ogMeta) {
          const html = injectOgMetaIntoHtml(fs.readFileSync(indexHtmlPath, 'utf8'), ogMeta);
          if (ogMeta.robots || ogMeta.noIndex) {
            res.setHeader('X-Robots-Tag', ogMeta.robots || 'noindex');
          }
          const statusCode = ogMeta.httpStatus ?? 200;
          res.status(statusCode).set({ 'Content-Type': 'text/html; charset=utf-8' }).send(html);
          return;
        }
      } catch {
        // Fall through cleanly to SPA index.html
      }
      res.sendFile(indexHtmlPath);
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `[TLC Server] Unified full-stack server listening on http://0.0.0.0:${config.port} (${config.nodeEnv})`
    );
  });
}

startServer().catch((err) => {
  console.error('[TLC Server] Fatal startup error:', err);
  process.exit(1);
});

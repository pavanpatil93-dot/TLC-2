import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { getServerRuntime } from './server/runtime';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const { config, app } = getServerRuntime();

  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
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

    // SPA fallback with strict path confinement
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(503).send('Production build not found. Run npm run build first.');
        return;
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

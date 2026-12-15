import type { Express } from 'express';
import { loadServerConfig, ServerRuntimeConfig } from './config.js';
import { createPostgresRepository, TlcDataRepository } from './db.js';
import { AuthService, createSupabaseAuthService } from './auth.js';
import { createMasterSheetService, MasterSheetService } from './masterSheet.js';
import { createTlcApiApp } from './app.js';

export interface TlcServerRuntime {
  config: ServerRuntimeConfig;
  db: TlcDataRepository;
  authService: AuthService;
  masterSheet: MasterSheetService;
  app: Express;
}

declare global {
  // eslint-disable-next-line no-var
  var __tlcServerRuntime: TlcServerRuntime | undefined;
}

/**
 * Builds and caches a single server runtime container shared between:
 * - Local / Node.js server (`server.ts` with Vite dev middleware or built `/dist`)
 * - Vercel Node.js Serverless Function (`/api/index.ts` alongside Vite frontend)
 */
export function getServerRuntime(): TlcServerRuntime {
  if (globalThis.__tlcServerRuntime) {
    return globalThis.__tlcServerRuntime;
  }

  const config = loadServerConfig();
  const db = createPostgresRepository(config);
  const authService = createSupabaseAuthService(config,
    (userId, email) => db.getUserProfile(userId, email),
    (sessionId, userId) => db.isAuthSessionLive(sessionId, userId)
  );
  const masterSheet = createMasterSheetService(config);
  const app = createTlcApiApp({
    config,
    authService,
    db,
    masterSheet,
  });

  const runtime: TlcServerRuntime = {
    config,
    db,
    authService,
    masterSheet,
    app,
  };

  globalThis.__tlcServerRuntime = runtime;
  return runtime;
}

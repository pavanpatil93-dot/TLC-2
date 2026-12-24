import type { Express } from 'express';
import { loadServerConfig, ServerRuntimeConfig } from './config.js';
import { createPostgresRepository, TlcDataRepository } from './db.js';
import { AuthService, createSupabaseAuthService } from './auth.js';
import { createMasterSheetService, MasterSheetService } from './masterSheet.js';
import { createTlcApiApp } from './app.js';
import { selectCommercialOperationalRows } from './operationalInventoryScope.js';
import type { OperationalSourceReader } from './superAdminOperationalAssembler.js';
import { createPostgresProjectCleanupRepository } from './projectCleanupPostgres.js';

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
  let authServiceRef: AuthService | null = null;
  const db = createPostgresRepository(config, {
    onUserProfileMutated: (userId, email) => {
      authServiceRef?.invalidatePrincipalCache?.(userId, email);
    },
  });
  const authService = createSupabaseAuthService(
    config,
    (userId, email) => db.getUserProfile(userId, email),
    { telemetry: db.getEgressTelemetryCollector?.() }
  );
  authServiceRef = authService;
  const masterSheet = createMasterSheetService(config);
  const operationalReader: OperationalSourceReader = {
    readInventory: async (scope) => {
      const observedAt = new Date().toISOString();
      if (!db.isConfigured()) {
        return { state: 'unavailable' as const, source: 'inventory' as const, scope, observedAt, reason: 'not-loaded' as const };
      }
      try {
        const rows = await db.listProperties();
        const commercialRows = selectCommercialOperationalRows(rows);
        return { state: 'complete' as const, source: 'inventory' as const, authority: 'canonical-repository' as const, scope, observedAt, records: commercialRows };
      } catch {
        return { state: 'unavailable' as const, source: 'inventory' as const, scope, observedAt, reason: 'not-loaded' as const };
      }
    },
  };
  const rawPool = db.getRawPool?.() ?? null;
  const projectCleanupRepo = createPostgresProjectCleanupRepository({
    pool: rawPool,
    db,
    masterSheet,
  });
  const app = createTlcApiApp({
    pgPool: rawPool ?? undefined,
    config,
    authService,
    db,
    masterSheet,
    operationalSourceReader: operationalReader,
    projectCleanupRepo,
  });
  // Unwired operational sources intentionally remain absent; the assembler reports unavailable.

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

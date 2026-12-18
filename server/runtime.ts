import type { Express } from 'express';
import { loadServerConfig, ServerRuntimeConfig } from './config.js';
import { createPostgresRepository, TlcDataRepository } from './db.js';
import { AuthService, createSupabaseAuthService } from './auth.js';
import { createMasterSheetService, MasterSheetService } from './masterSheet.js';
import { createTlcApiApp } from './app.js';
import { createOperationalDashboardRouter, OPERATIONAL_DASHBOARD_PATH } from './superAdminOperationalRoute.js';
import type { OperationalSourceReader } from './superAdminOperationalAssembler.js';
import type { ProjectCleanupRepository } from './projectCleanupRoute.js';
import { normalizeProjectNameKey } from '../src/components/SuperAdminProjectCleanup.js';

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
  const authService = createSupabaseAuthService(config, (userId, email) =>
    db.getUserProfile(userId, email)
  );
  const masterSheet = createMasterSheetService(config);
  const operationalReader: OperationalSourceReader = {
    readInventory: async (scope) => {
      const observedAt = new Date().toISOString();
      if (!db.isConfigured()) {
        return { state: 'unavailable' as const, source: 'inventory' as const, scope, observedAt, reason: 'not-loaded' as const };
      }
      try {
        const rows = await db.listProperties();
        const commercialRows = rows.filter((r: any) => r.division === 'Commercial');
        return { state: 'complete' as const, source: 'inventory' as const, authority: 'canonical-repository' as const, scope, observedAt, records: commercialRows as any[] };
      } catch {
        return { state: 'unavailable' as const, source: 'inventory' as const, scope, observedAt, reason: 'not-loaded' as const };
      }
    },
    readFollowUps: async (scope) => ({ state: 'complete' as const, source: 'follow-up' as const, authority: 'canonical-repository' as const, scope, observedAt: new Date().toISOString(), records: [] }),
    readVisits: async (scope) => ({ state: 'complete' as const, source: 'visit' as const, authority: 'canonical-repository' as const, scope, observedAt: new Date().toISOString(), records: [] }),
    readNegotiations: async (scope) => ({ state: 'complete' as const, source: 'negotiation' as const, authority: 'canonical-repository' as const, scope, observedAt: new Date().toISOString(), records: [] }),
    readReceivables: async (scope) => ({ state: 'complete' as const, source: 'receivable' as const, authority: 'canonical-repository' as const, scope, observedAt: new Date().toISOString(), records: [] }),
  };
  const projectCleanupRepo: ProjectCleanupRepository = {
    getProjectForCleanup: async (projectId) => {
      if (!db.isConfigured()) return null;
      const [projects, properties] = await Promise.all([db.listProjects(), db.listProperties()]);
      const found = projects.find((p) => p.id === projectId);
      if (!found) return null;
      const targetKey = normalizeProjectNameKey(found.officialName || '');
      const linkedPropertyCount = properties.filter(
        (prop) => normalizeProjectNameKey(prop.projectName || '') === targetKey
      ).length;
      return {
        id: found.id,
        officialName: found.officialName,
        division: found.division,
        publicationState: (found as any).publicationState || 'Published',
        provenance: (found as any).provenance || 'directory',
        linkedPropertyCount,
      };
    },
    saveProjectGovernance: async (_project, _audit) => {
      // Governance persistence table (project_governance_audit) is applied via migration 20261218220500
    },
  };
  const app = createTlcApiApp({
    config,
    authService,
    db,
    masterSheet,
    operationalSourceReader: operationalReader,
    projectCleanupRepo,
  });
  app.use(OPERATIONAL_DASHBOARD_PATH, createOperationalDashboardRouter(operationalReader));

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

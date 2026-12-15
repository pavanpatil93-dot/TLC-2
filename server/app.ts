import { createGiaPublicReadRepository, type GiaEvidenceProvider, type GiaRepositorySnapshotOptions } from './giaStrictEligibility.js';
import { GIA_PROJECT_ID, selectGiaMandateInventory, validateGiaShortlist } from './giaMandate.js';
import { parseTraffic } from './traffic.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express, { Express, NextFunction, Request, Response } from 'express';
import cors from 'cors';
import {
  AccountStatus,
  ArchiveStatus,
  AvailabilityStatus,
  BrokerProfile,
  BrokerRequirement,
  DirectoryProject,
  EnquiryStatus,
  MediaCategory,
  MediaScope,
  PropertyEnquiry,
  TLC_ENQUIRY_CONTACT_CONSENT_VERSION,
  PropertyItem,
  PropertyMediaItem,
  ReverificationRequest,
  UserRole,
  VerificationStatus,
} from '../src/types/tlc.js';
import { matchProjectForProperty, suggestScopeForCategory } from '../src/utils/projectMedia.js';
import {
  AUTHORIZED_MASTER_SHEET_ID,
  getSafeIntegrationStatus,
  inspectDatabaseEnvDiagnosticsSafe,
  OFFICIAL_TLC_WHATSAPP_NUMBER,
  ServerRuntimeConfig,
} from './config.js';
import { AuthService, AuthServiceResult, SessionPayload, createAuthMiddlewares } from './auth.js';
import { DatabaseUnavailableError, TlcDataRepository } from './db.js';
import { sitemap, directoryLinks, site } from './searchPages.js';
import { MasterSheetService } from './masterSheet.js';
import {
  buildOgMetadataForRoutePath,
  findProjectBySlugOrId,
  injectOgMetaIntoHtml,
  escapeHtmlAttr,
  isSafePublicImageUrl,
  resolveBinaryCoverImage,
  resolveRequestOrigin,
  decodeDataImageUrl,
} from './og.js';
import { issueReferralTokenForPrincipal, verifyAndResolveReferral } from './referrals.js';
import {
  canAccessBrokerNetworks,
  canAccessReverification,
  canSubmitProperty,
  canViewConfidentialVault,
  isApprovalRole,
  isStaffRole,
  normalizeAccountStatus,
  normalizeRole,
  resolveAuthoritativeRole,
} from './roles.js';
import {
  filterEnquiriesForPrincipal,
  isReverificationCandidate,
  isVerifiedPublicAvailable,
  projectBrokerProfile,
  projectBrokerRequirement,
  projectConfidentialPropertyVault,
  projectPublicProperty,
  projectReverificationProperty,
} from './projections.js';

export interface TlcServerDeps {
  config: ServerRuntimeConfig;
  authService: AuthService;
  db: TlcDataRepository;
  masterSheet: MasterSheetService;
  giaSourceEvidence?: GiaEvidenceProvider;
  giaSnapshotOptions?: GiaRepositorySnapshotOptions;
}

function handleRouteError(res: Response, err: unknown) {
  if (err instanceof DatabaseUnavailableError) {
    res.status(err.statusCode).json({
      ok: false,
      code: err.code,
      message: err.message,
    });
    return;
  }
  const message = err instanceof Error ? err.message : 'Internal server error.';
  if (/Google OAuth token exchange failed/i.test(message)) {
    res.status(503).json({
      ok: false,
      code: 'MASTER_SHEET_AUTH_FAILED',
      message:
        'Google Service Account authentication failed (invalid_grant / Invalid JWT Signature). Verify that TLC_GOOGLE_PRIVATE_KEY is an active, unrevoked key matching TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL.',
    });
    return;
  }
  res.status(500).json({
    ok: false,
    code: 'INTERNAL_SERVER_ERROR',
    message,
  });
}

function isAllowedOrigin(origin: string | undefined, config: ServerRuntimeConfig): boolean {
  if (!origin) return true; // Same-origin or server-to-server requests
  const trimmed = origin.trim();
  if (!trimmed || trimmed === '*' || trimmed.includes('*')) return false;

  let normalized: string;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    normalized = parsed.origin.toLowerCase();
  } catch {
    return false;
  }

  const exactAllowlist = new Set<string>(config.resolvedAllowedOrigins);
  if (exactAllowlist.has(normalized)) return true;

  // Local loopback allowed strictly outside production
  if (!config.isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized)) {
    return true;
  }
  return false;
}

export function createTlcApiApp(deps: TlcServerDeps): Express {
  const { config, authService, db, masterSheet } = deps;
  const app = express();
  const { attachPrincipal, requireAuth, requirePermission } = createAuthMiddlewares(authService);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers for API responses (allow public cache on OG image routes)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/og/')) {
      res.setHeader('Cache-Control', 'public, max-age=300');
    } else {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    }
    next();
  });

  // Strict origin-checked CORS (never wildcard '*' on authenticated endpoints)
  app.use(
    '/api',
    cors({
      origin: (origin, callback) => {
        if (isAllowedOrigin(origin, config)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by TLC CORS policy.'));
        }
      },
      credentials: false,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-TLC-Publish'],
    })
  );

  // Return clean JSON 403 instead of an opaque HTML 500 when CORS blocks an unauthorized origin
  app.use('/api', (err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (err?.message === 'Origin not allowed by TLC CORS policy.') {
      res.status(403).json({
        ok: false,
        code: 'CORS_ORIGIN_BLOCKED',
        message:
          'This origin is not permitted by TLC CORS policy. Add the exact deployment origin to TLC_ALLOWED_ORIGINS.',
      });
      return;
    }
    next(err);
  });

  app.use('/api', express.json({ limit: '10mb' }));
  app.use('/api', attachPrincipal);
  app.post('/api/traffic', async (req,res) => {
    const values = parseTraffic(req);
    if (!values || (req.principal && isStaffRole(req.principal.role))) { res.sendStatus(204); return; }
    try { await db.recordTraffic(values); res.sendStatus(204); }
    catch { res.sendStatus(503); }
  });
  app.get('/api/admin/traffic', requirePermission(
    p => p.role === UserRole.SUPER_ADMIN && p.status === 'Active'
  ), async (req,res) => {
    res.set('Cache-Control','private, no-store');
    const days=Number(req.query.days);
    if (![1,7,30].includes(days)) { res.sendStatus(400); return; }
    try { res.json({ok:true,report:await db.trafficReport(days)}); }
    catch { res.status(503).json({ok:false}); }
  });

  // =========================================================================
  // 1. HEALTH & INTEGRATION READINESS (NEVER EXPOSES SECRET VALUES)
  // =========================================================================
  app.get('/api/health', async (req, res) => {
    const dbPing = db.isConfigured()
      ? await db.ping()
      : { ok: false, issue: 'NOT_CONFIGURED' as const, error: 'Not configured' };
    const includeDevSchema = !config.isProduction && req.query.schema === 'true';
    const includeDevDryRun = !config.isProduction && req.query.dryRun === 'true';
    const schema = includeDevSchema ? await db.inspectSchemaReadOnly() : undefined;
    const envDiagnostics = includeDevSchema ? inspectDatabaseEnvDiagnosticsSafe() : undefined;
    const devStatsSummary =
      includeDevSchema && dbPing.ok
        ? await Promise.all([db.getAdminDashboardStats(), db.getLatestMasterSheetSync()])
            .then(([stats, syncMeta]) => ({
              stats,
              lastSyncAt: syncMeta.lastSyncAt,
              lastSyncStatus: syncMeta.lastSyncStatus,
            }))
            .catch(() => undefined)
        : undefined;

    let devDryRunAggregate: Record<string, unknown> | undefined;
    if (includeDevDryRun && masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
      try {
        const [existingProps, existingBrokers] = db.isConfigured()
          ? await Promise.all([
              db.listProperties().catch(() => []),
              db.listBrokerProfiles().catch(() => []),
            ])
          : [[], []];
        const preview = await masterSheet.previewInventorySync(existingProps, existingBrokers);
        // Aggregate counts only in dev health check (zero property details, codes, or PII)
        devDryRunAggregate = {
          sheetIdSuffix: preview.sheetIdSuffix,
          previewedAt: preview.previewedAt,
          tabsScanned: preview.tabsScanned,
          projectsSummary: preview.projectsSummary,
          brokersCount: preview.brokersCount,
          brokersRawCount: preview.brokersRawCount,
          brokersDeduplicatedCount: preview.brokersDeduplicatedCount,
          brokerTabBreakdown: preview.brokerTabBreakdown,
          summary: preview.summary,
          tabBreakdown: preview.tabBreakdown.map((t) => ({
            sheetTitle: t.sheetTitle,
            portfolio: t.portfolio,
            defaultTab: t.defaultTab,
            totalRows: t.totalRows,
            eligible: t.eligible,
            duplicate: t.duplicate,
            incomplete: t.incomplete,
            verified: t.verified,
            unverified: t.unverified,
            closed: t.closed,
            detectedHeaders: t.detectedHeaders,
            issueReasons: t.issueReasons,
            statusBreakdown: t.statusBreakdown,
          })),
        };
      } catch (err) {
        devDryRunAggregate = {
          error: err instanceof Error ? err.message : 'Dry-run preview failed',
        };
      }
    }

    res.json({
      ok: true,
      service: 'the-leasing-company-api',
      timestamp: new Date().toISOString(),
      integrations: {
        ...getSafeIntegrationStatus(config),
        databaseConnected: dbPing.ok,
        databaseSelect1Ok: dbPing.ok,
        databaseLatencyMs: dbPing.latencyMs ?? null,
        databaseIssue: dbPing.ok ? null : dbPing.issue ?? 'CONNECTION_ERROR',
        databasePgCode: dbPing.ok ? null : dbPing.pgCode ?? null,
      },
      ...(schema ? { schema } : {}),
      ...(envDiagnostics ? { envDiagnostics } : {}),
      ...(devStatsSummary ? { dashboardSummary: devStatsSummary } : {}),
      ...(devDryRunAggregate ? { dryRunPreview: devDryRunAggregate } : {}),
    });
  });

  app.get(
    '/api/admin/schema-status',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Database schema diagnostics are restricted to authorized TLC Admins.'
    ),
    async (_req, res) => {
      try {
        const schema = await db.inspectSchemaReadOnly();
        res.json({ ok: true, schema });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.get(
    '/api/admin/dashboard-summary',
    requirePermission(
      (p) => isStaffRole(p.role),
      'Admin operations dashboard summary is restricted to authorized TLC staff.'
    ),
    async (_req, res) => {
      try {
        const [stats, syncMeta] = await Promise.all([
          db.getAdminDashboardStats(),
          db.getLatestMasterSheetSync(),
        ]);

        let liveProjects = {
          total: stats.projectsTotal,
          commercial: stats.projectsCommercial,
          residential: stats.projectsResidential,
          source: 'supabase-postgres' as 'supabase-postgres' | 'tlc-master-sheet-live',
        };

        if (masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
          try {
            const live = await masterSheet.fetchActiveProjects(false);
            liveProjects = {
              total: live.stats.totalActiveProjects,
              commercial: live.stats.commercialProjects,
              residential: live.stats.residentialProjects,
              source: 'tlc-master-sheet-live',
            };
          } catch {
            // Fall back to DB project counts cleanly
          }
        }

        res.json({
          ok: true,
          stats: {
            ...stats,
            projectsTotal: liveProjects.total,
            projectsCommercial: liveProjects.commercial,
            projectsResidential: liveProjects.residential,
          },
          projectsSource: liveProjects.source,
          masterSheetSync: syncMeta,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.get(
    '/api/admin/users',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'User account management is restricted to authorized TLC Admins and Managers.'
    ),
    async (_req, res) => {
      try {
        const users = await db.listUserProfiles();
        res.json({
          ok: true,
          count: users.length,
          users: users.map((u) => {
            const normalizedRole = normalizeRole(u.role);
            return {
              id: u.userId,
              name: u.name,
              email: u.email,
              phone: u.phone,
              role: normalizedRole,
              status: normalizeAccountStatus(u.status),
              company: u.company,
              reraNumber: u.reraNumber,
              division: isStaffRole(normalizedRole) ? 'All Businesses' : 'External Portal',
            };
          }),
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.patch(
    '/api/admin/users/:userId',
    requirePermission(
      (p) => p.role === UserRole.SUPER_ADMIN && p.status === 'Active',
      'Updating user access is restricted to active Super Admins.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const targetUserId = String(req.params.userId || '').trim();
        if (!targetUserId) {
          res.status(400).json({ ok: false, message: 'userId is required.' });
          return;
        }
        const body = (req.body ?? {}) as { role?: string; status?: AccountStatus };
        const users = await db.listUserProfiles();
        const existing = users.find((u) => u.userId === targetUserId);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'User profile not found.' });
          return;
        }

        if (targetUserId === principal.id && ((body.status !== undefined && body.status !== 'Active') || (body.role !== undefined && normalizeRole(body.role) !== UserRole.SUPER_ADMIN))) {
          res.status(400).json({
            ok: false,
            message: 'You cannot remove your own active Super Admin access.',
          });
          return;
        }

        const nextRole =
          body.role !== undefined
            ? resolveAuthoritativeRole(body.role, existing.email)
            : undefined;
        if (body.role !== undefined && normalizeRole(body.role) !== nextRole) {
          res.status(403).json({
            ok: false,
            message: 'Internal staff/admin roles require a verified @theleasingcompany.in email.',
          });
          return;
        }

        const nextStatus =
          body.status !== undefined ? normalizeAccountStatus(body.status) : undefined;

        const updated = await db.updateUserProfileAccess(targetUserId, {
          role: nextRole,
          status: nextStatus,
        });
        if (!updated) {
          res.status(404).json({ ok: false, message: 'Unable to update user profile.' });
          return;
        }

        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'ADMIN_UPDATE_USER_ACCESS',
          resourceType: 'user_profile',
          resourceId: targetUserId,
          metadata: {
            targetEmail: updated.email,
            role: updated.role,
            status: updated.status,
          },
        });

        const normalizedRole = normalizeRole(updated.role);
        res.json({
          ok: true,
          user: {
            id: updated.userId,
            name: updated.name,
            email: updated.email,
            phone: updated.phone,
            role: normalizedRole,
            status: normalizeAccountStatus(updated.status),
            company: updated.company,
            reraNumber: updated.reraNumber,
            division: isStaffRole(normalizedRole) ? 'All Businesses' : 'External Portal',
          },
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // =========================================================================
  // 2. REAL SUPABASE AUTHENTICATION (cphnghmxnylcmpusmnvl) — ZERO SIMULATED AUTH
  // =========================================================================
  // Only the rotating refresh token persists, in a host-only, HttpOnly HTTPS cookie.
  // All privileged API requests still require an independently verified Bearer token.
  const refreshCookieName = 'tlc_refresh';
  const refreshCookieOptions = { httpOnly: true, secure: true, sameSite: 'strict' as const, path: '/api/auth' };
  const readRefreshCookie = (req: Request) => {
    const part = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(refreshCookieName + '='));
    if (!part) return '';
    try { return decodeURIComponent(part.slice(refreshCookieName.length + 1)); } catch { return ''; }
  };
  const sendSession = (res: Response, result: AuthServiceResult<Partial<SessionPayload>>) => {
    if (result.ok && result.data?.refreshToken && result.data.accessToken && result.data.principal) {
      res.cookie(refreshCookieName, result.data.refreshToken, { ...refreshCookieOptions, maxAge: 30 * 24 * 60 * 60 * 1000 });
    }
    // The refresh token must never be exposed in the browser JSON response.
    const { refreshToken: _privateRefreshToken, ...publicData } = result.data || {};
    res.status(result.statusCode).json({ ...result, data: result.data ? publicData : undefined });
  };
  app.post('/api/auth/refresh', async (req, res) => {
    try {
      if (req.headers['sec-fetch-site'] === 'cross-site' || req.headers['x-requested-with'] !== 'TLC-Session') {
        res.status(403).json({ ok: false, message: 'Invalid session request.' });
        return;
      }
      const token = readRefreshCookie(req);
      if (!token) { res.status(401).json({ ok: false, message: 'No saved session.' }); return; }
      const result = await authService.refreshSession(token);
      if (result.statusCode === 401 || result.statusCode === 403) res.clearCookie(refreshCookieName, refreshCookieOptions);
      sendSession(res, result);
    } catch (err) { handleRouteError(res, err); }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password, requireStaff } = (req.body ?? {}) as {
        email?: string;
        password?: string;
        requireStaff?: boolean;
      };
      const result = await authService.signInWithPassword(
        String(email ?? ''),
        String(password ?? ''),
        Boolean(requireStaff)
      );
      if (result.ok && result.data?.principal && isStaffRole(result.data.principal.role)) {
        await db.recordAuditLog({
          actorId: result.data.principal.id,
          actorEmail: result.data.principal.email,
          actorRole: result.data.principal.role,
          action: 'STAFF_SIGN_IN',
          resourceType: 'auth_session',
          resourceId: result.data.principal.id,
          metadata: { requireStaff: Boolean(requireStaff) },
        });
      }
      sendSession(res, result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        name?: string;
        email?: string;
        phone?: string;
        role?: string;
        password?: string;
        company?: string;
        reraNumber?: string;
      };
      const requestedRole = normalizeRole(body.role);
      const result = await authService.registerUser({
        name: String(body.name ?? ''),
        email: String(body.email ?? ''),
        phone: String(body.phone ?? ''),
        role: requestedRole,
        password: String(body.password ?? ''),
        company: body.company ? String(body.company) : undefined,
        reraNumber: body.reraNumber ? String(body.reraNumber) : undefined,
      });
      if (result.ok && result.data?.principal) {
        const p = result.data.principal;
        await db.upsertUserProfile({
          userId: p.id,
          email: p.email,
          name: p.name,
          phone: p.phone,
          role: p.role,
          status: p.status,
          company: p.company,
          reraNumber: p.reraNumber,
        });
        await db.recordAuditLog({
          actorId: p.id,
          actorEmail: p.email,
          actorRole: p.role,
          action: p.role === UserRole.BROKER ? 'BROKER_REGISTERED' : 'USER_REGISTERED',
          resourceType: 'user_profile',
          resourceId: p.id,
          metadata: { company: p.company ?? null, reraNumber: p.reraNumber ?? null },
        });
      }
      sendSession(res, result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/otp/send', async (req, res) => {
    try {
      const { phone } = (req.body ?? {}) as { phone?: string };
      const result = await authService.sendPhoneOtp(String(phone ?? ''));
      res.status(result.statusCode).json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/otp/verify', async (req, res) => {
    try {
      const { phone, otp } = (req.body ?? {}) as { phone?: string; otp?: string };
      const result = await authService.verifyPhoneOtp(String(phone ?? ''), String(otp ?? ''));
      sendSession(res, result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const { email } = (req.body ?? {}) as { email?: string };
      const redirectOrigin = resolveRequestOrigin(req, config);
      const result = await authService.requestPasswordReset(String(email ?? ''), redirectOrigin);
      res.status(result.statusCode).json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/reset-password/confirm', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        accessToken?: string;
        refreshToken?: string;
        tokenHash?: string;
        type?: string;
        newPassword?: string;
      };
      const result = await authService.completePasswordReset({
        accessToken: typeof body.accessToken === 'string' ? body.accessToken : undefined,
        refreshToken: typeof body.refreshToken === 'string' ? body.refreshToken : undefined,
        tokenHash: typeof body.tokenHash === 'string' ? body.tokenHash : undefined,
        type: typeof body.type === 'string' ? body.type : undefined,
        newPassword: String(body.newPassword ?? ''),
      });
      if (result.ok) {
        await db
          .recordAuditLog({
            actorId: 'password-recovery',
            actorEmail: result.data?.email || 'unknown',
            actorRole: 'Self-Service Recovery',
            action: 'PASSWORD_RESET_COMPLETED',
            resourceType: 'auth_credentials',
            resourceId: result.data?.email || 'recovery',
          })
          .catch(() => undefined);
      }
      res.status(result.statusCode).json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/auth/session', requireAuth, (req, res) => {
    res.json({
      ok: true,
      principal: req.principal,
    });
  });

  app.post('/api/auth/logout', async (req, res) => {
    if (req.headers['sec-fetch-site'] === 'cross-site') { res.status(403).json({ ok: false }); return; }
    res.clearCookie(refreshCookieName, refreshCookieOptions);
    await authService.signOut(req.accessToken);
    res.json({ ok: true, message: 'Signed out.' });
  });

  // =========================================================================
  // 3. LIVE INVENTORY ENDPOINTS (PUBLIC / REVERIFICATION / ADMIN VAULT)
  // =========================================================================

  // Tier 1: Public Verified Available Inventory (Strictly Sanitized)
  app.get('/api/public/photos/:id/:mediaId', async (req, res) => {
    try {
      const publicDb = await createGiaPublicReadRepository(db, deps.giaSourceEvidence, deps.giaSnapshotOptions);
      const item = await publicDb.getPropertyByIdOrCode(req.params.id);
      const media = item?.mediaItems?.find(m => m.id === req.params.mediaId);
      if (!item || item.id !== req.params.id || !isVerifiedPublicAvailable(item) ||
          !media?.approvedForPublic || media.approvalStatus !== 'Approved') {
        res.sendStatus(404);
        return;
      }
      const image = decodeDataImageUrl(media.url);
      if (!image) { res.sendStatus(404); return; }
      res.type(image.contentType).send(image.buffer);
    } catch (err) { handleRouteError(res, err); }
  });

  app.get('/api/admin/listing-editor/:id', requirePermission(
    p => p.status === 'Active' && isApprovalRole(p.role) && canViewConfidentialVault(p.role, p.status)
  ), async (req, res) => {
    try {
      const item = await db.getPropertyByIdOrCode(String(req.params.id));
      if (!item || item.id !== req.params.id) { res.sendStatus(404); return; }
      const actor = req.principal!;
      await db.recordAuditLog({actorId:actor.id, actorEmail:actor.email, actorRole:actor.role,
        action:'VIEW_CONFIDENTIAL_PROPERTY_VAULT', resourceType:'property', resourceId:item.id,
        metadata:{propertyCode:item.propertyCode}});
      res.json({ok:true,item:{...item,adminFollowUpAt:undefined,images:item.mediaItems?.length ? [] : item.images}});
    } catch(err) { handleRouteError(res,err); }
  });

  app.get('/api/properties/public', async (_req, res) => {
    try {
      const publicDb = await createGiaPublicReadRepository(db, deps.giaSourceEvidence, deps.giaSnapshotOptions);
      const all = await publicDb.listProperties();
      const verifiedPublic = all.filter(isVerifiedPublicAvailable).map(projectPublicProperty);
      res.json({
        ok: true,
        count: verifiedPublic.length,
        source: 'supabase-postgres',
        items: verifiedPublic,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Tier 2: Reverification Required Inventory (Registered Brokers & Admins Only)
  app.get(
    '/api/properties/reverification',
    requirePermission(
      (p) => canAccessReverification(p.role, p.status),
      'Reverification Required inventory is restricted to registered Brokers and TLC Admins.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const all = await db.listProperties();
        const items = all
          .filter(p => p.portfolio === 'Commercial')
          .filter(isReverificationCandidate)
          .map((item) => projectReverificationProperty(item, principal));
        res.json({
          ok: true,
          count: items.length,
          items,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // Keep the card shortcuts separate from the existing staff workflows.
  app.post('/api/admin/property-search', requirePermission(
    p => p.role === UserRole.SUPER_ADMIN && p.status === 'Active'
  ), async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query || query.length > 160) {
      res.status(400).json({ ok: false, message: 'Enter a search term up to 160 characters.' });
      return;
    }
    try {
      const ids = await db.searchPrivatePropertyIds(query);
      res.json({ ok: true, ids });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.use('/api/admin/cards', requirePermission(
    p => p.role === UserRole.SUPER_ADMIN && p.status === 'Active'
  ));

  // Tier 3: Confidential Owner / Unit / Source Vault (Active TLC Staff/Admins Only, Audit Logged)
  app.get(
    ['/api/properties/:idOrCode/confidential', '/api/admin/cards/:idOrCode'],
    requirePermission(
      (p) => canViewConfidentialVault(p.role, p.status),
      'Confidential owner, broker source, and unit details are restricted to authorized TLC staff.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        res.set('Cache-Control', 'private, no-store');
        const idOrCode = String(req.params.idOrCode || '').trim();
        const property = await db.getPropertyByIdOrCode(idOrCode);
        if (!property) {
          res.status(404).json({ ok: false, message: 'Property not found.' });
          return;
        }
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'VIEW_CONFIDENTIAL_PROPERTY_VAULT',
          resourceType: 'property',
          resourceId: property.id,
          metadata: { propertyCode: property.propertyCode },
        });
        res.json({
          ok: true,
          vault: projectConfidentialPropertyVault(property, principal),
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // Submit / Upsert Property Listing (Server Enforces Pending Approval for Non-Admins)
  app.post(
    '/api/properties',
    requirePermission(
      (p) => canSubmitProperty(p.role, p.status),
      'Only authenticated Owners, Brokers, Developers, and TLC Admins can submit property listings.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const payload = (req.body ?? {}) as Partial<PropertyItem>;
        if (payload.portfolio === 'Residential' || ['Resi Rent', 'Resi Resale', 'Und Const'].includes(payload.tab || '')) {
          res.status(400).json({ ok: false, message: 'Only commercial listings are accepted.' });
          return;
        }
        if (!payload.projectName?.trim() || !payload.location?.trim()) {
          res.status(400).json({
            ok: false,
            message: 'Project name and location are required.',
          });
          return;
        }

        const isAdmin = isApprovalRole(principal.role);
        const today = new Date().toISOString().slice(0, 10);
        const generatedId =
          payload.id && isAdmin ? payload.id : `prop-${crypto.randomUUID().slice(0, 12)}`;
        const generatedCode =
          payload.propertyCode?.trim() || `TLC-${Date.now().toString().slice(-5)}`;

        const sanitizedItem: PropertyItem = {
          ...(payload as PropertyItem),
          mediaItems: isAdmin ? payload.mediaItems : payload.mediaItems?.map(m => ({
            ...m, approvedForPublic: false, approvalStatus: 'Pending Review'
          })),
          id: generatedId,
          propertyCode: generatedCode,
          dateAdded: payload.dateAdded || today,
          lastUpdated: today,
          archiveStatus: ArchiveStatus.ACTIVE,
          // Server-authoritative publication & verification gate: non-admins cannot self-approve
          verificationStatus: isAdmin
            ? payload.verificationStatus ?? VerificationStatus.VERIFIED
            : VerificationStatus.PENDING,
          approvalStatus: isAdmin ? payload.approvalStatus ?? 'Approved' : 'Pending Review',
          availabilityStatus: isAdmin
            ? payload.availabilityStatus ?? AvailabilityStatus.AVAILABLE
            : AvailabilityStatus.NOT_CONFIRMED,
          submittedById: principal.id,
          submittedByName: principal.name,
          submittedByRole: principal.role,
        };

        if (isAdmin && req.get('X-TLC-Publish') === '1' && !isVerifiedPublicAvailable(sanitizedItem)) {
          res.status(422).json({ok:false,message:'Cannot go live. Check availability, archive status, Master Sheet source, price and area.'});
          return;
        }
        const saved = await db.upsertProperty(sanitizedItem);
        if (req.get('X-TLC-Publish') === '1' && !isVerifiedPublicAvailable(saved)) {
          res.status(409).json({ ok:false, message:'Listing saved but public availability was not confirmed. Reopen it to review.' });
          return;
        }
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: isAdmin ? 'ADMIN_UPSERT_PROPERTY' : 'SUBMIT_PROPERTY_FOR_REVIEW',
          resourceType: 'property',
          resourceId: saved.id,
          metadata: { propertyCode: saved.propertyCode, approvalStatus: saved.approvalStatus },
        });

        res.status(201).json({
          ok: true,
          item: isAdmin ? saved : projectPublicProperty(saved),
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // Update Property Listing (Admin Verify/Publish/Edit/Archive or Owner/Broker Availability/Edit)
  app.patch(
    ['/api/properties/:id', '/api/admin/cards/:id'],
    requirePermission(
      (p) => canSubmitProperty(p.role, p.status),
      'Only authenticated Owners, Brokers, Developers, and TLC Admins can update property listings.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const existing = await db.getPropertyByIdOrCode(id);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'Property not found.' });
          return;
        }

        const isAdmin = isApprovalRole(principal.role);
        if (!isAdmin && existing.submittedById !== principal.id) {
          res.status(403).json({
            ok: false,
            message: 'You can only update property listings that you submitted.',
          });
          return;
        }

        const patch = (req.body ?? {}) as Partial<PropertyItem>;
        res.set('Cache-Control', 'private, no-store');
        if (patch.adminFollowUpAt !== undefined) {
          if (principal.role !== UserRole.SUPER_ADMIN || principal.status !== 'Active') {
            res.status(403).json({ok:false,message:'Super Admin required for follow-ups.'});
            return;
          }
          if (typeof patch.adminFollowUpAt !== 'string' ||
              (patch.adminFollowUpAt && !Number.isFinite(Date.parse(patch.adminFollowUpAt)))) {
            res.status(400).json({ok:false,message:'Invalid follow-up date.'});
            return;
          }
        }
        const today = new Date().toISOString().slice(0, 10);

        let updated: PropertyItem;
        if (isAdmin) {
          const nextVerification = patch.verificationStatus ?? existing.verificationStatus;
          const nextAvailability = patch.availabilityStatus ?? existing.availabilityStatus;
          const nextApproval = patch.approvalStatus ?? existing.approvalStatus;
          const nextArea = Number(patch.carpetAreaSqFt ?? existing.carpetAreaSqFt) || 0;
          const nextBuiltUp = Number(patch.builtUpAreaSqFt ?? existing.builtUpAreaSqFt ?? 0) || 0;
          const nextSaleable = Number(patch.saleableAreaSqFt ?? existing.saleableAreaSqFt ?? 0) || 0;
          const nextPrice = Number(patch.priceOrRent ?? existing.priceOrRent) || 0;
          const nextProject = String(patch.projectName ?? existing.projectName).trim();
          const nextLocation = String(patch.location ?? existing.location).trim();

          if (nextVerification === VerificationStatus.VERIFIED && nextApproval === 'Approved') {
            if (!nextProject || !nextLocation || (nextArea <= 0 && nextBuiltUp <= 0 && nextSaleable <= 0) || nextPrice <= 0) {
              res.status(400).json({
                ok: false,
                message: 'Complete Project Name, Location, Area (Sq.Ft), and Price/Rent before publishing a property.',
              });
              return;
            }
            if (
              nextAvailability === AvailabilityStatus.NOT_CONFIRMED ||
              nextAvailability === AvailabilityStatus.VERIFICATION_PENDING
            ) {
              res.status(400).json({
                ok: false,
                message: 'Confirmed availability status is required before publishing.',
              });
              return;
            }
          }

          updated = {
            ...existing,
            ...patch,
            id: existing.id,
            propertyCode: patch.propertyCode?.trim() || existing.propertyCode,
            projectName: nextProject,
            location: nextLocation,
            verificationStatus: nextVerification,
            availabilityStatus: nextAvailability,
            approvalStatus: nextApproval,
            verifiedBy:
              nextVerification === VerificationStatus.VERIFIED
                ? patch.verifiedBy || existing.verifiedBy || principal.name
                : patch.verifiedBy ?? existing.verifiedBy,
            lastVerifiedDate:
              nextVerification === VerificationStatus.VERIFIED
                ? patch.lastVerifiedDate || (patch.verificationStatus ? today : existing.lastVerifiedDate)
                : existing.lastVerifiedDate,
            lastUpdated: today,
          };
        } else {
          // Non-admin submitter can only update availability status or draft fields without self-verifying/publishing
          const availabilityOnly =
            patch.availabilityStatus !== undefined &&
            Object.keys(patch).every((k) => k === 'availabilityStatus');

          updated = {
            ...existing,
            ...(availabilityOnly ? { availabilityStatus: patch.availabilityStatus } : patch),
            id: existing.id,
            propertyCode: existing.propertyCode,
            mediaItems: patch.mediaItems?.map(m => ({
              ...m, approvedForPublic: false, approvalStatus: 'Pending Review'
            })) ?? existing.mediaItems,
            submittedById: existing.submittedById,
            submittedByName: existing.submittedByName,
            submittedByRole: existing.submittedByRole,
            verificationStatus: availabilityOnly ? existing.verificationStatus : VerificationStatus.PENDING,
            approvalStatus: availabilityOnly ? existing.approvalStatus : 'Pending Review',
            lastUpdated: today,
          };
        }

        if (isAdmin && req.get('X-TLC-Publish') === '1' && !isVerifiedPublicAvailable(updated)) {
          res.status(422).json({ok:false,message:'Cannot go live. Check availability, archive status, Master Sheet source, price and area.'});
          return;
        }
        const saved = await db.upsertProperty(updated);
        if (req.get('X-TLC-Publish') === '1' && !isVerifiedPublicAvailable(saved)) {
          res.status(409).json({ ok:false, message:'Listing saved but public availability was not confirmed. Reopen it to review.' });
          return;
        }
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: isAdmin ? 'ADMIN_UPDATE_PROPERTY' : 'SUBMITTER_UPDATE_PROPERTY',
          resourceType: 'property',
          resourceId: saved.id,
          metadata: {
            propertyCode: saved.propertyCode,
            verificationStatus: saved.verificationStatus,
            approvalStatus: saved.approvalStatus,
            availabilityStatus: saved.availabilityStatus,
            archiveStatus: saved.archiveStatus,
          },
        });

        res.json({
          ok: true,
          item: isAdmin ? saved : projectPublicProperty(saved),
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // =========================================================================
  // 4. REVERIFICATION WORKFLOW (BROKER REQUEST -> ADMIN VERIFY & PUBLISH)
  // =========================================================================
  app.get(
    '/api/reverification-requests',
    requirePermission(
      (p) => canAccessReverification(p.role, p.status),
      'Restricted to registered Brokers and TLC Admins.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const all = await db.listReverificationRequests();
        const visible = isStaffRole(principal.role)
          ? all
          : all.filter((r) => r.requestedById === principal.id);
        res.json({ ok: true, items: visible });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/reverification-requests',
    requirePermission(
      (p) => canAccessReverification(p.role, p.status),
      'Only registered Brokers and TLC Admins can request property reverification.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const { propertyId, note } = (req.body ?? {}) as { propertyId?: string; note?: string };
        if (!propertyId?.trim()) {
          res.status(400).json({ ok: false, message: 'propertyId is required.' });
          return;
        }
        const property = await db.getPropertyByIdOrCode(propertyId.trim());
        if (!property) {
          res.status(404).json({ ok: false, message: 'Property not found.' });
          return;
        }

        const requestRecord: ReverificationRequest = {
          id: `REV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          propertyId: property.id,
          propertyCode: property.propertyCode,
          projectName: property.projectName,
          location: property.location,
          requestedById: principal.id,
          requestedByName: principal.name,
          requestedByRole: principal.role,
          requestedByCompany: principal.company,
          requestedAt: new Date().toISOString().slice(0, 10),
          note: note?.trim() || undefined,
          status: 'Requested',
        };

        await db.createReverificationRequest(requestRecord);
        const waText = [
          'TLC Reverification Request',
          `Property Code: ${property.propertyCode}`,
          `Project: ${property.projectName}`,
          `Location: ${property.location}, Pune`,
          `Requested By: ${principal.name} (${principal.role})`,
          note?.trim() ? `Note: ${note.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        res.status(201).json({
          ok: true,
          request: requestRecord,
          whatsappUrl: `https://wa.me/${OFFICIAL_TLC_WHATSAPP_NUMBER}?text=${encodeURIComponent(waText)}`,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.patch(
    '/api/admin/reverification/:propertyId/approve',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only TLC Admins and Approval Managers can verify and publish properties.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const propertyId = String(req.params.propertyId || '').trim();
        const { availabilityStatus, priceOrRent, remarks } = (req.body ?? {}) as {
          availabilityStatus?: AvailabilityStatus;
          priceOrRent?: number;
          remarks?: string;
        };

        const today = new Date().toISOString().slice(0, 10);
        const resolvedAvailability = availabilityStatus || AvailabilityStatus.AVAILABLE;
        const updated = await db.updatePropertyVerification(propertyId, {
          verificationStatus: VerificationStatus.VERIFIED,
          availabilityStatus: resolvedAvailability,
          verifiedBy: principal.name,
          lastVerifiedDate: today,
          priceOrRent: typeof priceOrRent === 'number' && priceOrRent > 0 ? priceOrRent : undefined,
          remarks: typeof remarks === 'string' ? remarks : undefined,
        });

        if (!updated) {
          res.status(404).json({ ok: false, message: 'Property not found.' });
          return;
        }

        await db.resolveReverificationRequestsForProperty(updated.id, principal.name);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'APPROVE_REVERIFICATION_AND_PUBLISH',
          resourceType: 'property',
          resourceId: updated.id,
          metadata: {
            propertyCode: updated.propertyCode,
            availabilityStatus: resolvedAvailability,
          },
        });

        const sheetWrite = await masterSheet.writeVerificationUpdate({
          propertyCode: updated.propertyCode,
          verificationStatus: VerificationStatus.VERIFIED,
          availabilityStatus: resolvedAvailability,
          verifiedBy: principal.email,
          verifiedDate: today,
        });

        res.json({
          ok: true,
          item: projectPublicProperty(updated),
          masterSheetWriteBack: sheetWrite,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // =========================================================================
  // 5. LIVE PROJECTS & CENTRALIZED PROJECT MEDIA
  // Displays all active commercial & residential projects from the authorized
  // TLC Master Sheet without mandatory project verification (individual
  // property verification & confidential data protections remain enforced).
  // =========================================================================
  app.patch('/api/admin/projects/:id', requirePermission(
    p => p.role === UserRole.SUPER_ADMIN && p.status === 'Active'
  ), async (req, res) => {
    try {
      const fields = ['officialName', 'developerName', 'locality', 'reraNumber',
        'constructionStatus', 'areaRange', 'priceRange'] as const;
      const changes: Partial<DirectoryProject> = {};
      const body = req.body ?? {};
      for (const field of fields) {
        if (!Object.hasOwn(body, field)) continue;
        const value = body[field];
        if (typeof value !== 'string' || value.trim().length > 240 ||
          (['officialName', 'developerName', 'locality'].includes(field) && !value.trim()) ||
          (field === 'constructionStatus' && !['Ready to Move', 'Completed', 'Under Construction', 'New Launch'].includes(value))) {
          res.status(400).json({ ok: false, message: 'Check the project details and try again.' });
          return;
        }
        Object.assign(changes, { [field]: value.trim() });
      }
      const id = String(req.params.id);
      const sheet = id.startsWith('prj-') && masterSheet.isConfigured() && masterSheet.isAuthorizedSheet();
      const projects = sheet ? (await masterSheet.fetchActiveProjects(false)).projects : await db.listProjects();
      const project = projects.find(item => item.id === id && item.division === 'Commercial');
      if (!project) { res.status(404).json({ ok: false, message: 'Commercial project not found.' }); return; }
      const saved = await db.saveProjectEdit(project, changes);
      res.json({ ok: true, project: { ...project, ...saved } });
    } catch (err) { handleRouteError(res, err); }
  });

  app.get('/api/projects', async (req, res) => {
    try {
      const staffViewer = Boolean(req.principal && req.principal.status === 'Active' && isStaffRole(req.principal.role));
      const visibleProjects = (projects: DirectoryProject[]) => staffViewer ? projects : projects.map(project => ({ ...project, builderPocName: undefined, builderPocPhone: undefined }));
      res.setHeader('Cache-Control', 'private, no-store');
      const forceRefresh = req.query.refresh === 'true';
      let dbProjects: Awaited<ReturnType<typeof db.listProjects>> = [];
      let approvedMedia: Awaited<ReturnType<typeof db.listCentralMedia>> = [];
      let dbAvailable = false;
      let mediaAvailable = false;

      if (db.isConfigured()) {
        // A failed media query must not discard a successful project-directory read.
        const [projectResult, mediaResult] = await Promise.allSettled([
          db.listProjects(),
          db.listCentralMedia(),
        ]);
        if (projectResult.status === 'fulfilled') {
          dbProjects = projectResult.value;
          dbAvailable = true;
        } else if (!(projectResult.reason instanceof DatabaseUnavailableError)) {
          throw projectResult.reason;
        }
        if (mediaResult.status === 'fulfilled') {
          approvedMedia = mediaResult.value.filter(
            (m) => m.approvedForPublic && m.approvalStatus === 'Approved'
          );
          mediaAvailable = true;
        }
      }

      // Always prefer authoritative Master Sheet dataset (with 5-min memory TTL cache) so DB never gets stuck on stale partial counts (e.g. 356 / 942 vs 943)
      if (masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
        try {
          const live = await masterSheet.fetchActiveProjects(forceRefresh);

          const customProjects = dbProjects.filter((p) => !p.id.startsWith('prj-'));
          const directory = (
            customProjects.length > 0
              ? [...live.projects, ...customProjects].sort((a, b) =>
                  a.officialName.localeCompare(b.officialName)
                )
              : live.projects).filter((p) => p.division === 'Commercial');
          const combinedProjects = dbAvailable ? await db.applyProjectEdits(directory) : directory;

          const dbMasterSheetCount = dbProjects.filter((p) => p.id.startsWith('prj-')).length;
          if (dbAvailable && (forceRefresh || dbMasterSheetCount !== live.projects.length)) {
            await db.reconcileMasterSheetProjects(live.projects).catch(() => {
              // Do not block API response if reconciliation fails transiently
            });
          }

          const commercialCount = combinedProjects.filter((p) => p.division === 'Commercial').length;
          const residentialCount = combinedProjects.filter((p) => p.division === 'Residential').length;

          res.json({
            ok: true,
            source: 'tlc-master-sheet-live',
            mediaAvailable,
            sheetIdSuffix: live.sheetId.slice(-5),
            count: combinedProjects.length,
            commercialCount,
            residentialCount,
            stats: {
              ...live.stats,
              totalActiveProjects: combinedProjects.length,
              commercialProjects: commercialCount,
              residentialProjects: residentialCount,
            },
            tabsScanned: live.tabsScanned,
            fetchedAt: live.fetchedAt,
            projects: visibleProjects(combinedProjects),
            centralMediaLibrary: staffViewer ? approvedMedia : approvedMedia.map(({ uploadedBy, uploadedByRole, approvedBy, sourceAttribution, fileName, checksum, ...media }) => media),
          });
          return;
        } catch (liveErr) {
          if (dbProjects.length === 0) {
            throw liveErr;
          }
          // Fall back to DB projects if Google Sheets API has a transient failure
        }
      }

      dbProjects = dbProjects.filter((p) => p.division === 'Commercial');
      if (dbProjects.length > 0) {
        const commercialCount = dbProjects.filter((p) => p.division === 'Commercial').length;
        const residentialCount = dbProjects.filter((p) => p.division === 'Residential').length;
        res.json({
          ok: true,
          source: 'supabase-postgres',
          mediaAvailable,
          directoryFreshness: 'stored',
          count: dbProjects.length,
          commercialCount,
          residentialCount,
          projects: visibleProjects(await db.applyProjectEdits(dbProjects)),
          centralMediaLibrary: staffViewer ? approvedMedia : approvedMedia.map(({ uploadedBy, uploadedByRole, approvedBy, sourceAttribution, fileName, checksum, ...media }) => media),
        });
        return;
      }

      if (!masterSheet.isAuthorizedSheet()) {
        res.status(503).json({
          ok: false,
          code: 'UNAUTHORIZED_MASTER_SHEET',
          message: 'The authorized project directory is temporarily unavailable.',
          projects: [],
          centralMediaLibrary: staffViewer ? approvedMedia : approvedMedia.map(({ uploadedBy, uploadedByRole, approvedBy, sourceAttribution, fileName, checksum, ...media }) => media),
        });
        return;
      }

      res.status(503).json({
        ok: false,
        code: 'MASTER_SHEET_NOT_CONFIGURED',
        message:
          'The project directory is temporarily unavailable. Please retry shortly.',
        projects: [],
        centralMediaLibrary: staffViewer ? approvedMedia : approvedMedia.map(({ uploadedBy, uploadedByRole, approvedBy, sourceAttribution, fileName, checksum, ...media }) => media),
      });
    } catch (err) {
      // Keep operator-only configuration details out of anonymous responses.
      if (!(req.principal && req.principal.status === 'Active' && isStaffRole(req.principal.role))) {
        const message = err instanceof Error ? err.message : '';
        if (err instanceof DatabaseUnavailableError || /Google OAuth token exchange failed/i.test(message)) {
          res.status(503).json({ ok: false, code: 'PROJECT_DIRECTORY_UNAVAILABLE', message: 'The project directory is temporarily unavailable. Please retry shortly.' });
          return;
        }
      }
      handleRouteError(res, err);
    }
  });

  // =========================================================================
  // 5B. CENTRALIZED PROJECT MEDIA LIBRARY (PERSISTENT DB + STAFF PERMISSIONS)
  // =========================================================================
  app.get(
    '/api/admin/central-media',
    requirePermission(
      (p) => isStaffRole(p.role),
      'Centralized Media Library governance is restricted to authorized TLC staff.'
    ),
    async (_req, res) => {
      try {
        const items = await db.listCentralMedia();
        res.json({ ok: true, count: items.length, items });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/central-media',
    requirePermission(
      (p) => canSubmitProperty(p.role, p.status),
      'Authentication required to upload project or tower photographs.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const body = (req.body ?? {}) as Partial<PropertyMediaItem>;
        const rawUrl = String(body.url || '').trim();
        const isValidRasterDataUrl = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(
          rawUrl
        );
        const isValidPublicHttpUrl = isSafePublicImageUrl(rawUrl);
        if (!rawUrl || (!isValidRasterDataUrl && !isValidPublicHttpUrl)) {
          res.status(400).json({
            ok: false,
            message:
              'A valid raster image data URL (PNG/JPEG/WebP/GIF) or public HTTP(S) image URL is required.',
          });
          return;
        }
        if (!body.projectName?.trim() && !body.projectId?.trim()) {
          res.status(400).json({
            ok: false,
            message: 'Project Name or Project ID is required.',
          });
          return;
        }

        const isApprover = isApprovalRole(principal.role);
        const category = (body.category || 'Building Elevation') as MediaCategory;
        const scope = (body.scope || suggestScopeForCategory(category)) as MediaScope;
        if (scope === 'UNIT' && !isApprover) {
          res.status(400).json({
            ok: false,
            message: 'Unit-level interior photos must remain attached strictly to their individual unit listing.',
          });
          return;
        }

        const today = new Date().toISOString().slice(0, 10);
        const approveNow = isApprover && Boolean(body.approvedForPublic || body.approvalStatus === 'Approved');

        const record: PropertyMediaItem = {
          id: body.id?.trim() || `cm-${crypto.randomUUID().slice(0, 12)}`,
          url: rawUrl,
          category,
          caption: body.caption?.trim() || undefined,
          displayOrder: typeof body.displayOrder === 'number' ? body.displayOrder : 999,
          scope,
          projectId: body.projectId?.trim() || undefined,
          projectName: body.projectName?.trim() || undefined,
          towerName: body.towerName?.trim() || undefined,
          propertyId: body.propertyId?.trim() || undefined,
          propertyCode: body.propertyCode?.trim() || undefined,
          isCover: Boolean(body.isCover),
          isProjectCover: isApprover ? Boolean(body.isProjectCover) : false,
          approvedForPublic: approveNow,
          approvalStatus: approveNow ? 'Approved' : 'Pending Review',
          watermarked: body.watermarked ?? true,
          fileName: body.fileName?.trim() || undefined,
          sizeBytes: typeof body.sizeBytes === 'number' ? body.sizeBytes : undefined,
          checksum: body.checksum?.trim() || undefined,
          uploadedBy: principal.name,
          uploadedByRole: principal.role,
          sourceAttribution: body.sourceAttribution?.trim() || principal.name,
          usageRights: body.usageRights || (isApprover ? 'TLC Field Team Verified' : 'Owner Authorized'),
          addedAt: body.addedAt || today,
          approvedAt: approveNow ? today : undefined,
          approvedBy: approveNow ? principal.name : undefined,
        };

        const saved = await db.upsertCentralMedia(record);
        if (saved.isProjectCover && isApprover) {
          await db.setProjectCoverMedia(saved.id, saved.projectId || '', saved.projectName || '');
        }
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'UPSERT_CENTRAL_MEDIA',
          resourceType: 'central_media',
          resourceId: saved.id,
          metadata: {
            projectId: saved.projectId || null,
            projectName: saved.projectName || null,
            category: saved.category,
            scope: saved.scope,
            approvalStatus: saved.approvalStatus,
          },
        });
        res.status(201).json({ ok: true, item: saved });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.patch(
    '/api/admin/central-media/:id',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only authorized TLC Admins and Managers can moderate or update Centralized Project Media.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const all = await db.listCentralMedia();
        const existing = all.find((m) => m.id === id);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'Central media item not found.' });
          return;
        }

        const patch = (req.body ?? {}) as Partial<PropertyMediaItem>;
        const today = new Date().toISOString().slice(0, 10);
        const nextCategory = (patch.category ?? existing.category) as MediaCategory;
        const nextScope = (patch.scope ?? existing.scope ?? suggestScopeForCategory(nextCategory)) as MediaScope;
        const nextApproval = patch.approvalStatus ?? existing.approvalStatus ?? 'Pending Review';
        const nextApprovedForPublic =
          patch.approvedForPublic !== undefined
            ? Boolean(patch.approvedForPublic) && nextApproval === 'Approved'
            : nextApproval === 'Approved';

        const updated: PropertyMediaItem = {
          ...existing,
          category: nextCategory,
          scope: nextScope,
          caption: patch.caption !== undefined ? patch.caption.trim() || undefined : existing.caption,
          projectId: patch.projectId !== undefined ? patch.projectId.trim() || undefined : existing.projectId,
          projectName: patch.projectName !== undefined ? patch.projectName.trim() || undefined : existing.projectName,
          towerName: patch.towerName !== undefined ? patch.towerName.trim() || undefined : existing.towerName,
          usageRights: patch.usageRights ?? existing.usageRights,
          displayOrder: typeof patch.displayOrder === 'number' ? patch.displayOrder : existing.displayOrder,
          isProjectCover:
            patch.isProjectCover !== undefined ? Boolean(patch.isProjectCover) : existing.isProjectCover,
          approvalStatus: nextApproval,
          approvedForPublic: nextApprovedForPublic,
          approvedAt: nextApprovedForPublic ? existing.approvedAt || today : existing.approvedAt,
          approvedBy: nextApprovedForPublic ? existing.approvedBy || principal.name : existing.approvedBy,
        };

        const saved = await db.upsertCentralMedia(updated);
        if (patch.isProjectCover === true) {
          await db.setProjectCoverMedia(saved.id, saved.projectId || '', saved.projectName || '');
        }
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'UPDATE_CENTRAL_MEDIA',
          resourceType: 'central_media',
          resourceId: saved.id,
          metadata: {
            approvalStatus: saved.approvalStatus,
            approvedForPublic: saved.approvedForPublic,
            category: saved.category,
            scope: saved.scope,
            isProjectCover: Boolean(saved.isProjectCover),
          },
        });
        res.json({ ok: true, item: saved });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/central-media/reorder',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only authorized TLC Admins and Managers can reorder Centralized Project Media.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const { orderedIds } = (req.body ?? {}) as { orderedIds?: string[] };
        if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
          res.status(400).json({ ok: false, message: 'orderedIds array is required.' });
          return;
        }
        const updatedCount = await db.reorderCentralMedia(
          orderedIds.map((x) => String(x || '').trim()).filter(Boolean)
        );
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'REORDER_CENTRAL_MEDIA',
          resourceType: 'central_media',
          resourceId: orderedIds[0] || 'batch',
          metadata: { count: updatedCount },
        });
        res.json({ ok: true, updatedCount });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.delete(
    '/api/admin/central-media/:id',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only authorized TLC Admins and Managers can delete Centralized Project Media.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const deleted = await db.deleteCentralMedia(id);
        if (!deleted) {
          res.status(404).json({ ok: false, message: 'Central media item not found.' });
          return;
        }
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'DELETE_CENTRAL_MEDIA',
          resourceType: 'central_media',
          resourceId: id,
          metadata: {},
        });
        res.json({ ok: true, deletedId: id });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // =========================================================================
  // 5C. SHAREABLE PUBLIC PROPERTY & PROJECT PAGES + OG IMAGE / HTML PREVIEWS
  // =========================================================================
  app.get('/api/public/properties/:codeOrId', async (req, res) => {
    try {
      const publicDb = await createGiaPublicReadRepository(db, deps.giaSourceEvidence, deps.giaSnapshotOptions);
      const codeOrId = decodeURIComponent(String(req.params.codeOrId || '')).trim();
      const prop = await publicDb.getPropertyByIdOrCode(codeOrId);
      if (!prop) {
        res.status(404).json({ ok: false, message: 'Property listing not found.' });
        return;
      }

      res.setHeader('Cache-Control', 'private, no-store');
      const staffViewer = Boolean(req.principal && req.principal.status === 'Active' && isStaffRole(req.principal.role));
      if (prop.portfolio !== 'Commercial' || (!staffViewer && !isVerifiedPublicAvailable(prop))) {
        res.status(404).json({
          ok: false,
          code: 'PROPERTY_NOT_PUBLICLY_AVAILABLE',
          message: 'This property is not currently available for public viewing.',
        });
        return;
      }

      const [projectsDb, mediaAll] = await Promise.all([
        publicDb.listProjects().catch(() => [] as DirectoryProject[]),
        publicDb.listCentralMedia().catch(() => [] as PropertyMediaItem[]),
      ]);
      const matchedProject = matchProjectForProperty(prop, projectsDb.filter(p => p.division === 'Commercial'));
      const approvedCentral = mediaAll.filter(
        (m) => m.approvedForPublic && m.approvalStatus === 'Approved'
      );

      res.json({
        ok: true,
        property: projectPublicProperty(prop),
        project: matchedProject ? { ...matchedProject, builderPocName: undefined, builderPocPhone: undefined } : matchedProject,
        centralMediaLibrary: approvedCentral.map(({ uploadedBy, uploadedByRole, approvedBy, sourceAttribution, fileName, checksum, ...media }) => media),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/public/projects/:idOrSlug', async (req, res) => {
    try {
      const publicDb = await createGiaPublicReadRepository(db, deps.giaSourceEvidence, deps.giaSnapshotOptions);
      const idOrSlug = decodeURIComponent(String(req.params.idOrSlug || '')).trim();
      let projects = db.isConfigured() ? await db.listProjects().catch(() => []) : [];
      if (projects.length === 0 && masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
        const live = await masterSheet.fetchActiveProjects(false).catch(() => null);
        if (live) projects = live.projects;
      }
      const edited = await db.applyProjectEdits(projects).catch(() => projects);
      const original = findProjectBySlugOrId(projects, idOrSlug);
      const project = original ? edited.find(item => item.id === original.id) : findProjectBySlugOrId(edited, idOrSlug);
      if (!project) {
        res.status(404).json({ ok: false, message: 'Project not found.' });
        return;
      }

      const [allProps, mediaAll] = db.isConfigured()
        ? await Promise.all([
            publicDb.listProperties().catch(() => [] as PropertyItem[]),
            publicDb.listCentralMedia().catch(() => [] as PropertyMediaItem[]),
          ])
        : [[] as PropertyItem[], [] as PropertyMediaItem[]];

      const matchingProject = projects.find(item => item.id === project.id) ?? project;
      const publicUnits = project.id === GIA_PROJECT_ID ? selectGiaMandateInventory(allProps) : allProps
        .filter((p) => {
          if (!isVerifiedPublicAvailable(p)) return false;
          const m = matchProjectForProperty(p, [matchingProject]);
          return m !== null;
        })
        .map(projectPublicProperty);

      const approvedCentral = mediaAll.filter((m) => {
        if (!m.approvedForPublic || m.approvalStatus !== 'Approved') return false;
        if (project.id === GIA_PROJECT_ID) return m.scope === 'PROJECT' && m.projectId === GIA_PROJECT_ID;
        if ((m.scope || 'PROJECT') === 'UNIT') return false;
        if (m.projectId && m.projectId === project.id) return true;
        return matchProjectForProperty({ projectId: m.projectId, projectName: m.projectName || '' }, [matchingProject]) !== null;
      });

      res.json({
        ok: true,
        project: { ...project, builderPocName: undefined, builderPocPhone: undefined },
        centralMedia: approvedCentral.map(({ uploadedBy, uploadedByRole, approvedBy, sourceAttribution, fileName, checksum, ...media }) => media),
        properties: publicUnits,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/og/image/property/:codeOrId', async (req, res) => {
    try {
      const publicDb = await createGiaPublicReadRepository(db, deps.giaSourceEvidence, deps.giaSnapshotOptions);
      const codeOrId = String(req.params.codeOrId || '').trim();
      const img = await resolveBinaryCoverImage('property', codeOrId, publicDb, masterSheet);
      res.setHeader('Content-Type', img.contentType);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(img.buffer);
    } catch {
      res.status(404).end();
    }
  });

  app.get('/api/og/image/project/:idOrSlug', async (req, res) => {
    try {
      const publicDb = await createGiaPublicReadRepository(db, deps.giaSourceEvidence, deps.giaSnapshotOptions);
      const idOrSlug = String(req.params.idOrSlug || '').trim();
      const img = await resolveBinaryCoverImage('project', idOrSlug, publicDb, masterSheet);
      res.setHeader('Content-Type', img.contentType);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(img.buffer);
    } catch {
      res.status(404).end();
    }
  });

  app.get('/api/sitemap.xml', async (_req, res) => {
    try {
      const publicDb = await createGiaPublicReadRepository(db, deps.giaSourceEvidence, deps.giaSnapshotOptions);
      const xml = await sitemap(publicDb);
      res.type('application/xml').set('Cache-Control', 'public, max-age=300').send(xml);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get(['/api/og/page', '/api/og/page/:kind', '/api/og/page/:kind/:slug'], async (req, res) => {
    try {
      const publicDb = await createGiaPublicReadRepository(db, deps.giaSourceEvidence, deps.giaSnapshotOptions);
      const rawPath = typeof req.params.kind === 'string' && typeof req.params.slug === 'string' ? `/${req.params.kind}/${encodeURIComponent(req.params.slug)}` : String(req.query.path || req.originalUrl || '/');
      const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
      const kind = req.params.kind;
      let ogMeta = await buildOgMetadataForRoutePath(cleanPath, req, config, publicDb, masterSheet);
      let links = '';
      if (!req.params.slug && (kind === 'properties' || kind === 'projects')) {
        const properties = kind === 'properties';
        ogMeta = {
          title: (properties ? 'Commercial Properties for Rent and Sale in Pune' : 'Commercial Projects in Pune') + ' | The Leasing Company',
          description: properties ? 'Compare offices, retail spaces and pre-leased properties in Pune by location, area and price.' : 'Explore commercial buildings and business parks across Pune by project and locality.',
          canonicalUrl: site + '/' + kind,
          imageUrl: site + '/assets/aistudio/6959.png_f92cc478.png',
          type: 'website'
        };
        const rows = await directoryLinks(publicDb, kind).catch(() => []);
        links = rows.map(row => '<li><a href="' + escapeHtmlAttr(row.path) + '">' + escapeHtmlAttr(row.label) + '</a></li>').join('');
      }

      const candidateHtmlPaths = [
        path.resolve(process.cwd(), 'dist/index.html'),
        path.resolve(process.cwd(), 'index.html'),
      ];
      let html = '';
      for (const candidate of candidateHtmlPaths) {
        if (fs.existsSync(candidate)) {
          html = fs.readFileSync(candidate, 'utf8');
          break;
        }
      }
      if (!html) {
        const origin = resolveRequestOrigin(req, config);
        const indexResp = await fetch(`${origin}/index.html`).catch(() => null);
        if (indexResp && indexResp.ok) {
          html = await indexResp.text();
        }
      }
      if (!html) {
        html = `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>The Leasing Company (TLC)</title><meta name="description" content="Pune Commercial Real Estate" /></head><body><div id="root"></div></body></html>`;
      }

      if (ogMeta) {
        const content = '<div id="root"><main><h1>' + escapeHtmlAttr(ogMeta.title) +
          '</h1><p>' + escapeHtmlAttr(ogMeta.description) +
          '</p><a href="/properties">Properties</a> · <a href="/projects">Projects</a><ul>' + links + '</ul></main></div>';
        html = html.replace(/<div id="root">[\s\S]*?<\/div>/, () => content);
      }
      const finalHtml = ogMeta ? injectOgMetaIntoHtml(html, ogMeta) : html;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.send(finalHtml);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // =========================================================================
  // 5D. SERVER-SIGNED BROKER REFERRAL ATTRIBUTION
  // =========================================================================
  app.get('/api/referrals/my-token', requireAuth, async (req, res) => {
    try {
      const principal = req.principal!;
      const attribution = await issueReferralTokenForPrincipal(principal, config, db);
      if (!attribution) {
        res.status(403).json({
          ok: false,
          message: 'Personalized broker referral links require an active Broker or TLC staff account.',
        });
        return;
      }
      res.json({
        ok: true,
        refToken: attribution.refToken,
        attribution,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/referrals/resolve', async (req, res) => {
    try {
      const rawRef = String(req.query.ref || '').trim();
      if (!rawRef) {
        res.json({ ok: true, valid: false, attribution: null });
        return;
      }
      const attribution = await verifyAndResolveReferral(rawRef, config, db);
      if (!attribution) {
        res.json({ ok: true, valid: false, attribution: null });
        return;
      }
      res.json({ ok: true, valid: true, attribution });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // =========================================================================
  // 6. TLC CONNECT — BROKER DIRECTORY & REQUIREMENTS (SERVER-SIDE PRIVACY GATE)
  // =========================================================================
  app.get(
    '/api/brokers',
    requirePermission(
      (p) => canAccessBrokerNetworks(p.role, p.status),
      'Only TLC staff may access the full directory; brokers may access their own profile.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const profiles = await db.listBrokerProfiles();
        const projected = profiles
          .filter((p) => (principal.status === 'Active' && isApprovalRole(principal.role)) || p.claimedByAccountId === principal.id)
          .map((p) => projectBrokerProfile(p, principal));
        res.json({ ok: true, count: projected.length, items: projected });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/brokers',
    requirePermission(
      (p) => canAccessBrokerNetworks(p.role, p.status),
      'Only registered Brokers and TLC Admins can create broker profiles.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const body = (req.body ?? {}) as Partial<BrokerProfile>;
        if (!body.name?.trim()) {
          res.status(400).json({ ok: false, message: 'Broker full name is required.' });
          return;
        }
        const isAdmin = isApprovalRole(principal.role);
        const today = new Date().toISOString().slice(0, 10);
        const profile: BrokerProfile = {
          id: `BRK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          name: body.name.trim(),
          company: body.company?.trim() || '',
          phone: body.phone?.replace(/\D/g, '').slice(-10) || undefined,
          whatsappPhone: body.whatsappPhone?.replace(/\D/g, '').slice(-10) || undefined,
          email: body.email?.trim() || principal.email,
          reraNumber: body.reraNumber?.trim() || undefined,
          segments: Array.isArray(body.segments) && body.segments.length > 0 ? body.segments : ['Commercial'],
          directorySheet: body.directorySheet || 'Commercial Brokers',
          workingLocations: Array.isArray(body.workingLocations) ? body.workingLocations : [],
          specializations: Array.isArray(body.specializations) ? body.specializations : [],
          associatedProjects: Array.isArray(body.associatedProjects) ? body.associatedProjects : [],
          bio: body.bio?.trim() || undefined,
          claimedByAccountId: isAdmin ? body.claimedByAccountId : principal.id,
          verificationStatus: isAdmin ? 'Verified' : 'Pending Verification',
          accessStatus: 'Active',
          claimStatus: isAdmin ? 'Approved' : 'Pending Review',
          contactSharingEnabled: Boolean(body.contactSharingEnabled),
          dataSource: isAdmin ? 'Admin Added' : 'Broker Registration',
          createdAt: today,
          updatedAt: today,
        };
        const saved = await db.upsertBrokerProfile(profile);
        res.status(201).json({ ok: true, profile: projectBrokerProfile(saved, principal) });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/brokers/:id/claim',
    requirePermission(
      (p) => p.status === 'Active' && isApprovalRole(p.role),
      'Contact TLC to request a confidential profile claim.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const existing = await db.getBrokerProfile(id);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'Broker profile not found.' });
          return;
        }
        if (existing.claimedByAccountId && existing.claimedByAccountId !== principal.id) {
          res.status(409).json({
            ok: false,
            message: 'This broker profile has already been claimed by another registered user.',
          });
          return;
        }

        const body = (req.body ?? {}) as {
          company?: string;
          phone?: string;
          reraNumber?: string;
          email?: string;
          contactSharingEnabled?: boolean;
          note?: string;
        };
        const today = new Date().toISOString().slice(0, 10);
        const cleanPhone = body.phone?.replace(/\D/g, '').slice(-10);

        const updated: BrokerProfile = {
          ...existing,
          company: body.company?.trim() || existing.company,
          phone: cleanPhone || existing.phone,
          whatsappPhone: cleanPhone || existing.whatsappPhone,
          email: body.email?.trim() || existing.email || principal.email,
          reraNumber: body.reraNumber?.trim() || existing.reraNumber,
          contactSharingEnabled:
            body.contactSharingEnabled !== undefined
              ? Boolean(body.contactSharingEnabled)
              : existing.contactSharingEnabled,
          verificationStatus: 'Pending Verification',
          claimStatus: 'Pending Review',
          claimRequest: {
            accountId: principal.id,
            requesterName: principal.name,
            requesterPhone: cleanPhone || principal.phone || '',
            requesterEmail: body.email?.trim() || principal.email,
            company: body.company?.trim() || existing.company || principal.company,
            reraNumber: body.reraNumber?.trim() || existing.reraNumber || principal.reraNumber,
            note: body.note?.trim() || undefined,
            otpVerified: true,
            requestedAt: today,
          },
          updatedAt: today,
        };

        const saved = await db.upsertBrokerProfile(updated);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'BROKER_CLAIM_REQUESTED',
          resourceType: 'broker_profile',
          resourceId: saved.id,
          metadata: { name: saved.name },
        });
        res.json({ ok: true, profile: projectBrokerProfile(saved, principal) });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.patch(
    '/api/brokers/:id',
    requirePermission(
      (p) => canAccessBrokerNetworks(p.role, p.status),
      'Only the claiming Broker or TLC Admins can update broker profiles.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const existing = await db.getBrokerProfile(id);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'Broker profile not found.' });
          return;
        }
        const isAdmin = isApprovalRole(principal.role);
        if (!isAdmin && existing.claimedByAccountId !== principal.id) {
          res.status(403).json({
            ok: false,
            message: 'You can only edit a broker profile claimed by your account.',
          });
          return;
        }

        const patch = (req.body ?? {}) as Partial<BrokerProfile>;
        const today = new Date().toISOString().slice(0, 10);
        const cleanPhone = patch.phone !== undefined ? patch.phone.replace(/\D/g, '').slice(-10) : existing.phone;
        const cleanWa =
          patch.whatsappPhone !== undefined
            ? patch.whatsappPhone.replace(/\D/g, '').slice(-10)
            : existing.whatsappPhone;

        const updated: BrokerProfile = {
          ...existing,
          name: patch.name?.trim() || existing.name,
          company: patch.company !== undefined ? patch.company.trim() : existing.company,
          phone: cleanPhone || undefined,
          whatsappPhone: cleanWa || undefined,
          email: patch.email !== undefined ? patch.email.trim() || undefined : existing.email,
          reraNumber: patch.reraNumber !== undefined ? patch.reraNumber.trim() || undefined : existing.reraNumber,
          segments: Array.isArray(patch.segments) && patch.segments.length > 0 ? patch.segments : existing.segments,
          directorySheet: isAdmin ? patch.directorySheet || existing.directorySheet : existing.directorySheet,
          workingLocations: Array.isArray(patch.workingLocations) ? patch.workingLocations : existing.workingLocations,
          specializations: Array.isArray(patch.specializations) ? patch.specializations : existing.specializations,
          associatedProjects: Array.isArray(patch.associatedProjects)
            ? patch.associatedProjects
            : existing.associatedProjects,
          bio: patch.bio !== undefined ? patch.bio.trim() || undefined : existing.bio,
          contactSharingEnabled:
            patch.contactSharingEnabled !== undefined
              ? Boolean(patch.contactSharingEnabled)
              : existing.contactSharingEnabled,
          updatedAt: today,
        };

        const saved = await db.upsertBrokerProfile(updated);
        res.json({ ok: true, profile: projectBrokerProfile(saved, principal) });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.patch(
    '/api/admin/brokers/:id/claim',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only TLC Admins and Managers can approve or reject broker profile claims.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const { decision, reason } = (req.body ?? {}) as {
          decision?: 'Approved' | 'Rejected';
          reason?: string;
        };
        if (decision !== 'Approved' && decision !== 'Rejected') {
          res.status(400).json({ ok: false, message: 'decision must be Approved or Rejected.' });
          return;
        }
        const existing = await db.getBrokerProfile(id);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'Broker profile not found.' });
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        const updated: BrokerProfile =
          decision === 'Approved'
            ? {
                ...existing,
                company: existing.claimRequest?.company?.trim() || existing.company,
                reraNumber: existing.claimRequest?.reraNumber?.trim() || existing.reraNumber,
                phone:
                  existing.claimRequest?.requesterPhone?.replace(/\D/g, '').slice(-10) ||
                  existing.phone,
                whatsappPhone:
                  existing.claimRequest?.requesterPhone?.replace(/\D/g, '').slice(-10) ||
                  existing.whatsappPhone,
                email: existing.claimRequest?.requesterEmail?.trim() || existing.email,
                claimedByAccountId:
                  existing.claimRequest?.accountId || existing.claimedByAccountId,
                verificationStatus: 'Verified',
                accessStatus: 'Active',
                claimStatus: 'Approved',
                verifiedAt: today,
                verifiedBy: principal.name,
                updatedAt: today,
              }
            : {
                ...existing,
                verificationStatus: existing.claimedByAccountId ? existing.verificationStatus : 'Unclaimed',
                claimStatus: 'Rejected',
                claimRequest: undefined,
                bio: reason?.trim() ? existing.bio : existing.bio,
                updatedAt: today,
              };

        const saved = await db.upsertBrokerProfile(updated);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: decision === 'Approved' ? 'ADMIN_APPROVE_BROKER_CLAIM' : 'ADMIN_REJECT_BROKER_CLAIM',
          resourceType: 'broker_profile',
          resourceId: saved.id,
          metadata: { decision, name: saved.name },
        });
        res.json({ ok: true, profile: projectBrokerProfile(saved, principal) });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.patch(
    '/api/admin/brokers/:id/governance',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only TLC Admins and Managers can update broker verification and governance controls.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const existing = await db.getBrokerProfile(id);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'Broker profile not found.' });
          return;
        }
        const patch = (req.body ?? {}) as {
          verificationStatus?: BrokerProfile['verificationStatus'];
          accessStatus?: BrokerProfile['accessStatus'];
          contactSharingEnabled?: boolean;
        };
        const today = new Date().toISOString().slice(0, 10);
        const nextVerification = patch.verificationStatus ?? existing.verificationStatus;
        const updated: BrokerProfile = {
          ...existing,
          verificationStatus: nextVerification,
          accessStatus: patch.accessStatus ?? existing.accessStatus,
          contactSharingEnabled:
            patch.contactSharingEnabled !== undefined
              ? Boolean(patch.contactSharingEnabled)
              : existing.contactSharingEnabled,
          verifiedAt: nextVerification === 'Verified' ? existing.verifiedAt || today : existing.verifiedAt,
          verifiedBy: nextVerification === 'Verified' ? existing.verifiedBy || principal.name : existing.verifiedBy,
          updatedAt: today,
        };
        const saved = await db.upsertBrokerProfile(updated);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'ADMIN_UPDATE_BROKER_GOVERNANCE',
          resourceType: 'broker_profile',
          resourceId: saved.id,
          metadata: {
            verificationStatus: saved.verificationStatus,
            accessStatus: saved.accessStatus,
            contactSharingEnabled: saved.contactSharingEnabled,
          },
        });
        res.json({ ok: true, profile: projectBrokerProfile(saved, principal) });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/brokers/merge',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only TLC Admins and Managers can merge duplicate broker profiles.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const { primaryId, duplicateId } = (req.body ?? {}) as {
          primaryId?: string;
          duplicateId?: string;
        };
        if (!primaryId?.trim() || !duplicateId?.trim() || primaryId === duplicateId) {
          res.status(400).json({ ok: false, message: 'Valid distinct primaryId and duplicateId are required.' });
          return;
        }
        const [primary, dup] = await Promise.all([
          db.getBrokerProfile(primaryId.trim()),
          db.getBrokerProfile(duplicateId.trim()),
        ]);
        if (!primary || !dup) {
          res.status(404).json({ ok: false, message: 'Broker profile not found for merge.' });
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        const merged: BrokerProfile = {
          ...primary,
          company: primary.company || dup.company,
          phone: primary.phone || dup.phone,
          whatsappPhone: primary.whatsappPhone || dup.whatsappPhone,
          email: primary.email || dup.email,
          reraNumber: primary.reraNumber || dup.reraNumber,
          bio: primary.bio || dup.bio,
          segments: Array.from(new Set([...primary.segments, ...dup.segments])),
          workingLocations: Array.from(new Set([...primary.workingLocations, ...dup.workingLocations])),
          specializations: Array.from(new Set([...primary.specializations, ...dup.specializations])),
          associatedProjects: Array.from(new Set([...primary.associatedProjects, ...dup.associatedProjects])),
          updatedAt: today,
        };
        const saved = await db.upsertBrokerProfile(merged);
        await db.deleteBrokerProfile(dup.id);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'ADMIN_MERGE_BROKER_PROFILES',
          resourceType: 'broker_profile',
          resourceId: saved.id,
          metadata: { removedDuplicateId: dup.id },
        });
        res.json({ ok: true, profile: projectBrokerProfile(saved, principal), removedId: dup.id });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.delete(
    '/api/admin/brokers/:id',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only TLC Admins and Managers can remove broker records.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const deleted = await db.deleteBrokerProfile(id);
        if (!deleted) {
          res.status(404).json({ ok: false, message: 'Broker profile not found.' });
          return;
        }
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'ADMIN_DELETE_BROKER_PROFILE',
          resourceType: 'broker_profile',
          resourceId: id,
          metadata: {},
        });
        res.json({ ok: true, deletedId: id });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.get(
    '/api/broker-requirements',
    requirePermission(
      (p) => canAccessBrokerNetworks(p.role, p.status),
      'Broker Requirements are restricted to registered Brokers and TLC Admins.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const items = (await db.listBrokerRequirements()).map((r) =>
          projectBrokerRequirement(r, principal)
        );
        res.json({ ok: true, count: items.length, items });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/broker-requirements',
    requirePermission(
      (p) => canAccessBrokerNetworks(p.role, p.status),
      'Only registered Brokers and TLC Admins can post broker requirements.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const body = (req.body ?? {}) as Partial<BrokerRequirement>;
        if (!body.title?.trim() || !Array.isArray(body.locations) || body.locations.length === 0) {
          res.status(400).json({ ok: false, message: 'Title and at least one location are required.' });
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        const code = `REQ-${Date.now().toString().slice(-4)}`;
        const record: BrokerRequirement = {
          id: `req-${crypto.randomUUID().slice(0, 8)}`,
          requirementCode: code,
          title: body.title.trim(),
          segment: body.segment || 'Commercial',
          transactionType: body.transactionType || 'Lease',
          propertyType: body.propertyType?.trim() || 'Office',
          locations: body.locations,
          preferredProjects: Array.isArray(body.preferredProjects) ? body.preferredProjects : [],
          minAreaSqFt: Number(body.minAreaSqFt) || 0,
          maxAreaSqFt: Number(body.maxAreaSqFt) || 0,
          budgetMin: body.budgetMin ?? null,
          budgetMax: body.budgetMax ?? null,
          furnishingPreference: body.furnishingPreference,
          possessionTimeline: body.possessionTimeline,
          publicBrief: body.publicBrief?.trim() || '',
          postedByAccountId: principal.id,
          postedByName: principal.name,
          postedByCompany: principal.company,
          contactSharingAllowed: Boolean(body.contactSharingAllowed),
          contactPhone: body.contactSharingAllowed
            ? (body.contactPhone || principal.phone || '').replace(/\D/g, '').slice(-10) || undefined
            : undefined,
          status: 'Active',
          dataSource: 'Broker Posted',
          createdAt: today,
          updatedAt: today,
        };
        const saved = await db.upsertBrokerRequirement(record);
        res.status(201).json({ ok: true, requirement: projectBrokerRequirement(saved, principal) });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.patch(
    '/api/broker-requirements/:id',
    requirePermission(
      (p) => canAccessBrokerNetworks(p.role, p.status),
      'Only the posting Broker or TLC Admins can update requirement status.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const { status } = (req.body ?? {}) as { status?: BrokerRequirement['status'] };
        if (!status || !['Active', 'Fulfilled', 'Closed'].includes(status)) {
          res.status(400).json({ ok: false, message: 'Valid requirement status (Active, Fulfilled, Closed) is required.' });
          return;
        }
        const all = await db.listBrokerRequirements();
        const existing = all.find((r) => r.id === id);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'Broker requirement not found.' });
          return;
        }
        if (!isApprovalRole(principal.role) && existing.postedByAccountId !== principal.id) {
          res.status(403).json({
            ok: false,
            message: 'You can only update requirements that you posted.',
          });
          return;
        }
        const updated: BrokerRequirement = {
          ...existing,
          status,
          updatedAt: new Date().toISOString().slice(0, 10),
        };
        const saved = await db.upsertBrokerRequirement(updated);
        res.json({ ok: true, requirement: projectBrokerRequirement(saved, principal) });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // =========================================================================
  // 7. OWNERSHIP-SCOPED ENQUIRIES
  // =========================================================================
  app.get('/api/enquiries', requireAuth, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'private, no-store');
      const principal = req.principal!;
      const all = await db.listEnquiries();
      res.json({
        ok: true,
        items: filterEnquiriesForPrincipal(all, principal),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/enquiries', requireAuth, async (req, res) => {
    try {
      const publicDb = await createGiaPublicReadRepository(db, deps.giaSourceEvidence, deps.giaSnapshotOptions);
      const principal = req.principal!;
      const body = (req.body ?? {}) as Partial<PropertyEnquiry>;
      if (body.contactConsent !== true) {
        res.status(400).json({ ok: false, code: 'CONTACT_CONSENT_REQUIRED', message: 'Explicit consent for TLC to respond to this request is required.' });
        return;
      }
      if ((!body.propertyId?.trim() && !body.projectId?.trim()) || !body.message?.trim()) {
        res.status(400).json({ ok: false, message: 'A property or project ID and message are required.' });
        return;
      }
      const resolvedProperty = body.propertyId?.trim()
        ? await publicDb.getPropertyByIdOrCode(body.propertyId.trim())
        : null;
      if (body.propertyId?.trim() && (!resolvedProperty || !isVerifiedPublicAvailable(resolvedProperty))) {
        res.status(404).json({ ok: false, message: 'Property unavailable for enquiries.' });
        return;
      }
      const resolvedProject = !resolvedProperty && body.projectId?.trim()
        ? findProjectBySlugOrId(await db.listProjects(), body.projectId.trim())
        : null;
      if (!resolvedProperty && (!resolvedProject || resolvedProject.division !== 'Commercial' || resolvedProject.verificationStatus === 'Needs Review')) {
        res.status(404).json({ ok: false, message: 'Project unavailable for enquiries.' });
        return;
      }
      const shortlist = (req.body as { giaShortlistIds?: unknown })?.giaShortlistIds;
      let shortlistNote = '';
      if (shortlist !== undefined) {
        const selected = !resolvedProperty && resolvedProject?.id === GIA_PROJECT_ID
          ? validateGiaShortlist(shortlist, await publicDb.listProperties()) : null;
        if (!selected) {
          res.status(400).json({ ok: false, message: 'Select currently available GIA properties only.' });
          return;
        }
        shortlistNote = '\nGIA shortlist: ' + selected.map(item => item.propertyCode).join(', ');
      }
      const today = new Date().toISOString().slice(0, 10);
      const enquiry: PropertyEnquiry = {
        contactConsent: true,
        contactConsentAt: new Date().toISOString(),
        contactConsentVersion: TLC_ENQUIRY_CONTACT_CONSENT_VERSION,
        id: `ENQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        kind: body.kind || 'Property Enquiry',
        propertyId: resolvedProperty?.id,
        propertyCode: resolvedProperty?.propertyCode,
        projectId: resolvedProperty?.projectId || resolvedProject?.id,
        projectName: resolvedProperty?.projectName || resolvedProject?.officialName || '',
        location: resolvedProperty?.location || resolvedProject?.locality || '',
        requesterId: principal.id,
        requesterName: principal.name,
        requesterRole: principal.role,
        requesterCompany: principal.company,
        ownerAccountId: resolvedProperty?.submittedById,
        preferredDate: body.preferredDate,
        preferredTime: body.preferredTime,
        message: body.message.trim() + shortlistNote,
        status: 'New',
        createdAt: today,
        updatedAt: today,
      };
      const saved = await db.createEnquiry(enquiry);
      res.status(201).json({ ok: true, enquiry: saved });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch(
    '/api/enquiries/:id',
    requirePermission(
      (p) => isStaffRole(p.role) || p.role === UserRole.OWNER || p.role === UserRole.DEVELOPER,
      'Only TLC Admins or listing Owners can update enquiry statuses.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const { status } = (req.body ?? {}) as { status?: EnquiryStatus };
        if (!status) {
          res.status(400).json({ ok: false, message: 'status is required.' });
          return;
        }
        if (!isStaffRole(principal.role)) {
          const all = await db.listEnquiries();
          const target = all.find((e) => e.id === id);
          if (!target || target.ownerAccountId !== principal.id) {
            res.status(403).json({
              ok: false,
              message: 'You can only update enquiries associated with your own listings.',
            });
            return;
          }
        }
        const updated = await db.updateEnquiryStatus(id, status);
        if (!updated) {
          res.status(404).json({ ok: false, message: 'Enquiry not found.' });
          return;
        }
      res.json({ ok: true, enquiry: updated });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Unauthenticated Public Site Visit / Enquiry Endpoint (with IP rate limiting + server-verified referral)
  const publicEnquiryRateBuckets = new Map<string, number[]>();
  app.post('/api/enquiries/public', async (req, res) => {
    try {
      const publicDb = await createGiaPublicReadRepository(db, deps.giaSourceEvidence, deps.giaSnapshotOptions);
      const clientIp =
        String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
        req.ip ||
        'unknown';
      const nowMs = Date.now();
      const windowMs = 10 * 60 * 1000;
      const recentHits = (publicEnquiryRateBuckets.get(clientIp) || []).filter(
        (ts) => nowMs - ts < windowMs
      );
      if (recentHits.length >= 12) {
        res.status(429).json({
          ok: false,
          message: 'Too many enquiries submitted recently. Please wait a few minutes and try again.',
        });
        return;
      }
      recentHits.push(nowMs);
      publicEnquiryRateBuckets.set(clientIp, recentHits);

      const body = (req.body ?? {}) as {
        contactConsent?: boolean;
        kind?: PropertyEnquiry['kind'];
        propertyId?: string;
        propertyCode?: string;
        projectId?: string;
        projectName?: string;
        location?: string;
        requesterName?: string;
        requesterPhone?: string;
        requesterEmail?: string;
        preferredDate?: string;
        preferredTime?: string;
        message?: string;
        refToken?: string;
      };

      if (body.contactConsent !== true) {
        res.status(400).json({ ok: false, code: 'CONTACT_CONSENT_REQUIRED', message: 'Explicit consent for TLC to respond to this request is required.' });
        return;
      }
      const requesterName = String(body.requesterName || '').trim();
      const rawPhoneDigits = String(body.requesterPhone || '').replace(/\D/g, '');
      const requesterPhoneDigits = rawPhoneDigits.length === 12 && rawPhoneDigits.startsWith('91') ? rawPhoneDigits.slice(2) : rawPhoneDigits;
      if (requesterName.length < 2) {
        res.status(400).json({ ok: false, message: 'Please enter your full name.' });
        return;
      }
      if (requesterPhoneDigits.length !== 10) {
        res.status(400).json({ ok: false, message: 'Please provide a valid 10-digit mobile number.' });
        return;
      }

      let resolvedProperty: PropertyItem | null = null;
      const lookupCodeOrId = (body.propertyId || body.propertyCode || '').trim();
      if (lookupCodeOrId) {
        resolvedProperty = await publicDb.getPropertyByIdOrCode(lookupCodeOrId);
        if (!resolvedProperty || !isVerifiedPublicAvailable(resolvedProperty)) {
          res.status(404).json({
            ok: false,
            message: 'The selected property is not currently available for public enquiries.',
          });
          return;
        }
      }

      let resolvedProject: DirectoryProject | null = null;
      if (!resolvedProperty && body.projectId?.trim()) {
        const projects = await db.listProjects().catch(() => []);
        resolvedProject = findProjectBySlugOrId(projects, body.projectId.trim());
        if (!resolvedProject || resolvedProject.division !== 'Commercial' || resolvedProject.verificationStatus === 'Needs Review') {
          res.status(404).json({ ok: false, message: 'Project unavailable for enquiries.' });
          return;
        }
      }

      const shortlist = (req.body as { giaShortlistIds?: unknown })?.giaShortlistIds;
      let shortlistNote = '';
      if (shortlist !== undefined) {
        const selected = !resolvedProperty && resolvedProject?.id === GIA_PROJECT_ID
          ? validateGiaShortlist(shortlist, await publicDb.listProperties()) : null;
        if (!selected) {
          res.status(400).json({ ok: false, message: 'Select currently available GIA properties only.' });
          return;
        }
        shortlistNote = '\nGIA shortlist: ' + selected.map(item => item.propertyCode).join(', ');
      }

      const verifiedReferral = body.refToken?.trim()
        ? await verifyAndResolveReferral(body.refToken.trim(), config, db)
        : null;

      const today = new Date().toISOString().slice(0, 10);
      const enquiryId = `ENQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const projectName =
        resolvedProperty?.projectName ||
        resolvedProject?.officialName ||
        body.projectName?.trim() ||
        'TLC Pune Portfolio';
      const location =
        resolvedProperty?.location ||
        resolvedProject?.locality ||
        body.location?.trim() ||
        'Pune';

      const kind: PropertyEnquiry['kind'] =
        body.kind === 'Site Visit' ? 'Site Visit' : 'Property Enquiry';

      const defaultMsg =
        kind === 'Site Visit'
          ? `Public site visit request for ${resolvedProperty ? `${resolvedProperty.propertyCode} · ` : ''}${projectName}.`
          : `Public enquiry for ${resolvedProperty ? `${resolvedProperty.propertyCode} · ` : ''}${projectName}.`;

      const record: PropertyEnquiry = {
        contactConsent: true,
        contactConsentAt: new Date().toISOString(),
        contactConsentVersion: TLC_ENQUIRY_CONTACT_CONSENT_VERSION,
        id: enquiryId,
        kind,
        propertyId: resolvedProperty?.id,
        propertyCode: resolvedProperty?.propertyCode,
        projectId: resolvedProperty?.projectId || resolvedProject?.id || body.projectId?.trim() || undefined,
        projectName,
        location,
        requesterId: verifiedReferral ? `REF:${verifiedReferral.brokerId}` : 'PUBLIC-WEB',
        requesterName,
        requesterPhone: requesterPhoneDigits,
        requesterEmail: body.requesterEmail?.trim() || undefined,
        requesterRole: UserRole.GUEST,
        requesterCompany: undefined,
        ownerAccountId: resolvedProperty?.submittedById,
        referringBrokerId: verifiedReferral?.brokerId,
        referringBrokerName: verifiedReferral?.name,
        referringBrokerCompany: verifiedReferral?.company,
        referringBrokerRera: verifiedReferral?.reraNumber,
        submissionChannel: 'Public Share Link',
        preferredDate: body.preferredDate?.trim() || undefined,
        preferredTime: body.preferredTime?.trim() || undefined,
        message: (body.message?.trim() || defaultMsg) + shortlistNote,
        status: 'New',
        createdAt: today,
        updatedAt: today,
      };

      const saved = await db.createEnquiry(record);
      await db.recordAuditLog({
        actorId: verifiedReferral?.brokerId || 'PUBLIC-WEB',
        actorEmail: body.requesterEmail?.trim() || 'public-visitor',
        actorRole: 'Public Visitor',
        action: 'PUBLIC_ENQUIRY_SUBMITTED',
        resourceType: 'enquiry',
        resourceId: saved.id,
        metadata: {
          propertyCode: saved.propertyCode || null,
          propertyId: saved.propertyId || null,
          projectId: saved.projectId || null,
          projectName: saved.projectName,
          submissionChannel: saved.submissionChannel || null,
          contactConsentVersion: saved.contactConsentVersion,
          contactConsentAt: saved.contactConsentAt,
          referringBrokerId: saved.referringBrokerId || null,
        },
      });

      res.status(201).json({
        ok: true,
        enquiryId: saved.id,
        status: saved.status,
        referringBroker: verifiedReferral
          ? {
              name: verifiedReferral.name,
              company: verifiedReferral.company,
              reraNumber: verifiedReferral.reraNumber,
            }
          : null,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Admin-Only Visit & Deal Coordination Helper (Manual wa.me links, strictly audited & never public)
  app.get(
    '/api/admin/enquiries/:id/coordination',
    requirePermission(
      (p) => isStaffRole(p.role),
      'Enquiry & site-visit coordination details are restricted to authorized TLC staff.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const enquiry = await db.getEnquiryById(id);
        if (!enquiry) {
          res.status(404).json({ ok: false, message: 'Enquiry not found.' });
          return;
        }

        const property =
          enquiry.propertyId || enquiry.propertyCode
            ? await db.getPropertyByIdOrCode(enquiry.propertyId || enquiry.propertyCode || '')
            : null;

        const cleanWaDigits = (phone?: string) => {
          const digits = String(phone || '').replace(/\D/g, '');
          if (digits.length === 10) return `91${digits}`;
          if (digits.length >= 11) return digits;
          return '';
        };

        const ownerDigits = cleanWaDigits(property?.ownerPhone);
        const sourceBrokerDigits = cleanWaDigits(property?.brokerPhone);
        const clientDigits = cleanWaDigits(enquiry.requesterPhone);

        const propLabel = property
          ? `${property.propertyCode} · ${property.projectName} (${property.location})`
          : `${enquiry.projectName} (${enquiry.location})`;

        const ownerMsg = [
          `Hello ${property?.ownerName || 'Owner'},`,
          `This is ${principal.name} from The Leasing Company (TLC).`,
          `We have a ${enquiry.kind.toLowerCase()} request for ${propLabel}${property?.unitNumber ? ` [Unit ${property.unitNumber}]` : ''}.`,
          enquiry.preferredDate
            ? `Requested Schedule: ${enquiry.preferredDate}${enquiry.preferredTime ? ` at ${enquiry.preferredTime}` : ''}`
            : '',
          'Please confirm availability and convenient timing for inspection.',
        ]
          .filter(Boolean)
          .join('\n');

        const sourceBrokerMsg = [
          `Hello ${property?.brokerName || 'Partner'},`,
          `This is ${principal.name} from TLC Desk regarding ${propLabel}.`,
          `We have an active client ${enquiry.kind.toLowerCase()} enquiry.`,
          enquiry.preferredDate
            ? `Preferred Date: ${enquiry.preferredDate}${enquiry.preferredTime ? ` (${enquiry.preferredTime})` : ''}`
            : '',
          'Please confirm current availability so we can coordinate the visit.',
        ]
          .filter(Boolean)
          .join('\n');

        const clientMsg = [
          `Hello ${enquiry.requesterName},`,
          `Thank you for your ${enquiry.kind.toLowerCase()} on ${propLabel} with The Leasing Company (TLC).`,
          enquiry.referringBrokerName
            ? `Coordinating alongside your Channel Partner: ${enquiry.referringBrokerName}${enquiry.referringBrokerCompany ? ` (${enquiry.referringBrokerCompany})` : ''}.`
            : '',
          'Our advisory team is confirming slot availability and will share visit details shortly.',
        ]
          .filter(Boolean)
          .join('\n');

        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'VIEW_ENQUIRY_COORDINATION',
          resourceType: 'enquiry',
          resourceId: enquiry.id,
          metadata: {
            propertyCode: property?.propertyCode || null,
            referringBrokerId: enquiry.referringBrokerId || null,
          },
        });

        res.json({
          ok: true,
          coordination: {
            enquiryId: enquiry.id,
            kind: enquiry.kind,
            status: enquiry.status,
            propertySummary: propLabel,
            unitNumber: property?.unitNumber || '',
            sourceRef: property?.sourceRef || '',
            ownerContact: property
              ? {
                  name: property.ownerName || 'TLC Protected Owner',
                  phone: property.ownerPhone || '',
                  whatsappUrl: ownerDigits
                    ? `https://wa.me/${ownerDigits}?text=${encodeURIComponent(ownerMsg)}`
                    : null,
                  messagePreview: ownerMsg,
                }
              : null,
            sourceBrokerContact:
              property && (property.brokerName || property.brokerPhone)
                ? {
                    name: property.brokerName || 'Source Broker',
                    phone: property.brokerPhone || '',
                    whatsappUrl: sourceBrokerDigits
                      ? `https://wa.me/${sourceBrokerDigits}?text=${encodeURIComponent(sourceBrokerMsg)}`
                      : null,
                    messagePreview: sourceBrokerMsg,
                  }
                : null,
            referringBroker: enquiry.referringBrokerName
              ? {
                  id: enquiry.referringBrokerId,
                  name: enquiry.referringBrokerName,
                  company: enquiry.referringBrokerCompany,
                  reraNumber: enquiry.referringBrokerRera,
                }
              : null,
            clientContact: {
              name: enquiry.requesterName,
              phone: enquiry.requesterPhone || '',
              email: enquiry.requesterEmail || '',
              preferredDate: enquiry.preferredDate,
              preferredTime: enquiry.preferredTime,
              whatsappUrl: clientDigits
                ? `https://wa.me/${clientDigits}?text=${encodeURIComponent(clientMsg)}`
                : null,
              messagePreview: clientMsg,
            },
          },
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // =========================================================================
  // 8. ADMIN INCOMPLETE INVENTORY RECOVERY & DUPLICATE EXCLUSION LOG
  // =========================================================================
  app.get(
    '/api/admin/incomplete-inventory',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Incomplete inventory recovery queue is restricted to authorized TLC Admins and Managers.'
    ),
    async (_req, res) => {
      try {
        const state = await db.getIncompleteInventoryState();
        res.json({
          ok: true,
          syncedAt: state.syncedAt,
          resolvedCount: state.resolvedCount,
          incompleteCount: state.incompleteRecords.length,
          duplicateCount: state.duplicateRecords.length,
          incompleteRecords: state.incompleteRecords,
          duplicateRecords: state.duplicateRecords,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/incomplete-inventory/:tempId/complete',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only authorized TLC Admins and Managers can complete and import incomplete records.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const tempId = String(req.params.tempId || '').trim();
        const { property: patch, mode } = (req.body ?? {}) as {
          property?: Partial<PropertyItem>;
          mode?: 'save_reverification' | 'verify_and_publish';
        };
        const state = await db.getIncompleteInventoryState();
        const queueItem = state.incompleteRecords.find((r) => r.tempId === tempId);
        if (!queueItem) {
          res.status(404).json({
            ok: false,
            message: 'Incomplete inventory record not found in active correction queue.',
          });
          return;
        }

        const today = new Date().toISOString().slice(0, 10);
        const merged: PropertyItem = {
          ...queueItem.candidateProperty,
          ...(patch ?? {}),
          id: queueItem.candidateProperty.id,
          sourceRef: queueItem.sourceRef,
          lastUpdated: today,
        };

        const projectName = String(merged.projectName || '').trim();
        const location = String(merged.location || '').trim();
        const propertyCode = String(merged.propertyCode || '').trim();
        const areaOk =
          Number(merged.carpetAreaSqFt || 0) > 0 ||
          Number(merged.builtUpAreaSqFt || 0) > 0 ||
          Number(merged.saleableAreaSqFt || 0) > 0;
        const priceOk = Number(merged.priceOrRent || 0) > 0;

        const remainingMissing: string[] = [];
        if (!projectName) remainingMissing.push('Project Name');
        if (!location) remainingMissing.push('Location');
        if (!areaOk) remainingMissing.push('Area (Sq.Ft)');
        if (!priceOk) remainingMissing.push('Monthly Rent / Asking Price');

        if (remainingMissing.length > 0) {
          res.status(400).json({
            ok: false,
            message: `Still missing required fields: ${remainingMissing.join(', ')}.`,
            missingFields: remainingMissing,
          });
          return;
        }

        const existingAll = await db.listProperties();
        const duplicateConflict = existingAll.find(
          (p) =>
            p.id !== merged.id &&
            p.propertyCode.trim().toLowerCase() === propertyCode.toLowerCase()
        );
        if (duplicateConflict) {
          res.status(409).json({
            ok: false,
            message: `Property code ${propertyCode} already exists in active database inventory.`,
          });
          return;
        }

        const publishNow = mode === 'verify_and_publish';
        const avail = merged.availabilityStatus || AvailabilityStatus.NOT_CONFIRMED;
        if (
          publishNow &&
          (avail === AvailabilityStatus.NOT_CONFIRMED ||
            avail === AvailabilityStatus.VERIFICATION_PENDING ||
            avail === AvailabilityStatus.SOLD ||
            avail === AvailabilityStatus.LEASED ||
            avail === AvailabilityStatus.WITHDRAWN ||
            avail === AvailabilityStatus.NOT_AVAILABLE)
        ) {
          res.status(400).json({
            ok: false,
            message: 'Select a confirmed live availability status (e.g. Available) before publishing.',
          });
          return;
        }

        const finalProperty: PropertyItem = {
          ...merged,
          projectName,
          location,
          propertyCode,
          verificationStatus: publishNow ? VerificationStatus.VERIFIED : VerificationStatus.PENDING,
          approvalStatus: publishNow ? 'Approved' : 'Pending Review',
          approvalNote: `Completed from incomplete queue by ${principal.name} on ${today}`,
          verifiedBy: publishNow ? principal.name : '',
          lastVerifiedDate: publishNow ? today : merged.lastVerifiedDate,
        };

        const saved = await db.upsertProperty(finalProperty);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'RESOLVE_INCOMPLETE_PROPERTY',
          resourceType: 'incomplete_inventory',
          resourceId: tempId,
          metadata: {
            propertyId: saved.id,
            propertyCode: saved.propertyCode,
            sourceRef: queueItem.sourceRef,
            mode: publishNow ? 'verify_and_publish' : 'save_reverification',
          },
        });

        res.json({ ok: true, item: saved, resolvedTempId: tempId });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/incomplete-inventory/:tempId/dismiss',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only authorized TLC Admins and Managers can dismiss incomplete records.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const tempId = String(req.params.tempId || '').trim();
        const { reason } = (req.body ?? {}) as { reason?: string };
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'DISMISS_INCOMPLETE_PROPERTY',
          resourceType: 'incomplete_inventory',
          resourceId: tempId,
          metadata: { reason: reason?.trim() || 'Dismissed by administrator' },
        });
        res.json({ ok: true, dismissedTempId: tempId });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // =========================================================================
  // 9. AUTHORIZED GOOGLE MASTER SHEET SYNC (ADMIN ONLY, SERVER-SIDE ONLY)
  // =========================================================================
  // Admin-only Dry-Run Preview (ZERO writes to database or Master Sheet)
  app.post(
    '/api/admin/sync/master-sheet/dry-run',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only authorized TLC Admins and Managers can run Master Sheet import previews.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        if (!masterSheet.isAuthorizedSheet()) {
          res.status(403).json({
            ok: false,
            code: 'UNAUTHORIZED_SHEET_ID',
            message: `Only authorized TLC Master Sheet (${AUTHORIZED_MASTER_SHEET_ID}) may be previewed.`,
          });
          return;
        }
        if (!masterSheet.isConfigured()) {
          res.status(503).json({
            ok: false,
            code: 'MASTER_SHEET_NOT_CONFIGURED',
            message:
              'Configure TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL and TLC_GOOGLE_PRIVATE_KEY on the server to preview Master Sheet inventory.',
          });
          return;
        }

        const [existingProperties, existingBrokers] = db.isConfigured()
          ? await Promise.all([db.listProperties(), db.listBrokerProfiles()])
          : [[], []];
        const preview = await masterSheet.previewInventorySync(existingProperties, existingBrokers);

        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'MASTER_SHEET_DRY_RUN',
          resourceType: 'master_sheet',
          resourceId: AUTHORIZED_MASTER_SHEET_ID,
          metadata: {
            sheetIdSuffix: preview.sheetIdSuffix,
            summary: preview.summary,
            projectsSummary: preview.projectsSummary,
            brokersCount: preview.brokersCount,
            brokersRawCount: preview.brokersRawCount,
            brokersDeduplicatedCount: preview.brokersDeduplicatedCount,
          },
        });

        res.json({
          ok: true,
          dryRun: true,
          preview,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // =========================================================================
  // 8B. ADMIN SOURCE-MISSING INVENTORY LIFECYCLE REVIEW & RECONFIRMATION
  // =========================================================================
  app.get(
    '/api/admin/properties/source-missing',
    requirePermission(
      (p) => isStaffRole(p.role),
      'Source-missing inventory review is restricted to authorized TLC staff.'
    ),
    async (_req, res) => {
      try {
        const all = await db.listProperties();
        const items = all.filter(
          (p) =>
            p.archiveStatus !== ArchiveStatus.ARCHIVED &&
            Boolean(p.sourceMissingFromMasterSheet)
        );
        res.json({ ok: true, count: items.length, items });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/properties/:id/reconfirm',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only authorized TLC Admins and Managers can reconfirm source-missing properties.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const existing = await db.getPropertyByIdOrCode(id);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'Property not found.' });
          return;
        }
        const body = (req.body ?? {}) as {
          action?: 'publish' | 'reverification' | 'closed' | 'archive';
          availabilityStatus?: AvailabilityStatus;
          priceOrRent?: number;
          remarks?: string;
        };
        const today = new Date().toISOString().slice(0, 10);
        const mode = body.action || 'reverification';

        let updated: PropertyItem = {
          ...existing,
          sourceMissingFromMasterSheet: false,
          sourceMissingDetectedAt: undefined,
          priceOrRent: typeof body.priceOrRent === 'number' && body.priceOrRent > 0 ? body.priceOrRent : existing.priceOrRent,
          remarks: typeof body.remarks === 'string' ? body.remarks : existing.remarks,
          lastUpdated: today,
        };

        if (mode === 'publish') {
          const nextAvail = body.availabilityStatus || AvailabilityStatus.AVAILABLE;
          if (
            nextAvail === AvailabilityStatus.SOLD ||
            nextAvail === AvailabilityStatus.LEASED ||
            nextAvail === AvailabilityStatus.WITHDRAWN ||
            nextAvail === AvailabilityStatus.NOT_AVAILABLE ||
            nextAvail === AvailabilityStatus.NOT_CONFIRMED ||
            nextAvail === AvailabilityStatus.VERIFICATION_PENDING
          ) {
            res.status(400).json({
              ok: false,
              message: 'Select a confirmed live availability status before publishing.',
            });
            return;
          }
          updated = {
            ...updated,
            verificationStatus: VerificationStatus.VERIFIED,
            availabilityStatus: nextAvail,
            approvalStatus: 'Approved',
            verifiedBy: principal.name,
            lastVerifiedDate: today,
            approvalNote: `Reconfirmed & published by ${principal.name} on ${today}`,
          };
        } else if (mode === 'closed') {
          updated = {
            ...updated,
            availabilityStatus: body.availabilityStatus || AvailabilityStatus.WITHDRAWN,
            approvalStatus: 'Pending Review',
            approvalNote: `Marked closed (${body.availabilityStatus || AvailabilityStatus.WITHDRAWN}) by ${principal.name} on ${today}`,
          };
        } else if (mode === 'archive') {
          updated = {
            ...updated,
            archiveStatus: ArchiveStatus.ARCHIVED,
            approvalNote: `Archived by ${principal.name} on ${today}`,
          };
        } else {
          updated = {
            ...updated,
            verificationStatus: VerificationStatus.PENDING,
            availabilityStatus: AvailabilityStatus.NOT_CONFIRMED,
            approvalStatus: 'Pending Review',
            approvalNote: `Moved to Reverification Required by ${principal.name} on ${today}`,
          };
        }

        const saved = await db.upsertProperty(updated);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'ADMIN_RECONFIRM_SOURCE_MISSING_PROPERTY',
          resourceType: 'property',
          resourceId: saved.id,
          metadata: {
            propertyCode: saved.propertyCode,
            mode,
            availabilityStatus: saved.availabilityStatus,
            verificationStatus: saved.verificationStatus,
          },
        });
        res.json({ ok: true, item: saved });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/sync/master-sheet',
    requirePermission(
      (p) => isApprovalRole(p.role),
      'Only authorized TLC Admins and Managers can synchronize the Master Sheet.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        if (!masterSheet.isAuthorizedSheet()) {
          res.status(403).json({
            ok: false,
            code: 'UNAUTHORIZED_SHEET_ID',
            message: `Only authorized TLC Master Sheet (${AUTHORIZED_MASTER_SHEET_ID}) may be synced.`,
          });
          return;
        }
        if (!masterSheet.isConfigured()) {
          res.status(503).json({
            ok: false,
            code: 'MASTER_SHEET_NOT_CONFIGURED',
            message:
              'Configure TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL and TLC_GOOGLE_PRIVATE_KEY on the server to sync the Master Sheet.',
          });
          return;
        }

        const [existingProperties, existingBrokers] = await Promise.all([
          db.listProperties(),
          db.listBrokerProfiles(),
        ]);
        const synced = await masterSheet.syncAll(existingProperties, existingBrokers);

        const propertiesUpserted = await db.bulkUpsertProperties(synced.properties);
        const reconciliation = await db.reconcileMasterSheetProperties(
          synced.properties,
          synced.closedRecords
        );
        const projectsUpserted = await db.reconcileMasterSheetProjects(synced.projects);
        const brokersUpserted = await db.reconcileMasterSheetBrokers(synced.brokers);
        const importedCodes = new Set(synced.properties.map(p => p.propertyCode));
        const publishedAfterSync = (await db.listProperties()).filter(p => importedCodes.has(p.propertyCode) && isVerifiedPublicAvailable(p));
        const approvedWhatsAppPublished = publishedAfterSync.filter(p => /^WA-/i.test(p.propertyCode) && p.verificationStatus === VerificationStatus.PENDING).length;
        const publicationCounts = { publishedAfterSync: publishedAfterSync.length, approvedWhatsAppPublished, pendingPublication: Math.max(0, synced.properties.length - publishedAfterSync.length) };

        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'MASTER_SHEET_INCOMPLETE_QUEUE',
          resourceType: 'master_sheet',
          resourceId: synced.sheetId,
          metadata: {
            syncedAt: synced.syncedAt,
            sheetIdSuffix: synced.sheetId.slice(-5),
            incompleteRecords: synced.incompleteRecords,
            duplicateRecords: synced.duplicateRecords,
          },
        });

        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'SYNC_AUTHORIZED_MASTER_SHEET',
          resourceType: 'master_sheet',
          resourceId: synced.sheetId,
          metadata: {
            tabsScanned: synced.tabsScanned,
            totalScannedRows: synced.stats.totalScannedRows,
            eligibleCount: synced.stats.eligibleCount,
            createdCount: synced.stats.createdCount,
            updatedCount: synced.stats.updatedCount,
            duplicateCount: synced.stats.duplicateCount,
            incompleteCount: synced.stats.incompleteCount,
            propertiesUpserted,
            ...publicationCounts,
            verifiedProperties: synced.stats.verifiedProperties,
            reverificationProperties: synced.stats.reverificationProperties,
            excludedClosedProperties: synced.stats.excludedClosedProperties,
            closedUpdatedCount: reconciliation.closedUpdatedCount,
            sourceMissingMovedCount: reconciliation.sourceMissingMovedCount,
            reconfirmedCount: reconciliation.reconfirmedCount,
            projectsUpserted,
            commercialProjectsCount: synced.stats.commercialProjectsCount,
            residentialProjectsCount: synced.stats.residentialProjectsCount,
            brokersUpserted,
            brokersRawCount: synced.stats.brokersRawCount,
            brokersDeduplicatedCount: synced.stats.brokersDeduplicatedCount,
          },
        });

        res.json({
          ok: true,
          syncedAt: synced.syncedAt,
          tabsScanned: synced.tabsScanned,
          reconciliation,
          stats: {
            ...synced.stats,
            ...publicationCounts,
            propertiesUpserted,
            projectsUpserted,
            brokersUpserted,
            closedUpdatedCount: reconciliation.closedUpdatedCount,
            sourceMissingMovedCount: reconciliation.sourceMissingMovedCount,
            reconfirmedCount: reconciliation.reconfirmedCount,
          },
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // Explicit JSON 404 for unknown /api/* paths so API requests never fall through to static HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({
      ok: false,
      code: 'API_ROUTE_NOT_FOUND',
      message: 'The requested TLC API endpoint does not exist.',
    });
  });

  return app;
}

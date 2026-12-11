import crypto from 'node:crypto';
import express, { Express, NextFunction, Request, Response } from 'express';
import cors from 'cors';
import {
  AccountStatus,
  ArchiveStatus,
  AvailabilityStatus,
  BrokerProfile,
  BrokerRequirement,
  EnquiryStatus,
  PropertyEnquiry,
  PropertyItem,
  ReverificationRequest,
  UserRole,
  VerificationStatus,
} from '../src/types/tlc';
import {
  AUTHORIZED_MASTER_SHEET_ID,
  getSafeIntegrationStatus,
  inspectDatabaseEnvDiagnosticsSafe,
  OFFICIAL_TLC_WHATSAPP_NUMBER,
  ServerRuntimeConfig,
} from './config';
import { AuthService, createAuthMiddlewares } from './auth';
import { DatabaseUnavailableError, TlcDataRepository } from './db';
import { MasterSheetService } from './masterSheet';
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
} from './roles';
import {
  filterEnquiriesForPrincipal,
  isReverificationCandidate,
  isVerifiedPublicAvailable,
  projectBrokerProfile,
  projectBrokerRequirement,
  projectConfidentialPropertyVault,
  projectPublicProperty,
  projectReverificationProperty,
} from './projections';

export interface TlcServerDeps {
  config: ServerRuntimeConfig;
  authService: AuthService;
  db: TlcDataRepository;
  masterSheet: MasterSheetService;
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

  // Security headers for API responses
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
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
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    })
  );

  app.use('/api', express.json({ limit: '2mb' }));
  app.use('/api', attachPrincipal);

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
      (p) => isApprovalRole(p.role),
      'Updating user roles and statuses is restricted to authorized TLC Admins and Managers.'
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

        if (targetUserId === principal.id && body.status === 'Suspended') {
          res.status(400).json({
            ok: false,
            message: 'You cannot suspend your own active administrator account.',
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
      res.status(result.statusCode).json(result);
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
      res.status(result.statusCode).json(result);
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
      res.status(result.statusCode).json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const { email } = (req.body ?? {}) as { email?: string };
      const result = await authService.requestPasswordReset(String(email ?? ''));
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
    await authService.signOut(req.accessToken);
    res.json({ ok: true, message: 'Signed out.' });
  });

  // =========================================================================
  // 3. LIVE INVENTORY ENDPOINTS (PUBLIC / REVERIFICATION / ADMIN VAULT)
  // =========================================================================

  // Tier 1: Public Verified Available Inventory (Strictly Sanitized)
  app.get('/api/properties/public', async (_req, res) => {
    try {
      const all = await db.listProperties();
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

  // Tier 3: Confidential Owner / Unit / Source Vault (Active TLC Staff/Admins Only, Audit Logged)
  app.get(
    '/api/properties/:idOrCode/confidential',
    requirePermission(
      (p) => canViewConfidentialVault(p.role, p.status),
      'Confidential owner, broker source, and unit details are restricted to authorized TLC staff.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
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
          id: generatedId,
          propertyCode: generatedCode,
          dateAdded: payload.dateAdded || today,
          lastUpdated: today,
          archiveStatus: ArchiveStatus.ACTIVE,
          // Server-authoritative publication & verification gate: non-admins cannot self-approve
          verificationStatus: isAdmin
            ? payload.verificationStatus ?? VerificationStatus.VERIFIED
            : VerificationStatus.PENDING,
          approvalStatus: isAdmin ? 'Approved' : 'Pending Review',
          availabilityStatus: isAdmin
            ? payload.availabilityStatus ?? AvailabilityStatus.AVAILABLE
            : AvailabilityStatus.NOT_CONFIRMED,
          submittedById: principal.id,
          submittedByName: principal.name,
          submittedByRole: principal.role,
        };

        const saved = await db.upsertProperty(sanitizedItem);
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
    '/api/properties/:id',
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
                ? patch.lastVerifiedDate || today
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
            submittedById: existing.submittedById,
            submittedByName: existing.submittedByName,
            submittedByRole: existing.submittedByRole,
            verificationStatus: availabilityOnly ? existing.verificationStatus : VerificationStatus.PENDING,
            approvalStatus: availabilityOnly ? existing.approvalStatus : 'Pending Review',
            lastUpdated: today,
          };
        }

        const saved = await db.upsertProperty(updated);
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
  app.get('/api/projects', async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === 'true';
      let dbProjects: Awaited<ReturnType<typeof db.listProjects>> = [];
      let approvedMedia: Awaited<ReturnType<typeof db.listCentralMedia>> = [];
      let dbAvailable = false;

      if (db.isConfigured()) {
        try {
          const [projRows, mediaRows] = await Promise.all([
            db.listProjects(),
            db.listCentralMedia(),
          ]);
          dbProjects = projRows;
          approvedMedia = mediaRows.filter(
            (m) => m.approvedForPublic && m.approvalStatus === 'Approved'
          );
          dbAvailable = true;
        } catch (err) {
          if (!(err instanceof DatabaseUnavailableError)) {
            throw err;
          }
          // Fall through cleanly to authorized Master Sheet live projects feed
        }
      }

      // Always prefer authoritative Master Sheet dataset (with 5-min memory TTL cache) so DB never gets stuck on stale partial counts (e.g. 356 / 942 vs 943)
      if (masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
        try {
          const live = await masterSheet.fetchActiveProjects(forceRefresh);

          const customProjects = dbProjects.filter((p) => !p.id.startsWith('prj-'));
          const combinedProjects =
            customProjects.length > 0
              ? [...live.projects, ...customProjects].sort((a, b) =>
                  a.officialName.localeCompare(b.officialName)
                )
              : live.projects;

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
            projects: combinedProjects,
            centralMediaLibrary: approvedMedia,
          });
          return;
        } catch (liveErr) {
          if (dbProjects.length === 0) {
            throw liveErr;
          }
          // Fall back to DB projects if Google Sheets API has a transient failure
        }
      }

      if (dbProjects.length > 0) {
        const commercialCount = dbProjects.filter((p) => p.division === 'Commercial').length;
        const residentialCount = dbProjects.filter((p) => p.division === 'Residential').length;
        res.json({
          ok: true,
          source: 'supabase-postgres',
          count: dbProjects.length,
          commercialCount,
          residentialCount,
          projects: dbProjects,
          centralMediaLibrary: approvedMedia,
        });
        return;
      }

      if (!masterSheet.isAuthorizedSheet()) {
        res.status(503).json({
          ok: false,
          code: 'UNAUTHORIZED_MASTER_SHEET',
          message: `Configured TLC_MASTER_SHEET_ID does not match authorized TLC Master Sheet (${AUTHORIZED_MASTER_SHEET_ID}).`,
          projects: [],
          centralMediaLibrary: approvedMedia,
        });
        return;
      }

      res.status(503).json({
        ok: false,
        code: 'MASTER_SHEET_NOT_CONFIGURED',
        message:
          'Configure TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL and TLC_GOOGLE_PRIVATE_KEY on the server to load live active projects.',
        projects: [],
        centralMediaLibrary: approvedMedia,
      });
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
      'TLC CONNECT Broker Directory is restricted to registered Brokers and TLC Admins.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const profiles = await db.listBrokerProfiles();
        const projected = profiles
          .filter((p) => isApprovalRole(principal.role) || p.accessStatus !== 'Suspended')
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
      (p) => canAccessBrokerNetworks(p.role, p.status),
      'Only registered Brokers and TLC Admins can claim broker directory profiles.'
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
      const principal = req.principal!;
      const body = (req.body ?? {}) as Partial<PropertyEnquiry>;
      if (!body.propertyId?.trim() || !body.message?.trim()) {
        res.status(400).json({ ok: false, message: 'propertyId and message are required.' });
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const enquiry: PropertyEnquiry = {
        id: `ENQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        kind: body.kind || 'Property Enquiry',
        propertyId: body.propertyId.trim(),
        propertyCode: body.propertyCode?.trim() || '',
        projectName: body.projectName?.trim() || '',
        location: body.location?.trim() || '',
        requesterId: principal.id,
        requesterName: principal.name,
        requesterRole: principal.role,
        requesterCompany: principal.company,
        ownerAccountId: body.ownerAccountId,
        preferredDate: body.preferredDate,
        preferredTime: body.preferredTime,
        message: body.message.trim(),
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
        const projectsUpserted = await db.reconcileMasterSheetProjects(synced.projects);
        const brokersUpserted = await db.reconcileMasterSheetBrokers(synced.brokers);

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
            verifiedProperties: synced.stats.verifiedProperties,
            reverificationProperties: synced.stats.reverificationProperties,
            excludedClosedProperties: synced.stats.excludedClosedProperties,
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
          stats: {
            ...synced.stats,
            propertiesUpserted,
            projectsUpserted,
            brokersUpserted,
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

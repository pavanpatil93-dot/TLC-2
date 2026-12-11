import crypto from 'node:crypto';
import express, { Express, NextFunction, Request, Response } from 'express';
import cors from 'cors';
import {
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
  normalizeRole,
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
    const schema = includeDevSchema ? await db.inspectSchemaReadOnly() : undefined;
    const envDiagnostics = includeDevSchema ? inspectDatabaseEnvDiagnosticsSafe() : undefined;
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

      if (!forceRefresh && dbProjects.length > 0) {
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

      // Live authorized TLC Master Sheet projects read (all active commercial & residential projects)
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

      if (!masterSheet.isConfigured()) {
        res.status(503).json({
          ok: false,
          code: 'MASTER_SHEET_NOT_CONFIGURED',
          message:
            'Configure TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL and TLC_GOOGLE_PRIVATE_KEY on the server to load live active projects.',
          projects: [],
          centralMediaLibrary: approvedMedia,
        });
        return;
      }

      const live = await masterSheet.fetchActiveProjects(forceRefresh);

      // Opportunistically persist into Postgres if DB is connected and schema is ready
      if (dbAvailable && live.projects.length > 0) {
        db.bulkUpsertProjects(live.projects).catch(() => {
          // Non-blocking persistence sync
        });
      }

      res.json({
        ok: true,
        source: 'tlc-master-sheet-live',
        count: live.projects.length,
        commercialCount: live.stats.commercialProjects,
        residentialCount: live.stats.residentialProjects,
        tabsScanned: live.tabsScanned,
        fetchedAt: live.fetchedAt,
        projects: live.projects,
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
  // 8. AUTHORIZED GOOGLE MASTER SHEET SYNC (ADMIN ONLY, SERVER-SIDE ONLY)
  // =========================================================================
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

        const synced = await masterSheet.syncAll();
        const [propertiesUpserted, projectsUpserted, brokersUpserted] = await Promise.all([
          db.bulkUpsertProperties(synced.properties),
          db.bulkUpsertProjects(synced.projects),
          db.bulkUpsertBrokerProfiles(synced.brokers),
        ]);

        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'SYNC_AUTHORIZED_MASTER_SHEET',
          resourceType: 'master_sheet',
          resourceId: synced.sheetId,
          metadata: {
            tabsScanned: synced.tabsScanned,
            propertiesUpserted,
            projectsUpserted,
            brokersUpserted,
            excludedClosedProperties: synced.stats.excludedClosedProperties,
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

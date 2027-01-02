import { createAdminRevenueRouter, postgresRevenueTargets } from './adminRevenue.js';
import { resolveCommercialAssetCategory } from '../src/utils/commercialCategories.js';
import { validateIntakeTerms } from '../src/utils/propertyIntakeTerms.js';
import { canManageFollowUps, parseFollowUp, FollowUpConflict, stripEnquiryInternal, resolveEnquiryProject, reconciliationStatus } from './enquiryOperations.js';
import { createBrokerageLedgerRouter, createInMemoryBrokerageLedgerStore } from './brokerageLedgerRoute.js';
import { createSiteVisitsRouter, createInMemorySiteVisitStore } from './siteVisitsRoute.js';
import { createPostgresSiteVisitStore } from './siteVisitsPostgres.js';
import { createPostgresBrokerageLedgerStore } from './brokerageLedgerPostgres.js';
import { createBetaFeedbackRouter, createInMemoryBetaFeedbackStore } from './betaFeedbackRoute.js';
import { createPostgresBetaFeedbackStore } from './betaFeedbackPostgres.js';
import { createSourcingIntakeRouter, createInMemorySourcingIntakeStore, hashIntakeToken } from './sourcingIntakeRoute.js';
import { createPostgresSourcingIntakeStore } from './sourcingIntakePostgres.js';
import { createDeveloperPortalRouter, createInMemoryDeveloperPortalStore } from './developerPortalRoute.js';
import { createPostgresDeveloperPortalStore } from './developerPortalPostgres.js';
import { createWhatsAppCommRouter, createInMemoryWhatsAppCommStore } from './whatsappCommRoute.js';
import { createPostgresWhatsAppCommStore } from './whatsappCommPostgres.js';
import { createBrokerCollaborationRouter, createInMemoryBrokerCollaborationStore } from './brokerCollaborationRoute.js';
import { createPostgresBrokerCollaborationStore } from './brokerCollaborationPostgres.js';
import {
  createInMemoryResidentialExchangeStore,
  createPostgresResidentialExchangeStore,
  createResidentialExchangeRouter,
} from './residentialExchangeRoute.js';
import {
  evaluateBrokerListingQuota,
  isCountableActiveBrokerListing,
  resolveBrokerAccountListingLimit,
} from './brokerQuota.js';
import { buildOwnPropertiesCsv, selectOwnExportableProperties } from './propertyExport.js';
import {
  applyBrokerMembershipDecision,
  canApproveBrokerMembership,
  requestBrokerMembershipUpgrade,
  validateVerificationEvidence,
} from './brokerMembership.js';
import {
  BROKER_MEMBERSHIP_PLANS,
  normalizeBrokerMembershipTier,
  resolveBrokerMembershipSummary,
} from '../src/utils/brokerMembership.js';
import {
  createPortalGovernanceStore,
  type ReviewDecisionAction,
} from './portalNotifications.js';
import {buildProjectContactDirectory,contactDirectoryPage,projectContactChange} from './projectContactDirectory.js';
import { createSafeTextIntake } from './ai/safeTextIntake.js';
import { createAiRouter } from './ai/routes.js';
import { projectPublicationTransition } from './projectPublication.js';
import { isPricePrivate } from '../src/utils/publicPrice.js';
import { pairedListing } from './pairedListing.js';
import { codeKey, uniqueInventoryIdentities } from './confirmedInventory.js';
import { databasePublicRowsWithHistoricalRecovery } from './historicalRecoveryPublication.js';
import { databasePublicationEnabled, databaseProjectAuthorityEnabled, databasePublicEligible, databasePublicationReady, databasePublicRows, stampDatabaseApproval, clearDatabaseApproval } from './databasePublication.js';
import { unitSpecificationFields, specificationStates, legalEvidenceStates, legalSpecificationField } from '../src/utils/operationalSpecificationFields.js';
import { approvedRecord, validSource, parseProjectDraft, projectDraftDuplicate, isPrivateProjectDraft } from './projectDraft.js';
import { directoryProjects, directoryMedia, projectDirectoryMedia, overlayStoredProjectGovernance } from './publicDirectory.js';
import { mountCandidate, type CandidateAuthority } from './superAdminCandidate.js';
import { createSuperAdminRuntime } from './superAdminRuntime.js';
import { confirmRegistrationProfile } from './authRegistration.js';
import { createOperationalDashboardRouter, OPERATIONAL_DASHBOARD_PATH } from './superAdminOperationalRoute.js';
import { createProjectCleanupRouter, type ProjectCleanupRepository } from './projectCleanupRoute.js';
import { isProjectPubliclyVisible } from './projectCleanup.js';
import { createProjectManagementRouter } from './projectManagementRoute.js';
import { createDeveloperRouter } from './developerRoute.js';
import { createDeveloperRepInviteRouter, createDeveloperRepSessionSigner, decodeDeveloperInviteLabel } from './developerRepInviteRoute.js';
import { createLeadsRouter } from './leadsRoute.js';
import { createBrochureRouter } from './brochureRoute.js';
import { createProjectUnitMasterRouter } from './projectUnitMasterRoute.js';
import { createClientShortlistRouter } from './clientShortlistRoute.js';
import { createCommercialRequirementsRouter } from './commercialRequirementsRoute.js';
import { createLeaseCheckerRouter } from './leaseCheckerRoute.js';
import { createLocalUploadsRouter } from './storageLocal.js';
import { runAutoSyncInventory } from './autoSyncInventory.js';
import {
  createInMemoryWhatsAppIntakeQueueStore,
  createMetaCloudMediaAdapter,
  createPostgresStaffSenderAuthorizer,
  createPostgresWhatsAppIntakeQueueStore,
  createWhatsAppIntakeRouter,
  getWhatsAppWebhookTelemetry,
  markQueueRowPublishedAndNotify,
} from './webhooks/whatsappIntake.js';
import {
  createInMemoryChatbotSessionStore,
  createPostgresChatbotSessionStore,
  createWhatsAppChatbotEngine,
} from './webhooks/whatsappChatbotIntake.js';
import { extractShareIntakePackage } from './ai/shareIntakeExtractor.js';
import {
  getPublishedNewsArticleBySlug,
  listPublishedNewsArticles,
  runPuneNewsSync,
} from './news/puneNewsPipeline.js';
import { classifyBrokerConnectSegments, inferPuneZoneFromLocality } from '../src/utils/developerRepInvite.js';
import {
  buildCanonicalProjectSlug,
  checkProtectedIdentityMutation,
  computeProjectFieldDiff,
  countLinkedPropertiesForProject,
  evaluateProjectCompleteness,
  resolveProjectPublicationState,
} from './projectDirectoryV1.js';
import { createPostgresShortsService, ShortsServiceError } from './tlcShortsPostgresService.js';
import { createDev05DomainRouter } from './dev05DomainRoute.js';
import type { OperationalSourceReader } from './superAdminOperationalAssembler.js';
import { canUpdateEnquiryStatus, isEnquiryStatus, InvalidEnquiryStatusError } from './enquiryStatus.js';
import { canSubmitEnquiry, validEnquiryInput } from './enquiryIngressPolicy.js';
import { resolveDeskEnquiryTarget } from '../src/utils/deskEnquiryTargets.js';
import { canReceivePartnerLead, enquiryRetryIdentity, validRetryKey, EnquiryRetryConflict } from './enquiryDeliveryPolicy.js';
import { createPartnerOffer, deliveryFromOffer, StalePartnerConsent } from './enquiryPartnerOffer.js';
import { validateProjectShortlist } from './projectShortlist.js';
import { parseTraffic } from './traffic.js';
import fs from 'node:fs';
import path from 'node:path';
import { gzip } from 'node:zlib';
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
  InventoryTab,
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
import { doesPropertyLinkToProject, matchProjectForProperty, suggestScopeForCategory } from '../src/utils/projectMedia.js';
import { filterCommercialSalesInventory, type CommercialSaleDynamicFilter } from '../src/utils/commercialSales.js';
import {
  AUTHORIZED_MASTER_SHEET_ID,
  getSafeIntegrationStatus,
  inspectDatabaseEnvDiagnosticsSafe,
  OFFICIAL_TLC_WHATSAPP_NUMBER,
  resolveSafeReleaseCommit,
  ServerRuntimeConfig,
} from './config.js';
import { AuthService, AuthServiceResult, SessionPayload, createAuthMiddlewares } from './auth.js';
import {
  DatabaseUnavailableError,
  resolveAccountBrokerProfiles,
  resolveSubmitterProperties,
  TlcDataRepository,
  UserProfileRecord,
} from './db.js';
import {
  createApiResponseSizeMonitor,
  EgressTelemetryCollector,
} from './egressCacheAndTelemetry.js';
import { sitemap, directoryLinks, site } from './searchPages.js';
import { parseCommercialSeoRoute } from './seo/localitySeoContent.js';
import { buildLocalSeoPageData, getBoundedPublicSeoData, renderLocalSeoHtml } from './seo/localSeoPages.js';
import {
  buildPuneOfficeSeoPageData,
  isPuneOfficeSeoCandidatePath,
  parsePuneOfficeSeoPath,
  renderPuneOfficeSeoHtml,
} from './seo/puneOfficeSeoLanding.js';
import { resolveProjectBySlugOrId } from './seo/projectSlugs.js';
import { buildPropertySeoSlug, slugifySeoToken } from '../src/utils/seoUrls.js';
import { MasterSheetService } from './masterSheet.js';
import { validateCommercialAskingPrice, type CommercialPriceKind } from './inventoryPricingPolicy.js';
import { confirmPropertyPublication } from './superAdminPublicationPolicy.js';
import { bindPropertyMedia } from './propertyMediaBinding.js';
import { sanitizeNonAdminPropertyPayload, validatePhotoCountLimit } from './superAdminSubmissionPolicy.js';
import { MAX_PROPERTY_PHOTOS, evaluateSubmissionCompleteness, isClosedOrArchived } from '../src/utils/calculations.js';
import { validateCommercialTerms } from './propertyTermsPolicy.js';
import { detectDuplicatePropertyListing } from './propertyDuplicatePolicy.js';
import { applyServerProjectInheritance } from '../src/utils/projectInheritance.js';
import { parseCommercialPath } from '../src/utils/globalCommercialSeo.js';
import {
  buildDeveloperInviteOgMetadata,
  buildOgMetadataForRoutePath,
  findProjectBySlugOrId,
  injectOgMetaIntoHtml,
  escapeHtmlAttr,
  isSafePublicImageUrl,
  resolveBinaryCoverImage,
  resolvePropertyBySlugOrId,
  resolveRequestOrigin,
  decodeDataImageUrl,
} from './og.js';
import { issueReferralTokenForPrincipal, verifyAndResolveReferral } from './referrals.js';
import {
  canAccessBrokerNetworks,
  canAccessReverification,
  canSubmitProperty,
  canViewConfidentialVault,
  isAllowedPublicRegistrationRole,
  isApprovalRole,
  isStaffRole,
  normalizeAccountStatus,
  normalizeRole,
  resolveAuthoritativeRole,
} from './roles.js';
import {
  filterEnquiriesForPrincipal,
  isClosedProperty,
  isReverificationCandidate,
  isTestOrDummyListing,
  isApprovedPropertyMedia,
  isVerifiedPublicAvailable,
  isVerifiedPublicAvailableForView,
  projectBrokerProfile,
  projectBrokerRequirement,
  projectConfidentialPropertyVault,
  projectAdminInventoryProperty,
  projectPublicProperty,
  projectReverificationProperty,
} from './projections.js';

function commercialFormPrice(input: Partial<PropertyItem>, existing?: PropertyItem): Partial<PropertyItem> | null {
  const tab = existing?.tab ?? input.tab;
  const kind: CommercialPriceKind | undefined = tab === 'Off Lease' || tab === 'Shop Lease' ? 'lease' :
    tab === 'Off Out' || tab === 'Shop Out' ? 'sale' : tab === 'Pre - Leased' ? 'pre-leased' : undefined;
  if (!kind) return null;
  const has = (key: keyof PropertyItem) => Object.prototype.hasOwnProperty.call(input,key);
  if (existing && !['priceOrRent','rent','priceSale'].some(key=>has(key as keyof PropertyItem))) return {};
  const tx = existing?.transactionType ?? input.transactionType;
  // Controlled form uses the canonical tab/transaction pair. Do not let
  // a contradictory lease/sale label change the meaning of an INR amount.
  const canonicalTx = kind==='lease' ? 'Lease' : kind==='sale' ? 'Sale' : 'Pre-Leased Sale';
  const isSaleWithRent =
    kind === 'sale' &&
    !existing &&
    has('rent') &&
    typeof input.rent === 'number' &&
    Number.isFinite(input.rent) &&
    input.rent > 0;
  const validTx =
    tx === canonicalTx ||
    (kind === 'pre-leased' && tx === 'Sale') ||
    (isSaleWithRent && (tx === 'Sale' || tx === 'Pre-Leased Sale'));
  if (!validTx) return null;

  const effectiveKind: CommercialPriceKind = isSaleWithRent ? 'pre-leased' : kind;
  const primary = effectiveKind === 'lease' ? 'rent' : 'priceSale';
  const secondary = effectiveKind === 'lease' ? 'priceSale' : 'rent';
  const hasPriceOrRent = has('priceOrRent');
  const amount = hasPriceOrRent
    ? input.priceOrRent
    : effectiveKind !== 'lease' && has('priceSale') && typeof input.priceSale === 'number' && input.priceSale > 0
      ? input.priceSale
      : existing?.priceOrRent;

  if (has(primary) && !hasPriceOrRent && !(effectiveKind !== 'lease' && typeof input.priceSale === 'number' && input.priceSale > 0)) return null;
  if (existing && !hasPriceOrRent &&
      (existing.askingPriceUnit !== 'INR' || existing[primary] !== existing.priceOrRent)) return null;
  if (amount === 0 && !has(primary) && !has(secondary)) return {priceOrRent:0,priceSale:null,rent:null,askingPriceUnit:undefined};
  if (amount === 0 && (input[primary] == null || input[primary] === 0) && (input[secondary] == null || input[secondary] === 0)) return {priceOrRent:0,priceSale:null,rent:null,askingPriceUnit:undefined};
  if (typeof amount !== 'number' || (effectiveKind !== 'lease' && amount <= 500 && existing?.askingPriceUnit !== 'INR')) return null;
  const raw: Record<string,unknown> = {priceOrRent:amount};
  if (has(primary)) raw[primary]=input[primary];
  if (has(secondary)) raw[secondary]=input[secondary];
  else if (effectiveKind==='pre-leased') raw.rent=existing?.rent??null;
  const validated=validateCommercialAskingPrice(effectiveKind,raw,'INR');
  if (!validated.ok) return null;
  if (isSaleWithRent) {
    return { ...validated.amounts, tab: InventoryTab.PRE_LEASED, transactionType: 'Pre-Leased Sale' };
  }
  if (kind === 'pre-leased') {
    return { ...validated.amounts, transactionType: 'Pre-Leased Sale' };
  }
  return validated.amounts;
}

export interface TlcServerDeps {
  pgPool?: import('pg').Pool;
  config: ServerRuntimeConfig;
  authService: AuthService;
  db: TlcDataRepository;
  masterSheet: MasterSheetService;
  // Trusted server capability only; absent until canonical evidence readers are approved.
  operationalSourceReader?: OperationalSourceReader;
  projectCleanupRepo?: ProjectCleanupRepository;
  publicationCandidate?: CandidateAuthority & { dependencies: Parameters<typeof createSuperAdminRuntime>[0] };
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
  const databaseAuthority = databasePublicationEnabled();
  const databaseProjectAuthority = databaseProjectAuthorityEnabled();
  const portalGovernance = createPortalGovernanceStore(db.getRawPool?.() ?? deps.pgPool ?? null);

  async function resolveBrokerQuotaLimit(userId: string): Promise<number | undefined> {
    try {
      const { claimed: mine } = await resolveAccountBrokerProfiles(db, userId);
      if (!mine) return undefined;
      const tier = normalizeBrokerMembershipTier(mine.membershipTier);
      return tier === 'Free' ? undefined : BROKER_MEMBERSHIP_PLANS[tier].activeListingLimit;
    } catch {
      return undefined;
    }
  }

  async function loadAllEffectiveCommercialProjectsForPortals(): Promise<DirectoryProject[]> {
    const stored = await db.listProjects().catch(() => []);
    const sheetProjects =
      masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()
        ? (await masterSheet.fetchActiveProjects(false).catch(() => ({ projects: [] }))).projects
        : [];
    const dbById = new Map(stored.map((p) => [p.id, p]));
    const merged: DirectoryProject[] = [];
    const seen = new Set<string>();
    for (const sheetMatch of sheetProjects) {
      seen.add(sheetMatch.id);
      merged.push(overlayStoredProjectGovernance(sheetMatch, dbById.get(sheetMatch.id)));
    }
    for (const dbProj of stored) {
      if (!seen.has(dbProj.id)) merged.push(dbProj);
    }
    return db.applyProjectEdits(merged).catch(() => merged);
  }

  async function associateDeveloperWithProject(projectId: string, developerUserId: string): Promise<boolean> {
    const cleanProjectId = projectId.trim();
    const cleanDevId = developerUserId.trim();
    if (!cleanProjectId || !cleanDevId) return false;
    const all = await loadAllEffectiveCommercialProjectsForPortals();
    const target = all.find((p) => p.id === cleanProjectId);
    if (!target) return false;
    const existingIds = Array.isArray(target.authorizedAccountIds) ? target.authorizedAccountIds : [];
    const nextIds = Array.from(new Set([...existingIds, cleanDevId]));
    if (typeof db.saveProjectGovernanceFields === 'function') {
      await db.saveProjectGovernanceFields(target, { authorizedAccountIds: nextIds });
    } else {
      await db.saveProjectEdit(target, { authorizedAccountIds: nextIds } as Partial<DirectoryProject>);
    }
    const rawPool = db.getRawPool?.() ?? deps.pgPool;
    if (rawPool) {
      try {
        await rawPool.query(
          `UPDATE tlc_projects
           SET payload = payload || jsonb_build_object('authorizedAccountIds', $2::jsonb),
               updated_at = NOW()
           WHERE id = $1`,
          [target.id, JSON.stringify(nextIds)],
        );
      } catch {
        // Non-fatal if Master-Sheet-only (overlay in tlc_metrics.project_edits already persisted)
      }
      try {
        await rawPool.query(
          `UPDATE tlc_projects SET authorized_account_ids = $2::text[] WHERE id = $1`,
          [target.id, nextIds],
        );
      } catch {
        // Non-fatal if column not yet present on target DB
      }
    }
    return true;
  }

  let listAllDeveloperClaimsRef: (() => Promise<Array<{ id: string; status: string }>>) | null = null;
  let listAllSourcingIntakesRef: (() => Promise<Array<{ id: string; status: string }>>) | null = null;
  // Apply the same authoritative read to listings, direct links, media, SEO and enquiries.
  async function confirmation() {
    try {
      if (!masterSheet.confirmedInventoryCodes) throw Error();
      return await masterSheet.confirmedInventoryCodes();
    } catch {
      throw new DatabaseUnavailableError('Inventory verification temporarily unavailable.', 'INVENTORY_VERIFICATION_UNAVAILABLE');
    }
  }
  async function allowsPublication(item:PropertyItem, res:Response) {
    if (databaseAuthority) {
      if (databasePublicEligible(item)) return true;
      res.status(409).json({ok:false,code:'DATABASE_APPROVAL_REQUIRED',message:'An authenticated TLC approval and confirmed listing details are required before publication.'});
      return false;
    }
    if ((await confirmation()).has(codeKey(item.propertyCode))) return true;
    res.status(409).json({ok:false,code:'SHEET_CONFIRMATION_REQUIRED',
      message:'Publication blocked. Confirm this property code as verified and available in the TLC Master Sheet, then retry after two minutes.'});
    return false;
  }
  // The repository returns server-owned receipt evidence in the same row snapshot.
  // In-memory adapters without that operation retain the original strict gate.
  const telemetryCollector =
    db.getEgressTelemetryCollector?.() ?? new EgressTelemetryCollector();
  let publicRowsMemo: { epoch: number; expiresAt: number; rows: PropertyItem[] } | null = null;
  let publicRowsInflight: Promise<PropertyItem[]> | null = null;

  function createEpochMemoCache<T>(options: {
    ttlMs: number;
    maxEntries: number;
    scopes: ReadonlyArray<'projects' | 'properties' | 'central_media' | 'brokers'>;
  }) {
    const entries = new Map<string, { epochKey: string; expiresAt: number; value: T }>();
    const inflight = new Map<string, { epochKey: string; promise: Promise<T> }>();

    function readEpochKey(): string | null {
      if (typeof db.getEgressCacheEpoch !== 'function') return null;
      return options.scopes.map((s) => db.getEgressCacheEpoch!(s)).join(':');
    }

    function get(key: string): T | undefined {
      const epochKey = readEpochKey();
      if (epochKey === null) return undefined;
      const hit = entries.get(key);
      if (!hit) return undefined;
      if (hit.epochKey !== epochKey || Date.now() >= hit.expiresAt) {
        entries.delete(key);
        return undefined;
      }
      entries.delete(key);
      entries.set(key, hit);
      return hit.value;
    }

    function set(key: string, value: T, expectedEpochKey: string | null): void {
      if (expectedEpochKey === null) return;
      const currentEpoch = readEpochKey();
      if (currentEpoch !== expectedEpochKey) return;
      if (entries.size >= options.maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      entries.set(key, {
        epochKey: expectedEpochKey,
        expiresAt: Date.now() + options.ttlMs,
        value,
      });
    }

    async function getOrLoad(key: string, loader: () => Promise<T>): Promise<T> {
      const epochKey = readEpochKey();
      if (epochKey === null) return loader();
      const cached = get(key);
      if (cached !== undefined) return cached;
      const active = inflight.get(key);
      if (active && active.epochKey === epochKey) {
        return active.promise;
      }
      const promise = loader();
      inflight.set(key, { epochKey, promise });
      try {
        const computed = await promise;
        set(key, computed, epochKey);
        return computed;
      } finally {
        if (inflight.get(key)?.promise === promise) {
          inflight.delete(key);
        }
      }
    }

    return { readEpochKey, get, set, getOrLoad };
  }

  const publicPhotosBinaryCache = createEpochMemoCache<{ contentType: string; buffer: Buffer } | null>({
    ttlMs: 300_000,
    maxEntries: 64,
    scopes: ['properties'],
  });
  const publicCentralMediaBinaryCache = createEpochMemoCache<
    | { kind: 'binary'; contentType: string; buffer: Buffer }
    | { kind: 'redirect'; url: string }
    | null
  >({
    ttlMs: 600_000,
    maxEntries: 64,
    scopes: ['projects', 'central_media'],
  });
  const publicPropertiesRouteCache = createEpochMemoCache<Record<string, unknown>>({
    ttlMs: 180_000,
    maxEntries: 32,
    scopes: ['properties'],
  });
  const publicProjectsDirectoryCache = createEpochMemoCache<Record<string, unknown>>({
    ttlMs: 300_000,
    maxEntries: 4,
    scopes: ['projects', 'central_media'],
  });
  const publicProjectDetailCache = createEpochMemoCache<Record<string, unknown>>({
    ttlMs: 180_000,
    maxEntries: 200,
    scopes: ['projects', 'properties', 'central_media'],
  });
  const ogCoverBinaryCache = createEpochMemoCache<{ contentType: string; buffer: Buffer }>({
    ttlMs: 300_000,
    maxEntries: 64,
    scopes: ['projects', 'properties', 'central_media'],
  });
  const sitemapXmlCache = createEpochMemoCache<string>({
    ttlMs: 300_000,
    maxEntries: 2,
    scopes: ['projects', 'properties'],
  });

  function sendPublicJsonWithEtag(
    req: express.Request,
    res: express.Response,
    payload: unknown,
    cacheControl = 'public, max-age=60, stale-while-revalidate=300'
  ): void {
    const body = JSON.stringify(payload);
    const etag = `W/"${crypto.createHash('sha1').update(body).digest('base64url').slice(0, 20)}"`;
    res.setHeader('Cache-Control', cacheControl);
    res.setHeader('ETag', etag);
    const ifNoneMatch = req.headers['if-none-match'];
    if (
      typeof ifNoneMatch === 'string' &&
      ifNoneMatch
        .split(',')
        .map((t) => t.trim())
        .some((t) => t === etag || t === '*')
    ) {
      res.status(304).end();
      return;
    }
    res.type('application/json').send(body);
  }

  async function readDatabasePublicRows(): Promise<PropertyItem[]> {
    const epoch = db.getEgressCacheEpoch?.('properties');
    const now = Date.now();
    if (
      epoch !== undefined &&
      publicRowsMemo &&
      publicRowsMemo.epoch === epoch &&
      now < publicRowsMemo.expiresAt
    ) {
      return structuredClone(publicRowsMemo.rows);
    }
    if (publicRowsInflight) {
      const shared = await publicRowsInflight;
      return structuredClone(shared);
    }
    const loadPromise = (async () => {
      const computed = db.listDatabasePublicationRows
        ? databasePublicRowsWithHistoricalRecovery(await db.listDatabasePublicationRows())
        : databasePublicRows(await db.listProperties());
      const afterEpoch = db.getEgressCacheEpoch?.('properties');
      if (epoch !== undefined && afterEpoch === epoch) {
        publicRowsMemo = {
          epoch,
          expiresAt: Date.now() + 180_000,
          rows: structuredClone(computed),
        };
      }
      return computed;
    })();
    publicRowsInflight = loadPromise;
    try {
      const result = await loadPromise;
      return structuredClone(result);
    } finally {
      if (publicRowsInflight === loadPromise) {
        publicRowsInflight = null;
      }
    }
  }
  async function listEffectiveCommercialProjects(): Promise<DirectoryProject[]> {
    if (!db.isConfigured() || typeof db.listProjects !== 'function') return [];
    const commercial = (await db.listProjects()).filter((p) => p.division === 'Commercial');
    if (typeof db.applyProjectEdits === 'function') {
      return await db.applyProjectEdits(commercial).catch(() => commercial);
    }
    return commercial;
  }
  async function checkProjectMediaApprovalLock(
    projectId: string | undefined
  ): Promise<{ code: string; message: string } | null> {
    if (!projectId) return null;
    const projects = await listEffectiveCommercialProjects().catch(() => []);
    const targetProject = projects.find((p) => p.id === projectId);
    if (projectId.startsWith('TLC-PRJ-DRAFT-')) {
      if (!targetProject || resolveProjectPublicationState(targetProject) !== 'Published') {
        return {
          code: 'DRAFT_PROJECT_MEDIA_LOCKED',
          message:
            'Media cannot be approved for public display while linked to an unpublished private project draft.',
        };
      }
      return null;
    }
    if (
      targetProject &&
      (resolveProjectPublicationState(targetProject) === 'Archived' ||
        (typeof targetProject.mergedIntoProjectId === 'string' &&
          targetProject.mergedIntoProjectId.trim().length > 0))
    ) {
      return {
        code: 'PROJECT_MEDIA_LOCKED',
        message: 'Media cannot be approved for public display for an archived or merged project.',
      };
    }
    return null;
  }
  const publicDb: TlcDataRepository = {
    ...db,
    async listProperties() {
      if (databaseAuthority) return readDatabasePublicRows();
      const [rows, codes] = await Promise.all([db.listProperties(), confirmation()]);
      return uniqueInventoryIdentities(rows).filter(item=>codes.has(codeKey(item.propertyCode)));
    },
    async getPropertyByIdOrCode(id) {
      const key=String(id).trim().toLowerCase();
      if (databaseAuthority) {
        const eligibleRows = db.listDatabasePublicationRows ? await readDatabasePublicRows() :
          databasePublicRows(await (db.findPublicPropertyCandidates ? db.findPublicPropertyCandidates(key) : db.listProperties()));
        const matches = eligibleRows.filter(item=>item.id.toLowerCase()===key || item.propertyCode.trim().toLowerCase()===key);
        return matches.length===1 ? matches[0] : null;
      }
      const [rows, codes] = await Promise.all([db.findPublicPropertyCandidates ? db.findPublicPropertyCandidates(key) : db.listProperties(), confirmation()]);
      const matches=uniqueInventoryIdentities(rows).filter(item =>
        (item.id.toLowerCase()===key || item.propertyCode.trim().toLowerCase()===key) && codes.has(codeKey(item.propertyCode)));
      return matches.length===1 ? matches[0] : null;
    },
  };
  const app = express();
  const devRepSessionSigner = createDeveloperRepSessionSigner(config.supabaseAnonKey || config.databaseUrl);
  const inMemoryLeadTags = new Map<string, NonNullable<PropertyEnquiry['developerLeadTag']>>();
  const effectiveAuthService: AuthService = {
    ...authService,
    verifyAccessToken: async (token: string) => {
      if (typeof token === 'string' && token.trim().startsWith('tlc_devrep.')) {
        return devRepSessionSigner.verifyToken(token, db);
      }
      return authService.verifyAccessToken(token);
    },
  };
  const { attachPrincipal, requireAuth, requirePermission } = createAuthMiddlewares(effectiveAuthService);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  // Zero-dependency gzip compression for JSON API payloads >= 1KB
  app.use((req: Request, res: Response, next: NextFunction) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!/\bgzip\b/i.test(acceptEncoding)) {
      next();
      return;
    }
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.headersSent || res.getHeader('Content-Encoding')) {
        return originalJson(body);
      }
      const serialized = Buffer.from(JSON.stringify(body), 'utf8');
      if (serialized.length < 1024) {
        return originalJson(body);
      }
      gzip(serialized, (err, compressed) => {
        if (err || res.headersSent) {
          originalJson(body);
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.length));
        res.end(compressed);
      });
      return res;
    }) as typeof res.json;
    next();
  });
  app.use(createApiResponseSizeMonitor(telemetryCollector));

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
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Requested-With',
        'X-TLC-Publish',
        'X-TLC-Enforce-Duplicate-Check',
        'X-TLC-Confirm-Distinct-Unit',
        'X-TLC-Enforce-Completeness',
        'Idempotency-Key',
      ],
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

  const waIntakePool = db.getRawPool?.() ?? deps.pgPool;
  const waIntakeQueueStore = waIntakePool
    ? createPostgresWhatsAppIntakeQueueStore(waIntakePool)
    : createInMemoryWhatsAppIntakeQueueStore();
  const waMediaAdapter = createMetaCloudMediaAdapter({ serverConfig: config });
  const waStaffAuthorizer = waIntakePool
    ? createPostgresStaffSenderAuthorizer(waIntakePool)
    : undefined;
  const waChatbotSessionStore = waIntakePool
    ? createPostgresChatbotSessionStore(waIntakePool)
    : createInMemoryChatbotSessionStore();
  const waChatbotEngine = createWhatsAppChatbotEngine({
    sessionStore: waChatbotSessionStore,
    messaging: waMediaAdapter,
    extract: extractShareIntakePackage,
    isAuthorizedStaffSender: waStaffAuthorizer,
    listProjects: async () => (db.isConfigured() ? db.listProjects().catch(() => []) : []),
    listProperties: async () => (db.isConfigured() ? db.listProperties().catch(() => []) : []),
    onAfterPublish: () => {
      db.invalidateEgressCache?.('properties');
    },
    publishProperty: async ({ session, unit, projectName, microMarket, projectId, publishLive }) => {
      const code = `WA-${Date.now().toString().slice(-5)}`;
      const id = `wa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const isSale = unit.transaction_type === 'sale';
      const isPreLeased = unit.transaction_type === 'pre_leased';
      const txType = isPreLeased ? 'Pre-Leased' : isSale ? 'Sale' : 'Lease';
      const area = Number(unit.area_sqft || 0);
      const priceOrRent = Number(isSale ? unit.asking_price || 0 : unit.rent_monthly || unit.asking_price || 0);
      const today = new Date().toISOString().slice(0, 10);
      const item: PropertyItem = {
        id,
        propertyCode: code,
        dateAdded: today,
        tab: isPreLeased
          ? InventoryTab.PRE_LEASED
          : isSale
            ? InventoryTab.OFFICE_OUTRIGHT
            : InventoryTab.OFFICE_LEASE,
        portfolio: 'Commercial',
        transactionType: txType,
        projectId: projectId || undefined,
        projectName,
        location: microMarket || 'Pune',
        unitNumber: unit.unit_number || '',
        floor: unit.floor || '',
        propertyType: unit.asset_type || 'Office',
        subType: unit.asset_type || 'Commercial Space',
        carpetAreaSqFt: unit.area_basis === 'carpet' ? area : Number(unit.carpet_sqft || 0),
        builtUpAreaSqFt: unit.area_basis === 'built_up' ? area : Number(unit.built_up_sqft || 0),
        saleableAreaSqFt: unit.area_basis === 'saleable' ? area : Number(unit.saleable_sqft || 0),
        priceOrRent,
        priceSale: unit.asking_price ?? null,
        rent: unit.rent_monthly ?? null,
        deposit: unit.deposit ?? null,
        roiPercent: unit.gross_yield_pct ?? null,
        possession: 'Immediate',
        furnishing: 'Unfurnished' as PropertyItem['furnishing'],
        lastVerifiedDate: today,
        verifiedBy: publishLive ? session.contact_name || 'TLC WhatsApp Staff' : '',
        ownerName: session.contact_name || session.push_name || 'WhatsApp Source',
        ownerPhone: session.contact_phone || '',
        source: session.source_role || 'WhatsApp Intake',
        remarks: unit.privateNotes || '',
        images: session.media_paths.filter((p) => !/\.pdf$/i.test(p)),
        availabilityStatus: AvailabilityStatus.AVAILABLE,
        verificationStatus: publishLive ? VerificationStatus.VERIFIED : VerificationStatus.PENDING,
        archiveStatus: ArchiveStatus.ACTIVE,
        approvalStatus: publishLive ? 'Approved' : 'Pending Review',
        lastUpdated: new Date().toISOString(),
      };
      if (publishLive) {
        stampDatabaseApproval(item, 'TLC WhatsApp Staff');
      }
      if (db.isConfigured()) {
        await db.createPropertyWithAudit(item, {
          actorId: `wa:${session.sender_phone}`,
          actorEmail: 'whatsapp-intake@theleasingcompany.in',
          actorRole: publishLive ? UserRole.ADMIN : UserRole.BROKER,
          action: publishLive ? 'WA_CHATBOT_PUBLISH_LIVE' : 'WA_CHATBOT_SUBMIT_REVIEW',
          resourceType: 'property',
          resourceId: id,
          metadata: { propertyCode: code, projectId, publishLive },
        });
      }
      const slug = buildPropertySeoSlug(item);
      const siteOrigin = (
        process.env.TLC_PUBLIC_SITE_URL ||
        process.env.PUBLIC_BASE_URL ||
        'https://www.theleasingcompany.in'
      ).replace(/\/+$/, '');
      return {
        id,
        propertyCode: code,
        liveUrl: publishLive ? `${siteOrigin}/property/${slug}` : undefined,
        status: publishLive ? 'published' : 'pending_review',
      };
    },
  });
  app.use(
    createWhatsAppIntakeRouter({
      queueStore: waIntakeQueueStore,
      mediaAdapter: waMediaAdapter,
      isAuthorizedStaffSender: waStaffAuthorizer,
      requireTriggerKeyword: true,
      chatbotEngine: waChatbotEngine,
    })
  );

  app.get('/api/whatsapp/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const telemetry = getWhatsAppWebhookTelemetry();
    res.json({
      ok: true,
      hasAccessToken: Boolean(
        (process.env.TLC_WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN || '').trim()
      ),
      hasPhoneNumberId: Boolean(
        (process.env.TLC_WHATSAPP_PHONE_NUMBER_ID || process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim()
      ),
      hasVerifyToken: Boolean(
        (process.env.TLC_WHATSAPP_VERIFY_TOKEN || process.env.WHATSAPP_VERIFY_TOKEN || '').trim()
      ),
      sessionStoreMode: waIntakePool ? 'postgres' : 'memory',
      lastWebhookReceivedAt: telemetry.lastWebhookReceivedAt,
      lastWebhookEventTypes: telemetry.lastWebhookEventTypes,
      lastInboundSenderMasked: telemetry.lastInboundSenderMasked,
      lastOutboundStatus: telemetry.lastOutboundStatus,
      lastOutboundErrorCode: telemetry.lastOutboundErrorCode,
    });
  });

  app.use('/api', express.json({ limit: '10mb' }));
  app.use('/api', attachPrincipal);
  const safeTextIntake = createSafeTextIntake();
  const pilotPermission = requirePermission(p => p.role === UserRole.SUPER_ADMIN && p.status === 'Active');
  app.get('/api/ai/text-intake/status', pilotPermission, safeTextIntake.status);
  app.post('/api/ai/text-intake', pilotPermission, safeTextIntake.handle);
  app.use(
    '/api/ai/assistant',
    createAiRouter({
      authMiddleware: requirePermission(
        (p) =>
          p.tokenVerified === true &&
          p.status === 'Active' &&
          isStaffRole(p.role) &&
          p.role !== UserRole.READ_ONLY,
        'TLC AI Assistant is restricted to active authorized TLC staff.'
      ),
      extractShareIntakeAuthMiddleware: requirePermission(
        (p) =>
          p.tokenVerified === true &&
          p.status === 'Active' &&
          canSubmitProperty(p.role, p.status),
        'Share intake AI extraction is restricted to active Owners, Brokers, Developers, and TLC staff.'
      ),
      getRateLimitKey: (req) => req.principal?.id || req.ip || 'staff',
      getExistingInventory: async () => (db.isConfigured() ? db.listProperties().catch(() => []) : []),
      getExistingProjects: async () => (db.isConfigured() ? db.listProjects().catch(() => []) : []),
    })
  );

  const getDeveloperAssignedProjectIds = async (userId: string): Promise<string[]> => {
    const cleanUserId = String(userId || '').trim();
    if (!cleanUserId) return [];
    const ids = new Set<string>();
    try {
      const effective = await listEffectiveCommercialProjects();
      for (const proj of effective) {
        const authIds = Array.isArray((proj as { authorizedAccountIds?: unknown }).authorizedAccountIds)
          ? ((proj as { authorizedAccountIds?: string[] }).authorizedAccountIds ?? [])
          : [];
        const submittedBy = (proj as { submittedById?: string }).submittedById;
        if (authIds.includes(cleanUserId) || submittedBy === cleanUserId) {
          ids.add(proj.id);
        }
      }
    } catch {
      // ignore directory errors
    }
    if (waIntakePool) {
      try {
        const res = await waIntakePool.query(
          `SELECT project_id FROM public.developer_project_assignments WHERE user_id = $1 AND active = true`,
          [cleanUserId]
        );
        for (const row of res.rows) {
          if (row.project_id) ids.add(String(row.project_id));
        }
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code !== '42P01') {
          // Table missing in staging/test is expected; ignore other read errors safely
        }
      }
    }
    return Array.from(ids);
  };

  app.get(
    '/api/developer/assigned-projects',
    requirePermission(
      (p) =>
        p.tokenVerified === true &&
        p.status === 'Active' &&
        (p.role === UserRole.DEVELOPER || isStaffRole(p.role)),
      'Assigned project lookup is restricted to active Developers and TLC staff.'
    ),
    async (req, res) => {
      try {
        const projectIds = await getDeveloperAssignedProjectIds(req.principal!.id);
        res.setHeader('Cache-Control', 'private, no-store');
        res.json({ ok: true, projectIds });
      } catch {
        res.status(500).json({ ok: false, error: 'Failed to resolve assigned projects.' });
      }
    }
  );

  app.get(
    '/api/admin/whatsapp-intake/queue',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && isStaffRole(p.role),
      'WhatsApp Intake Review Queue is restricted to authorized TLC staff.'
    ),
    async (req, res) => {
      try {
        const limit = Number(req.query.limit ?? 50);
        const items = await waIntakeQueueStore.listRecent(Number.isFinite(limit) ? limit : 50);
        res.setHeader('Cache-Control', 'private, no-store');
        res.json({ ok: true, items });
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === '42P01') {
          res.setHeader('Cache-Control', 'private, no-store');
          res.json({ ok: true, items: [], migrationPending: true });
          return;
        }
        res.status(500).json({ error: 'Failed to load WhatsApp intake queue.' });
      }
    }
  );

  app.delete(
    '/api/admin/whatsapp-intake/queue/:id',
    requirePermission(
      (p) =>
        p.tokenVerified === true &&
        p.status === 'Active' &&
        isStaffRole(p.role) &&
        p.role !== UserRole.READ_ONLY,
      'Deleting WhatsApp Intake Queue records is restricted to active TLC staff.'
    ),
    async (req, res) => {
      try {
        const id = String(req.params.id || '').trim();
        if (!id) {
          res.status(400).json({ error: 'Queue item id is required.' });
          return;
        }
        const deleted = await waIntakeQueueStore.deleteById(id);
        if (!deleted) {
          res.status(404).json({ error: 'Queue record not found.' });
          return;
        }
        res.setHeader('Cache-Control', 'private, no-store');
        res.json({ ok: true, deleted: true });
      } catch {
        res.status(500).json({ error: 'Failed to delete WhatsApp intake queue record.' });
      }
    }
  );

  app.post(
    '/api/admin/whatsapp-intake/queue/:id/mark-published',
    requirePermission(
      (p) =>
        p.tokenVerified === true &&
        p.status === 'Active' &&
        isStaffRole(p.role) &&
        p.role !== UserRole.READ_ONLY,
      'Updating WhatsApp Intake Queue records is restricted to active TLC staff.'
    ),
    async (req, res) => {
      try {
        const id = String(req.params.id || '').trim();
        const liveUrl = String(req.body?.liveUrl || '').trim();
        if (!id || !liveUrl) {
          res.status(400).json({ error: 'Queue item id and liveUrl are required.' });
          return;
        }
        const result = await markQueueRowPublishedAndNotify({
          id,
          title: typeof req.body?.title === 'string' ? req.body.title : null,
          liveUrl,
          linkedProjectId:
            typeof req.body?.linkedProjectId === 'string' ? req.body.linkedProjectId : undefined,
          linkedUnitId:
            typeof req.body?.linkedUnitId === 'string' ? req.body.linkedUnitId : undefined,
          queueStore: waIntakeQueueStore,
          mediaAdapter: createMetaCloudMediaAdapter({ serverConfig: config }),
        });
        if (!result.ok) {
          res.status(result.notFound ? 404 : 500).json({ error: 'Queue record not found.' });
          return;
        }
        res.setHeader('Cache-Control', 'private, no-store');
        res.json({
          ok: true,
          notificationSent: result.notificationSent,
          alreadyNotified: result.alreadyNotified,
          row: result.row,
        });
      } catch {
        res.status(500).json({ error: 'Failed to mark WhatsApp intake queue record published.' });
      }
    }
  );

  if (deps.publicationCandidate) {
    if (config.isProduction !== false || process.env.NODE_ENV === 'production' || deps.operationalSourceReader)
      throw new Error('Publication candidate requires isolated non-production configuration');
    mountCandidate(app, createSuperAdminRuntime(deps.publicationCandidate.dependencies), deps.publicationCandidate);
  } else if (deps.operationalSourceReader) {
    app.use(OPERATIONAL_DASHBOARD_PATH, createOperationalDashboardRouter(deps.operationalSourceReader));
  }
  app.post('/api/traffic', async (req,res) => {
    const values = parseTraffic(req);
    if (!values || (req.accessToken && !req.principal) || (req.principal && isStaffRole(req.principal.role))) { res.sendStatus(204); return; }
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
  // Lightweight keep-alive probe for UptimeRobot (zero DB queries).
  app.get('/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).type('text/plain').send('ok');
  });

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

    const releaseCommit = resolveSafeReleaseCommit();
    res.json({
      ok: true,
      service: 'the-leasing-company-api',
      releaseCommit,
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
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'Database schema diagnostics are restricted to authorized active TLC Admins.'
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
    '/api/admin/egress-telemetry',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'Egress telemetry diagnostics are restricted to authorized active TLC Admins.'
    ),
    (_req, res) => {
      res.set('Cache-Control', 'private, no-store');
      const telemetry = db.getEgressTelemetry?.() ?? telemetryCollector.snapshot();
      res.json({ ok: true, telemetry });
    }
  );

  let adminDashboardSummaryCache: { expiresAt: number; payload: Record<string, unknown> } | null = null;

  app.get(
    '/api/admin/dashboard-summary',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && isStaffRole(p.role),
      'Admin operations dashboard summary is restricted to authorized active TLC staff.'
    ),
    async (req, res) => {
      try {
        const bypassCache = req.query.fresh === '1' || process.env.NODE_ENV === 'test';
        if (!bypassCache && adminDashboardSummaryCache && adminDashboardSummaryCache.expiresAt > Date.now()) {
          res.setHeader('Cache-Control', 'private, max-age=30, stale-while-revalidate=60');
          res.json(adminDashboardSummaryCache.payload);
          return;
        }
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

        if (!databaseProjectAuthority && masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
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

        const [
          publicCount,
          allPropsForPending,
          allBrokersForPending,
          allCentralMediaForPending,
          allProjectsForPending,
          allDevClaimsForPending,
          allNewProjReqsForPending,
          allSourcingIntakesForPending,
          waQueueRows,
        ] = await Promise.all([
          typeof publicDb.listProperties === 'function'
            ? publicDb.listProperties()
                .then(rows => rows.filter(isVerifiedPublicAvailable).length)
                .catch(() => null)
            : Promise.resolve(null),
          typeof db.listProperties === 'function' ? db.listProperties().catch(() => []) : Promise.resolve([]),
          typeof db.listBrokerProfiles === 'function' ? db.listBrokerProfiles().catch(() => []) : Promise.resolve([]),
          typeof db.listCentralMedia === 'function' ? db.listCentralMedia().catch(() => []) : Promise.resolve([]),
          typeof db.listProjects === 'function' ? loadAllEffectiveCommercialProjectsForPortals().catch(() => []) : Promise.resolve([]),
          listAllDeveloperClaimsRef ? listAllDeveloperClaimsRef().catch(() => []) : Promise.resolve([]),
          portalGovernance.listNewProjectRequests().catch(() => []),
          listAllSourcingIntakesRef ? listAllSourcingIntakesRef().catch(() => []) : Promise.resolve([]),
          waIntakeQueueStore.listRecent(50).catch(() => []),
        ]);

        const pendingBrokerVerifications = allBrokersForPending.filter(
          (b) =>
            b.claimStatus === 'Pending Review' ||
            b.verificationStatus === 'Pending Verification' ||
            b.membershipRequest?.status === 'Pending Admin Approval',
        ).length;
        const pendingDeveloperClaims = allDevClaimsForPending.filter(
          (c) => c.status === 'Submitted' || c.status === 'Under Review',
        ).length;
        const pendingDeveloperProposals = allProjectsForPending.filter(
          (p) => Boolean(p.pendingDeveloperProposal),
        ).length;
        const pendingNewProjectRequests =
          allNewProjReqsForPending.filter((r) => r.status === 'Pending Review').length +
          allSourcingIntakesForPending.filter((s) => s.status === 'Submitted').length +
          allProjectsForPending.filter((p) => p.publicationState === 'Under Review').length;
        const pendingPropertyApprovals = allPropsForPending.filter(
          (p) =>
            p.portfolio === 'Commercial' &&
            p.archiveStatus !== ArchiveStatus.ARCHIVED &&
            p.approvalStatus === 'Pending Review',
        ).length;
        const pendingUnitMedia = allPropsForPending.reduce(
          (sum, p) =>
            sum +
            (Array.isArray(p.mediaItems)
              ? p.mediaItems.filter((m) => m.approvalStatus === 'Pending Review').length
              : 0),
          0,
        );
        const pendingMediaApprovals =
          allCentralMediaForPending.filter(
            (m) => m.approvalStatus === 'Pending Review' || (!m.approvedForPublic && m.approvalStatus !== 'Rejected'),
          ).length + pendingUnitMedia;
        const pendingWhatsappIntake = waQueueRows.filter(
          (row) => row.status === 'needs_review' || row.status === 'queued' || row.status === 'processing',
        ).length;
        const totalPendingApprovals =
          (stats.accountsPendingApproval || 0) +
          pendingBrokerVerifications +
          pendingDeveloperClaims +
          pendingDeveloperProposals +
          pendingNewProjectRequests +
          pendingPropertyApprovals +
          pendingMediaApprovals +
          pendingWhatsappIntake;

        const payload = {
          ok: true,
          stats: {
            ...stats,
            propertiesPublished: publicCount,
            projectsTotal: liveProjects.total,
            projectsCommercial: liveProjects.commercial,
            projectsResidential: liveProjects.residential,
            pendingBrokerVerifications,
            pendingDeveloperClaims,
            pendingDeveloperProposals,
            pendingNewProjectRequests,
            pendingPropertyApprovals,
            pendingMediaApprovals,
            pendingWhatsappIntake,
            totalPendingApprovals,
          },
          projectsSource: liveProjects.source,
          masterSheetSync: syncMeta,
        };
        adminDashboardSummaryCache = { expiresAt: Date.now() + 30_000, payload };
        res.setHeader('Cache-Control', 'private, max-age=30, stale-while-revalidate=60');
        res.json(payload);
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.get(
    '/api/admin/users',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'User account management is restricted to active authorized TLC Admins and Managers.'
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
      (p) => p.tokenVerified === true && p.role === UserRole.SUPER_ADMIN && p.status === 'Active',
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
        const body = (req.body ?? {}) as {
          role?: string;
          status?: AccountStatus;
          decision?: ReviewDecisionAction;
          reason?: string;
          requestedDocuments?: string[];
        };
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

        const derivedStatus: AccountStatus | undefined =
          body.decision === 'Approved'
            ? 'Active'
            : body.decision === 'Rejected'
              ? 'Suspended'
              : body.decision === 'Documents Requested'
                ? 'Pending Approval'
                : body.status !== undefined
                  ? normalizeAccountStatus(body.status)
                  : undefined;

        const updated = await db.updateUserProfileAccess(targetUserId, {
          role: nextRole,
          status: derivedStatus,
        });
        if (!updated) {
          res.status(404).json({ ok: false, message: 'Unable to update user profile.' });
          return;
        }
        authService.invalidatePrincipalCache?.(targetUserId, updated.email);

        const reasonText = typeof body.reason === 'string' ? body.reason.trim().slice(0, 400) : '';
        const reqDocs = Array.isArray(body.requestedDocuments)
          ? body.requestedDocuments.filter((d): d is string => typeof d === 'string' && d.trim().length > 0).slice(0, 10)
          : undefined;
        const decisionAction: ReviewDecisionAction | undefined =
          body.decision ??
          (derivedStatus === 'Active' && existing.status === 'Pending Approval'
            ? 'Approved'
            : derivedStatus === 'Suspended'
              ? 'Rejected'
              : undefined);

        if (decisionAction) {
          await portalGovernance.saveReviewDecision({
            entityType: 'user_account',
            entityId: targetUserId,
            decision: decisionAction,
            reason: reasonText || (decisionAction === 'Approved' ? 'Account verified and activated by TLC Super Admin.' : 'Status updated by TLC Super Admin.'),
            requestedDocuments: reqDocs,
            reviewedBy: principal.id,
            reviewedByName: principal.name,
            reviewedAt: new Date().toISOString(),
            actorEmail: principal.email,
            actorRole: principal.role,
          });
          await portalGovernance.createNotification({
            recipientUserId: targetUserId,
            recipientRole: updated.role,
            category: 'account_verification',
            title:
              decisionAction === 'Approved'
                ? 'Account Approved & Activated'
                : decisionAction === 'Documents Requested'
                  ? 'Additional Verification Documents Requested'
                  : 'Account Verification Update',
            message:
              reasonText ||
              (decisionAction === 'Approved'
                ? `Your ${updated.role} account is now Active on The Leasing Company.`
                : decisionAction === 'Documents Requested'
                  ? `Please upload the requested verification documents: ${(reqDocs || ['MahaRERA / Company KYC']).join(', ')}.`
                  : 'Your account verification request was declined or suspended. Contact TLC Desk (+91 9766880099).'),
            status: decisionAction,
            actionRoute: 'settings',
            entityType: 'user_account',
            entityId: targetUserId,
            actorId: principal.id,
            actorEmail: principal.email,
            actorRole: principal.role,
          });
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
            ...(decisionAction ? { decision: decisionAction } : {}),
            ...(reasonText ? { reason: reasonText } : {}),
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

  // Self-profile update for authenticated users (Broker, Developer, Owner, Client, Staff) — never elevates role/status
  // PATCH /api/auth/profile is registered once below (validated + audited, TLC-DEV03-P010).

  // Persistent User Notifications (Broker, Developer, Owner, Client, Super Admin)
  app.get('/api/notifications', requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const items = await portalGovernance.listNotificationsForUser(principal.id, principal.role);
      res.json({
        ok: true,
        notifications: items,
        unreadCount: items.filter((n) => !n.read).length,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/notifications/:id/read', requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ ok: false, message: 'Notification ID is required.' });
        return;
      }
      await portalGovernance.markNotificationRead(id, principal.id);
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // New Project Requests (Broker, Developer, Owner, Property Upload -> Super Admin Review -> Auto Draft + Association)
  app.get('/api/projects/requests', requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      if (!principal.tokenVerified || principal.status === 'Suspended') {
        res.status(403).json({ ok: false, message: 'Authenticated account required.' });
        return;
      }
      const isStaff = principal.status === 'Active' && isApprovalRole(principal.role);
      const requests = await portalGovernance.listNewProjectRequests(
        isStaff ? undefined : { submittedById: principal.id },
      );
      res.json({ ok: true, requests });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/projects/requests', requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      if (
        !principal.tokenVerified ||
        principal.status === 'Suspended' ||
        ![
          UserRole.DEVELOPER,
          UserRole.BROKER,
          UserRole.OWNER,
          UserRole.SUPER_ADMIN,
          UserRole.ADMIN,
          UserRole.COMMERCIAL_MANAGER,
          UserRole.INVENTORY_MANAGER,
          UserRole.SALES_EXECUTIVE,
        ].includes(principal.role)
      ) {
        res.status(403).json({ ok: false, message: 'Only registered commercial partners or staff can request a new project.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const officialName = typeof body.officialName === 'string' ? body.officialName.trim().slice(0, 160) : '';
      const locality = typeof body.locality === 'string' ? body.locality.trim().slice(0, 120) : '';
      const developerName = typeof body.developerName === 'string' ? body.developerName.trim().slice(0, 160) : (principal.company || '');
      if (!officialName || !locality) {
        res.status(400).json({ ok: false, message: 'Project name and locality are required.' });
        return;
      }
      const created = await portalGovernance.createNewProjectRequest({
        officialName,
        locality,
        developerName: developerName || 'To be confirmed by TLC',
        reraNumber: typeof body.reraNumber === 'string' && body.reraNumber.trim() ? body.reraNumber.trim().slice(0, 64) : undefined,
        category: typeof body.category === 'string' && body.category.trim() ? body.category.trim().slice(0, 80) : 'Commercial',
        subcategory: typeof body.subcategory === 'string' && body.subcategory.trim() ? body.subcategory.trim().slice(0, 80) : undefined,
        areaRange: typeof body.areaRange === 'string' && body.areaRange.trim() ? body.areaRange.trim().slice(0, 120) : undefined,
        priceRange: typeof body.priceRange === 'string' && body.priceRange.trim() ? body.priceRange.trim().slice(0, 120) : undefined,
        configurationsSummary: typeof body.configurationsSummary === 'string' && body.configurationsSummary.trim() ? body.configurationsSummary.trim().slice(0, 240) : undefined,
        note: typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 500) : undefined,
        submittedById: principal.id,
        submittedByName: principal.name,
        submittedByEmail: principal.email,
        submittedByRole: principal.role,
      });
      res.status(201).json({ ok: true, request: created });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch(
    '/api/admin/projects/requests/:id',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'Only active TLC approval staff can review new project requests.',
    ),
    async (req, res) => {
      res.setHeader('Cache-Control', 'private, no-store');
      try {
        const principal = req.principal!;
        const reqId = String(req.params.id || '').trim();
        const existing = await portalGovernance.getNewProjectRequest(reqId);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'New project request not found.' });
          return;
        }
        const body = (req.body ?? {}) as {
          decision?: ReviewDecisionAction;
          reason?: string;
          requestedDocuments?: string[];
        };
        const decision = body.decision;
        if (decision !== 'Approved' && decision !== 'Rejected' && decision !== 'Documents Requested') {
          res.status(400).json({ ok: false, message: 'decision must be Approved, Rejected, or Documents Requested.' });
          return;
        }
        const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
        if ((decision === 'Rejected' || decision === 'Documents Requested') && !reason) {
          res.status(400).json({ ok: false, message: 'A review reason or required document note is required.' });
          return;
        }
        const requestedDocuments = Array.isArray(body.requestedDocuments)
          ? body.requestedDocuments.filter((d): d is string => typeof d === 'string' && d.trim().length > 0).slice(0, 10)
          : undefined;

        let createdProjectId: string | undefined = existing.createdProjectId;
        if (decision === 'Approved' && !createdProjectId) {
          const nowIso = new Date().toISOString();
          const newDraftId = `TLC-PRJ-DRAFT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
          const draftProject: DirectoryProject = {
            id: newDraftId,
            canonicalSlug: buildCanonicalProjectSlug({
              id: newDraftId,
              officialName: existing.officialName,
              locality: existing.locality,
            }),
            officialName: existing.officialName,
            developerId: '',
            developerName: existing.developerName || 'TLC Verified Developer',
            division: 'Commercial',
            category: existing.category || 'Commercial',
            subcategory: existing.subcategory || 'Office & Retail',
            zone: 'Pune',
            locality: existing.locality,
            reraNumber: existing.reraNumber || '',
            constructionStatus: 'Under Construction',
            expectedPossession: '',
            areaRange: existing.areaRange || '',
            priceRange: existing.priceRange || '',
            configurationsSummary: existing.configurationsSummary || '',
            verificationStatus: 'Needs Review',
            publicationState: 'Draft',
            submittedById: existing.submittedById,
            authorizedAccountIds: existing.submittedByRole === UserRole.DEVELOPER ? [existing.submittedById] : [],
            updatedAt: nowIso,
          };
          try {
            await db.createProjectDraft(draftProject);
            createdProjectId = newDraftId;
          } catch {
            // Keep approval recorded even if a duplicate draft already exists
          }
        }

        const updated = await portalGovernance.updateNewProjectRequest(
          reqId,
          {
            status: decision,
            reviewReason: reason || undefined,
            requestedDocuments,
            reviewedBy: principal.id,
            reviewedByName: principal.name,
            reviewedAt: new Date().toISOString(),
            createdProjectId,
          },
          { id: principal.id, email: principal.email, role: principal.role },
        );

        await portalGovernance.createNotification({
          recipientUserId: existing.submittedById,
          recipientRole: existing.submittedByRole,
          category: 'new_project_request',
          title:
            decision === 'Approved'
              ? `New Project Approved: ${existing.officialName}`
              : decision === 'Documents Requested'
                ? `Documents Requested for ${existing.officialName}`
                : `New Project Request Declined: ${existing.officialName}`,
          message:
            reason ||
            (decision === 'Approved'
              ? `${existing.officialName} (${existing.locality}) has been approved and added to the TLC project directory draft queue.`
              : decision === 'Documents Requested'
                ? `Please provide requested project documents: ${(requestedDocuments || ['MahaRERA / Brochure']).join(', ')}.`
                : 'Your new project request was not approved.'),
          status: decision,
          actionRoute: existing.submittedByRole === UserRole.DEVELOPER ? 'project-admin' : 'upload',
          entityType: 'new_project_request',
          entityId: existing.id,
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
        });

        res.json({ ok: true, request: updated, createdProjectId });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  // =========================================================================
  // 2. HOSTINGER LOCAL POSTGRESQL AUTHENTICATION
  // =========================================================================
  // Issues a signed HttpOnly `tlc_session` cookie (SameSite=Lax) plus a rotating
  // HttpOnly `tlc_refresh` cookie backed by PostgreSQL `tlc_local_sessions`.
  const refreshCookieName = 'tlc_refresh';
  const sessionCookieName = 'tlc_session';
  const isSecureCookie = process.env.NODE_ENV === 'production';
  const refreshCookieOptions = {
    httpOnly: true,
    secure: isSecureCookie,
    sameSite: 'lax' as const,
    path: '/api/auth',
  };
  const sessionCookieOptions = {
    httpOnly: true,
    secure: isSecureCookie,
    sameSite: 'lax' as const,
    path: '/',
  };
  const loginAttempts = new Map<string, { count: number; resetAt: number }>();
  const LOGIN_WINDOW_MS = 15 * 60 * 1000;
  const LOGIN_MAX_FAILURES = 10;
  const readRefreshCookie = (req: Request) => {
    const part = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(refreshCookieName + '='));
    if (!part) return '';
    try { return decodeURIComponent(part.slice(refreshCookieName.length + 1)); } catch { return ''; }
  };
  const sendSession = (res: Response, result: AuthServiceResult<Partial<SessionPayload>>) => {
    if (result.ok && result.data?.accessToken && result.data.principal) {
      res.cookie(sessionCookieName, result.data.accessToken, {
        ...sessionCookieOptions,
        maxAge: 24 * 60 * 60 * 1000,
      });
    }
    if (result.ok && result.data?.refreshToken && result.data.accessToken && result.data.principal) {
      res.cookie(refreshCookieName, result.data.refreshToken, {
        ...refreshCookieOptions,
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
    }
    // The refresh token must never be exposed in the browser JSON response.
    const { refreshToken: _privateRefreshToken, ...publicData } = result.data || {};
    const minimalUser = result.data?.principal
      ? {
          id: result.data.principal.id,
          email: result.data.principal.email,
          name: result.data.principal.name,
          role: result.data.principal.role,
        }
      : undefined;
    res.status(result.statusCode).json({
      ...result,
      data: result.data ? { ...publicData, ...(minimalUser ? { user: minimalUser } : {}) } : undefined,
    });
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
      if (result.statusCode === 401 || result.statusCode === 403) {
        res.clearCookie(refreshCookieName, refreshCookieOptions);
        res.clearCookie(sessionCookieName, sessionCookieOptions);
      }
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
      const normEmail = String(email ?? '').trim().toLowerCase();
      const attemptKey = `${req.ip || 'ip'}:${normEmail}`;
      const now = Date.now();
      const entry = loginAttempts.get(attemptKey);
      if (entry && now < entry.resetAt && entry.count >= LOGIN_MAX_FAILURES) {
        res.status(429).json({
          ok: false,
          statusCode: 429,
          message: 'Too many failed login attempts. Please wait 15 minutes and try again.',
        });
        return;
      }

      const result = await authService.signInWithPassword(
        normEmail,
        String(password ?? ''),
        Boolean(requireStaff)
      );
      if (!result.ok && result.statusCode === 401) {
        const nextCount = entry && now < entry.resetAt ? entry.count + 1 : 1;
        loginAttempts.set(attemptKey, { count: nextCount, resetAt: now + LOGIN_WINDOW_MS });
        await new Promise((r) => setTimeout(r, Math.min(1200, nextCount * 150)));
      } else if (result.ok) {
        loginAttempts.delete(attemptKey);
      }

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

  const RESEND_COOLDOWN_MS = 60_000;
  const resendCooldowns = new Map<string, number>();
  const VALID_PUBLIC_ROLE_INPUTS = new Set<string>([
    'client',
    'registered client',
    'buyer',
    'tenant',
    'owner',
    'property owner',
    'landlord',
    'broker',
    'channel_partner',
    'developer',
    'builder',
  ]);
  const isValidEmailAddress = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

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
        deferredOnboarding?: boolean;
      };
      const deferredOnboarding = Boolean(body.deferredOnboarding);
      const requestedRole = deferredOnboarding ? UserRole.CLIENT : normalizeRole(body.role);
      const redirectOrigin = resolveRequestOrigin(req, config);
      const signupResult = await authService.registerUser({
        name: String(body.name ?? ''),
        email: String(body.email ?? ''),
        phone: String(body.phone ?? ''),
        role: requestedRole,
        password: String(body.password ?? ''),
        company: body.company ? String(body.company) : undefined,
        reraNumber: body.reraNumber ? String(body.reraNumber) : undefined,
        deferredOnboarding,
        redirectOrigin,
      });
      const result = await confirmRegistrationProfile(signupResult, async profile => {
        const saved = await db.upsertUserProfile(profile);
        return saved ? db.getUserProfileById(profile.userId) : null;
      });
      if (result.ok && result.data?.principal) {
        const p = result.data.principal;
        await db.recordAuditLog({
          actorId: p.id,
          actorEmail: p.email,
          actorRole: p.role,
          action: p.role === UserRole.BROKER ? 'BROKER_REGISTERED' : 'USER_REGISTERED',
          resourceType: 'user_profile',
          resourceId: p.id,
          metadata: {
            company: p.company ?? null,
            reraNumber: p.reraNumber ?? null,
            deferredOnboarding,
          },
        });
        await db.recordAuditLog({
          actorId: p.id,
          actorEmail: p.email,
          actorRole: p.role,
          action: 'NEW_USER_REGISTRATION_NOTIFICATION',
          resourceType: 'admin_notification',
          resourceId: p.id,
          metadata: {
            role: p.role,
            status: p.status,
            name: p.name,
            deferredOnboarding,
            notifyChannel: 'admin_inbox',
          },
        });
      }
      sendSession(res, result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/resend-verification', async (req, res) => {
    try {
      const cleanEmail = String((req.body as { email?: unknown } | undefined)?.email ?? '')
        .trim()
        .toLowerCase();
      if (!isValidEmailAddress(cleanEmail)) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_EMAIL',
          message: 'Enter a valid email address.',
        });
        return;
      }
      if (!authService.resendVerificationEmail) {
        res.status(503).json({
          ok: false,
          code: 'VERIFICATION_RESEND_UNAVAILABLE',
          message: 'Email verification resend is temporarily unavailable.',
        });
        return;
      }

      const now = Date.now();
      if (resendCooldowns.size > 5000) {
        for (const [key, expiresAt] of resendCooldowns.entries()) {
          if (expiresAt <= now) resendCooldowns.delete(key);
        }
      }
      const key = crypto.createHash('sha256').update(cleanEmail).digest('hex');
      const until = resendCooldowns.get(key) ?? 0;
      if (until > now) {
        const retryAfterSeconds = Math.max(1, Math.ceil((until - now) / 1000));
        res.set('Retry-After', String(retryAfterSeconds));
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          retryAfterSeconds,
          message: `Please wait ${retryAfterSeconds}s before requesting another verification email.`,
        });
        return;
      }

      const redirectOrigin = resolveRequestOrigin(req, config);
      const result = await authService.resendVerificationEmail(cleanEmail, redirectOrigin);
      if (result.ok) {
        resendCooldowns.set(key, Date.now() + RESEND_COOLDOWN_MS);
      }
      res.status(result.statusCode).json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post(
    '/api/auth/onboarding',
    requirePermission((p) => p.tokenVerified === true, 'Authentication required.'),
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      try {
        const principal = req.principal!;
        if (principal.status !== 'Active' || !principal.needsOnboarding) {
          res.status(409).json({
            ok: false,
            code: 'ONBOARDING_ALREADY_COMPLETED',
            message: 'Onboarding has already been completed for this account.',
          });
          return;
        }

        const existing = await db.getUserProfileById(principal.id);
        if (
          existing &&
          (existing.role !== UserRole.CLIENT ||
            existing.status !== 'Active' ||
            (existing.phone || '').replace(/\D/g, '').length > 0)
        ) {
          res.status(409).json({
            ok: false,
            code: 'ONBOARDING_ALREADY_COMPLETED',
            message: 'Onboarding has already been completed for this account.',
          });
          return;
        }

        const body = (req.body ?? {}) as {
          role?: unknown;
          name?: unknown;
          phone?: unknown;
          company?: unknown;
          reraNumber?: unknown;
        };
        const rawRoleStr = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';
        const requestedRole = normalizeRole(body.role);
        if (!isAllowedPublicRegistrationRole(requestedRole)) {
          res.status(403).json({
            ok: false,
            code: 'PRIVILEGE_ESCALATION_BLOCKED',
            message: 'Internal Admin and Staff roles cannot be selected during onboarding.',
          });
          return;
        }
        if (!rawRoleStr || !VALID_PUBLIC_ROLE_INPUTS.has(rawRoleStr)) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_ROLE',
            message: 'Select a valid account role to continue.',
          });
          return;
        }

        const cleanName = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
        const phoneDigits = typeof body.phone === 'string' ? body.phone.replace(/\D/g, '').slice(-10) : '';
        const cleanCompany = typeof body.company === 'string' ? body.company.trim().slice(0, 140) : '';
        const needsCompany =
          requestedRole === UserRole.BROKER || requestedRole === UserRole.DEVELOPER;
        const cleanRera =
          needsCompany && typeof body.reraNumber === 'string'
            ? body.reraNumber.trim().slice(0, 60)
            : '';

        if (cleanName.length < 2) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_NAME',
            message: 'Enter your full name to complete setup.',
          });
          return;
        }
        if (phoneDigits.length !== 10 || !/^[6-9]\d{9}$/.test(phoneDigits)) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_PHONE',
            message: 'Enter a valid 10-digit Indian mobile number.',
          });
          return;
        }
        if (needsCompany && cleanCompany.length < 2) {
          res.status(400).json({
            ok: false,
            code: 'COMPANY_REQUIRED',
            message: `Enter your ${requestedRole === UserRole.DEVELOPER ? 'company or developer' : 'firm or brokerage'} name.`,
          });
          return;
        }

        const needsApproval =
          requestedRole === UserRole.OWNER ||
          requestedRole === UserRole.BROKER ||
          requestedRole === UserRole.DEVELOPER;
        const nextStatus: AccountStatus = needsApproval ? 'Pending Approval' : 'Active';

        const profileInput = {
          userId: principal.id,
          email: existing?.email ?? principal.email,
          name: cleanName,
          phone: phoneDigits,
          role: requestedRole,
          status: nextStatus,
          company: cleanCompany || undefined,
          reraNumber: cleanRera || undefined,
        };

        let saved: UserProfileRecord | null = null;
        if (existing) {
          if (!db.completeUserOnboarding) {
            res.status(503).json({
              ok: false,
              code: 'ONBOARDING_UNAVAILABLE',
              message: 'Onboarding could not be completed right now. Please try again shortly.',
            });
            return;
          }
          saved = await db.completeUserOnboarding(profileInput);
          if (!saved) {
            res.status(409).json({
              ok: false,
              code: 'ONBOARDING_ALREADY_COMPLETED',
              message: 'Onboarding has already been completed for this account.',
            });
            return;
          }
        } else {
          const inserted = await db.upsertUserProfile(profileInput);
          saved = inserted ? await db.getUserProfileById(principal.id) : null;
          if (!saved) {
            res.status(503).json({
              ok: false,
              code: 'ONBOARDING_SAVE_FAILED',
              message: 'Could not save your profile right now. Please try again.',
            });
            return;
          }
        }

        const updatedPrincipal = {
          ...principal,
          name: saved.name,
          phone: saved.phone,
          role: normalizeRole(saved.role),
          status: saved.status,
          company: saved.company,
          reraNumber: saved.reraNumber,
          needsOnboarding: false,
        };

        await db.recordAuditLog({
          actorId: updatedPrincipal.id,
          actorEmail: updatedPrincipal.email,
          actorRole: updatedPrincipal.role,
          action: 'ONBOARDING_COMPLETED',
          resourceType: 'user_profile',
          resourceId: updatedPrincipal.id,
          metadata: {
            role: updatedPrincipal.role,
            status: updatedPrincipal.status,
            company: updatedPrincipal.company ?? null,
            reraNumber: updatedPrincipal.reraNumber ?? null,
          },
        });
        await db.recordAuditLog({
          actorId: updatedPrincipal.id,
          actorEmail: updatedPrincipal.email,
          actorRole: updatedPrincipal.role,
          action: 'NEW_USER_REGISTRATION_NOTIFICATION',
          resourceType: 'admin_notification',
          resourceId: updatedPrincipal.id,
          metadata: {
            role: updatedPrincipal.role,
            status: updatedPrincipal.status,
            name: updatedPrincipal.name,
            notifyChannel: 'admin_inbox',
          },
        });

        res.json({
          ok: true,
          message: needsApproval
            ? `Profile saved as ${updatedPrincipal.role}. Your account is pending TLC verification.`
            : `Welcome ${updatedPrincipal.name}! Your account is ready.`,
          data: { principal: updatedPrincipal },
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.patch(
    '/api/auth/profile',
    requirePermission(
      (p) => p.tokenVerified === true && p.status !== 'Suspended',
      'Active authenticated account required.',
    ),
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      try {
        const principal = req.principal!;
        const body = (req.body ?? {}) as {
          name?: unknown;
          phone?: unknown;
          company?: unknown;
          reraNumber?: unknown;
        };
        const existing = await db.getUserProfileById(principal.id);
        let cleanName = existing?.name ?? principal.name;
        if (body.name !== undefined) {
          if (typeof body.name !== 'string' || body.name.trim().length < 2) {
            res.status(400).json({ ok: false, code: 'INVALID_NAME', message: 'Enter your full name (at least 2 characters).' });
            return;
          }
          cleanName = body.name.trim().slice(0, 120);
        }

        let cleanPhone = existing?.phone ?? principal.phone;
        if (body.phone !== undefined) {
          if (typeof body.phone !== 'string') {
            res.status(400).json({ ok: false, code: 'INVALID_PHONE', message: 'Enter a valid 10-digit Indian mobile number.' });
            return;
          }
          const digits = body.phone.replace(/\D/g, '');
          const normalized =
            digits.length === 12 && digits.startsWith('91')
              ? digits.slice(2)
              : digits.length === 11 && digits.startsWith('0')
                ? digits.slice(1)
                : digits;
          if (!normalized) {
            cleanPhone = '';
          } else if (!/^[6-9]\d{9}$/.test(normalized)) {
            res.status(400).json({ ok: false, code: 'INVALID_PHONE', message: 'Enter a valid 10-digit Indian mobile number.' });
            return;
          } else {
            cleanPhone = normalized;
          }
        }

        const cleanCompany =
          typeof body.company === 'string'
            ? body.company.trim().slice(0, 140) || undefined
            : existing?.company ?? principal.company;
        const cleanRera =
          typeof body.reraNumber === 'string'
            ? body.reraNumber.trim().slice(0, 60) || undefined
            : existing?.reraNumber ?? principal.reraNumber;

        const saved = await db.upsertUserProfile({
          userId: principal.id,
          email: existing?.email ?? principal.email,
          name: cleanName,
          phone: cleanPhone ?? '',
          role: existing?.role ?? principal.role,
          status: existing?.status ?? principal.status,
          company: cleanCompany,
          reraNumber: cleanRera,
        });
        if (!saved) {
          res.status(503).json({ ok: false, message: 'Could not save profile updates.' });
          return;
        }
        await db
          .recordAuditLog({
            actorId: principal.id,
            actorEmail: principal.email,
            actorRole: principal.role,
            action: 'ACCOUNT_PROFILE_UPDATED',
            resourceType: 'user_profile',
            resourceId: principal.id,
            metadata: {
              updatedFields: Object.keys(body).filter((k) =>
                ['name', 'phone', 'company', 'reraNumber'].includes(k),
              ),
            },
          })
          .catch(() => undefined);
        const updated = await db.getUserProfileById(principal.id);
        res.json({ ok: true, user: updated, profile: updated });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.post(
    '/api/auth/deletion-request',
    requirePermission(
      (p) => p.tokenVerified === true && p.status !== 'Suspended',
      'Active authenticated account required.',
    ),
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      try {
        const principal = req.principal!;
        if (principal.role === UserRole.SUPER_ADMIN) {
          res.status(400).json({
            ok: false,
            code: 'SUPER_ADMIN_SELF_DELETE_BLOCKED',
            message: 'Super Admin accounts cannot submit self-deletion requests.',
          });
          return;
        }
        const body = (req.body ?? {}) as { reason?: unknown };
        const reason =
          typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
        const requestId = `delreq_${crypto.randomUUID()}`;
        const requestedAt = new Date().toISOString();
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'ACCOUNT_DELETION_REQUESTED',
          resourceType: 'user_profile',
          resourceId: principal.id,
          metadata: {
            requestId,
            requestedAt,
            reason: reason || 'User requested account deletion review',
            status: 'Pending Admin Review',
          },
        });
        res.status(201).json({
          ok: true,
          data: {
            requestId,
            status: 'Pending Admin Review' as const,
            requestedAt,
            message: 'Your account deletion request has been logged for TLC Admin review.',
          },
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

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

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const p = req.principal!;
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({
      ok: true,
      user: {
        id: p.id,
        email: p.email,
        name: p.name,
        role: p.role,
      },
      principal: p,
    });
  });

  app.get('/api/auth/session', requireAuth, (req, res) => {
    res.json({
      ok: true,
      principal: req.principal,
    });
  });

  app.post('/api/auth/logout', async (req, res) => {
    if (req.headers['sec-fetch-site'] === 'cross-site') { res.status(403).json({ ok: false }); return; }
    const refreshToken = readRefreshCookie(req);
    if (refreshToken && req.headers['x-requested-with'] !== 'TLC-Session') {
      res.status(403).json({ok:false,message:'Invalid session request.'}); return;
    }
    res.clearCookie(refreshCookieName, refreshCookieOptions);
    res.clearCookie(sessionCookieName, sessionCookieOptions);
    try {
      const result = await authService.signOut(req.accessToken,refreshToken);
      res.status(result.statusCode).json(result);
    } catch {
      res.status(503).json({ok:false,code:'LOGOUT_UNCONFIRMED',message:'Local session cleared, but server sign-out could not be confirmed.'});
    }
  });

  // =========================================================================
  // 3. LIVE INVENTORY ENDPOINTS (PUBLIC / REVERIFICATION / ADMIN VAULT)
  // =========================================================================

  // Tier 1: Public Verified Available Inventory (Strictly Sanitized)
  app.get('/api/public/photos/:id/:mediaId', async (req, res) => {
    try {
      const propId = String(req.params.id || '').trim();
      const mediaId = String(req.params.mediaId || '').trim();
      const cacheKey = `${propId}:${mediaId}`;
      const image = await publicPhotosBinaryCache.getOrLoad(cacheKey, async () => {
        const item = await publicDb.getPropertyByIdOrCode(propId);
        const media = item?.mediaItems?.find((m) => m.id === mediaId);
        if (
          !item ||
          item.id !== propId ||
          !isVerifiedPublicAvailable(item) ||
          !media ||
          !isApprovedPropertyMedia(item, media)
        ) {
          return null;
        }
        return decodeDataImageUrl(media.url) ?? null;
      });
      if (!image) {
        res.set('Cache-Control', 'no-store');
        res.sendStatus(404);
        return;
      }
      res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
      res.type(image.contentType).send(image.buffer);
    } catch (err) { handleRouteError(res, err); }
  });

  // Public binary serving for approved project/tower central media (eliminates 8 MB inline base64 JSON payloads)
  app.get('/api/public/central-media/:mediaId', async (req, res) => {
    try {
      const mediaId = decodeURIComponent(String(req.params.mediaId || '')).trim();
      if (!mediaId) {
        res.set('Cache-Control', 'no-store');
        res.sendStatus(404);
        return;
      }
      const resolved = await publicCentralMediaBinaryCache.getOrLoad(mediaId, async () => {
        const media =
          typeof db.getCentralMediaById === 'function'
            ? await db.getCentralMediaById(mediaId)
            : (await db.listCentralMedia()).find((m) => m.id === mediaId) ?? null;
        if (
          !media ||
          media.approvedForPublic !== true ||
          media.approvalStatus !== 'Approved' ||
          Boolean(media.propertyId) ||
          Boolean(media.propertyCode) ||
          !(media.scope === 'PROJECT' || (media.scope === 'TOWER' && Boolean(media.towerName?.trim()))) ||
          !media.url
        ) {
          return null;
        }
        if (media.projectId && db.isConfigured() && typeof db.listProjects === 'function') {
          const projects = await listEffectiveCommercialProjects().catch(() => [] as DirectoryProject[]);
          if (projects.length > 0) {
            const targetProject = projects.find((p) => p.id === media.projectId);
            if (
              !targetProject ||
              targetProject.division !== 'Commercial' ||
              isPrivateProjectDraft(targetProject) ||
              !isProjectPubliclyVisible(targetProject as any)
            ) {
              return null;
            }
          }
        }
        if (media.url.startsWith('data:image/')) {
          const decoded = decodeDataImageUrl(media.url);
          return decoded ? { kind: 'binary' as const, ...decoded } : null;
        }
        if (/^https:\/\//i.test(media.url)) {
          return { kind: 'redirect' as const, url: media.url };
        }
        return null;
      });

      if (!resolved) {
        res.set('Cache-Control', 'no-store');
        res.sendStatus(404);
        return;
      }
      if (resolved.kind === 'redirect') {
        res.set('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
        res.redirect(302, resolved.url);
        return;
      }
      res.set('Cache-Control', 'public, max-age=31536000, immutable');
      res.type(resolved.contentType).send(resolved.buffer);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/admin/listing-editor/:id', requirePermission(
    p => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role) && canViewConfidentialVault(p.role, p.status)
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

  // Submitter-scoped full property editor GET (returns submitter's own fields & pending media so Edit never wipes data)
  app.get('/api/properties/:id/editor', requireAuth, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      if (!principal.tokenVerified || principal.status === 'Suspended') {
        res.status(403).json({ ok: false, message: 'Authenticated account required.' });
        return;
      }
      const item = await db.getPropertyByIdOrCode(String(req.params.id));
      if (!item || item.id !== req.params.id) {
        res.status(404).json({ ok: false, message: 'Listing not found.' });
        return;
      }
      const isApprover = principal.status === 'Active' && isApprovalRole(principal.role);
      const isSubmitter = Boolean(item.submittedById && item.submittedById === principal.id);
      if (!isApprover && !isSubmitter) {
        res.status(403).json({ ok: false, message: 'You can only edit your own submitted listings.' });
        return;
      }
      res.json({
        ok: true,
        item: {
          ...item,
          adminFollowUpAt: undefined,
          images: item.mediaItems?.length ? [] : item.images,
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Dedicated submitter/admin Archive & Restore endpoint (preserves sanitizeNonAdminPropertyPayload immutability)
  app.post('/api/properties/:id/archive', requireAuth, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      if (!principal.tokenVerified || principal.status !== 'Active') {
        res.status(403).json({ ok: false, message: 'Active authenticated account required.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      const existing = await db.getPropertyByIdOrCode(id);
      if (!existing || existing.id !== id) {
        res.status(404).json({ ok: false, message: 'Listing not found.' });
        return;
      }
      const isApprover = isApprovalRole(principal.role);
      const isSubmitter = Boolean(existing.submittedById && existing.submittedById === principal.id);
      if (!isApprover && !isSubmitter) {
        res.status(403).json({ ok: false, message: 'You can only archive or restore your own listings.' });
        return;
      }
      const action = req.body?.archive === false ? 'restore' : 'archive';
      const today = new Date().toISOString().slice(0, 10);
      const updated: PropertyItem =
        action === 'archive'
          ? {
              ...existing,
              archiveStatus: ArchiveStatus.ARCHIVED,
              lastUpdated: today,
            }
          : {
              ...existing,
              archiveStatus: ArchiveStatus.ACTIVE,
              verificationStatus: isApprover ? existing.verificationStatus : VerificationStatus.PENDING,
              approvalStatus: isApprover ? existing.approvalStatus : 'Pending Review',
              lastUpdated: today,
            };
      if (action === 'restore' && principal.role === UserRole.BROKER && !isCountableActiveBrokerListing(existing) && isCountableActiveBrokerListing(updated)) {
        const limitOverride = await resolveBrokerQuotaLimit(principal.id);
        const quota = evaluateBrokerListingQuota(await db.listProperties(), principal.id, 1, limitOverride);
        if (!quota.allowed) {
          res.status(403).json({
            ok: false,
            code: 'BROKER_FREE_LISTING_LIMIT_REACHED',
            message: `Your broker plan limit (${quota.activeCount}/${quota.freeLimit} active listings) is reached. Archive or close another listing first.`,
            quota,
          });
          return;
        }
      }
      const saved = await db.commitPropertyChange(existing, updated, {
        actorId: principal.id,
        actorEmail: principal.email,
        actorRole: principal.role,
        action: action === 'archive' ? 'ARCHIVE_PROPERTY' : 'RESTORE_PROPERTY',
        resourceType: 'property',
        resourceId: existing.id,
        metadata: {
          propertyCode: updated.propertyCode,
          archiveStatus: updated.archiveStatus,
          approvalStatus: updated.approvalStatus,
        },
      });
      if (!saved) {
        res.status(409).json({ ok: false, message: 'Listing changed concurrently. Reload and try again.' });
        return;
      }
      db.invalidateEgressCache?.('properties');
      res.json({ ok: true, item: isApprover ? saved : { ...projectPublicProperty(saved), submittedById: principal.id, archiveStatus: saved.archiveStatus, approvalStatus: saved.approvalStatus } });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  const loadProjectCoverMap = async (): Promise<Map<string, string>> => {
    const coverMap = new Map<string, string>();
    try {
      const projects = await db.listProjects();
      for (const proj of projects) {
        if (!proj?.id) continue;
        const projMedia = (proj as { mediaItems?: Array<{ url?: string; approvedForPublic?: boolean; approvalStatus?: string }> }).mediaItems;
        const rawCover =
          (typeof proj.coverImageUrl === 'string' && proj.coverImageUrl.trim()) ||
          (Array.isArray(projMedia)
            ? projMedia.find(
                (m) =>
                  m &&
                  typeof m.url === 'string' &&
                  m.url.trim().length > 0 &&
                  !m.url.startsWith('data:image/') &&
                  m.approvedForPublic === true &&
                  m.approvalStatus === 'Approved'
              )?.url
            : undefined);
        if (rawCover && !rawCover.startsWith('data:image/')) {
          coverMap.set(proj.id, rawCover.trim());
        }
      }
    } catch {
      // Non-blocking: cards still render unit images or minimalist placeholder
    }
    return coverMap;
  };

  app.get('/api/properties/public', async (req, res) => {
    try {
      res.vary('Authorization');
      const principal = req.principal;
      const isVaultStaff = Boolean(
        principal &&
          principal.tokenVerified === true &&
          canViewConfidentialVault(principal.role, principal.status)
      );
      const includeLandOrPlot = req.query.includeLandOrPlot === 'true' || req.query.includeLandOrPlot === '1';
      const rawSaleFilter = typeof req.query.saleFilter === 'string' ? req.query.saleFilter.trim() : '';
      const validSaleFilters = new Set<CommercialSaleDynamicFilter>([
        'All',
        'Resale',
        'Developer Sales',
        'Under Construction',
        'Ready Properties',
        'Pre-Leased Investments',
        'Direct Owner',
        'Direct Developer',
      ]);
      const normalizedFilter =
        rawSaleFilter && validSaleFilters.has(rawSaleFilter as CommercialSaleDynamicFilter)
          ? (rawSaleFilter as CommercialSaleDynamicFilter)
          : '';

      if (isVaultStaff) {
        res.setHeader('Cache-Control', 'private, no-store');
        const [all, projectCoverById] = await Promise.all([
          publicDb.listProperties(),
          loadProjectCoverMap(),
        ]);
        let filtered = all.filter((item) =>
          isVerifiedPublicAvailableForView(item, { includeLandOrPlot })
        );
        if (normalizedFilter) {
          filtered = filterCommercialSalesInventory(filtered, {
            filter: normalizedFilter,
            includeLandOrPlot,
            publicOnly: true,
          });
        }
        const adminItems = filtered.map((item) =>
          projectAdminInventoryProperty(item, projectCoverById)
        );
        res.json({
          ok: true,
          count: adminItems.length,
          source: 'hostinger-postgres',
          items: adminItems,
        });
        return;
      }

      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      const cacheKey = `${includeLandOrPlot ? '1' : '0'}:${normalizedFilter}`;
      const payload = await publicPropertiesRouteCache.getOrLoad(cacheKey, async () => {
        const all = await publicDb.listProperties();
        let filtered = all.filter((item) =>
          isVerifiedPublicAvailableForView(item, { includeLandOrPlot })
        );
        if (normalizedFilter) {
          filtered = filterCommercialSalesInventory(filtered, {
            filter: normalizedFilter,
            includeLandOrPlot,
            publicOnly: true,
          });
        }
        const verifiedPublic = filtered.map(projectPublicProperty);
        return {
          ok: true,
          count: verifiedPublic.length,
          source: 'hostinger-postgres',
          items: verifiedPublic,
        };
      });
      sendPublicJsonWithEtag(req, res, payload, 'public, max-age=60, stale-while-revalidate=300');
    } catch (err) {
      console.error('[api/properties/public] database query failed:', err instanceof Error ? err.message : err);
      res.setHeader('Cache-Control', 'no-store');
      handleRouteError(res, err);
    }
  });

  // Private account-owned inventory summary. Never merge these rows into public discovery.
  app.get('/api/properties/mine', requirePermission(
    p => p.tokenVerified === true && p.status === 'Active' &&
      [UserRole.OWNER, UserRole.BROKER, UserRole.DEVELOPER].includes(p.role)
  ), async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const scopedRows = databaseAuthority
        ? await resolveSubmitterProperties(db, principal.id)
        : await db.listProperties();
      const includeArchived = req.query.includeArchived === 'true' || req.query.includeArchived === '1';
      const rows = scopedRows.filter(
        (p) =>
          p.portfolio === 'Commercial' &&
          (includeArchived || p.archiveStatus === ArchiveStatus.ACTIVE) &&
          p.submittedById === principal.id
      );
      // Read-only account summary: retain ownership identifier, not the confidential vault.
      // Public eligibility is independently checked against the authorized Master Sheet.
      const codes = databaseAuthority ? null : await confirmation().catch(() => null);
      const publicIds = new Set(
        databaseAuthority
          ? (await readDatabasePublicRows()).map((p) => p.id)
          : codes
            ? uniqueInventoryIdentities(scopedRows)
                .filter((p) => codes.has(codeKey(p.propertyCode)) && isVerifiedPublicAvailable(p))
                .map((p) => p.id)
            : []
      );
      const items = rows.map((p) => ({
        ...projectPublicProperty(p),
        submittedById: principal.id,
        approvalStatus: p.approvalStatus,
        approvalNote: p.approvalNote,
        archiveStatus: p.archiveStatus,
        isLive: !databaseAuthority && codes === null ? null : publicIds.has(p.id),
      }));
      const brokerLookup =
        principal.role === UserRole.BROKER
          ? await resolveAccountBrokerProfiles(db, principal.id).catch(() => ({
              claimed: null,
              pendingClaim: null,
              phoneMatch: null,
            }))
          : null;
      const scopedBrokers = [brokerLookup?.claimed, brokerLookup?.pendingClaim].filter(
        (b): b is BrokerProfile => Boolean(b)
      );
      const brokerLimit =
        principal.role === UserRole.BROKER
          ? resolveBrokerAccountListingLimit(scopedBrokers, principal.id)
          : undefined;
      const quota =
        principal.role === UserRole.BROKER
          ? evaluateBrokerListingQuota(scopedRows, principal.id, 0, brokerLimit)
          : undefined;
      res.json({ ok: true, items, ...(quota ? { quota } : {}) });
    } catch (err) { handleRouteError(res, err); }
  });

  // P1-05 (Rule 40): Broker / contributor own-only property CSV export (never returns other users' data).
  app.get('/api/properties/mine/export', requirePermission(
    p => p.tokenVerified === true && p.status === 'Active' &&
      [UserRole.OWNER, UserRole.BROKER, UserRole.DEVELOPER].includes(p.role),
    'Only active registered Brokers, Owners, or Developers may export their own properties.'
  ), async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    try {
      const principal = req.principal!;
      const ownCandidates = await resolveSubmitterProperties(db, principal.id);
      const ownRows = selectOwnExportableProperties(ownCandidates, principal.id);
      const csv = buildOwnPropertiesCsv(ownRows);
      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = `tlc-my-properties-${dateStr}.csv`;
      if (typeof db.recordAuditLog === 'function') {
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'ACCOUNT_OWN_PROPERTIES_EXPORTED',
          resourceType: 'property_export',
          resourceId: principal.id,
          metadata: { count: ownRows.length, format: req.query.format === 'json' ? 'json' : 'csv' },
        });
      }
      if (req.query.format === 'json') {
        res.json({ ok: true, filename, count: ownRows.length, csv });
        return;
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csv);
    } catch (err) { handleRouteError(res, err); }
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
        res.setHeader('Cache-Control', 'private, no-store');
        const principal = req.principal!;
        const isVaultStaff =
          principal.tokenVerified === true &&
          canViewConfidentialVault(principal.role, principal.status);
        const [all, projectCoverById] = await Promise.all([
          db.listProperties(),
          isVaultStaff ? loadProjectCoverMap() : Promise.resolve(undefined),
        ]);
        const items = all
          .filter(p => p.portfolio === 'Commercial')
          .filter(isReverificationCandidate)
          .map((item) => projectReverificationProperty(item, principal, projectCoverById));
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
    p => p.tokenVerified === true && p.role === UserRole.SUPER_ADMIN && p.status === 'Active'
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
    p => p.tokenVerified === true && p.role === UserRole.SUPER_ADMIN && p.status === 'Active'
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

  // Check potential commercial listing duplicates without exposing private PII
  app.post(
    '/api/properties/check-duplicates',
    requirePermission(
      (p) => canSubmitProperty(p.role, p.status),
      'Only authenticated Owners, Brokers, Developers, and TLC Admins can check listing duplicates.'
    ),
    async (req, res) => {
      try {
        res.set('Cache-Control', 'private, no-store');
        const body = (req.body ?? {}) as Record<string, unknown>;
        const existing = typeof db.listProperties === 'function' ? await db.listProperties() : [];
        const matches = detectDuplicatePropertyListing(
          {
            id: typeof body.id === 'string' ? body.id.trim() || undefined : undefined,
            propertyCode: typeof body.propertyCode === 'string' ? body.propertyCode : undefined,
            projectId: typeof body.projectId === 'string' ? body.projectId : undefined,
            projectName: typeof body.projectName === 'string' ? body.projectName : undefined,
            location: typeof body.location === 'string' ? body.location : undefined,
            towerName: typeof body.towerName === 'string' ? body.towerName : undefined,
            unitNumber: typeof body.unitNumber === 'string' ? body.unitNumber : undefined,
            floor: typeof body.floor === 'string' ? body.floor : undefined,
            carpetAreaSqFt: typeof body.carpetAreaSqFt === 'number' ? body.carpetAreaSqFt : undefined,
            tab: typeof body.tab === 'string' ? (body.tab as InventoryTab) : undefined,
          },
          existing
        );
        res.json({
          ok: true,
          hasBlocking: matches.some((m) => m.severity === 'blocking'),
          matches,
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
        let payload = { ...(req.body ?? {}) } as Partial<PropertyItem>;
        if (payload.portfolio !== 'Commercial' || ['Resi Rent', 'Resi Resale', 'Und Const'].includes(payload.tab || '')) {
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
        if (payload.propertyType !== undefined || (req.get('X-TLC-Enforce-Completeness') === '1' && payload.approvalStatus !== 'Draft')) {
          if (typeof payload.propertyType !== 'string') {
            res.status(400).json({ ok: false, code: 'INVALID_COMMERCIAL_SUBTYPE', field: 'propertyType', message: 'Select one of the 12 approved commercial asset categories.' });
            return;
          }
          const trimmedType = payload.propertyType.trim();
          if (trimmedType || payload.approvalStatus !== 'Draft') {
            const normalizedCategory = resolveCommercialAssetCategory(trimmedType);
            if (!normalizedCategory) {
              res.status(400).json({ ok: false, code: 'INVALID_COMMERCIAL_SUBTYPE', field: 'propertyType', message: 'Select one of the 12 approved commercial asset categories.' });
              return;
            }
            payload.propertyType = normalizedCategory;
          }
        }

        const isAdmin = isApprovalRole(principal.role);
        if (isAdmin && payload.priceMode !== undefined && !['public','on-request'].includes(payload.priceMode)) {
          res.status(400).json({ok:false,message:'Invalid price visibility.'}); return;
        }
        for(const [field] of unitSpecificationFields){if(!Object.hasOwn(payload,field))continue;const allowed:readonly string[]=legalSpecificationField(field)?legalEvidenceStates:specificationStates;if(typeof payload[field]!=='string'||!allowed.includes(payload[field]!)||(!isAdmin&&payload[field]==='Verified by TLC')){res.status(400).json({ok:false,message:'Invalid specification or verification status.',field});return;}}
        const priceMode = isAdmin && payload.priceMode === 'public' ? 'public' : 'on-request';
        const today = new Date().toISOString().slice(0, 10);
        const generatedId = `prop-${crypto.randomUUID()}`;
        const generatedCode = req.body?.secondListing !== undefined ? `TLC-${crypto.randomUUID()}-${payload.transactionType==="Lease"?"L":"S"}` :
          typeof payload.propertyCode==='string' && payload.propertyCode.trim() ? payload.propertyCode.trim() : `TLC-${crypto.randomUUID().slice(0,12)}`;

        const form=payload as Partial<PropertyItem> & {secondListing?:unknown};
        const terms=form.secondListing;
        delete form.secondListing;
        const requestedApproval=payload.approvalStatus;
        // Do not import source provenance or client-owned identity/INR flags.
        delete payload.sourceRef;delete payload.sourceMissingFromMasterSheet;delete payload.sourceMissingDetectedAt;delete payload.databasePublicationApprovedAt;
        const requestedProjectId = payload.projectId;
        delete payload.askingPriceUnit;delete payload.projectId;
        if (!isAdmin) {
          const clean=sanitizeNonAdminPropertyPayload(payload,{mode:'create',propertyId:generatedId,propertyCode:generatedCode,actorName:principal.name,actorRole:principal.role,today});
          if(!clean.ok){res.status(400).json({ok:false,message:'Invalid submission field.',field:clean.field});return;}
          payload=clean.patch;
        }
        if (!validatePhotoCountLimit(payload.mediaItems)) {
          res.status(400).json({
            ok: false,
            code: 'MAX_PHOTOS_EXCEEDED',
            field: 'mediaItems',
            message: `A property listing can include at most ${MAX_PROPERTY_PHOTOS} photos.`,
          });
          return;
        }
        const termsCheck = validateCommercialTerms(payload as Record<string, unknown>);
        if (!termsCheck.ok) {
          res.status(400).json({ ok: false, message: termsCheck.message, field: termsCheck.field });
          return;
        }
        payload = { ...payload, ...termsCheck.patch };
        // Database-first intake must retain an explicitly selected, verified directory
        // identity. Never infer a canonical ID from a fuzzy name or accept a foreign ID.
        if (databaseAuthority && requestedProjectId !== undefined && requestedProjectId !== '') {
          if (typeof requestedProjectId !== 'string') {res.status(400).json({ok:false,code:'INVALID_PROJECT_ID'});return;}
          const matches = (await listEffectiveCommercialProjects()).filter(p => p.id === requestedProjectId &&
            !isPrivateProjectDraft(p) && isProjectPubliclyVisible(p as any));
          const project = matches.length === 1 ? matches[0] : null;
          const norm = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
          if (!project || norm(project.officialName) !== norm(payload.projectName) ||
              !norm(project.locality) || norm(project.locality) !== norm(payload.location)) {
            res.status(409).json({ok:false,code:'PROJECT_MAPPING_REVIEW_REQUIRED',message:'The selected project and building/location do not match the active commercial directory. Review your selection.'});return;
          }
          payload = applyServerProjectInheritance(payload, project);
          payload.projectId = project.id;
        } else if (!databaseAuthority && typeof requestedProjectId === 'string' && requestedProjectId.trim() && typeof db.listProjects === 'function') {
          const matches = (await listEffectiveCommercialProjects()).filter(p => p.id === requestedProjectId.trim() &&
            !isPrivateProjectDraft(p) && isProjectPubliclyVisible(p as any));
          const norm = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
          if (matches.length === 1 && norm(matches[0].officialName) === norm(payload.projectName) &&
              norm(matches[0].locality) === norm(payload.location)) {
            payload = applyServerProjectInheritance(payload, matches[0]);
            payload.projectId = matches[0].id;
          }
        }
        const termsValidation = validateIntakeTerms(payload, undefined, requestedApproval === 'Draft');
        if (!termsValidation.ok) {
          res.status(422).json({ ok: false, message: 'Invalid commercial terms.', field: termsValidation.field });
          return;
        }
        payload = termsValidation.patch;
        const pricing=commercialFormPrice(payload);
        if(!pricing){res.status(422).json({ok:false,message:'Enter consistent INR asking amounts for the commercial transaction.'});return;}
        const silentDuplicateReview =
          !isAdmin &&
          (req.body as Record<string, unknown> | undefined)?.silentDuplicateReview === true &&
          requestedApproval !== 'Draft';
        const isAssignedDeveloperDirect =
          !isAdmin &&
          principal.role === UserRole.DEVELOPER &&
          principal.status === 'Active' &&
          principal.tokenVerified === true &&
          typeof payload.projectId === 'string' &&
          payload.projectId.trim().length > 0 &&
          (await getDeveloperAssignedProjectIds(principal.id)).includes(payload.projectId.trim());
        const canPublishDirect =
          isAdmin || (isAssignedDeveloperDirect && req.get('X-TLC-Publish') === '1');
        const sanitizedItem: PropertyItem = {
          ...(payload as PropertyItem),
          ...pricing,
          priceMode,
          id: generatedId,
          propertyCode: generatedCode,
          dateAdded: payload.dateAdded || today,
          lastUpdated: today,
          archiveStatus: ArchiveStatus.ACTIVE,
          // Server-authoritative publication & verification gate: non-admins cannot self-approve
          // except verified Developers publishing directly inside their assigned project.
          verificationStatus: isAdmin
            ? payload.verificationStatus ?? VerificationStatus.PENDING
            : isAssignedDeveloperDirect && req.get('X-TLC-Publish') === '1'
              ? VerificationStatus.VERIFIED
              : VerificationStatus.PENDING,
          approvalStatus: isAdmin
            ? payload.approvalStatus ?? 'Pending Review'
            : isAssignedDeveloperDirect && req.get('X-TLC-Publish') === '1'
              ? 'Approved'
              : requestedApproval === 'Draft'
                ? 'Draft'
                : 'Pending Review',
          availabilityStatus: isAdmin
            ? payload.availabilityStatus ?? AvailabilityStatus.NOT_CONFIRMED
            : isAssignedDeveloperDirect && req.get('X-TLC-Publish') === '1'
              ? payload.availabilityStatus ?? AvailabilityStatus.AVAILABLE
              : AvailabilityStatus.NOT_CONFIRMED,
          source: isAdmin
            ? payload.source || 'TLC'
            : isAssignedDeveloperDirect
              ? 'Developer Direct'
              : principal.role === 'Property Owner'
                ? 'Direct Owner'
                : principal.role,
          submittedById: principal.id,
          submittedByName: principal.name,
          submittedByRole: principal.role,
        };

        if (databaseAuthority && sanitizedItem.mediaItems !== undefined) {
          const mapped = bindPropertyMedia(sanitizedItem.mediaItems, sanitizedItem, principal, undefined, req.body?.propertyCode);
          if (!mapped) {res.status(422).json({ok:false,code:'MEDIA_IDENTITY_REVIEW_REQUIRED',message:'Review photo ownership, scope and sharing approval.'});return;}
          sanitizedItem.mediaItems = mapped;
        }
        if (req.get('X-TLC-Enforce-Completeness') === '1' && sanitizedItem.approvalStatus !== 'Draft') {
          const completeness = evaluateSubmissionCompleteness(sanitizedItem);
          if (!completeness.ok) {
            res.status(422).json({
              ok: false,
              code: 'COMPLETENESS_BELOW_THRESHOLD',
              completenessPercent: completeness.percent,
              minPercent: completeness.minPercent,
              missingFields: completeness.missingFields,
              message: `Complete at least ${completeness.minPercent}% of applicable listing details before submitting (currently ${completeness.percent}%).`,
            });
            return;
          }
        }
        if (req.get('X-TLC-Publish') === '1' && (!canPublishDirect || !isVerifiedPublicAvailable(sanitizedItem))) {
          res.status(422).json({ok:false,message:'Cannot go live. Check availability, archive status, source, price and area.'});
          return;
        }
        let companion:PropertyItem|undefined;
        if(terms!==undefined){
          if(requestedApproval!=='Pending Review'||req.get('X-TLC-Publish')==='1'){
            res.status(422).json({ok:false,message:'Submit both listings for review.'});return;
          }
          sanitizedItem.verificationStatus=VerificationStatus.PENDING;
          sanitizedItem.lastVerifiedDate='';
          sanitizedItem.availabilityStatus=AvailabilityStatus.NOT_CONFIRMED;
          companion=pairedListing(sanitizedItem,terms)??undefined;
          if(!companion||!commercialFormPrice(companion)){
            res.status(422).json({ok:false,message:'Check both asking amounts and terms.'});return;
          }
        }
        if (principal.role === UserRole.BROKER && sanitizedItem.approvalStatus !== 'Draft') {
          const requestedSlots = companion ? 2 : 1;
          const [ownProps, brokerLookup] = await Promise.all([
            resolveSubmitterProperties(db, principal.id),
            resolveAccountBrokerProfiles(db, principal.id).catch(() => ({
              claimed: null,
              pendingClaim: null,
              phoneMatch: null,
            })),
          ]);
          const scopedBrokers = [brokerLookup.claimed, brokerLookup.pendingClaim].filter(
            (b): b is BrokerProfile => Boolean(b)
          );
          const brokerLimit = resolveBrokerAccountListingLimit(scopedBrokers, principal.id);
          const quota = evaluateBrokerListingQuota(ownProps, principal.id, requestedSlots, brokerLimit);
          if (!quota.allowed) {
            res.status(403).json({
              ok: false,
              code: 'BROKER_FREE_LISTING_LIMIT_REACHED',
              message: `Your broker plan allows up to ${quota.freeLimit} active listings (${quota.activeCount}/${quota.freeLimit} used). Archive or close an existing listing, or save as Draft.`,
              quota,
            });
            return;
          }
        }
        if (
          (databaseAuthority || req.get('X-TLC-Enforce-Duplicate-Check') === '1') &&
          sanitizedItem.approvalStatus !== 'Draft' &&
          !isClosedOrArchived(sanitizedItem) &&
          typeof db.listProperties === 'function'
        ) {
          const existingProperties = await db.listProperties();
          const candidates = companion ? [sanitizedItem, companion] : [sanitizedItem];
          for (const candidate of candidates) {
            const duplicateMatches = detectDuplicatePropertyListing(candidate, existingProperties);
            const codeDup = duplicateMatches.find((m) => m.reason === 'Exact Property Code');
            if (codeDup) {
              res.status(409).json({
                ok: false,
                code: 'DUPLICATE_PROPERTY_CODE',
                message: 'A listing with this property code already exists.',
                matches: [codeDup],
              });
              return;
            }
            const unitDup = duplicateMatches.find((m) => m.reason === 'Same Project, Unit & Category');
            const adminConfirmedDistinct = isAdmin && req.get('X-TLC-Confirm-Distinct-Unit') === '1';
            if (unitDup && !adminConfirmedDistinct && !silentDuplicateReview) {
              res.status(409).json({
                ok: false,
                code: 'DUPLICATE_UNIT_LISTING',
                message: 'An active commercial listing already exists for this project, unit, and transaction type.',
                matches: duplicateMatches.filter((m) => m.severity === 'blocking'),
              });
              return;
            }
          }
        }
        if (databaseAuthority && isVerifiedPublicAvailable(sanitizedItem)) {
          if (req.get('X-TLC-Publish') !== '1' || !canPublishDirect || principal.tokenVerified !== true) {
            res.status(409).json({ok:false,code:'DATABASE_APPROVAL_REQUIRED',message:'Use explicit authenticated TLC publication approval.'});return;
          }
          if (!stampDatabaseApproval(sanitizedItem,principal.name)) {
            res.status(422).json({ok:false,code:'BASIC_VERIFICATION_REQUIRED',message:'Complete essential property details (project/location, area, price/rent) and confirmed source contact before publishing.'});return;
          }
        }
        if (isVerifiedPublicAvailable(sanitizedItem) && !await allowsPublication(sanitizedItem,res)) return;
        const saved = await db.createPropertyWithAudit(sanitizedItem,{
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: isAdmin ? 'ADMIN_UPSERT_PROPERTY' : 'SUBMIT_PROPERTY_FOR_REVIEW',
          resourceType: 'property',
          resourceId: sanitizedItem.id,
          metadata: { propertyCode: sanitizedItem.propertyCode, approvalStatus: sanitizedItem.approvalStatus },
        },companion);

        if (!saved || !confirmPropertyPublication(sanitizedItem,saved).ok) {res.status(409).json({ok:false,message:'Property identity already exists or creation was not confirmed.'});return;}
        db.invalidateEgressCache?.('properties');
        res.status(201).json({
          ok: true,
          item: isAdmin ? saved : projectPublicProperty(saved),
          ...(companion ? {companion:isAdmin ? companion : projectPublicProperty(companion)} : {}),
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

        let patch = { ...(req.body ?? {}) } as Partial<PropertyItem>;
        const normToken = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
        const canDirectCanonicalEdit =
          isAdmin && principal.tokenVerified === true && principal.status === 'Active';

        // Treat whitespace, casing, and undefined-vs-empty-string as no-op diffs for all roles.
        const idChanged =
          patch.id !== undefined && normToken(patch.id) !== normToken(existing.id);
        const codeChanged =
          patch.propertyCode !== undefined &&
          normToken(patch.propertyCode) !== normToken(existing.propertyCode);
        const projectIdChanged =
          patch.projectId !== undefined &&
          normToken(patch.projectId) !== normToken(existing.projectId);

        if (!idChanged && patch.id !== undefined) patch.id = existing.id;
        if (!codeChanged && patch.propertyCode !== undefined) patch.propertyCode = existing.propertyCode;
        if (!projectIdChanged && patch.projectId !== undefined) patch.projectId = existing.projectId;

        // A never-published, unlinked draft (or Pending Review submission mapped by Admin)
        // may select its first verified commercial project.
        const firstDraftProjectId =
          !existing.projectId &&
          existing.archiveStatus !== ArchiveStatus.ARCHIVED &&
          !existing.databasePublicationApprovedAt &&
          (existing.approvalStatus === 'Draft' || (isAdmin && existing.approvalStatus === 'Pending Review')) &&
          typeof patch.projectId === 'string' &&
          patch.projectId.trim()
            ? patch.projectId.trim()
            : undefined;
        if (
          !canDirectCanonicalEdit &&
          (idChanged || codeChanged || (projectIdChanged && !firstDraftProjectId))
        ) {
          res.status(409).json({ok:false,message:'Canonical property identity and project mapping require dedicated review.'});return;
        }
        if (canDirectCanonicalEdit && projectIdChanged && typeof patch.projectId === 'string') {
          const trimmedPid = patch.projectId.trim();
          patch.projectId = trimmedPid || undefined;
          if (trimmedPid) {
            const matchedProject = (await listEffectiveCommercialProjects()).find(
              (p) => normToken(p.id) === normToken(trimmedPid)
            );
            if (matchedProject) {
              patch = applyServerProjectInheritance({ ...patch, projectId: matchedProject.id }, matchedProject);
            }
          }
        }
        if (isAdmin && patch.priceMode !== undefined && !['public','on-request'].includes(patch.priceMode)) {
          res.status(400).json({ok:false,message:'Invalid price visibility.'}); return;
        }
        // These fields are never assigned by the general edit body.
        delete patch.sourceRef; delete patch.sourceMissingFromMasterSheet; delete patch.sourceMissingDetectedAt; delete patch.databasePublicationApprovedAt;
        delete patch.askingPriceUnit; delete patch.submittedById; delete patch.submittedByName; delete patch.submittedByRole;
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
        if (existing.portfolio !== 'Commercial' || (patch.portfolio !== undefined && patch.portfolio!==existing.portfolio) ||
            (patch.tab!==undefined && patch.tab!==existing.tab) || (patch.transactionType!==undefined && patch.transactionType!==existing.transactionType)) {
          res.status(409).json({ok:false,message:'Commercial portfolio and transaction identity require dedicated review.'});return;
        }
        let saveAsDraft = false;
        if (!isAdmin) {
          const clean=sanitizeNonAdminPropertyPayload(patch,{mode:'patch',existing,propertyId:existing.id,propertyCode:existing.propertyCode,actorName:principal.name,actorRole:principal.role,today});
          if(!clean.ok){res.status(400).json({ok:false,message:'Invalid edit field.',field:clean.field});return;}
          saveAsDraft = existing.approvalStatus === 'Draft' && clean.draftRequested;
          patch=clean.patch;
        }
        if (firstDraftProjectId && !canDirectCanonicalEdit) {
          const norm = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
          const candidateName = patch.projectName ?? existing.projectName;
          const candidateLoc = patch.location ?? existing.location;
          const matches = (await listEffectiveCommercialProjects()).filter(p => p.id === firstDraftProjectId &&
            !isPrivateProjectDraft(p) && isProjectPubliclyVisible(p as any));
          const project = matches.length === 1 ? matches[0] : null;
          if (!project || norm(project.officialName) !== norm(candidateName) ||
              !norm(project.locality) || norm(project.locality) !== norm(candidateLoc)) {
            res.status(409).json({ok:false,code:'PROJECT_MAPPING_REVIEW_REQUIRED',message:'The selected project and building/location do not match the active commercial directory. Review your selection.'});return;
          }
          patch = applyServerProjectInheritance({ ...patch, projectId: project.id }, project);
        }
        if (Object.hasOwn(patch, 'propertyType') && patch.propertyType !== undefined) {
          if (typeof patch.propertyType !== 'string') {
            res.status(400).json({ ok: false, code: 'INVALID_COMMERCIAL_SUBTYPE', field: 'propertyType', message: 'Select one of the 12 approved commercial asset categories.' });
            return;
          }
          const trimmedType = patch.propertyType.trim();
          const stayingDraft = isAdmin ? (patch.approvalStatus ?? existing.approvalStatus) === 'Draft' : saveAsDraft;
          if (trimmedType || !stayingDraft) {
            const normalizedCategory = resolveCommercialAssetCategory(trimmedType);
            if (!normalizedCategory) {
              res.status(400).json({ ok: false, code: 'INVALID_COMMERCIAL_SUBTYPE', field: 'propertyType', message: 'Select one of the 12 approved commercial asset categories.' });
              return;
            }
            patch.propertyType = normalizedCategory;
          }
        }
        if (!validatePhotoCountLimit(patch.mediaItems)) {
          res.status(400).json({
            ok: false,
            code: 'MAX_PHOTOS_EXCEEDED',
            field: 'mediaItems',
            message: `A property listing can include at most ${MAX_PROPERTY_PHOTOS} photos.`,
          });
          return;
        }
        const patchTerms = validateCommercialTerms(patch as Record<string, unknown>, existing);
        if (!patchTerms.ok) {
          res.status(400).json({ ok: false, message: patchTerms.message, field: patchTerms.field });
          return;
        }
        patch = { ...patch, ...patchTerms.patch };
        const patchIntakeTerms = validateIntakeTerms(
          patch,
          existing,
          isAdmin ? (patch.approvalStatus ?? existing.approvalStatus) === 'Draft' : patch.approvalStatus === 'Draft' && existing.approvalStatus === 'Draft'
        );
        if (!patchIntakeTerms.ok) {
          res.status(422).json({ ok: false, message: 'Invalid commercial terms.', field: patchIntakeTerms.field });
          return;
        }
        patch = patchIntakeTerms.patch;
        for(const [field] of unitSpecificationFields){if(!Object.hasOwn(patch,field))continue;const allowed:readonly string[]=legalSpecificationField(field)?legalEvidenceStates:specificationStates;if(typeof patch[field]!=='string'||!allowed.includes(patch[field]!)||(!isAdmin&&patch[field]==='Verified by TLC')){res.status(400).json({ok:false,message:'Invalid specification or verification status.',field});return;}}
        const pricing=commercialFormPrice(patch,existing);
        if(!pricing){res.status(422).json({ok:false,message:'Enter consistent INR asking amounts for the commercial transaction.'});return;}
        patch={...patch,...pricing};
        const isAvailabilityOnlyPatch =
          patch.availabilityStatus !== undefined &&
          Object.keys(patch).every((k) => k === 'availabilityStatus');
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
            propertyCode: existing.propertyCode,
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
            mediaItems: patch.mediaItems ?? existing.mediaItems,
            submittedById: existing.submittedById,
            submittedByName: existing.submittedByName,
            submittedByRole: existing.submittedByRole,
            verificationStatus: availabilityOnly ? existing.verificationStatus : VerificationStatus.PENDING,
            approvalStatus: availabilityOnly ? existing.approvalStatus : saveAsDraft ? 'Draft' : 'Pending Review',
            lastUpdated: today,
          };
        }

        if (databaseAuthority && existing.projectId &&
            (updated.projectName !== existing.projectName || updated.location !== existing.location)) {
          const matches = (await listEffectiveCommercialProjects()).filter(p => p.id === existing.projectId &&
            !isPrivateProjectDraft(p) && isProjectPubliclyVisible(p as any));
          const norm = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
          if (matches.length !== 1 || norm(matches[0].officialName) !== norm(updated.projectName) ||
              norm(matches[0].locality) !== norm(updated.location)) {
            res.status(409).json({ok:false,code:'PROJECT_MAPPING_REVIEW_REQUIRED',message:'Changing a linked building or locality requires canonical project review.'});return;
          }
        }
        if (databaseAuthority && patch.mediaItems !== undefined) {
          const mapped = bindPropertyMedia(updated.mediaItems, updated, principal, existing.id, existing.propertyCode);
          if (!mapped) {res.status(422).json({ok:false,code:'MEDIA_IDENTITY_REVIEW_REQUIRED',message:'Review photo ownership, scope and sharing approval.'});return;}
          updated.mediaItems = mapped;
        }
        const closingOrArchiving = isClosedOrArchived(updated);
        if (
          req.get('X-TLC-Enforce-Completeness') === '1' &&
          updated.approvalStatus !== 'Draft' &&
          !closingOrArchiving &&
          !isAvailabilityOnlyPatch
        ) {
          const normalizedCategory = resolveCommercialAssetCategory(updated.propertyType);
          if (!normalizedCategory) {
            res.status(400).json({
              ok: false,
              code: 'INVALID_COMMERCIAL_SUBTYPE',
              field: 'propertyType',
              message: 'Select one of the 12 approved commercial asset categories.',
            });
            return;
          }
          updated.propertyType = normalizedCategory;
          const completeness = evaluateSubmissionCompleteness(updated);
          if (!completeness.ok) {
            res.status(422).json({
              ok: false,
              code: 'COMPLETENESS_BELOW_THRESHOLD',
              completenessPercent: completeness.percent,
              minPercent: completeness.minPercent,
              missingFields: completeness.missingFields,
              message: `Complete at least ${completeness.minPercent}% of applicable listing details before submitting (currently ${completeness.percent}%).`,
            });
            return;
          }
        }
        if (!isAdmin && !isVerifiedPublicAvailable(existing) && isVerifiedPublicAvailable(updated)) {
          updated.verificationStatus=VerificationStatus.PENDING;updated.approvalStatus='Pending Review';
        }
        if (databaseAuthority) {
          if (!databasePublicationReady(updated)) {
            clearDatabaseApproval(updated);
            if (req.get('X-TLC-Publish') !== '1' && databasePublicEligible(existing) && isVerifiedPublicAvailable(updated)) {
              updated.verificationStatus=VerificationStatus.PENDING;
              updated.approvalStatus='Pending Review';
            }
          }
          const isAuthorizedApprovalStaff = isAdmin && principal.tokenVerified === true;
          if (isVerifiedPublicAvailable(updated) && (req.get('X-TLC-Publish') === '1' || isAuthorizedApprovalStaff)) {
            if (!isAuthorizedApprovalStaff) {
              res.status(403).json({ok:false,code:'DATABASE_APPROVAL_REQUIRED',message:'Authenticated TLC approval required.'});return;
            }
            if (!databasePublicEligible(existing) || req.get('X-TLC-Publish') === '1') {
              if (!stampDatabaseApproval(updated,principal.name)) {
                res.status(422).json({ok:false,code:'BASIC_VERIFICATION_REQUIRED',message:'Complete essential property details (project/location, area, price/rent) and confirmed source contact before publishing.'});return;
              }
            }
          } else if (isVerifiedPublicAvailable(updated) && !databasePublicEligible(existing)) {
            res.status(409).json({ok:false,code:'DATABASE_APPROVAL_REQUIRED',message:'Restoring or activating a listing requires explicit TLC publication approval.'});return;
          }
        }
        if (req.get('X-TLC-Publish') === '1' && (!isAdmin || !isVerifiedPublicAvailable(updated))) {
          res.status(422).json({ok:false,message:'Cannot go live. Check availability, archive status, source, price and area.'});
          return;
        }
        const identityEdited =
          updated.unitNumber !== existing.unitNumber ||
          updated.towerName !== existing.towerName ||
          updated.floor !== existing.floor ||
          updated.projectName !== existing.projectName ||
          updated.location !== existing.location ||
          updated.projectId !== existing.projectId;
        if (
          (databaseAuthority || req.get('X-TLC-Enforce-Duplicate-Check') === '1') &&
          updated.approvalStatus !== 'Draft' &&
          !closingOrArchiving &&
          (existing.approvalStatus === 'Draft' || identityEdited) &&
          typeof db.listProperties === 'function'
        ) {
          const duplicateMatches = detectDuplicatePropertyListing(updated, await db.listProperties());
          const unitDup = duplicateMatches.find((m) => m.reason === 'Same Project, Unit & Category');
          const adminConfirmedDistinct = isAdmin && req.get('X-TLC-Confirm-Distinct-Unit') === '1';
          if (unitDup && !adminConfirmedDistinct) {
            res.status(409).json({
              ok: false,
              code: 'DUPLICATE_UNIT_LISTING',
              message: 'An active commercial listing already exists for this project, unit, and transaction type.',
              matches: duplicateMatches.filter((m) => m.severity === 'blocking'),
            });
            return;
          }
        }
        if (
          principal.role === UserRole.BROKER &&
          !isCountableActiveBrokerListing(existing) &&
          isCountableActiveBrokerListing(updated)
        ) {
          const [ownProps, brokerLookup] = await Promise.all([
            resolveSubmitterProperties(db, principal.id),
            resolveAccountBrokerProfiles(db, principal.id).catch(() => ({
              claimed: null,
              pendingClaim: null,
              phoneMatch: null,
            })),
          ]);
          const scopedBrokers = [brokerLookup.claimed, brokerLookup.pendingClaim].filter(
            (b): b is BrokerProfile => Boolean(b)
          );
          const brokerLimit = resolveBrokerAccountListingLimit(scopedBrokers, principal.id);
          const quota = evaluateBrokerListingQuota(ownProps, principal.id, 1, brokerLimit);
          if (!quota.allowed) {
            res.status(403).json({
              ok: false,
              code: 'BROKER_FREE_LISTING_LIMIT_REACHED',
              message: `Your broker plan allows up to ${quota.freeLimit} active listings (${quota.activeCount}/${quota.freeLimit} used). Archive or close an existing listing before activating another.`,
              quota,
            });
            return;
          }
        }
        if (isVerifiedPublicAvailable(updated) && (req.get('X-TLC-Publish') === '1' || !isVerifiedPublicAvailable(existing)) &&
            !await allowsPublication(updated,res)) return;
        const saved = await db.commitPropertyChange(existing, updated, {
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: isAdmin ? 'ADMIN_UPDATE_PROPERTY' : 'SUBMITTER_UPDATE_PROPERTY',
          resourceType: 'property',
          resourceId: existing.id,
          metadata: {
            propertyCode: updated.propertyCode,
            verificationStatus: updated.verificationStatus,
            approvalStatus: updated.approvalStatus,
            availabilityStatus: updated.availabilityStatus,
            archiveStatus: updated.archiveStatus,
          },
        });

        if (!saved || !confirmPropertyPublication(updated,saved).ok || (req.get('X-TLC-Publish') === '1' && !isVerifiedPublicAvailable(saved))) {
          res.status(409).json({ok:false,message:'Listing changed or publication was not confirmed. Reload and review.'});return;
        }
        db.invalidateEgressCache?.('properties');
        if (
          isAdmin &&
          existing.submittedById &&
          existing.submittedById !== principal.id &&
          saved.approvalStatus &&
          saved.approvalStatus !== existing.approvalStatus
        ) {
          const decisionLabel: ReviewDecisionAction =
            saved.approvalStatus === 'Approved'
              ? 'Approved'
              : saved.approvalStatus === 'Rejected'
                ? 'Rejected'
                : 'Documents Requested';
          await portalGovernance.createNotification({
            recipientUserId: existing.submittedById,
            recipientRole: existing.submittedByRole,
            category: 'property_approval',
            title:
              saved.approvalStatus === 'Approved'
                ? `Listing Approved: ${saved.projectName}`
                : saved.approvalStatus === 'Rejected'
                  ? `Listing Rejected: ${saved.projectName}`
                  : `Action Required on Listing: ${saved.projectName}`,
            message:
              saved.approvalNote?.trim() ||
              (saved.approvalStatus === 'Approved'
                ? `${saved.propertyCode} (${saved.projectName}) has been approved by TLC.`
                : saved.approvalStatus === 'Rejected'
                  ? `${saved.propertyCode} was not approved. Please review TLC guidelines.`
                  : `${saved.propertyCode} needs updated details or supporting documents before approval.`),
            status: decisionLabel,
            actionRoute: 'my-listings',
            entityType: 'property',
            entityId: saved.id,
            actorId: principal.id,
            actorEmail: principal.email,
            actorRole: principal.role,
          });
        }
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
        if (
          property.portfolio !== 'Commercial' ||
          isClosedProperty(property) ||
          isTestOrDummyListing(property) ||
          Boolean(property.sourceMissingFromMasterSheet)
        ) {
          res.status(409).json({
            ok: false,
            code: 'INVALID_REVERIFICATION_CANDIDATE',
            message: 'Archived, closed, residential, test, or source-missing listings cannot enter the reverification queue.',
          });
          return;
        }
        if (typeof db.listReverificationRequests === 'function') {
          const existingRequests = await db.listReverificationRequests();
          const activeDuplicate = existingRequests.find(
            (r) => r.propertyId === property.id && r.status === 'Requested'
          );
          if (activeDuplicate) {
            res.status(409).json({
              ok: false,
              code: 'REVERIFICATION_ALREADY_REQUESTED',
              message: 'A reverification request is already open for this property.',
              existingRequest: activeDuplicate,
            });
            return;
          }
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
      (p) => (p.tokenVerified as unknown) !== false && p.status === 'Active' && isApprovalRole(p.role),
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

        const existing = await db.getPropertyByIdOrCode(propertyId);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'Property not found.' });
          return;
        }

        const today = new Date().toISOString().slice(0, 10);
        const resolvedAvailability = availabilityStatus ?? existing.availabilityStatus;
        if (priceOrRent !== undefined && (typeof priceOrRent !== 'number' || !Number.isFinite(priceOrRent) || priceOrRent <= 0)) {
          res.status(400).json({ ok: false, message: 'Enter a valid positive asking price or rent.' });
          return;
        }
        // Explicit primary amount in this admin INR form; never trust body
        // unit metadata or guess a crore unit.
        let pricing: Partial<PropertyItem> = {};
        if (priceOrRent !== undefined) {
          const kind: CommercialPriceKind | undefined =
            existing.tab === 'Off Lease' || existing.tab === 'Shop Lease' ? 'lease' :
            existing.tab === 'Off Out' || existing.tab === 'Shop Out' ? 'sale' :
            existing.tab === 'Pre - Leased' ? 'pre-leased' : undefined;
          if (!kind || (kind !== 'lease' && priceOrRent <= 500 && existing.askingPriceUnit !== 'INR')) {
            res.status(422).json({ok:false,message:'Confirm the commercial transaction and INR asking amount before publishing.'});
            return;
          }
          const validated = validateCommercialAskingPrice(kind, {
            priceOrRent, ...(kind === 'pre-leased' ? {rent: existing.rent ?? null} : {}),
          }, 'INR');
          if (!validated.ok) {
            res.status(422).json({ok:false,message:'Resolve inconsistent commercial pricing before publication.'});
            return;
          }
          pricing = validated.amounts;
        }
        const candidate: PropertyItem = {
          ...existing,
          verificationStatus: VerificationStatus.VERIFIED,
          approvalStatus: 'Approved',
          availabilityStatus: resolvedAvailability,
          verifiedBy: principal.name,
          lastVerifiedDate: today,
          lastUpdated: today,
          ...pricing,
          remarks: typeof remarks === 'string' ? remarks : existing.remarks,
        };
        // Do not promote incomplete, archived, residential, or source-missing inventory.
        // Source-missing records must use the dedicated reconfirmation workflow.
        if (!Number.isFinite(Number(candidate.priceOrRent)) || !isVerifiedPublicAvailable(candidate)) {
          res.status(422).json({ ok: false, message: 'Cannot publish: review confirmed availability, source, archive status, area and asking price.' });
          return;
        }
        if (databaseAuthority) {
          if (principal.tokenVerified !== true) {
            res.status(403).json({ok:false,code:'DATABASE_APPROVAL_REQUIRED',message:'Authenticated TLC approval required.'});return;
          }
          if (!stampDatabaseApproval(candidate,principal.name)) {
            res.status(422).json({ok:false,code:'BASIC_VERIFICATION_REQUIRED',message:'Complete essential property details (project/location, area, price/rent) and confirmed source contact before publishing.'});return;
          }
        }
        if (!await allowsPublication(candidate,res)) return;
        const updated = await db.commitPropertyChange(existing, candidate, {
          actorId: principal.id, actorEmail: principal.email, actorRole: principal.role,
          action: 'APPROVE_REVERIFICATION_AND_PUBLISH', resourceType: 'property', resourceId: existing.id,
          metadata: { propertyCode: existing.propertyCode, availabilityStatus: resolvedAvailability },
        }, principal.name);
        const confirmed = confirmPropertyPublication(candidate, updated);
        if (!updated || !confirmed.ok || !confirmed.publicEligible || updated.priceOrRent !== candidate.priceOrRent || updated.priceSale !== candidate.priceSale || updated.rent !== candidate.rent || updated.askingPriceUnit !== candidate.askingPriceUnit) {
          res.status(409).json({ ok: false, message: 'Listing changed or publication could not be confirmed. Reload and review before retrying.' });
          return;
        }
        db.invalidateEgressCache?.('properties');

        // External sheet writeback cannot share the database transaction.
        // Keep it disabled until DEV1 approves a durable reconciliation path.
        const sheetWrite = databaseAuthority ? {ok:false,message:'Database authority: no Master Sheet writeback required.'} : { ok: false, message: 'Master Sheet writeback deferred pending authorized reconciliation.' };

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
  // Central read-only POC directory: private, live-identity-bound, no schema
  // duplication and no provider calls with phone numbers or contact names.
  app.get('/api/admin/project-contacts', requirePermission(p=>p.tokenVerified===true &&
    p.role===UserRole.SUPER_ADMIN && p.status==='Active'),async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    const page=contactDirectoryPage(req.query);
    if(!page){res.status(400).json({ok:false,code:'INVALID_DIRECTORY_PAGE'});return;}
    try{
      if(!db.listPrivateProjectContactRows||!masterSheet.isConfigured()||!masterSheet.isAuthorizedSheet()){
        res.status(503).json({ok:false,code:'CONTACT_DIRECTORY_UNAVAILABLE'});return;
      }
      const [live,stored]=await Promise.all([masterSheet.fetchActiveProjects(false),db.listProjects()]);
      // Reject an empty authoritative snapshot. Never expose stale sheet identities.
      if(!live.projects.some(p=>p.division==='Commercial')){
        res.status(503).json({ok:false,code:'CONTACT_DIRECTORY_UNAVAILABLE'});return;
      }
      const sources=[...live.projects,...stored.filter(p=>!p.id.startsWith('prj-'))].filter(p=>p.division==='Commercial');
      const [effective,rows]=await Promise.all([db.applyProjectEdits(sources),db.listPrivateProjectContactRows(sources.map(p=>p.id))]);
      const items=buildProjectContactDirectory(sources,effective,rows);
      const {offset,limit}=page;
      res.json({ok:true,items:items.slice(offset,offset+limit),total:items.length,offset,limit});
    }catch{res.status(503).json({ok:false,code:'CONTACT_DIRECTORY_UNAVAILABLE'});}
  });

  for (const method of ['get','post'] as const) {
    app[method]('/api/admin/projects/:id/contacts', requirePermission(
      p => p.tokenVerified === true && p.role === UserRole.SUPER_ADMIN && p.status === 'Active'
    ), async (req,res) => {
      res.set('Cache-Control','private, no-store');
      try {
        const id=String(req.params.id);
        if (!db.privateContacts) {res.status(503).json({ok:false});return;}
        const sheet=id.startsWith('prj-') && !databaseProjectAuthority;
        if(sheet && (!masterSheet.isConfigured()||!masterSheet.isAuthorizedSheet())){
          res.status(503).json({ok:false});return;
        }
        const list=sheet?(await masterSheet.fetchActiveProjects(false)).projects:await db.listProjects();
        const source=list.find(p=>p.id===id && p.division==='Commercial');
        if(!source){res.status(404).json({ok:false});return;}
        let change;
        if(method==='post'){
          const parsed=projectContactChange(req.body);
          if(!parsed){res.status(400).json({ok:false,message:'Use a name, role and unique 10-digit Indian mobile number for each contact.'});return;}
          const {contacts,revision}=parsed;
          const [effective]=await db.applyProjectEdits([source]);
          if(effective?.developerStockStatus==='Sold Out' && contacts.some(c=>c.role==='Sourcing manager')){
            res.status(409).json({ok:false,message:'Sold-out projects use TLC. Remove the sourcing manager before saving.'});return;
          }
          change={revision,contacts,actor:req.principal!.id};
        }
        const result=await db.privateContacts(source,change);
        if(!result){res.status(409).json({ok:false,message:'Project or contacts changed. Reload before editing.'});return;}
        res.json({ok:true,...result});
      }catch{res.status(503).json({ok:false,message:'Private contacts unavailable. Reload before retrying.'});}
    });
  }

  app.post('/api/projects/:id/sourcing',requirePermission(p=>
    p.tokenVerified===true && p.status==='Active' && [UserRole.DEVELOPER,UserRole.SUPER_ADMIN].includes(p.role)
  ),async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{
      const principal=req.principal!;
      const admin=principal.role===UserRole.SUPER_ADMIN;
      const {action,revision=0,accountId,note=''}=req.body??{};
      const allowed=admin?['list','approve','decline','revoke','review']:['list','apply','submit'];
      if(!allowed.includes(action)||(!admin&&accountId!==undefined)){
        res.status(403).json({ok:false});return;
      }
      const target=admin?(action==='list'?null:accountId):principal.id;
      if((admin&&action!=='list'&&(typeof target!=='string'||!target||target===principal.id))||
         !Number.isSafeInteger(revision)||revision<0||revision>2147483647||
         typeof note!=='string'||note.length>1000||(['apply','submit'].includes(action)&&!note.trim())){
        res.status(400).json({ok:false,message:'Check the application or update details.'});return;
      }
      const id=String(req.params.id);
      const sheet=id.startsWith('prj-');
      if(!db.sourcing||!principal.email||(sheet&&(!masterSheet.isConfigured()||!masterSheet.isAuthorizedSheet()))){
        res.status(503).json({ok:false});return;
      }
      const projects=sheet?(await masterSheet.fetchActiveProjects(false)).projects:await db.listProjects();
      const project=projects.find(p=>p.id===id&&p.division==='Commercial');
      if(!project||(!admin&&isPrivateProjectDraft(project))){
        res.status(404).json({ok:false});return;
      }
      const [current]=await db.applyProjectEdits([project]);
      if(!current||((current.developerStockStatus==='Sold Out'||isPrivateProjectDraft(current))&&
          (!admin||action==='approve'))){
        res.status(409).json({ok:false,message:'Manager access is unavailable for this project.'});return;
      }
      const rows=await db.sourcing(project,principal.id,principal.email,target,action,revision,note.trim());
      if(action!=='list'&&!rows.length){
        res.status(409).json({ok:false,message:'Request changed or action unavailable. Reload the list.'});return;
      }
      res.json({ok:true,rows});
    }catch{res.status(503).json({ok:false,message:'Could not confirm manager access. Reload before retrying.'});}
  });

  app.post('/api/admin/projects', requirePermission(p => p.tokenVerified === true && p.status === 'Active' && isStaffRole(p.role) && p.role !== UserRole.READ_ONLY), async (req,res) => {
    res.set('Cache-Control','private, no-store');
    try {
      const parsedDraft=parseProjectDraft(req.body);
      if(!parsedDraft){res.status(400).json({ok:false,message:'Enter project name, locality and confirmed construction status.'});return;}
      const draft: DirectoryProject = {
        ...parsedDraft,
        submittedById: req.principal!.id,
        canonicalSlug: buildCanonicalProjectSlug(parsedDraft),
        publicationState: 'Draft',
        provenance: 'manual',
        updatedAt: new Date().toISOString(),
      };
      let sources: DirectoryProject[];
      if (databaseProjectAuthority) {
        if (!db.isConfigured()) {
          res.status(503).json({ok:false,message:'Authorized directory unavailable; cannot check duplicates.'});return;
        }
        sources = await db.listProjects();
      } else {
        if(!masterSheet.isConfigured()||!masterSheet.isAuthorizedSheet()){res.status(503).json({ok:false,message:'Authorized directory unavailable; cannot check duplicates.'});return;}
        const [live,stored]=await Promise.all([masterSheet.fetchActiveProjects(false),db.listProjects()]);
        if(!live.projects.some(p=>p.division==='Commercial')){res.status(503).json({ok:false,message:'Authorized directory unavailable; cannot check duplicates.'});return;}
        sources=[...live.projects,...stored];
      }
      const effective=await db.applyProjectEdits(sources);
      if(projectDraftDuplicate(draft,[...sources,...effective])||!await db.createProjectDraft(draft)){res.status(409).json({ok:false,message:'Matching project exists. Search the directory and edit it instead.'});return;}
      if (db.recordProjectFieldAudit) {
        await db.recordProjectFieldAudit({
          projectId: draft.id,
          action: 'create_draft',
          actorId: req.principal!.id,
          actorRole: req.principal!.role,
          previousState: undefined,
          nextState: 'Draft',
          changedFields: computeProjectFieldDiff(null, draft, ['officialName','developerName','locality','reraNumber','constructionStatus','canonicalSlug']),
          createdAt: new Date().toISOString(),
        }).catch(() => null);
      }
      res.status(201).json({ok:true,project:draft});
    }catch(err){handleRouteError(res,err);}
  });
  app.post('/api/admin/projects/:id/publication', requirePermission(
    p => p.tokenVerified === true && p.status === 'Active' && isStaffRole(p.role) && p.role !== UserRole.READ_ONLY
  ), async (req,res) => {
    res.set('Cache-Control','private, no-store');
    try {
      const id=String(req.params.id);
      const body=req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body) ||
          Object.keys(body).some(k=>!['action','reason'].includes(k)) ||
          !['submit','withdraw','reopen','approve','publish','return_for_correction','unpublish'].includes(body.action) || typeof body.reason !== 'string' ||
          !body.reason.trim() || body.reason.length>500) {
        res.status(400).json({ok:false,message:'Choose a valid review action and provide a reason or source.'}); return;
      }
      const principal = req.principal!;
      if (!['submit', 'reopen'].includes(body.action) && (!isApprovalRole(principal.role) || principal.tokenVerified !== true)) {
        res.status(403).json({ok:false,code:'FORBIDDEN',message:'Only authorized TLC Admins or Managers can approve, publish, return, or unpublish projects.'}); return;
      }
      const canTransitionAny = typeof db.transitionProjectPublicationState === 'function';
      if ((!id.startsWith('TLC-PRJ-DRAFT-') && !canTransitionAny) || (!db.transitionProjectDraft && !canTransitionAny)) {
        res.status(404).json({ok:false,message:'Draft workflow unavailable.'}); return;
      }
      const rawProjects = await db.listProjects();
      const effectiveProjects = typeof db.applyProjectEdits === 'function'
        ? await db.applyProjectEdits(rawProjects).catch(() => rawProjects)
        : rawProjects;
      const project = effectiveProjects.find(p => p.id === id && p.division === 'Commercial');
      if (!project) {res.status(404).json({ok:false,message:'Draft not found.'});return;}
      if (project.mergedIntoProjectId?.trim()) {
        res.status(409).json({ok:false,code:'PROJECT_MERGED_LOCKED',message:'Merged duplicate projects cannot be published or submitted.'});return;
      }
      const state=resolveProjectPublicationState(project) as import('./projectPublication.js').ProjectPublicationState;
      const releasing=body.action==='approve'||body.action==='publish';
      if(releasing){
        if(!project.developerName?.trim() || (body.action==='approve' ? !validSource(body.reason.trim()) : (project.id.startsWith('TLC-PRJ-DRAFT-') && !approvedRecord(project)))){
          res.status(400).json({ok:false,message:'A developer name and recorded verification source are required. Use a direct HTTPS source without query parameters.'});return;
        }
        let others: DirectoryProject[];
        if (databaseProjectAuthority) {
          others = (await db.listProjects()).filter(p=>p.id!==id);
        } else {
          if(!masterSheet.isConfigured()||!masterSheet.isAuthorizedSheet()){
            res.status(503).json({ok:false,message:'Cannot verify project duplicates.'});return;
          }
          const [live,stored]=await Promise.all([masterSheet.fetchActiveProjects(true),db.listProjects()]);
          if(!live.projects.length){res.status(503).json({ok:false,message:'Directory unavailable.'});return;}
          others=await db.applyProjectEdits([...live.projects,...stored.filter(p=>p.id!==id)]);
        }
        if(projectDraftDuplicate(project,others)){
          res.status(409).json({ok:false,message:'Matching project name and locality or registration already exists.'});return;
        }
      }
      const event=projectPublicationTransition({state,action:body.action,actorId:principal.id,
        role:principal.role,active:true,commercial:true,duplicate:false,evidenceConfirmed:releasing,
        reason:body.reason,at:new Date().toISOString()});
      const persisted = event
        ? (id.startsWith('TLC-PRJ-DRAFT-') && db.transitionProjectDraft
            ? await db.transitionProjectDraft(id,state,event)
            : db.transitionProjectPublicationState
              ? await db.transitionProjectPublicationState(id,state,event)
              : false)
        : false;
      if (!event || !persisted) {
        res.status(409).json({ok:false,message:'Invalid or conflicting draft transition.'});return;
      }
      if (db.recordProjectFieldAudit) {
        const auditAction =
          body.action === 'submit' ? 'submit_review' :
          body.action === 'return_for_correction' ? 'return_for_correction' :
          body.action === 'unpublish' ? 'unpublish' :
          body.action;
        await db.recordProjectFieldAudit({
          projectId: id,
          action: auditAction,
          actorId: principal.id,
          actorRole: principal.role,
          reason: body.reason.trim(),
          previousState: event.from,
          nextState: event.to,
          changedFields: [{ field: 'publicationState', before: event.from, after: event.to }],
          createdAt: event.at,
        }).catch(() => null);
      }
      res.json({ok:true,state:event.to});
    } catch(err){handleRouteError(res,err);}
  });
  app.patch('/api/admin/projects/:id', requirePermission(
    p => p.tokenVerified === true && p.status === 'Active' && ((isStaffRole(p.role) && p.role !== UserRole.READ_ONLY) || p.role === UserRole.DEVELOPER)
  ), async (req, res) => {
    try {
      const stringFields = [
        'officialName', 'alternateName', 'developerName', 'developerId', 'locality', 'sublocality',
        'zone', 'category', 'subcategory', 'reraNumber', 'constructionStatus', 'areaRange', 'priceRange',
        'expectedPossession', 'configurationsSummary', 'officialUrl', 'floorPlateDetails',
        'parkingRatioDetails', 'visitorParkingDetails', 'powerBackupDetails', 'waterStpDetails',
        'liftDetails', 'hvacDetails', 'developerStockStatus',
        'overviewDescription', 'city', 'completeAddress', 'pincode', 'launchDate',
        'landAreaSqFt', 'totalDevelopmentSqFt', 'loadingPercent', 'floorToFloorHeight',
        'fireSafetyDetails', 'buildingGrade', 'greenCertification',
        'mahareraApplicable', 'mahareraValidityDate', 'ocStatus', 'ccStatus', 'fireNocStatus',
        'indicativeLeaseRate', 'indicativeSaleRate', 'maintenanceCharges', 'camCharges',
        'pricingSource', 'lastPricingVerifiedAt'
      ] as const;
      const arrayFields = ['towers', 'amenities', 'authorizedAccountIds'] as const;
      const integerFields = ['totalFloors', 'totalUnits', 'numberOfBuildings'] as const;
      const floatFields = ['latitude', 'longitude'] as const;
      const numberFields = [...integerFields, ...floatFields] as const;
      const controlFields = ['confirmIdentityChange', 'identityOverrideReason'] as const;
      const allowedAll = new Set<string>([...stringFields, ...arrayFields, ...numberFields, ...controlFields]);
      const changes: Partial<DirectoryProject> = {};
      res.set('Cache-Control','private, no-store');
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length === 0 || Object.keys(body).some(field => !allowedAll.has(field))) {
        res.status(400).json({ok:false,message:'Invalid project edit fields.'}); return;
      }
      const isActorStaff = Boolean(req.principal && isStaffRole(req.principal.role) && req.principal.role !== UserRole.READ_ONLY);
      if (!isActorStaff) {
        const devRepBlockedFields = new Set<string>([
          'officialName', 'locality', 'reraNumber', 'developerName', 'developerId',
          'authorizedAccountIds', 'confirmIdentityChange', 'identityOverrideReason',
        ]);
        const blocked = Object.keys(body).filter((k) => devRepBlockedFields.has(k));
        if (blocked.length > 0) {
          res.status(403).json({
            ok: false,
            code: 'FORBIDDEN',
            message: 'Developer Representatives cannot modify project identity, RERA registration, or developer ownership.',
            fields: blocked,
          });
          return;
        }
      }
      const confirmIdentityChange = body.confirmIdentityChange === true;
      const identityOverrideReason = typeof body.identityOverrideReason === 'string' ? body.identityOverrideReason.trim() : undefined;
      if (body.confirmIdentityChange !== undefined && typeof body.confirmIdentityChange !== 'boolean') {
        res.status(400).json({ok:false,message:'confirmIdentityChange must be a boolean.'}); return;
      }
      if (body.identityOverrideReason !== undefined && (typeof body.identityOverrideReason !== 'string' || body.identityOverrideReason.trim().length > 500)) {
        res.status(400).json({ok:false,message:'identityOverrideReason must be a string up to 500 characters.'}); return;
      }
      const isVerifiedSuperAdmin =
        req.principal?.role === UserRole.SUPER_ADMIN &&
        req.principal?.status === 'Active' &&
        req.principal?.tokenVerified === true;

      for (const field of stringFields) {
        if (!Object.hasOwn(body, field)) continue;
        const value = body[field];
        const maxLen = field === 'overviewDescription' || field === 'configurationsSummary' ? 1200 : 240;
        if (typeof value !== 'string' || value.trim().length > maxLen ||
          (['officialName', 'locality'].includes(field) && !value.trim()) ||
          (field === 'developerStockStatus' && !['','Unknown','Available','Sold Out'].includes(value)) ||
          (field === 'mahareraApplicable' && !['','Yes','No','Exempt'].includes(value)) ||
          (field === 'constructionStatus' && !['Ready to Move', 'Completed', 'Under Construction', 'New Launch'].includes(value))) {
          res.status(400).json({ ok: false, message: 'Check the project details and try again.' });
          return;
        }
        Object.assign(changes, { [field]: value.trim() });
      }
      for (const field of arrayFields) {
        if (!Object.hasOwn(body, field)) continue;
        if (field === 'authorizedAccountIds' && !isVerifiedSuperAdmin) {
          res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Only Super Admin can assign authorized developer accounts.' });
          return;
        }
        const raw = body[field];
        if (!Array.isArray(raw) || raw.length > 60 || raw.some((x) => typeof x !== 'string' || x.trim().length > 80)) {
          res.status(400).json({ ok: false, message: `Invalid ${field} list.` });
          return;
        }
        const clean = Array.from(new Set(raw.map((x) => x.trim()).filter(Boolean)));
        Object.assign(changes, { [field]: clean });
      }
      for (const field of integerFields) {
        if (!Object.hasOwn(body, field)) continue;
        const raw = body[field];
        if (raw === null || raw === '') {
          Object.assign(changes, { [field]: undefined });
          continue;
        }
        const num = typeof raw === 'number' ? raw : Number(raw);
        if (!Number.isSafeInteger(num) || num < 0 || num > 100000) {
          res.status(400).json({ ok: false, message: `Invalid ${field} count.` });
          return;
        }
        Object.assign(changes, { [field]: num });
      }
      for (const field of floatFields) {
        if (!Object.hasOwn(body, field)) continue;
        const raw = body[field];
        if (raw === null || raw === '') {
          Object.assign(changes, { [field]: undefined });
          continue;
        }
        const num = typeof raw === 'number' ? raw : Number(raw);
        const bound = field === 'latitude' ? 90 : 180;
        if (!Number.isFinite(num) || num < -bound || num > bound) {
          res.status(400).json({ ok: false, message: `Invalid ${field} coordinate.` });
          return;
        }
        Object.assign(changes, { [field]: Number(num.toFixed(6)) });
      }
      if (Object.keys(changes).length === 0) {
        res.status(400).json({ok:false,message:'Provide at least one project field to update.'}); return;
      }
      const id = String(req.params.id);
      const sheet = id.startsWith('prj-') && !databaseProjectAuthority;
      if(sheet&&(!masterSheet.isConfigured()||!masterSheet.isAuthorizedSheet())){
        res.status(503).json({ok:false,message:'Authorized directory unavailable; cannot edit a sheet project.'});return;
      }
      const rawProjects = sheet ? (await masterSheet.fetchActiveProjects(false)).projects : await db.listProjects();
      const projects = typeof db.applyProjectEdits === 'function'
        ? await db.applyProjectEdits(rawProjects).catch(() => rawProjects)
        : rawProjects;
      const project = projects.find(item => item.id === id && item.division === 'Commercial');
      if (!project) { res.status(404).json({ ok: false, message: 'Commercial project not found.' }); return; }
      if (!isActorStaff) {
        const isAssignedRep =
          req.principal?.role === UserRole.DEVELOPER &&
          Array.isArray(project.authorizedAccountIds) &&
          project.authorizedAccountIds.includes(req.principal.id);
        if (!isAssignedRep) {
          res.status(403).json({
            ok: false,
            code: 'FORBIDDEN',
            message: 'You can only edit commercial projects explicitly assigned to your Developer Representative account.',
          });
          return;
        }
      }
      if (project.mergedIntoProjectId?.trim()) {
        res.status(409).json({ ok: false, code: 'PROJECT_MERGED_LOCKED', message: 'Merged duplicate projects cannot be edited directly.' });
        return;
      }

      const allProps = typeof db.listProperties === 'function' ? await db.listProperties().catch(() => []) : [];
      const linkedCount = countLinkedPropertiesForProject(project, allProps, projects).length;
      const identityCheck = checkProtectedIdentityMutation(project, changes as Record<string, unknown>, {
        linkedPropertyCount: linkedCount,
        isSuperAdmin: isVerifiedSuperAdmin,
        confirmIdentityChange,
        identityOverrideReason,
      });
      if (!identityCheck.allowed) {
        res.status(409).json({
          ok: false,
          code: identityCheck.code,
          message: identityCheck.message,
          fields: identityCheck.fields,
        });
        return;
      }
      // Identity-changing edits must be checked against original and effective
      // directory identities; do not permit stale source or duplicate IDs.
      if(['officialName','locality','reraNumber'].some(field=>Object.hasOwn(changes,field))){
        let all: DirectoryProject[];
        if (databaseProjectAuthority) {
          all = await db.listProjects();
        } else {
          if(!masterSheet.isConfigured()||!masterSheet.isAuthorizedSheet()){
            res.status(503).json({ok:false,message:'Authorized directory unavailable; cannot check duplicate identity.'});return;
          }
          const [live,stored]=await Promise.all([masterSheet.fetchActiveProjects(false),db.listProjects()]);
          if(!live.projects.some(p=>p.division==='Commercial')){
            res.status(503).json({ok:false,message:'Authorized directory unavailable; cannot check duplicate identity.'});return;
          }
          all=[...live.projects,...stored.filter(p=>!p.id.startsWith('prj-'))];
        }
        const effective=await db.applyProjectEdits(all);
        const current=effective.find(p=>p.id===id);
        if(!current){res.status(409).json({ok:false,message:'Project identity changed. Reload before editing.'});return;}
        const candidate={...current,...changes};
        if(projectDraftDuplicate(candidate,[...all,...effective].filter(p=>p.id!==id))){
          res.status(409).json({ok:false,message:'Matching project name and locality or registration already exists.'});return;
        }
      }
      const patchWithTimestamp: Partial<DirectoryProject> = {
        ...changes,
        updatedAt: new Date().toISOString(),
      };
      const saved = await db.saveProjectEdit(project, patchWithTimestamp);
      const mergedProject = { ...project, ...saved, ...patchWithTimestamp };
      if (db.recordProjectFieldAudit) {
        const diff = computeProjectFieldDiff(project, mergedProject, Object.keys(changes));
        await db.recordProjectFieldAudit({
          projectId: project.id,
          action: identityCheck.overrideUsed
            ? 'identity_override'
            : project.id.startsWith('TLC-PRJ-DRAFT-')
              ? 'update_draft'
              : 'update_project',
          actorId: req.principal!.id,
          actorRole: req.principal!.role,
          reason: identityCheck.overrideUsed ? identityOverrideReason : undefined,
          previousState: resolveProjectPublicationState(project),
          nextState: resolveProjectPublicationState(mergedProject),
          changedFields: diff,
          createdAt: new Date().toISOString(),
        }).catch(() => null);
      }
      res.json({ ok: true, project: mergedProject });
    } catch (err) { handleRouteError(res, err); }
  });

  app.get('/api/projects', async (req, res) => {
    try {
      const staffViewer = Boolean(
        req.principal &&
        req.principal.tokenVerified === true &&
        req.principal.status === 'Active' &&
        isStaffRole(req.principal.role)
      );
      res.setHeader(
        'Cache-Control',
        staffViewer ? 'private, no-store' : 'public, max-age=60, stale-while-revalidate=300'
      );
      const forceRefresh = staffViewer && req.query.refresh === 'true';
      if (forceRefresh) {
        db.invalidateEgressCache?.('projects');
        db.invalidateEgressCache?.('central_media');
      }
      if (!staffViewer) {
        const cachedDirectory = publicProjectsDirectoryCache.get('public-directory');
        if (cachedDirectory) {
          sendPublicJsonWithEtag(req, res, cachedDirectory, 'public, max-age=60, stale-while-revalidate=300');
          return;
        }
      }
      const startEpoch = !staffViewer ? publicProjectsDirectoryCache.readEpochKey() : null;
      let dbProjects: Awaited<ReturnType<typeof db.listProjects>> = [];
      let approvedMedia: Awaited<ReturnType<typeof db.listCentralMedia>> = [];
      let dbAvailable = false;
      let mediaAvailable = false;

      if (db.isConfigured()) {
        // A failed media query must not discard a successful project-directory read.
        const [projectResult, mediaResult] = await Promise.allSettled([
          db.listProjects(),
          typeof db.listApprovedCentralMedia === 'function'
            ? db.listApprovedCentralMedia()
            : db.listCentralMedia(),
        ]);
        if (projectResult.status === 'fulfilled') {
          dbProjects = projectResult.value;
          dbAvailable = true;
        } else {
          console.error(
            '[api/projects] database project query failed:',
            projectResult.reason instanceof Error ? projectResult.reason.message : projectResult.reason
          );
          if (!(projectResult.reason instanceof DatabaseUnavailableError)) {
            throw projectResult.reason;
          }
        }
        if (mediaResult.status === 'fulfilled') {
          approvedMedia = mediaResult.value.filter(
            (m) => m.approvedForPublic && m.approvalStatus === 'Approved'
          );
          mediaAvailable = true;
        } else {
          console.error(
            '[api/projects] database media query failed:',
            mediaResult.reason instanceof Error ? mediaResult.reason.message : mediaResult.reason
          );
        }
      } else {
        console.error('[api/projects] DATABASE_URL is not configured on server.');
      }
      if (!mediaAvailable) {
        res.setHeader('Cache-Control', 'no-store');
      }

      if (databaseProjectAuthority) {
        if (!dbAvailable) {
          res.status(503).json({
            ok: false,
            code: 'PROJECT_DIRECTORY_UNAVAILABLE',
            message: 'The project directory database is temporarily unavailable.',
            projects: [],
            centralMediaLibrary: projectDirectoryMedia(approvedMedia, staffViewer, []),
          });
          return;
        }
        dbProjects = dbProjects.filter((p) => p.division === 'Commercial');
        const storedProjects = directoryProjects(await db.applyProjectEdits(dbProjects), staffViewer);
        const commercialCount = storedProjects.length;
        const payload = {
          ok: true,
          source: 'hostinger-postgres',
          mediaAvailable,
          directoryFreshness: 'stored',
          count: storedProjects.length,
          commercialCount,
          residentialCount: 0,
          projects: storedProjects,
          centralMediaLibrary: projectDirectoryMedia(approvedMedia, staffViewer, storedProjects),
        };
        if (!staffViewer && mediaAvailable) {
          publicProjectsDirectoryCache.set('public-directory', payload, startEpoch);
          sendPublicJsonWithEtag(req, res, payload, 'public, max-age=60, stale-while-revalidate=300');
          return;
        }
        res.json(payload);
        return;
      }

      // Always prefer authoritative Master Sheet dataset (with 5-min memory TTL cache) so DB never gets stuck on stale partial counts (e.g. 356 / 942 vs 943)
      if (masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
        try {
          const live = await masterSheet.fetchActiveProjects(forceRefresh);

          const dbById = new Map(dbProjects.map((p) => [p.id, p]));
          const liveWithGovernance = live.projects.map((lp) =>
            overlayStoredProjectGovernance(lp, dbById.get(lp.id))
          );
          const customProjects = dbProjects.filter((p) => !p.id.startsWith('prj-'));
          const directory = (
            customProjects.length > 0
              ? [...liveWithGovernance, ...customProjects].sort((a, b) =>
                  a.officialName.localeCompare(b.officialName)
                )
              : liveWithGovernance).filter((p) => p.division === 'Commercial');
          // A directory GET must never reconcile or mutate stored inventory.
          const editedDirectory = dbAvailable
            ? await db.applyProjectEdits(directory).catch((err) => {
                if (err instanceof DatabaseUnavailableError) return directory;
                throw err;
              })
            : directory;
          const combinedProjects = directoryProjects(editedDirectory, staffViewer);
          const commercialCount = combinedProjects.length;
          const residentialCount = 0;

          const payload = {
            ok: true,
            source: 'tlc-master-sheet-live',
            mediaAvailable,
            sheetIdSuffix: staffViewer ? live.sheetId.slice(-5) : undefined,
            count: combinedProjects.length,
            commercialCount,
            residentialCount,
            stats: {
              ...(staffViewer ? live.stats : {}),
              totalActiveProjects: combinedProjects.length,
              commercialProjects: commercialCount,
              residentialProjects: residentialCount,
            },
            tabsScanned: staffViewer ? live.tabsScanned : undefined,
            fetchedAt: live.fetchedAt,
            projects: combinedProjects,
            centralMediaLibrary: projectDirectoryMedia(approvedMedia, staffViewer, combinedProjects),
          };
          if (!staffViewer && mediaAvailable) {
            publicProjectsDirectoryCache.set('public-directory', payload, startEpoch);
            sendPublicJsonWithEtag(req, res, payload, 'public, max-age=60, stale-while-revalidate=300');
            return;
          }
          res.json(payload);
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
        const storedProjects = directoryProjects(await db.applyProjectEdits(dbProjects), staffViewer);
        const commercialCount = storedProjects.length;
        const residentialCount = 0;
        const payload = {
          ok: true,
          source: 'supabase-postgres',
          mediaAvailable,
          directoryFreshness: 'stored',
          count: storedProjects.length,
          commercialCount,
          residentialCount,
          projects: storedProjects,
          centralMediaLibrary: projectDirectoryMedia(approvedMedia, staffViewer, storedProjects),
        };
        if (!staffViewer && mediaAvailable) {
          publicProjectsDirectoryCache.set('public-directory', payload, startEpoch);
          sendPublicJsonWithEtag(req, res, payload, 'public, max-age=60, stale-while-revalidate=300');
          return;
        }
        res.json(payload);
        return;
      }

      if (!masterSheet.isAuthorizedSheet()) {
        res.status(503).json({
          ok: false,
          code: 'UNAUTHORIZED_MASTER_SHEET',
          message: 'The authorized project directory is temporarily unavailable.',
          projects: [],
          centralMediaLibrary: projectDirectoryMedia(approvedMedia, staffViewer, []),
        });
        return;
      }

      res.status(503).json({
        ok: false,
        code: 'MASTER_SHEET_NOT_CONFIGURED',
        message:
          'The project directory is temporarily unavailable. Please retry shortly.',
        projects: [],
        centralMediaLibrary: projectDirectoryMedia(approvedMedia, staffViewer, []),
      });
    } catch (err) {
      // Keep operator-only configuration details out of anonymous responses.
      if (!(req.principal && req.principal.tokenVerified === true && req.principal.status === 'Active' && isStaffRole(req.principal.role))) {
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
      (p) => p.tokenVerified === true && p.status === 'Active' && isStaffRole(p.role),
      'Centralized Media Library governance is restricted to active authorized TLC staff.'
    ),
    async (req, res) => {
      try {
        const projectId = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
        const scope = typeof req.query.scope === 'string' ? req.query.scope.trim() : '';
        const approvalStatus =
          typeof req.query.approvalStatus === 'string' ? req.query.approvalStatus.trim() : '';
        const rawLimit = Number(req.query.limit);
        const rawOffset = Number(req.query.offset);
        const limit =
          Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(500, Math.trunc(rawLimit)) : 200;
        const offset =
          Number.isFinite(rawOffset) && rawOffset > 0 ? Math.trunc(rawOffset) : 0;

        if (typeof db.queryCentralMediaPage === 'function') {
          const page = await db.queryCentralMediaPage({
            projectId: projectId || undefined,
            scope: scope || undefined,
            approvalStatus: approvalStatus || undefined,
            limit,
            offset,
          });
          res.json({
            ok: true,
            count: page.items.length,
            total: page.total,
            limit: page.limit,
            offset: page.offset,
            hasMore: page.hasMore,
            items: page.items,
          });
          return;
        }

        const all = await db.listCentralMedia();
        const filtered = all.filter((m) => {
          if (projectId && m.projectId !== projectId) return false;
          if (scope && scope !== 'ALL' && m.scope !== scope) return false;
          if (approvalStatus && approvalStatus !== 'ALL' && m.approvalStatus !== approvalStatus) {
            return false;
          }
          return true;
        });
        const items = filtered.slice(offset, offset + limit);
        res.json({
          ok: true,
          count: items.length,
          total: filtered.length,
          limit,
          offset,
          hasMore: offset + items.length < filtered.length,
          items,
        });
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

        const isApprover =
          isApprovalRole(principal.role) &&
          principal.status === 'Active' &&
          principal.tokenVerified === true;
        const category = (body.category || 'Building Elevation') as MediaCategory;
        const scope = (body.scope || suggestScopeForCategory(category)) as MediaScope;
        if (scope === 'UNIT' && !isApprover) {
          res.status(400).json({
            ok: false,
            message: 'Unit-level interior photos must remain attached strictly to their individual unit listing.',
          });
          return;
        }

        const cleanProjectId = body.projectId?.trim() || undefined;
        let isAssignedDevRepForProject = false;
        if (!isApprover && principal.role === UserRole.DEVELOPER && principal.status === 'Active' && principal.tokenVerified === true) {
          if (cleanProjectId) {
            const allProjects = await loadAllEffectiveCommercialProjectsForPortals().catch(() => []);
            const targetProj = allProjects.find((p) => p.id === cleanProjectId);
            isAssignedDevRepForProject = Boolean(
              targetProj &&
              Array.isArray(targetProj.authorizedAccountIds) &&
              targetProj.authorizedAccountIds.includes(principal.id)
            );
          }
          if (!isAssignedDevRepForProject && principal.authProvider === 'otp') {
            res.status(403).json({
              ok: false,
              code: 'FORBIDDEN',
              message: 'You can only upload media to commercial projects assigned to your Developer Representative account.',
            });
            return;
          }
        }
        const requestedApproval = Boolean(body.approvedForPublic || body.approvalStatus === 'Approved');
        const projectLockedReason = await checkProjectMediaApprovalLock(cleanProjectId);
        if ((isApprover || isAssignedDevRepForProject) && requestedApproval && projectLockedReason) {
          res.status(409).json({
            ok: false,
            code: projectLockedReason.code,
            message: projectLockedReason.message,
          });
          return;
        }

        const today = new Date().toISOString().slice(0, 10);
        const approveNow = (isApprover || isAssignedDevRepForProject) && !projectLockedReason && requestedApproval;

        const record: PropertyMediaItem = {
          id: body.id?.trim() || `cm-${crypto.randomUUID().slice(0, 12)}`,
          url: rawUrl,
          category,
          caption: body.caption?.trim() || undefined,
          displayOrder: typeof body.displayOrder === 'number' ? body.displayOrder : 999,
          scope,
          projectId: cleanProjectId,
          projectName: body.projectName?.trim() || undefined,
          towerName: body.towerName?.trim() || undefined,
          propertyId: body.propertyId?.trim() || undefined,
          propertyCode: body.propertyCode?.trim() || undefined,
          isCover: Boolean(body.isCover),
          isProjectCover: approveNow ? Boolean(body.isProjectCover) : false,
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
        if (saved.isProjectCover && approveNow) {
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
      (p) =>
        p.tokenVerified === true &&
        p.status === 'Active' &&
        (isApprovalRole(p.role) || canSubmitProperty(p.role, p.status)),
      'Authentication required to update media metadata.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const isApprover = isApprovalRole(principal.role);
        const id = String(req.params.id || '').trim();
        const existing =
          typeof db.getCentralMediaById === 'function'
            ? await db.getCentralMediaById(id)
            : (await db.listCentralMedia()).find((m) => m.id === id) ?? null;
        if (!existing) {
          res.status(404).json({ ok: false, message: 'Central media item not found.' });
          return;
        }

        if (!isApprover) {
          const uploadedByMatch =
            Boolean(existing.uploadedBy) && existing.uploadedBy === principal.id;
          let propertyOwnerMatch = false;
          if (!uploadedByMatch && existing.propertyId && typeof db.getPropertyByIdOrCode === 'function') {
            const linkedProp = await db.getPropertyByIdOrCode(existing.propertyId).catch(() => null);
            propertyOwnerMatch = Boolean(linkedProp && linkedProp.submittedById === principal.id);
          }
          if (!uploadedByMatch && !propertyOwnerMatch) {
            res.status(403).json({
              ok: false,
              code: 'MEDIA_OWNERSHIP_REQUIRED',
              message: 'You can only edit metadata on media linked to your own listings.',
            });
            return;
          }
        }

        const patch = (req.body ?? {}) as Partial<PropertyMediaItem> & {
          decision?: ReviewDecisionAction;
          reason?: string;
          requestedDocuments?: string[];
        };
        if (
          isApprover &&
          patch.approvalStatus !== undefined &&
          !['Approved', 'Rejected', 'Pending Review'].includes(patch.approvalStatus)
        ) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_APPROVAL_STATUS',
            message: 'approvalStatus must be Approved, Rejected, or Pending Review.',
          });
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        const nextCategory = (patch.category ?? existing.category) as MediaCategory;
        const nextScope = (patch.scope ?? existing.scope ?? suggestScopeForCategory(nextCategory)) as MediaScope;
        const derivedApproval = isApprover
          ? patch.decision === 'Approved'
            ? 'Approved'
            : patch.decision === 'Rejected'
              ? 'Rejected'
              : patch.decision === 'Documents Requested'
                ? 'Pending Review'
                : patch.approvalStatus
          : undefined;
        const nextApproval = isApprover
          ? derivedApproval ?? existing.approvalStatus ?? 'Pending Review'
          : existing.approvalStatus ?? 'Pending Review';
        const nextApprovedForPublic = isApprover
          ? patch.approvedForPublic !== undefined
            ? Boolean(patch.approvedForPublic) && nextApproval === 'Approved'
            : nextApproval === 'Approved'
          : Boolean(existing.approvedForPublic);
        const nextProjectId =
          patch.projectId !== undefined ? patch.projectId.trim() || undefined : existing.projectId;
        if (nextApprovedForPublic) {
          const projectLockedReason = await checkProjectMediaApprovalLock(nextProjectId);
          if (projectLockedReason) {
            res.status(409).json({
              ok: false,
              code: projectLockedReason.code,
              message: projectLockedReason.message,
            });
            return;
          }
        }
        const nextIsProjectCover = nextApprovedForPublic
          ? patch.isProjectCover !== undefined
            ? Boolean(patch.isProjectCover)
            : existing.isProjectCover
          : false;

        const updated: PropertyMediaItem = {
          ...existing,
          category: nextCategory,
          scope: nextScope,
          caption: patch.caption !== undefined ? patch.caption.trim() || undefined : existing.caption,
          projectId: nextProjectId,
          projectName: patch.projectName !== undefined ? patch.projectName.trim() || undefined : existing.projectName,
          towerName: patch.towerName !== undefined ? patch.towerName.trim() || undefined : existing.towerName,
          usageRights: patch.usageRights ?? existing.usageRights,
          displayOrder: typeof patch.displayOrder === 'number' ? patch.displayOrder : existing.displayOrder,
          isProjectCover: nextIsProjectCover,
          approvalStatus: nextApproval,
          approvedForPublic: nextApprovedForPublic,
          approvedAt: nextApprovedForPublic ? existing.approvedAt || today : existing.approvedAt,
          approvedBy: nextApprovedForPublic ? existing.approvedBy || principal.name : existing.approvedBy,
        };

        const saved = await db.upsertCentralMedia(updated);
        if (saved.isProjectCover && saved.approvedForPublic && patch.isProjectCover === true) {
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
            ...(patch.decision ? { decision: patch.decision } : {}),
            ...(typeof patch.reason === 'string' && patch.reason.trim() ? { reason: patch.reason.trim().slice(0, 300) } : {}),
          },
        });
        if (patch.decision || patch.approvalStatus) {
          const mediaDecision: ReviewDecisionAction =
            patch.decision ?? (saved.approvalStatus === 'Approved' ? 'Approved' : 'Rejected');
          await portalGovernance.saveReviewDecision({
            entityType: 'media',
            entityId: saved.id,
            decision: mediaDecision,
            reason: (typeof patch.reason === 'string' && patch.reason.trim()) || `Media ${mediaDecision} by TLC Super Admin.`,
            requestedDocuments: Array.isArray(patch.requestedDocuments) ? patch.requestedDocuments : undefined,
            reviewedBy: principal.id,
            reviewedByName: principal.name,
            reviewedAt: new Date().toISOString(),
            actorEmail: principal.email,
            actorRole: principal.role,
          });
        }
        res.json({ ok: true, item: saved });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/central-media/reorder',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'Only active authorized TLC Admins and Managers can reorder Centralized Project Media.'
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
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'Only active authorized TLC Admins and Managers can delete Centralized Project Media.'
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
  app.get('/api/public/properties/:codeOrId', requirePermission(
    p => p.tokenVerified === true && p.role !== UserRole.GUEST,
    'Sign in with a verified account to view full property details.'
  ), async (req, res) => {
    try {
      const codeOrId = decodeURIComponent(String(req.params.codeOrId || '')).trim();
      const prop = await resolvePropertyBySlugOrId(publicDb, codeOrId);
      if (!prop) {
        res.status(404).json({ ok: false, message: 'Property listing not found.' });
        return;
      }

      res.setHeader('Cache-Control', 'private, no-store');
      if (!isVerifiedPublicAvailable(prop)) {
        res.status(404).json({
          ok: false,
          code: 'PROPERTY_NOT_PUBLICLY_AVAILABLE',
          message: 'This property is not currently available for public viewing.',
        });
        return;
      }

      const [commercialProjects, mediaAll] = await Promise.all([
        listEffectiveCommercialProjects().catch(() => [] as DirectoryProject[]),
        (typeof db.listApprovedCentralMedia === 'function'
          ? db.listApprovedCentralMedia()
          : db.listCentralMedia()
        ).catch(() => [] as PropertyMediaItem[]),
      ]);
      const matchedProject =
        (prop.projectId
          ? commercialProjects.find((p) => doesPropertyLinkToProject(prop, p, commercialProjects)) ?? null
          : null) ?? matchProjectForProperty(prop, commercialProjects);
      const approvedCentral = mediaAll.filter(m => {
        if (!m.approvedForPublic || m.approvalStatus !== 'Approved') return false;
        if (m.scope === 'UNIT') return m.propertyId === prop.id && isApprovedPropertyMedia(prop,m);
        return !!matchedProject && (!prop.projectId || prop.projectId===matchedProject.id) && m.projectId === matchedProject.id && !m.propertyId && !m.propertyCode &&
          (m.scope === 'PROJECT' || (m.scope === 'TOWER' && !!prop.towerName && m.towerName===prop.towerName));
      });

      res.json({
        ok: true,
        property: projectPublicProperty(prop),
        project: matchedProject ? directoryProjects([matchedProject], false)[0] : matchedProject,
        centralMediaLibrary: directoryMedia(approvedCentral, false).map(media => isPricePrivate(prop) ? {...media,caption:undefined} : media),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/public/projects/:idOrSlug', async (req, res) => {
    try {
      const idOrSlug = decodeURIComponent(String(req.params.idOrSlug || '')).trim();
      const cacheKey = idOrSlug.toLowerCase();
      const cachedDetail = publicProjectDetailCache.get(cacheKey);
      if (cachedDetail) {
        sendPublicJsonWithEtag(req, res, cachedDetail, 'public, max-age=60, stale-while-revalidate=300');
        return;
      }
      const startEpoch = publicProjectDetailCache.readEpochKey();
      const dbStored = db.isConfigured() ? await db.listProjects().catch(() => []) : [];
      let projects = dbStored;
      if (!databaseProjectAuthority && !findProjectBySlugOrId(projects, idOrSlug) && masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
        const live = await masterSheet.fetchActiveProjects(false).catch(() => null);
        if (live) {
          const dbById = new Map(dbStored.map((p) => [p.id, p]));
          const mergedLive = live.projects.map((lp) =>
            overlayStoredProjectGovernance(lp, dbById.get(lp.id))
          );
          projects = [...mergedLive, ...dbStored.filter((p) => !p.id.startsWith('prj-'))];
        }
      }
      const edited = await db.applyProjectEdits(projects).catch(() => projects);
      const original = findProjectBySlugOrId(projects, idOrSlug);
      const project = original ? edited.find(item => item.id === original.id) : findProjectBySlugOrId(edited, idOrSlug);
      if (!project || project.division !== 'Commercial' || isPrivateProjectDraft(project) || !isProjectPubliclyVisible(project as any)) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(404).json({ ok: false, message: 'Project not found.' });
        return;
      }

      const [allProps, mediaAll] = db.isConfigured()
        ? await Promise.all([
            publicDb.listProperties(),
            (typeof db.listApprovedCentralMedia === 'function'
              ? db.listApprovedCentralMedia()
              : db.listCentralMedia()
            ).catch(() => [] as PropertyMediaItem[]),
          ])
        : [[] as PropertyItem[], [] as PropertyMediaItem[]];

      const commercialProjects = edited.filter(
        (row) => row.division === 'Commercial' && !isPrivateProjectDraft(row) && isProjectPubliclyVisible(row as any)
      );
      const publicUnits = allProps.filter(p => {
        if (!isVerifiedPublicAvailable(p)) return false;
        if (p.projectId) {
          return doesPropertyLinkToProject(p, project, commercialProjects);
        }
        return matchProjectForProperty(p, commercialProjects)?.id === project.id;
      }).map(projectPublicProperty);

      const approvedCentral = mediaAll.filter((m) => {
        if (!m.approvedForPublic || m.approvalStatus !== 'Approved') return false;
        return (m.scope==='PROJECT'||m.scope==='TOWER') && m.projectId===project.id && !m.propertyId && !m.propertyCode;
      });

      const publicProject = directoryProjects([project], false)[0];
      const publicCompleteness = evaluateProjectCompleteness(project, {
        approvedMediaCount: approvedCentral.length,
        linkedPropertyCount: publicUnits.length,
      });

      const isSoldOut = project.developerStockStatus === 'Sold Out';
      let hasAssignedSourcingManager = false;
      if (!isSoldOut && db.isConfigured() && typeof db.listPrivateProjectContactRows === 'function') {
        const contactRows = await db.listPrivateProjectContactRows([project.id]).catch(() => []);
        const row = contactRows.find((r) => r.project_id === project.id);
        if (row && Array.isArray(row.contacts)) {
          hasAssignedSourcingManager = row.contacts.some(
            (c) =>
              Boolean(c && typeof c === 'object' && (c as { role?: string }).role === 'Sourcing manager')
          );
        }
      }

      const publicRouting = isSoldOut
        ? {
            mode: 'tlc-sold-out' as const,
            deskName: 'The Leasing Company — Commercial Desk',
          }
        : hasAssignedSourcingManager
          ? {
              mode: 'tlc-sourcing-assigned' as const,
              deskName: 'The Leasing Company — Authorized Sourcing Desk',
              coordinatorLabel: 'TLC Authorized Sourcing Coordinator',
            }
          : {
              mode: 'tlc-desk-fallback' as const,
              deskName: 'The Leasing Company — Commercial Desk',
            };

      const payload = {
        ok: true,
        project: {
          ...publicProject,
          canonicalSlug: buildCanonicalProjectSlug(project),
          publicRouting,
        },
        completeness: {
          score: publicCompleteness.score,
          tier: publicCompleteness.tier,
        },
        centralMedia: directoryMedia(approvedCentral, false),
        properties: publicUnits,
      };
      publicProjectDetailCache.set(cacheKey, payload, startEpoch);
      sendPublicJsonWithEtag(req, res, payload, 'public, max-age=60, stale-while-revalidate=300');
    } catch (err) {
      res.setHeader('Cache-Control', 'no-store');
      handleRouteError(res, err);
    }
  });

  app.get('/api/og/image/property/:codeOrId', async (req, res) => {
    try {
      const codeOrId = String(req.params.codeOrId || '').trim();
      const img = await ogCoverBinaryCache.getOrLoad(`property:${codeOrId.toLowerCase()}`, () =>
        resolveBinaryCoverImage('property', codeOrId, publicDb, masterSheet)
      );
      res.setHeader('Content-Type', img.contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
      res.send(img.buffer);
    } catch {
      res.status(404).end();
    }
  });

  app.get('/api/og/image/project/:idOrSlug', async (req, res) => {
    try {
      const idOrSlug = String(req.params.idOrSlug || '').trim();
      const img = await ogCoverBinaryCache.getOrLoad(`project:${idOrSlug.toLowerCase()}`, () =>
        resolveBinaryCoverImage('project', idOrSlug, publicDb, masterSheet)
      );
      res.setHeader('Content-Type', img.contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
      res.send(img.buffer);
    } catch {
      res.status(404).end();
    }
  });

  const renderDirectorySeoResponse = async (
    parsed: Extract<ReturnType<typeof parseCommercialSeoRoute>, { valid: true }>,
    res: express.Response
  ) => {
    const { properties, projects } = await getBoundedPublicSeoData(
      () => publicDb.listProperties(),
      async () => {
        const rawProjects = await publicDb.listProjects();
        return typeof (db as Partial<TlcDataRepository>).applyProjectEdits === 'function'
          ? db.applyProjectEdits(rawProjects).catch(() => rawProjects)
          : rawProjects;
      },
    );
    const data = buildLocalSeoPageData(parsed, properties, projects);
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
      html = '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>The Leasing Company</title></head><body><div id="root"></div></body></html>';
    }
    const rendered = renderLocalSeoHtml(html, data);
    res.status(200).set({
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'X-Robots-Tag': data.robots,
    }).send(rendered);
  };

  // TLC-SEO-LOCAL-P001: Reusable SSR landing handler for 14 Pune commercial office rent/sale micro-market routes
  app.get(/^\/commercial-office-(?:rent|sale)-[^/]+$/i, async (req, res, next) => {
    if (!isPuneOfficeSeoCandidatePath(req.path)) {
      next();
      return;
    }
    const parsed = parsePuneOfficeSeoPath(req.path);
    if (!parsed) {
      res.status(404).set({ 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' }).send(
        '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="robots" content="noindex, nofollow" /><title>404 Not Found | The Leasing Company</title></head><body><main><h1>Commercial Locality Page Not Found</h1><p>The requested Pune commercial locality page does not exist.</p><a href="/properties">Explore Commercial Properties</a></main></body></html>',
      );
      return;
    }
    const { properties, projects } = await getBoundedPublicSeoData(
      () => publicDb.listProperties(),
      async () => {
        const rawProjects = await publicDb.listProjects();
        return typeof (publicDb as Partial<TlcDataRepository>).applyProjectEdits === 'function'
          ? publicDb.applyProjectEdits(rawProjects).catch(() => rawProjects)
          : rawProjects;
      }
    );
    const data = buildPuneOfficeSeoPageData(parsed, properties, projects);
    let html = '';
    for (const candidate of [
      path.resolve(process.cwd(), 'dist', 'index.html'),
      path.resolve(process.cwd(), 'index.html'),
    ]) {
      if (fs.existsSync(candidate)) {
        html = fs.readFileSync(candidate, 'utf8');
        break;
      }
    }
    if (!html) {
      html = '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>The Leasing Company</title></head><body><div id="root"></div></body></html>';
    }
    const rendered = renderPuneOfficeSeoHtml(html, data);
    res.status(200).set({
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'X-Robots-Tag': data.robots,
    }).send(rendered);
  });

  // Global /commercial/* routes pass through to SSR HTML handler (HTTP 200); legacy URLs 301 redirect
  app.get('/commercial/{*splat}', (req, res, next) => {
    const parsed = parseCommercialSeoRoute(req.path);
    if (parsed.valid) {
      const qIdx = req.originalUrl.indexOf('?');
      const query = qIdx < 0 ? '' : req.originalUrl.slice(qIdx);
      res.redirect(301, `${parsed.canonicalPath}${query}`);
      return;
    }
    if (parseCommercialPath(req.path)) {
      next();
      return;
    }
    res.status(404).set({ 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' }).send(
      '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="robots" content="noindex, nofollow" /><title>404 Not Found | The Leasing Company</title></head><body><main><h1>Commercial Page Not Found</h1><p>The requested commercial property route is not valid.</p><a href="/properties">Explore Commercial Properties</a></main></body></html>',
    );
  });

  // Legacy add-listing / project-intake routes -> 301 redirect to unified /share-intake workspace
  app.get(['/add-listing', '/add-property', '/project-intake', '/post-property'], (req, res) => {
    const qIdx = req.originalUrl.indexOf('?');
    const query = qIdx < 0 ? '' : req.originalUrl.slice(qIdx);
    res.redirect(301, `/share-intake${query}`);
  });

  // Legacy /properties/:slug -> permanent 301 redirect to /property/{descriptive-seo-slug}
  app.get('/properties/:slug', async (req, res) => {
    const qIdx = req.originalUrl.indexOf('?');
    const query = qIdx < 0 ? '' : req.originalUrl.slice(qIdx);
    try {
      const prop = await resolvePropertyBySlugOrId(publicDb, req.params.slug);
      if (prop && isVerifiedPublicAvailable(prop)) {
        const canonicalSlug = buildPropertySeoSlug(projectPublicProperty(prop));
        res.redirect(301, `/property/${encodeURIComponent(canonicalSlug)}${query}`);
        return;
      }
    } catch {
      // Fall through to safe lowercase code redirect
    }
    const rawDecoded = decodeURIComponent(String(req.params.slug || '')).trim();
    const fallbackSlug = slugifySeoToken(rawDecoded, 180) || rawDecoded.toLowerCase();
    res.redirect(301, `/property/${encodeURIComponent(fallbackSlug)}${query}`);
  });

  // Canonical /property/:slug -> 301 redirect if non-canonical/short code slug, else fall through to SPA+OG
  app.get('/property/:slug', async (req, res, next) => {
    const qIdx = req.originalUrl.indexOf('?');
    const query = qIdx < 0 ? '' : req.originalUrl.slice(qIdx);
    const requestedSlug = decodeURIComponent(String(req.params.slug || '')).trim();
    try {
      const prop = await resolvePropertyBySlugOrId(publicDb, requestedSlug);
      if (prop && isVerifiedPublicAvailable(prop)) {
        const canonicalSlug = buildPropertySeoSlug(projectPublicProperty(prop));
        if (requestedSlug !== canonicalSlug || /\/+$/.test(req.path)) {
          res.redirect(301, `/property/${encodeURIComponent(canonicalSlug)}${query}`);
          return;
        }
        next();
        return;
      }
    } catch {
      // Fall through cleanly
    }
    const normalizedRequested = slugifySeoToken(requestedSlug, 180) || requestedSlug.toLowerCase();
    if (normalizedRequested && requestedSlug !== normalizedRequested) {
      res.redirect(301, `/property/${encodeURIComponent(normalizedRequested)}${query}`);
      return;
    }
    next();
  });

  // Canonical /projects/:slug -> 301 redirect from legacy project IDs (/projects/prj-cp-0197) or name-only slugs (/projects/gera-imperium-alpha)
  app.get('/projects/:slug', async (req, res, next) => {
    try {
      const dbStored = publicDb.isConfigured() ? await publicDb.listProjects().catch(() => []) : [];
      let projects = dbStored;
      if (!databaseProjectAuthority && projects.length === 0 && masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
        const live = await masterSheet.fetchActiveProjects(false).catch(() => null);
        if (live) projects = live.projects;
      }
      const edited = await db.applyProjectEdits(projects).catch(() => projects);
      const publicProjects = edited.filter(
        (p) => p.division === 'Commercial' && !isPrivateProjectDraft(p) && isProjectPubliclyVisible(p as any)
      );
      const resolved = resolveProjectBySlugOrId(publicProjects, req.params.slug);
      if (resolved && (resolved.needsCanonicalRedirect || /\/+$/.test(req.path))) {
        const qIdx = req.originalUrl.indexOf('?');
        const query = qIdx < 0 ? '' : req.originalUrl.slice(qIdx);
        res.redirect(301, `/projects/${encodeURIComponent(resolved.canonicalSlug)}${query}`);
        return;
      }
    } catch {
      // Fall through cleanly
    }
    next();
  });

  // Canonical directory SEO routes (e.g. /office-for-lease/kharadi, /office-for-sale/viman-nagar, /showroom-for-lease/pune, /pre-leased-properties/pune)
  const DIRECTORY_ROUTE_PREFIX_RX = /^(?:office|offices|showroom|showrooms|shop|shops|retail-shop|pre-leased-(?:office|offices|properties))(?:-for-[a-z0-9-]+)?$/i;
  app.get('/:categorySlug/:localitySlug', async (req, res, next) => {
    const cat = String(req.params.categorySlug || '');
    if (!DIRECTORY_ROUTE_PREFIX_RX.test(cat)) {
      next();
      return;
    }
    const parsed = parseCommercialSeoRoute(req.path);
    if (!parsed.valid) {
      res.status(404).set({ 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' }).send(
        '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="robots" content="noindex, nofollow" /><title>404 Not Found | The Leasing Company</title></head><body><main><h1>Commercial Page Not Found</h1><p>The requested commercial directory route is not valid.</p><a href="/properties">Explore Commercial Properties</a></main></body></html>',
      );
      return;
    }
    if (parsed.isLegacyRedirect) {
      const qIdx = req.originalUrl.indexOf('?');
      const query = qIdx < 0 ? '' : req.originalUrl.slice(qIdx);
      res.redirect(301, `${parsed.canonicalPath}${query}`);
      return;
    }
    try {
      await renderDirectorySeoResponse(parsed, res);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get(['/sitemap.xml', '/api/sitemap.xml'], async (_req, res) => {
    try {
      const xml = await sitemapXmlCache.getOrLoad('sitemap', () => sitemap(publicDb));
      res
        .setHeader('Content-Type', 'application/xml; charset=utf-8')
        .setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=3600')
        .send(xml);
    } catch (err) {
      res.set('Cache-Control', 'no-store');
      handleRouteError(res, err);
    }
  });

  app.get('/api/news', async (req, res) => {
    try {
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 30));
      const articles = await listPublishedNewsArticles(limit);
      res
        .setHeader('Cache-Control', 'public, max-age=300')
        .json({ ok: true, articles });
    } catch (err) {
      res.set('Cache-Control', 'no-store');
      handleRouteError(res, err);
    }
  });

  app.get('/api/news/:slug', async (req, res) => {
    try {
      const slug = String(req.params.slug || '').trim();
      if (!slug) {
        return res.status(400).json({ ok: false, error: 'Missing article slug' });
      }
      const article = await getPublishedNewsArticleBySlug(slug);
      if (!article) {
        return res.status(404).json({ ok: false, error: 'Article not found' });
      }
      res
        .setHeader('Cache-Control', 'public, max-age=300')
        .json({ ok: true, article });
    } catch (err) {
      res.set('Cache-Control', 'no-store');
      handleRouteError(res, err);
    }
  });

  app.post(
    '/api/admin/news/sync',
    requirePermission(
      (p) =>
        p.tokenVerified === true &&
        p.status === 'Active' &&
        isStaffRole(p.role) &&
        p.role !== UserRole.READ_ONLY
    ),
    async (req, res) => {
    try {
      const dryRun = Boolean(req.body?.dryRun);
      const maxArticles = Math.min(3, Math.max(1, Number(req.body?.maxArticles) || 3));
      const result = await runPuneNewsSync({ maxArticles, dryRun });
      res.json({ ok: true, ...result });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/robots.txt', (_req, res) => {
    const robotsPath = path.resolve(process.cwd(), 'public/robots.txt');
    const body = fs.existsSync(robotsPath)
      ? fs.readFileSync(robotsPath, 'utf8')
      : [
          'User-agent: *',
          'Allow: /',
          'Disallow: /admin',
          'Disallow: /share-intake',
          'Disallow: /add',
          'Disallow: /api/',
          '',
          `Sitemap: ${site}/sitemap.xml`,
          '',
        ].join('\n');
    res
      .setHeader('Content-Type', 'text/plain; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(body);
  });

  app.get(['/api/og/page', '/api/og/page/:kind', '/api/og/page/:kind/:slug'], async (req, res) => {
    try {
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
  // Privacy-safe Partner Broker Discovery for Broker Collaboration Hub (excludes self, strips private phones/emails)
  app.get(
    '/api/brokers/partners',
    requirePermission(
      (p) => canAccessBrokerNetworks(p.role, p.status),
      'Partner broker directory is restricted to active Brokers and TLC Staff.',
    ),
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      try {
        const principal = req.principal!;
        const q = String(req.query.q || '').trim().toLowerCase();
        const profiles = await db.listBrokerProfiles();
        const partners = profiles
          .filter(
            (b) =>
              b.accessStatus === 'Active' &&
              b.claimedByAccountId !== principal.id &&
              (b.verificationStatus === 'Verified' || Boolean(b.claimedByAccountId)),
          )
          .filter((b) => {
            if (!q) return true;
            return (
              b.name.toLowerCase().includes(q) ||
              (b.company || '').toLowerCase().includes(q) ||
              (b.reraNumber || '').toLowerCase().includes(q) ||
              (b.workingLocations || []).some((l) => l.toLowerCase().includes(q))
            );
          })
          .slice(0, 100)
          .map((b) => ({
            id: b.claimedByAccountId || b.id,
            brokerProfileId: b.id,
            name: b.name,
            company: b.company || '',
            locality: (b.workingLocations || [])[0] || 'Pune',
            workingLocations: b.workingLocations || [],
            specializations: b.specializations || [],
            reraNumber: b.reraNumber || undefined,
            verified: b.verificationStatus === 'Verified',
          }));
        res.json({ ok: true, partners });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.get(
    '/api/brokers',
    requirePermission(
      (p) => canAccessBrokerNetworks(p.role, p.status),
      'Only TLC staff may access the full directory; brokers may access their own profile.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const isStaffDirectory = principal.status === 'Active' && isApprovalRole(principal.role);
        // Egress P001: non-staff callers may only ever see their own claimed
        // profile, so avoid scanning the full ~16k broker directory for them.
        const profiles = isStaffDirectory
          ? await db.listBrokerProfiles()
          : await resolveAccountBrokerProfiles(db, principal.id).then((r) => (r.claimed ? [r.claimed] : []));
        let projected = profiles
          .filter((p) => (principal.status === 'Active' && isApprovalRole(principal.role)) || p.claimedByAccountId === principal.id)
          .map((p) => projectBrokerProfile(p, principal));

        const q = String(req.query.q || '').trim().toLowerCase();
        const segment = String(req.query.segment || '').trim();
        const tier = String(req.query.tier || '').trim();
        const verif = String(req.query.verificationStatus || '').trim();
        if (q) {
          projected = projected.filter((p) =>
            p.name.toLowerCase().includes(q) ||
            (p.company || '').toLowerCase().includes(q) ||
            (p.phone || '').includes(q) ||
            (p.reraNumber || '').toLowerCase().includes(q) ||
            p.workingLocations.some((l) => l.toLowerCase().includes(q))
          );
        }
        if (segment && segment !== 'All') {
          projected = projected.filter((p) => p.segments.includes(segment as BrokerProfile['segments'][number]));
        }
        if (tier && tier !== 'All') {
          projected = projected.filter((p) => p.betaPriorityTier === tier);
        }
        if (verif && verif !== 'All') {
          projected = projected.filter((p) => p.verificationStatus === verif);
        }
        const totalMatched = projected.length;
        const limitRaw = Number(req.query.limit);
        const offsetRaw = Number(req.query.offset);
        if (Number.isFinite(limitRaw) && limitRaw > 0) {
          const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.floor(offsetRaw) : 0;
          projected = projected.slice(offset, offset + Math.min(Math.floor(limitRaw), 500));
        }

        res.json({ ok: true, count: projected.length, total: totalMatched, items: projected });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.get(
    '/api/brokers/me',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && (p.role === UserRole.BROKER || isApprovalRole(p.role)),
      'Only active registered Brokers or TLC Admins may view their broker workspace profile.'
    ),
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      try {
        const principal = req.principal!;
        const [lookup, allProps] = await Promise.all([
          resolveAccountBrokerProfiles(db, principal.id),
          resolveSubmitterProperties(db, principal.id).catch(() => [] as PropertyItem[]),
        ]);
        const owned = lookup.claimed;
        const pending = owned ?? lookup.pendingClaim;
        const activeCount = allProps.filter(
          (p) => p.submittedById === principal.id && isCountableActiveBrokerListing(p)
        ).length;
        const quota = evaluateBrokerListingQuota(allProps, principal.id, 0);
        const membership = resolveBrokerMembershipSummary(owned ?? pending, activeCount, quota.freeLimit);
        res.json({
          ok: true,
          profile: owned ? projectBrokerProfile(owned, principal) : null,
          pendingClaim: pending
            ? {
                id: pending.id,
                name: pending.name,
                company: pending.company,
                claimStatus: pending.claimStatus,
                verificationStatus: pending.verificationStatus,
                claimRejectionReason: pending.claimRejectionReason,
                claimRequest: pending.claimRequest,
                verificationEvidence: pending.verificationEvidence,
              }
            : null,
          membership,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/brokers/me/verification',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && (p.role === UserRole.BROKER || isApprovalRole(p.role)),
      'Only active registered Brokers or TLC Admins may submit verification evidence.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const body = (req.body ?? {}) as {
          company?: string;
          reraNumber?: string;
          gstNumber?: string;
          email?: string;
          phone?: string;
          contactSharingEnabled?: boolean;
          note?: string;
          verificationEvidence?: unknown;
        };
        const evidenceCheck = validateVerificationEvidence(body.verificationEvidence ?? body);
        if (!evidenceCheck.ok) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_VERIFICATION_EVIDENCE',
            message: evidenceCheck.message,
          });
          return;
        }
        const principalPhone = String(principal.phone || '').replace(/\D/g, '').slice(-10);
        const suppliedPhone = typeof body.phone === 'string' ? body.phone.replace(/\D/g, '').slice(-10) : '';
        if (suppliedPhone && principalPhone && suppliedPhone !== principalPhone) {
          res.status(403).json({
            ok: false,
            code: 'PHONE_MISMATCH',
            message: 'Verification submission must match your own verified account mobile number.',
          });
          return;
        }
        const cleanPhone = /^[6-9]\d{9}$/.test(principalPhone)
          ? principalPhone
          : /^[6-9]\d{9}$/.test(suppliedPhone)
            ? suppliedPhone
            : '';

        const brokerLookup = await resolveAccountBrokerProfiles(db, principal.id, cleanPhone);
        const existing =
          brokerLookup.claimed ??
          brokerLookup.pendingClaim ??
          (brokerLookup.phoneMatch &&
          (!brokerLookup.phoneMatch.claimedByAccountId ||
            brokerLookup.phoneMatch.claimedByAccountId === principal.id)
            ? brokerLookup.phoneMatch
            : undefined);

        const today = new Date().toISOString().slice(0, 10);
        const otpVerified = principal.authProvider === 'otp';
        const nextClaimRequest = {
          accountId: principal.id,
          requesterName: principal.name,
          requesterPhone: cleanPhone || existing?.phone || '',
          requesterEmail: body.email?.trim() || principal.email,
          company: body.company?.trim() || existing?.company || principal.company,
          reraNumber: body.reraNumber?.trim() || existing?.reraNumber || principal.reraNumber,
          gstNumber:
            evidenceCheck.evidence.gstNumber ||
            (typeof body.gstNumber === 'string' ? body.gstNumber.trim().toUpperCase() : undefined) ||
            existing?.gstNumber,
          contactSharingEnabled:
            body.contactSharingEnabled !== undefined
              ? Boolean(body.contactSharingEnabled)
              : existing?.contactSharingEnabled ?? false,
          note: body.note?.trim() || undefined,
          verificationEvidence: evidenceCheck.evidence,
          otpVerified,
          requestedAt: today,
        };

        const target: BrokerProfile = existing
          ? {
              ...existing,
              verificationStatus:
                existing.verificationStatus === 'Verified' ? 'Verified' : 'Pending Verification',
              claimStatus: 'Pending Review',
              claimRejectionReason: undefined,
              claimRequest: nextClaimRequest,
              updatedAt: today,
            }
          : {
              id: `BRK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
              name: principal.name,
              company: body.company?.trim() || principal.company || '',
              phone: cleanPhone || undefined,
              whatsappPhone: cleanPhone || undefined,
              email: body.email?.trim() || principal.email,
              reraNumber: body.reraNumber?.trim() || principal.reraNumber,
              gstNumber: nextClaimRequest.gstNumber,
              segments: ['Commercial'],
              directorySheet: 'Commercial Brokers',
              workingLocations: [],
              specializations: [],
              associatedProjects: [],
              claimedByAccountId: principal.id,
              verificationStatus: 'Pending Verification',
              accessStatus: 'Active',
              claimStatus: 'Pending Review',
              claimRequest: nextClaimRequest,
              verificationEvidence: evidenceCheck.evidence,
              contactSharingEnabled: Boolean(body.contactSharingEnabled),
              dataSource: 'Broker Registration',
              createdAt: today,
              updatedAt: today,
            };

        const saved = await db.upsertBrokerProfile(target);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'BROKER_VERIFICATION_EVIDENCE_SUBMITTED',
          resourceType: 'broker_profile',
          resourceId: saved.id,
          metadata: { evidenceType: evidenceCheck.evidence.evidenceType, otpVerified },
        });
        res.json({
          ok: true,
          profile: {
            id: saved.id,
            claimStatus: saved.claimStatus,
            verificationStatus: saved.verificationStatus,
            verificationEvidence: saved.claimRequest?.verificationEvidence ?? saved.verificationEvidence,
          },
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // Safe self-service broker profile-claim request matched strictly by the caller's own verified mobile number.
  // Never exposes other brokers' profiles or contact numbers, and never mutates live fields before Admin review.
  app.post(
    '/api/brokers/claim-self',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && (p.role === UserRole.BROKER || isApprovalRole(p.role)),
      'Only active registered Brokers or TLC Admins may submit a profile claim.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const body = (req.body ?? {}) as {
          phone?: string;
          company?: string;
          reraNumber?: string;
          gstNumber?: string;
          email?: string;
          contactSharingEnabled?: boolean;
          note?: string;
          verificationEvidence?: unknown;
        };
        const principalPhone = String(principal.phone || '').replace(/\D/g, '').slice(-10);
        if (!/^[6-9]\d{9}$/.test(principalPhone)) {
          res.status(400).json({
            ok: false,
            code: 'VERIFIED_PHONE_REQUIRED',
            message: 'A valid 10-digit Indian mobile number on your verified account is required to claim your profile.',
          });
          return;
        }
        const suppliedPhone = typeof body.phone === 'string' ? body.phone.replace(/\D/g, '').slice(-10) : '';
        if (suppliedPhone && suppliedPhone !== principalPhone) {
          res.status(403).json({
            ok: false,
            code: 'PHONE_MISMATCH',
            message: 'Self-claim must match your own verified account mobile number.',
          });
          return;
        }
        let validatedEvidence: ReturnType<typeof validateVerificationEvidence> | null = null;
        if (body.verificationEvidence !== undefined) {
          validatedEvidence = validateVerificationEvidence(body.verificationEvidence);
          if (!validatedEvidence.ok) {
            res.status(400).json({
              ok: false,
              code: 'INVALID_VERIFICATION_EVIDENCE',
              message: validatedEvidence.message,
            });
            return;
          }
        }
        const cleanPhone = principalPhone;
        const profiles = await db.listBrokerProfiles();
        const existing =
          profiles.find(
            (p) =>
              (p.phone || '').replace(/\D/g, '').slice(-10) === cleanPhone ||
              (p.whatsappPhone || '').replace(/\D/g, '').slice(-10) === cleanPhone
          ) ??
          profiles.find((p) => p.claimedByAccountId === principal.id);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'No matching unclaimed broker profile was found for your account mobile number.' });
          return;
        }
        if (existing.claimedByAccountId && existing.claimedByAccountId !== principal.id) {
          res.status(409).json({ ok: false, message: 'This broker profile has already been claimed by another registered account.' });
          return;
        }
        if (
          existing.claimStatus === 'Pending Review' &&
          existing.claimRequest?.accountId &&
          existing.claimRequest.accountId !== principal.id
        ) {
          res.status(409).json({ ok: false, message: 'A claim request for this broker profile is already pending review.' });
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        const otpVerified = principal.authProvider === 'otp';
        const cleanGst =
          validatedEvidence?.ok && validatedEvidence.evidence.gstNumber
            ? validatedEvidence.evidence.gstNumber
            : typeof body.gstNumber === 'string' && body.gstNumber.trim()
              ? body.gstNumber.trim().toUpperCase()
              : existing.gstNumber;
        const updated: BrokerProfile = {
          ...existing,
          verificationStatus:
            existing.verificationStatus === 'Verified' ? 'Verified' : 'Pending Verification',
          claimStatus: 'Pending Review',
          claimRejectionReason: undefined,
          claimRequest: {
            accountId: principal.id,
            requesterName: principal.name,
            requesterPhone: cleanPhone,
            requesterEmail: body.email?.trim() || principal.email,
            company: body.company?.trim() || existing.company || principal.company,
            reraNumber: body.reraNumber?.trim() || existing.reraNumber || principal.reraNumber,
            ...(cleanGst ? { gstNumber: cleanGst } : {}),
            contactSharingEnabled:
              body.contactSharingEnabled !== undefined
                ? Boolean(body.contactSharingEnabled)
                : existing.contactSharingEnabled,
            note: body.note?.trim() || undefined,
            ...(validatedEvidence?.ok ? { verificationEvidence: validatedEvidence.evidence } : {}),
            otpVerified,
            requestedAt: today,
          },
          updatedAt: today,
        };
        const saved = await db.upsertBrokerProfile(updated);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'BROKER_SELF_CLAIM_REQUESTED',
          resourceType: 'broker_profile',
          resourceId: saved.id,
          metadata: {
            otpVerified,
            evidenceType: validatedEvidence?.ok ? validatedEvidence.evidence.evidenceType : undefined,
          },
        });
        res.json({
          ok: true,
          profile: {
            id: saved.id,
            claimStatus: saved.claimStatus,
            verificationStatus: saved.verificationStatus,
          },
        });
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

  // =========================================================================
  // 6B. BROKER MEMBERSHIPS & APPROVE-ONLY CONTACT-CREDIT LEDGER (P1-01, Rules 5-6)
  // =========================================================================
  app.get(
    '/api/brokers/membership/me',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && (p.role === UserRole.BROKER || isStaffRole(p.role)),
      'Only active registered Brokers or TLC staff can inspect membership and contact credits.'
    ),
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      try {
        const principal = req.principal!;
        const [lookup, allProps] = await Promise.all([
          resolveAccountBrokerProfiles(db, principal.id),
          resolveSubmitterProperties(db, principal.id).catch(() => [] as PropertyItem[]),
        ]);
        const owned = lookup.claimed ?? lookup.pendingClaim ?? null;
        const activeCount = allProps.filter(
          (p) => p.submittedById === principal.id && isCountableActiveBrokerListing(p)
        ).length;
        const quota = evaluateBrokerListingQuota(allProps, principal.id, 0);
        const membership = resolveBrokerMembershipSummary(owned, activeCount, quota.freeLimit);
        res.json({
          ok: true,
          profileId: owned?.id ?? null,
          membership,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/brokers/membership/request',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && p.role === UserRole.BROKER,
      'Only active registered Brokers can request a membership tier upgrade.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const owned = (await resolveAccountBrokerProfiles(db, principal.id)).claimed ?? undefined;
        if (!owned) {
          res.status(400).json({
            ok: false,
            code: 'BROKER_PROFILE_REQUIRED',
            message: 'Claim and verify your broker profile before requesting a paid membership tier.',
          });
          return;
        }
        const result = requestBrokerMembershipUpgrade(
          owned,
          { id: principal.id, name: principal.name },
          (req.body ?? {}) as { tier?: unknown; note?: unknown },
        );
        if (!result.ok) {
          res.status(result.statusCode).json({
            ok: false,
            code: result.code,
            message: result.message,
          });
          return;
        }
        const saved = await db.upsertBrokerProfile(result.profile);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'BROKER_MEMBERSHIP_REQUESTED',
          resourceType: 'broker_profile',
          resourceId: saved.id,
          metadata: { requestedTier: saved.membershipRequest?.requestedTier },
        });
        res.status(201).json({
          ok: true,
          profileId: saved.id,
          membershipRequest: saved.membershipRequest,
          paidActivationEnabled: false,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/brokers/:id/membership',
    requirePermission(
      (p) => p.tokenVerified === true && canApproveBrokerMembership(p.role, p.status),
      'Only active TLC Super Admin, Admin, or Finance staff can approve broker memberships and contact credits.'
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
        const body = (req.body ?? {}) as {
          decision?: 'Approved' | 'Rejected';
          tier?: 'Free' | 'Basic' | 'Pro';
          deltaCredits?: number;
          entryType?: 'Grant' | 'Tier Allocation' | 'Adjustment' | 'Debit';
          reason?: string;
        };
        const result = applyBrokerMembershipDecision(
          existing,
          { id: principal.id, name: principal.name, role: principal.role },
          body,
        );
        if (!result.ok) {
          res.status(result.statusCode).json({
            ok: false,
            code: result.code,
            message: result.message,
          });
          return;
        }
        const saved = await db.upsertBrokerProfile(result.profile);
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'ADMIN_BROKER_MEMBERSHIP_UPDATED',
          resourceType: 'broker_profile',
          resourceId: saved.id,
          metadata: {
            decision: body.decision,
            membershipTier: saved.membershipTier ?? 'Free',
            contactCreditsBalance: saved.contactCreditsBalance ?? 0,
            entryId: result.entry?.id,
            reason: body.reason,
          },
        });
        res.json({
          ok: true,
          profile: projectBrokerProfile(saved, principal),
          entry: result.entry,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.patch(
    '/api/admin/brokers/:id/claim',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'Only active TLC Admins and Managers can approve or reject broker profile claims.'
    ),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const { decision, reason, requestedDocuments } = (req.body ?? {}) as {
          decision?: ReviewDecisionAction;
          reason?: string;
          requestedDocuments?: string[];
        };
        if (decision !== 'Approved' && decision !== 'Rejected' && decision !== 'Documents Requested') {
          res.status(400).json({ ok: false, message: 'decision must be Approved, Rejected, or Documents Requested.' });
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
                gstNumber:
                  existing.claimRequest?.gstNumber?.trim() ||
                  existing.claimRequest?.verificationEvidence?.gstNumber ||
                  existing.gstNumber,
                phone:
                  existing.claimRequest?.requesterPhone?.replace(/\D/g, '').slice(-10) ||
                  existing.phone,
                whatsappPhone:
                  existing.claimRequest?.requesterPhone?.replace(/\D/g, '').slice(-10) ||
                  existing.whatsappPhone,
                email: existing.claimRequest?.requesterEmail?.trim() || existing.email,
                contactSharingEnabled:
                  typeof existing.claimRequest?.contactSharingEnabled === 'boolean'
                    ? existing.claimRequest.contactSharingEnabled
                    : existing.contactSharingEnabled,
                verificationEvidence:
                  existing.claimRequest?.verificationEvidence || existing.verificationEvidence,
                claimedByAccountId:
                  existing.claimRequest?.accountId || existing.claimedByAccountId,
                verificationStatus: 'Verified',
                accessStatus: 'Active',
                claimStatus: 'Approved',
                claimRejectionReason: undefined,
                verifiedAt: today,
                verifiedBy: principal.name,
                updatedAt: today,
              }
            : decision === 'Documents Requested'
              ? {
                  ...existing,
                  verificationStatus: 'Pending Verification',
                  claimStatus: 'Pending Review',
                  claimRejectionReason:
                    reason?.trim() || 'Additional verification documents requested by TLC Super Admin.',
                  updatedAt: today,
                }
              : {
                  ...existing,
                  verificationStatus: existing.claimedByAccountId ? existing.verificationStatus : 'Unclaimed',
                  claimStatus: 'Rejected',
                  claimRejectionReason: reason?.trim() || 'Verification details could not be confirmed.',
                  claimRequest: undefined,
                  updatedAt: today,
                };

        const saved = await db.upsertBrokerProfile(updated);
        const targetBrokerUserId = existing.claimRequest?.accountId || existing.claimedByAccountId;
        await portalGovernance.saveReviewDecision({
          entityType: 'broker_claim',
          entityId: saved.id,
          decision,
          reason: reason?.trim() || (decision === 'Approved' ? 'Broker profile verified by TLC.' : 'Review updated.'),
          requestedDocuments: Array.isArray(requestedDocuments) ? requestedDocuments : undefined,
          reviewedBy: principal.id,
          reviewedByName: principal.name,
          reviewedAt: new Date().toISOString(),
          actorEmail: principal.email,
          actorRole: principal.role,
        });
        if (targetBrokerUserId) {
          await portalGovernance.createNotification({
            recipientUserId: targetBrokerUserId,
            recipientRole: UserRole.BROKER,
            category: 'broker_verification',
            title:
              decision === 'Approved'
                ? 'Broker Profile Verified!'
                : decision === 'Documents Requested'
                  ? 'Additional Broker Verification Documents Requested'
                  : 'Broker Verification Declined',
            message:
              reason?.trim() ||
              (decision === 'Approved'
                ? 'Your Channel Partner profile is now Verified. You have full access to Developer CP Offers and Empanelment.'
                : decision === 'Documents Requested'
                  ? 'Please upload your MahaRERA certificate, GST registration, or firm visiting card in your Broker Dashboard.'
                  : 'Your broker verification request could not be confirmed.'),
            status: decision,
            actionRoute: 'role-dashboard',
            entityType: 'broker_claim',
            entityId: saved.id,
            actorId: principal.id,
            actorEmail: principal.email,
            actorRole: principal.role,
          });
        }
        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action:
            decision === 'Approved'
              ? 'ADMIN_APPROVE_BROKER_CLAIM'
              : decision === 'Documents Requested'
                ? 'ADMIN_REQUEST_BROKER_DOCUMENTS'
                : 'ADMIN_REJECT_BROKER_CLAIM',
          resourceType: 'broker_profile',
          resourceId: saved.id,
          metadata: {
            decision,
            name: saved.name,
            ...(typeof reason === 'string' && reason.trim()
              ? { reason: reason.trim().slice(0, 300) }
              : {}),
          },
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
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'Only active TLC Admins and Managers can update broker verification and governance controls.'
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
        const allowedVerification = new Set(['Verified', 'Pending Verification', 'Unclaimed', 'Suspended']);
        const allowedAccess = new Set(['Active', 'Restricted', 'Suspended']);
        if (patch.verificationStatus !== undefined && !allowedVerification.has(patch.verificationStatus)) {
          res.status(400).json({ ok: false, code: 'INVALID_VERIFICATION_STATUS', message: 'Invalid broker verificationStatus.' });
          return;
        }
        if (patch.accessStatus !== undefined && !allowedAccess.has(patch.accessStatus)) {
          res.status(400).json({ ok: false, code: 'INVALID_ACCESS_STATUS', message: 'Invalid broker accessStatus.' });
          return;
        }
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
          verifiedAt: nextVerification === 'Verified' ? existing.verifiedAt || today : undefined,
          verifiedBy: nextVerification === 'Verified' ? existing.verifiedBy || principal.name : undefined,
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
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'Only active TLC Admins and Managers can merge duplicate broker profiles.'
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
        if (
          primary.claimedByAccountId &&
          dup.claimedByAccountId &&
          primary.claimedByAccountId !== dup.claimedByAccountId
        ) {
          res.status(409).json({
            ok: false,
            code: 'CLAIM_CONFLICT',
            message: 'Cannot merge two broker profiles claimed by different user accounts.',
          });
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        const adoptDupClaim = !primary.claimedByAccountId && Boolean(dup.claimedByAccountId);
        const merged: BrokerProfile = {
          ...primary,
          company: primary.company || dup.company,
          phone: primary.phone || dup.phone,
          whatsappPhone: primary.whatsappPhone || dup.whatsappPhone,
          email: primary.email || dup.email,
          reraNumber: primary.reraNumber || dup.reraNumber,
          bio: primary.bio || dup.bio,
          claimedByAccountId: primary.claimedByAccountId || dup.claimedByAccountId,
          claimStatus: adoptDupClaim ? dup.claimStatus : primary.claimStatus,
          verificationStatus:
            primary.verificationStatus === 'Verified' || dup.verificationStatus === 'Verified'
              ? 'Verified'
              : adoptDupClaim
                ? dup.verificationStatus
                : primary.verificationStatus,
          verifiedAt: primary.verifiedAt || dup.verifiedAt,
          verifiedBy: primary.verifiedBy || dup.verifiedBy,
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
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'Only active TLC Admins and Managers can remove broker records.'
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
        const confirmClaimedDelete = req.query.confirmClaimedDelete === '1';
        if ((existing.claimedByAccountId || existing.verificationStatus === 'Verified') && !confirmClaimedDelete) {
          res.status(409).json({
            ok: false,
            code: 'CLAIMED_BROKER_DELETE_BLOCKED',
            message: 'Claimed or verified broker profiles cannot be deleted without explicit confirmation (confirmClaimedDelete=1).',
          });
          return;
        }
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
      (p) => p.status === 'Active' && (p.role === UserRole.BROKER || isApprovalRole(p.role)),
      'Broker Requirements are restricted to active registered Brokers and TLC Admins.'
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
      (p) => p.status === 'Active' && (p.role === UserRole.BROKER || isApprovalRole(p.role)),
      'Only active registered Brokers and TLC Admins can post broker requirements.'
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
        const parsedMinArea =
          body.minAreaSqFt !== undefined && body.minAreaSqFt !== null && String(body.minAreaSqFt).trim() !== ''
            ? Number(body.minAreaSqFt)
            : null;
        const parsedMaxArea =
          body.maxAreaSqFt !== undefined && body.maxAreaSqFt !== null && String(body.maxAreaSqFt).trim() !== ''
            ? Number(body.maxAreaSqFt)
            : null;
        const record: BrokerRequirement = {
          id: `req-${crypto.randomUUID().slice(0, 8)}`,
          requirementCode: code,
          title: body.title.trim(),
          segment: body.segment || 'Commercial',
          transactionType: body.transactionType || 'Lease',
          propertyType: body.propertyType?.trim() || 'Office',
          locations: body.locations,
          preferredProjects: Array.isArray(body.preferredProjects) ? body.preferredProjects : [],
          minAreaSqFt: parsedMinArea !== null && Number.isFinite(parsedMinArea) && parsedMinArea > 0 ? parsedMinArea : null,
          maxAreaSqFt: parsedMaxArea !== null && Number.isFinite(parsedMaxArea) && parsedMaxArea > 0 ? parsedMaxArea : null,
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
      (p) => p.status === 'Active' && (p.role === UserRole.BROKER || isApprovalRole(p.role)),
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
  async function currentEnquiryProject(id: string) {
    try {
      if (databaseProjectAuthority) {
        const stored = (await db.listProjects()).filter(p => p.division === 'Commercial' && !isPrivateProjectDraft(p) && isProjectPubliclyVisible(p as any));
        return resolveEnquiryProject(stored,await db.applyProjectEdits(stored),id);
      }
      if (!masterSheet.isConfigured() || !masterSheet.isAuthorizedSheet()) throw Error();
      const [live,stored]=await Promise.all([masterSheet.fetchActiveProjects(false),db.listProjects()]);
      if (!live.projects.some(p=>p.division==='Commercial')) throw Error();
      const sources=[...live.projects,...stored.filter(p=>!p.id.startsWith('prj-'))];
      return resolveEnquiryProject(sources,await db.applyProjectEdits(sources),id);
    } catch {
      throw new DatabaseUnavailableError('Project enquiry directory temporarily unavailable.','PROJECT_ENQUIRY_DIRECTORY_UNAVAILABLE');
    }
  }
  async function currentEnquiryPartner(listing: PropertyItem | null) {
    const profile = listing?.submittedById && (listing.submittedByRole === UserRole.BROKER || listing.submittedByRole === UserRole.DEVELOPER)
      ? await db.getUserProfileById(listing.submittedById) : null;
    return profile ? { userId: profile.userId, status: profile.status, role: resolveAuthoritativeRole(profile.role, profile.email) } : null;
  }
  app.get('/api/enquiries/recipient', requirePermission(canSubmitEnquiry, 'An active authenticated account is required.'), async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const id = typeof req.query.propertyId === 'string' ? req.query.propertyId.trim() : '';
      if (!id || id.length > 128) { res.status(400).json({ok:false,message:'Valid property ID required.'}); return; }
      const listing = await publicDb.getPropertyByIdOrCode(id);
      if (!listing || !isVerifiedPublicAvailable(listing)) { res.status(404).json({ok:false,message:'Property unavailable.'}); return; }
      res.json({ok:true,offer:createPartnerOffer(listing, await currentEnquiryPartner(listing))});
    } catch (err) { handleRouteError(res, err); }
  });
  async function prepareEnquiryDelivery(record: PropertyEnquiry, req: Request, listing: PropertyItem | null): Promise<PropertyEnquiry> {
    const raw = req.body?.partnerConsent;
    const account = raw === undefined ? null : await currentEnquiryPartner(listing);
    const leadDelivery = deliveryFromOffer(listing, account, raw, new Date().toISOString());
    const prepared = { ...record, ownerAccountId: undefined, leadDelivery };
    return { ...prepared, ...enquiryRetryIdentity(prepared, req.get('Idempotency-Key'), record.createdAt) };
  }
  app.get('/api/enquiries', requireAuth, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'private, no-store');
      const principal = req.principal!;
      const all = (await db.listEnquiries()).map((enq) => {
        const memTag = inMemoryLeadTags.get(enq.id);
        return memTag ? { ...enq, developerLeadTag: memTag } : enq;
      });
      const items: PropertyEnquiry[] = filterEnquiriesForPrincipal(all, principal).map((enq) => {
        const stripped = stripEnquiryInternal(enq);
        // Never leak developerLeadTag metadata to non-staff / non-assigned requesters
        if (!isStaffRole(principal.role) && stripped.developerLeadTag?.developerRepUserId !== principal.id) {
          const { developerLeadTag: _omit, ...rest } = stripped;
          return rest as PropertyEnquiry;
        }
        return stripped;
      });
      if (principal.tokenVerified === true && principal.status === 'Active' && (principal.role === UserRole.BROKER || principal.role === UserRole.DEVELOPER)) {
        const listings = new Map<string, PropertyItem | null>();
        for (const enq of all) {
          if (enq.requesterId === principal.id || !enq.propertyId || enq.leadDelivery?.recipient?.accountId !== principal.id) continue;
          if (!listings.has(enq.propertyId)) listings.set(enq.propertyId, await publicDb.getPropertyByIdOrCode(enq.propertyId));
          const listing = listings.get(enq.propertyId) ?? null;
          if (!listing || !isVerifiedPublicAvailable(listing) || !canReceivePartnerLead(enq.leadDelivery, principal, listing)) continue;
          if (items.some(item => item.id === enq.id)) continue;
          // Explicit recipient consent permits contact details; never forward free-text or internal account IDs.
          items.push({ id: enq.id, kind: enq.kind, propertyId: enq.propertyId, propertyCode: enq.propertyCode,
            projectId: enq.projectId, projectName: enq.projectName, location: enq.location,
            requesterId: '', requesterName: enq.requesterName, requesterRole: enq.requesterRole,
            requesterPhone: enq.requesterPhone, requesterEmail: enq.requesterEmail, message: '',
            status: enq.status, createdAt: enq.createdAt, updatedAt: enq.updatedAt });
        }
        // Associated project-level & explicitly TLC-tagged enquiries for active Developers
        if (principal.role === UserRole.DEVELOPER) {
          // 1) Enquiries explicitly tagged to this Developer Rep by TLC Admin (TLC-TAG-XXXX)
          for (const enq of all) {
            if (!enq.developerLeadTag || enq.developerLeadTag.developerRepUserId !== principal.id) continue;
            const existingIdx = items.findIndex((item) => item.id === enq.id);
            const taggedProjection: PropertyEnquiry = {
              id: enq.id,
              kind: enq.kind,
              propertyId: enq.propertyId,
              propertyCode: enq.propertyCode,
              projectId: enq.projectId || enq.developerLeadTag.projectId,
              projectName: enq.projectName || enq.developerLeadTag.projectName,
              location: enq.location,
              requesterId: '',
              requesterName: enq.requesterName || 'TLC Verified Client',
              requesterRole: enq.requesterRole,
              ownerAccountId: principal.id,
              preferredDate: enq.preferredDate,
              preferredTime: enq.preferredTime,
              message: enq.developerLeadTag.requirementSummary || '',
              status: enq.status,
              createdAt: enq.createdAt,
              updatedAt: enq.updatedAt,
              developerLeadTag: enq.developerLeadTag,
            };
            if (existingIdx >= 0) {
              items[existingIdx] = { ...items[existingIdx], developerLeadTag: enq.developerLeadTag };
            } else {
              items.push(taggedProjection);
            }
          }
          // Direct Client Routing Guardrail: untagged direct public client enquiries stay strictly
          // in TLC Admin/Staff Enquiries until explicitly tagged (TLC-TAG-XXXX) or partner-consented.
        }
        // Referral-attributed enquiries for active Brokers (privacy-masked, enables real referral tracking)
        if (principal.role === UserRole.BROKER) {
          const brokerProfiles = await db.listBrokerProfiles().catch(() => []);
          const myProfile = brokerProfiles.find((b) => b.claimedByAccountId === principal.id);
          if (myProfile) {
            for (const enq of all) {
              if (enq.referringBrokerId !== myProfile.id) continue;
              if (items.some((item) => item.id === enq.id)) continue;
              items.push({
                id: enq.id,
                kind: enq.kind,
                propertyId: enq.propertyId,
                propertyCode: enq.propertyCode,
                projectId: enq.projectId,
                projectName: enq.projectName,
                location: enq.location,
                requesterId: '',
                requesterName: 'TLC Referred Client',
                requesterRole: enq.requesterRole,
                referringBrokerId: enq.referringBrokerId,
                referringBrokerName: enq.referringBrokerName,
                referringBrokerCompany: enq.referringBrokerCompany,
                message: '',
                status: enq.status,
                createdAt: enq.createdAt,
                updatedAt: enq.updatedAt,
              });
            }
          }
        }
      }
      res.json({ ok: true, items });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/enquiries',
    (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); },
    requirePermission(canSubmitEnquiry, 'An active authenticated account is required.'), async (req, res) => {
    try {
      const principal = req.principal!;
      if (!validEnquiryInput(req.body, false) || (req.get('Idempotency-Key') !== undefined && !validRetryKey(req.get('Idempotency-Key')))) {
        res.status(400).json({ ok: false, code: 'INVALID_ENQUIRY_INPUT', message: 'Valid property or project and enquiry details are required.' });
        return;
      }
      const body = (req.body ?? {}) as Partial<PropertyEnquiry>;
      if (body.contactConsent !== true) {
        res.status(400).json({ ok: false, code: 'CONTACT_CONSENT_REQUIRED', message: 'Explicit consent for TLC to respond to this request is required.' });
        return;
      }
      if ((!body.propertyId?.trim() && !body.projectId?.trim()) || !body.message?.trim()) {
        res.status(400).json({ ok: false, message: 'A property or project ID and message are required.' });
        return;
      }
      const deskTarget = body.propertyId?.trim()
        ? resolveDeskEnquiryTarget(body.propertyId, body.propertyCode, body.location)
        : null;
      const resolvedProperty = !deskTarget && body.propertyId?.trim()
        ? await publicDb.getPropertyByIdOrCode(body.propertyId.trim())
        : null;
      if (body.propertyId?.trim() && !deskTarget && (!resolvedProperty || !isVerifiedPublicAvailable(resolvedProperty))) {
        res.status(404).json({ ok: false, message: 'Property unavailable for enquiries.' });
        return;
      }
      const resolvedProject = !deskTarget && !resolvedProperty && body.projectId?.trim()
        ? await currentEnquiryProject(body.projectId.trim())
        : null;
      if (!deskTarget && !resolvedProperty && (!resolvedProject || resolvedProject.division !== 'Commercial')) {
        res.status(404).json({ ok: false, message: 'Project unavailable for enquiries.' });
        return;
      }
      const shortlistBody = req.body as { projectShortlistIds?: unknown; giaShortlistIds?: unknown };
      if (shortlistBody?.projectShortlistIds !== undefined && shortlistBody?.giaShortlistIds !== undefined) {
        res.status(400).json({ok:false,message:'Provide one project shortlist.'}); return;
      }
      const shortlist = shortlistBody?.projectShortlistIds ?? shortlistBody?.giaShortlistIds;
      let shortlistNote = '';
      if (shortlist !== undefined) {
        const selected = !resolvedProperty && resolvedProject
          ? validateProjectShortlist(shortlist, resolvedProject.id, await publicDb.listProperties()) : null;
        if (!selected) {
          res.status(400).json({ ok: false, message: 'Select currently available properties from this project only.' });
          return;
        }
        shortlistNote = '\nProject shortlist: ' + selected.map(item => item.propertyCode).join(', ');
      }
      const today = new Date().toISOString().slice(0, 10);
      const enquiry: PropertyEnquiry = {
        contactConsent: true,
        contactConsentAt: new Date().toISOString(),
        contactConsentVersion: TLC_ENQUIRY_CONTACT_CONSENT_VERSION,
        id: `ENQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        kind: body.kind || 'Property Enquiry',
        propertyId: deskTarget?.propertyId ?? resolvedProperty?.id,
        propertyCode: deskTarget?.propertyCode ?? resolvedProperty?.propertyCode,
        projectId: resolvedProperty?.projectId || resolvedProject?.id,
        projectName: deskTarget?.projectName ?? (resolvedProperty?.projectName || resolvedProject?.officialName || ''),
        location: deskTarget?.location ?? (resolvedProperty?.location || resolvedProject?.locality || ''),
        requesterId: principal.id,
        requesterName: principal.name,
        requesterRole: principal.role,
        requesterCompany: principal.company,
        requesterPhone: principal.phone || undefined,
        requesterEmail: principal.email || undefined,
        preferredDate: body.preferredDate,
        preferredTime: body.preferredTime,
        message: body.message.trim() + shortlistNote,
        status: 'New',
        createdAt: today,
        updatedAt: today,
      };
      const saved = await db.createEnquiry(await prepareEnquiryDelivery(enquiry, req, resolvedProperty));
      res.status(201).json({ ok: true, enquiry: stripEnquiryInternal(saved) });
    } catch (err) {
      if (err instanceof StalePartnerConsent) { res.status(409).json({ok:false,code:'STALE_PARTNER_CONSENT',message:err.message}); return; }
      if (err instanceof EnquiryRetryConflict) { res.status(409).json({ok:false,code:'ENQUIRY_RETRY_CONFLICT',message:err.message}); return; }
      handleRouteError(res, err);
    }
  });

  // Scoped Enquiry Follow-Up Notes (Staff, Developer on associated project enquiry, Broker on own/consented enquiry)
  async function canAccessEnquiryForFollowUp(principal: NonNullable<Request['principal']>, enquiry: PropertyEnquiry): Promise<boolean> {
    if (principal.status !== 'Active' || !principal.tokenVerified) return false;
    if (isStaffRole(principal.role) && principal.role !== UserRole.READ_ONLY) return true;
    if (enquiry.requesterId === principal.id) return true;
    if (enquiry.ownerAccountId === principal.id) return true;
    if (enquiry.leadDelivery?.recipient?.accountId === principal.id) return true;
    if (principal.role === UserRole.DEVELOPER && enquiry.projectId) {
      const allProjects = await loadAllEffectiveCommercialProjectsForPortals().catch(() => []);
      return allProjects.some(
        (p) =>
          p.id === enquiry.projectId &&
          (p.submittedById === principal.id ||
            p.developerId === principal.id ||
            (Array.isArray(p.authorizedAccountIds) && p.authorizedAccountIds.includes(principal.id))),
      );
    }
    return false;
  }

  app.get('/api/enquiries/:id/follow-ups', requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const id = String(req.params.id || '').trim();
      const all = await db.listEnquiries();
      const target = all.find((e) => e.id === id);
      if (!target || !(await canAccessEnquiryForFollowUp(principal, target))) {
        res.status(404).json({ ok: false, message: 'Enquiry not found.' });
        return;
      }
      const followUps = await portalGovernance.listEnquiryFollowUps(id);
      res.json({ ok: true, followUps });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/enquiries/:id/follow-ups', requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const id = String(req.params.id || '').trim();
      const all = await db.listEnquiries();
      const target = all.find((e) => e.id === id);
      if (!target || !(await canAccessEnquiryForFollowUp(principal, target))) {
        res.status(403).json({ ok: false, message: 'Not authorized to log follow-ups on this enquiry.' });
        return;
      }
      const body = (req.body ?? {}) as { note?: unknown; nextFollowUpDate?: unknown; outcome?: unknown };
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 600) : '';
      if (!note) {
        res.status(400).json({ ok: false, message: 'Follow-up note is required.' });
        return;
      }
      const nextFollowUpDate =
        typeof body.nextFollowUpDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(body.nextFollowUpDate.trim())
          ? body.nextFollowUpDate.trim().slice(0, 16)
          : undefined;
      const outcome = typeof body.outcome === 'string' ? body.outcome.trim().slice(0, 80) : undefined;
      const created = await portalGovernance.addEnquiryFollowUp({
        enquiryId: id,
        note,
        nextFollowUpDate,
        outcome,
        createdById: principal.id,
        createdByName: principal.name,
        createdByRole: principal.role,
      });
      res.status(201).json({ ok: true, followUp: created });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch(
    '/api/enquiries/:id',
    (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); },
    requirePermission(canUpdateEnquiryStatus, 'Only active authorized TLC staff or associated listing owners can update enquiry statuses.'),
    async (req, res) => {
      try {
        const principal = req.principal!;
        const id = String(req.params.id || '').trim();
        const body: unknown = req.body;
        if (!id || id.length > 128 || !body || typeof body !== 'object' || Array.isArray(body) ||
            Object.keys(body).length !== 1 || !isEnquiryStatus((body as {status?:unknown}).status)) {
          res.status(400).json({ ok: false, code: 'INVALID_ENQUIRY_STATUS', message: 'A valid enquiry ID and status are required.' });
          return;
        }
        const updated = await db.updateEnquiryStatus(id, (body as {status:EnquiryStatus}).status, principal);
        // The repository confirms both current persisted actor and row scope.
        // Missing, revoked and out-of-scope targets share a non-disclosing response.
        const projected = updated && filterEnquiriesForPrincipal([updated], principal)[0];
        if (!projected) {
          res.status(404).json({ ok: false, message: 'Enquiry unavailable.' });
          return;
        }
        res.json({ ok: true, enquiry: stripEnquiryInternal(projected) });
      } catch (err) {
        if (err instanceof InvalidEnquiryStatusError) {
          res.status(400).json({ok:false,code:err.code,message:err.message});
          return;
        }
        res.status(503).json({ok:false,code:'ENQUIRY_UPDATE_UNAVAILABLE',message:'Unable to update enquiry right now.'});
      }
    }
  );

  // Authenticated share-link enquiry endpoint; preserve server-verified referral attribution.
  const publicEnquiryRateBuckets = new Map<string, number[]>();
  app.post('/api/enquiries/public',
    (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); },
    requirePermission(canSubmitEnquiry, 'An active authenticated account is required.'), async (req, res) => {
    try {
      const principal = req.principal!;
      if (!validEnquiryInput(req.body, true) || (req.get('Idempotency-Key') !== undefined && !validRetryKey(req.get('Idempotency-Key')))) {
        res.status(400).json({ ok: false, code: 'INVALID_ENQUIRY_INPUT', message: 'Valid property or project and enquiry details are required.' });
        return;
      }
      const clientIp = principal.id;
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
      const requesterName = String(principal.name || '').trim();
      const rawPhoneDigits = String(principal.phone || '').replace(/\D/g, '');
      const requesterPhoneDigits = rawPhoneDigits.length === 12 && rawPhoneDigits.startsWith('91') ? rawPhoneDigits.slice(2) : rawPhoneDigits;
      if (requesterName.length < 2) {
        res.status(400).json({ ok: false, message: 'Please complete your account name.' });
        return;
      }
      if (requesterPhoneDigits.length !== 10) {
        res.status(400).json({ ok: false, message: 'Please add a valid 10-digit mobile number to your account.' });
        return;
      }

      let resolvedProperty: PropertyItem | null = null;
      const lookupCodeOrId = body.propertyId?.trim() || body.propertyCode?.trim() || '';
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
        resolvedProject = await currentEnquiryProject(body.projectId.trim());
        if (!resolvedProject || resolvedProject.division !== 'Commercial') {
          res.status(404).json({ ok: false, message: 'Project unavailable for enquiries.' });
          return;
        }
      }

      const shortlistBody = req.body as { projectShortlistIds?: unknown; giaShortlistIds?: unknown };
      if (shortlistBody?.projectShortlistIds !== undefined && shortlistBody?.giaShortlistIds !== undefined) {
        res.status(400).json({ok:false,message:'Provide one project shortlist.'}); return;
      }
      const shortlist = shortlistBody?.projectShortlistIds ?? shortlistBody?.giaShortlistIds;
      let shortlistNote = '';
      if (shortlist !== undefined) {
        const selected = !resolvedProperty && resolvedProject
          ? validateProjectShortlist(shortlist, resolvedProject.id, await publicDb.listProperties()) : null;
        if (!selected) {
          res.status(400).json({ ok: false, message: 'Select currently available properties from this project only.' });
          return;
        }
        shortlistNote = '\nProject shortlist: ' + selected.map(item => item.propertyCode).join(', ');
      }

      const verifiedReferral = body.refToken?.trim()
        ? await verifyAndResolveReferral(body.refToken.trim(), config, db)
        : null;

      const today = new Date().toISOString().slice(0, 10);
      const enquiryId = `ENQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const projectName =
        resolvedProperty?.projectName ||
        resolvedProject?.officialName ||
        'TLC Pune Portfolio';
      const location =
        resolvedProperty?.location ||
        resolvedProject?.locality ||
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
        projectId: resolvedProperty?.projectId || resolvedProject?.id || undefined,
        projectName,
        location,
        requesterId: principal.id,
        requesterName,
        requesterPhone: requesterPhoneDigits,
        requesterEmail: principal.email?.trim() || undefined,
        requesterRole: principal.role,
        requesterCompany: principal.company,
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

      const saved = await db.createEnquiry(await prepareEnquiryDelivery(record, req, resolvedProperty));
      await db.recordAuditLog({
        actorId: principal.id,
        actorEmail: principal.email,
        actorRole: principal.role,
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
      if (err instanceof StalePartnerConsent) { res.status(409).json({ok:false,code:'STALE_PARTNER_CONSENT',message:err.message}); return; }
      if (err instanceof EnquiryRetryConflict) { res.status(409).json({ok:false,code:'ENQUIRY_RETRY_CONFLICT',message:err.message}); return; }
      handleRouteError(res, err);
    }
  });

  for (const method of ['get','post'] as const) {
    app[method]('/api/admin/enquiries/:id/follow-ups',
      (_req,res,next)=>{res.set('Cache-Control','private, no-store');next();},
      requirePermission(canManageFollowUps,'Active TLC admin access required.'),async(req,res)=>{
        const id=String(req.params.id||'').trim();
        const input=method==='post'?parseFollowUp(req.body):undefined;
        if(!id||id.length>128||input===null){res.status(400).json({ok:false,code:'INVALID_FOLLOW_UP'});return;}
        try{
          if(!db.enquiryFollowUps) throw Error();
          const items=await db.enquiryFollowUps(id,req.principal!,input);
          if(!items){res.status(404).json({ok:false,code:'ENQUIRY_UNAVAILABLE'});return;}
          res.json({ok:true,items});
        }catch(err){
          if(err instanceof FollowUpConflict){res.status(409).json({ok:false,code:'FOLLOW_UP_CONFLICT_OR_LIMIT'});return;}
          res.status(503).json({ok:false,code:'FOLLOW_UP_UNAVAILABLE'});
        }
      });
  }

  // Admin-Only Visit & Deal Coordination Helper (Manual wa.me links, strictly audited & never public)
  app.get(
    '/api/admin/enquiries/:id/coordination',
    requirePermission(
      (p) => p.tokenVerified === true && canViewConfidentialVault(p.role,p.status),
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
      (p) => p.status === 'Active' && isApprovalRole(p.role),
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

  // This legacy import route can overwrite a record under an ambiguous
  // queue identity. Keep review available; require DEV1 transactional adapter.
  app.post(
    '/api/admin/incomplete-inventory/:tempId/complete',
    requirePermission(
      (p) => p.status === 'Active' && isApprovalRole(p.role),
      'Only authorized TLC Admins and Managers can complete incomplete records.'
    ),
    (_req, res) => {
      res.set('Cache-Control','private, no-store');
      res.status(503).json({ok:false,code:'INCOMPLETE_IMPORT_WRITE_DISABLED',
        message:'Incomplete inventory import is disabled pending transactional identity reconciliation.'});
    }
  );

  app.post(
    '/api/admin/incomplete-inventory/:tempId/dismiss',
    requirePermission(
      (p) => p.status === 'Active' && isApprovalRole(p.role),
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
  // The approved Shorts repository is authoritative. Never pretend an unconfigured
  // database is a successful empty feed, and never expose unreviewed property video URLs.
  const shortsService = createPostgresShortsService({
    pool: db.getRawPool?.() ?? deps.pgPool ?? null,
    db,
    masterSheet,
  });

  app.use(
    '/api',
    createDev05DomainRouter({
      pool: db.getRawPool?.() ?? deps.pgPool ?? null,
      db,
      publicDb,
      masterSheet,
      requirePermission,
    })
  );

  app.get('/api/public/shorts/status', async (_req, res) => {
    res.set('Cache-Control', 'private, no-store, max-age=0');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    if (!db.publicShorts) {
      res.json({ ok: true, available: false });
      return;
    }
    if (db.getRawPool?.() || deps.pgPool) {
      const ready = await shortsService.isSchemaReady();
      res.json({ ok: true, available: ready });
      return;
    }
    res.json({ ok: true, available: true });
  });

  app.get(
    ['/api/public/shorts', '/api/public/shorts/:shortId', '/api/public/shorts/:shortId/:action'],
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store, max-age=0');
      res.set('X-Robots-Tag', 'noindex, nofollow');
      if (!db.publicShorts) {
        res.status(503).json({ error: 'shorts-unavailable' });
        return;
      }
      try {
        const result = await db.publicShorts.handle({ method: req.method, target: req.originalUrl });
        res.set(result.headers).status(result.status).json(result.body);
      } catch {
        res.status(503).json({ error: 'shorts-unavailable' });
      }
    }
  );

  app.post(
    '/api/shorts/submissions',
    (_req, res, next) => {
      res.set('Cache-Control', 'private, no-store');
      next();
    },
    requirePermission(
      (p) =>
        p.tokenVerified === true &&
        p.status === 'Active' &&
        [
          UserRole.OWNER,
          UserRole.BROKER,
          UserRole.DEVELOPER,
          UserRole.ADMIN,
          UserRole.SUPER_ADMIN,
        ].includes(p.role),
      'Active authenticated Owner, Broker, Developer, or TLC Admin account required to submit Shorts.'
    ),
    async (req, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const record = await shortsService.submitShort(req.principal!, {
          url: typeof body.url === 'string' ? body.url.trim() : '',
          associations: Array.isArray(body.associations) ? (body.associations as any) : [],
          category: typeof body.category === 'string' ? (body.category as any) : undefined,
        });
        res.status(201).json({ ok: true, record });
      } catch (err) {
        if (err instanceof ShortsServiceError) {
          res.status(err.statusCode).json({ ok: false, code: err.code, message: err.message });
          return;
        }
        handleRouteError(res, err);
      }
    }
  );

  app.get(
    '/api/admin/shorts',
    (_req, res, next) => {
      res.set('Cache-Control', 'private, no-store');
      next();
    },
    requirePermission(
      (p) =>
        p.tokenVerified === true &&
        p.status === 'Active' &&
        [UserRole.ADMIN, UserRole.SUPER_ADMIN].includes(p.role),
      'Active TLC Admin or Super Admin required.'
    ),
    async (req, res) => {
      try {
        const limit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
        const items = await shortsService.listAdminShorts(limit);
        res.json({ ok: true, count: items.length, items });
      } catch (err) {
        if (err instanceof ShortsServiceError) {
          res.status(err.statusCode).json({ ok: false, code: err.code, message: err.message });
          return;
        }
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/shorts/moderate',
    (_req, res, next) => {
      res.set('Cache-Control', 'private, no-store');
      next();
    },
    requirePermission(
      (p) =>
        p.tokenVerified === true &&
        p.status === 'Active' &&
        [UserRole.ADMIN, UserRole.SUPER_ADMIN].includes(p.role),
      'Active TLC Admin or Super Admin required.'
    ),
    async (req, res) => {
      const body = req.body;
      if (
        !body ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        Object.keys(body).some(
          (k) =>
            !['id', 'action', 'expectedVersion', 'rightsBasis', 'commercialCategory', 'embedAllowed'].includes(k)
        ) ||
        !['approve', 'reject', 'publish', 'withdraw'].includes(body.action) ||
        typeof body.id !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(body.id) ||
        !Number.isSafeInteger(body.expectedVersion) ||
        body.expectedVersion < 1
      ) {
        res.status(400).json({ ok: false, code: 'INVALID_SHORTS_COMMAND' });
        return;
      }
      try {
        const out = await shortsService.moderateShort(req.principal!, body);
        res.json(out);
      } catch (err) {
        if (err instanceof ShortsServiceError) {
          res.status(err.statusCode).json({ ok: false, code: err.code, message: err.message });
          return;
        }
        res.status(409).json({ ok: false, code: 'SHORTS_MODERATION_NOT_CONFIRMED' });
      }
    }
  );
  if (deps.projectCleanupRepo) {
    app.use('/api/admin/projects', createProjectCleanupRouter(deps.projectCleanupRepo));
  }
  const projectManagementRoutes = createProjectManagementRouter({
    db,
    masterSheet,
    projectCleanupRepo: deps.projectCleanupRepo,
    databaseProjectAuthority,
    isStaffRole,
    isApprovalRole,
    onDeveloperProposalDecision: async ({ project, proposal, decision, note, requestedDocuments, actor }) => {
      const decisionAction: ReviewDecisionAction =
        decision === 'apply'
          ? 'Approved'
          : decision === 'request_documents'
            ? 'Documents Requested'
            : 'Rejected';
      await portalGovernance.saveReviewDecision({
        entityType: 'developer_proposal',
        entityId: proposal.id,
        decision: decisionAction,
        reason: note || proposal.note,
        requestedDocuments,
        reviewedBy: actor.id,
        reviewedByName: actor.name,
        reviewedAt: new Date().toISOString(),
        actorEmail: actor.email,
        actorRole: actor.role,
      });
      if (proposal.submittedById) {
        await portalGovernance.createNotification({
          recipientUserId: proposal.submittedById,
          recipientRole: UserRole.DEVELOPER,
          category: 'developer_project_update',
          title:
            decision === 'apply'
              ? `Project Update Approved: ${project.officialName}`
              : decision === 'request_documents'
                ? `Documents Requested for ${project.officialName}`
                : `Project Update Dismissed: ${project.officialName}`,
          message:
            note ||
            (decision === 'apply'
              ? `Your submitted project update for ${project.officialName} has been applied live.`
              : decision === 'request_documents'
                ? `Please submit supporting documents (${(requestedDocuments || ['RERA / Official Brochure']).join(', ')}) for your proposed update.`
                : `Your proposed update for ${project.officialName} was not applied.`),
          status: decisionAction,
          actionRoute: 'project-admin',
          entityType: 'developer_proposal',
          entityId: project.id,
          actorId: actor.id,
          actorEmail: actor.email,
          actorRole: actor.role,
        });
      }
    },
  });
  const crmPgPool = db.getRawPool?.() ?? deps.pgPool;
  const sharedInMemoryIntakeStore = createInMemorySourcingIntakeStore();
  const devRepInviteStore = crmPgPool
    ? createPostgresSourcingIntakeStore(crmPgPool)
    : sharedInMemoryIntakeStore;
  app.use(
    createDeveloperRepInviteRouter({
      db,
      pool: crmPgPool,
      sourcingIntakeStore: devRepInviteStore,
      sessionSigner: devRepSessionSigner,
      isStaffRole,
      loadCommercialProjects: loadAllEffectiveCommercialProjectsForPortals,
      inMemoryLeadTags,
    }),
  );
  app.use(
    createLeadsRouter({
      pool: crmPgPool,
      resolvePrincipal: async (req) => req.principal ?? null,
    }),
  );
  app.use(
    createBrochureRouter({
      pool: crmPgPool,
      config,
      resolvePrincipal: async (req) => req.principal ?? null,
      loadProjects: () => loadAllEffectiveCommercialProjectsForPortals(),
    }),
  );
  app.use(
    createProjectUnitMasterRouter({
      pool: crmPgPool,
      resolvePrincipal: async (req) => req.principal ?? null,
    }),
  );
  app.use(
    createClientShortlistRouter({
      pool: crmPgPool,
      resolvePrincipal: async (req) => req.principal ?? null,
      loadProperties: () => publicDb.listProperties(),
    }),
  );
  app.use(
    createCommercialRequirementsRouter({
      pool: crmPgPool,
      resolvePrincipal: async (req) => req.principal ?? null,
    }),
  );
  app.use(createLeaseCheckerRouter());
  app.use(createLocalUploadsRouter());

  // Admin-only 1-click Google Sheet -> Hostinger PostgreSQL auto-sync endpoint
  app.post('/api/admin/sync-master-sheet', async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const principal = req.principal;
    if (
      !principal ||
      principal.status !== 'Active' ||
      (principal.role !== UserRole.ADMIN && principal.role !== UserRole.SUPER_ADMIN)
    ) {
      res.status(principal ? 403 : 401).json({
        ok: false,
        code: 'ADMIN_REQUIRED',
        message: 'Only active Admin or Super Admin accounts can trigger Master Sheet sync.',
      });
      return;
    }

    const dryRun = Boolean(req.body?.dryRun);
    try {
      const summary = await runAutoSyncInventory({
        pool: crmPgPool,
        dryRun,
      });
      if (!dryRun && typeof (db as { invalidateEgressCache?: (scope?: string) => void }).invalidateEgressCache === 'function') {
        (db as { invalidateEgressCache: (scope?: string) => void }).invalidateEgressCache('projects');
        (db as { invalidateEgressCache: (scope?: string) => void }).invalidateEgressCache('properties');
      }
      res.json({ ok: true, summary });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Master Sheet sync failed.';
      console.error('[auto-sync-inventory] admin endpoint error:', message);
      res.status(500).json({ ok: false, code: 'SYNC_FAILED', message });
    }
  });

  const renderDeveloperInviteOgHtml = async (
    req: express.Request,
    res: express.Response,
    rawToken: string,
    queryProjectId: string
  ) => {
    let targetProjectId = queryProjectId.trim();
    if (!targetProjectId && rawToken.trim().length >= 12) {
      try {
        const inv = await devRepInviteStore.findInvitationByHash(hashIntakeToken(rawToken.trim()));
        if (inv?.label) {
          const decoded = decodeDeveloperInviteLabel(inv.label);
          if (decoded?.projectId) targetProjectId = decoded.projectId.trim();
        }
      } catch {
        // Zero 500s on expired/missing/unconfigured token lookup
      }
    }
    let matchedProject: DirectoryProject | null = null;
    let centralMedia: PropertyMediaItem[] = [];
    if (targetProjectId) {
      try {
        const [projects, media] = await Promise.all([
          loadAllEffectiveCommercialProjectsForPortals().catch(() => []),
          typeof publicDb.listApprovedCentralMedia === 'function'
            ? publicDb.listApprovedCentralMedia().catch(() => [])
            : typeof publicDb.listCentralMedia === 'function'
              ? publicDb.listCentralMedia().catch(() => [])
              : Promise.resolve([]),
        ]);
        matchedProject =
          projects.find((p) => p.id.toLowerCase() === targetProjectId.toLowerCase()) ?? null;
        centralMedia = media;
      } catch {
        // Fall back cleanly to branded OG card
      }
    }
    const meta = buildDeveloperInviteOgMetadata({
      project: matchedProject,
      centralMedia,
      originalUrl: req.originalUrl || req.path || '/',
    });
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
      html =
        '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>The Leasing Company</title></head><body><div id="root"></div></body></html>';
    }
    const rendered = injectOgMetaIntoHtml(html, meta);
    res
      .status(200)
      .set({
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
        'X-Robots-Tag': 'noindex, nofollow',
      })
      .send(rendered);
  };

  app.get('/invite/developer/:token', async (req, res) => {
    await renderDeveloperInviteOgHtml(
      req,
      res,
      String(req.params.token || ''),
      String(req.query.projectId || '')
    );
  });

  app.get('/', async (req, res, next) => {
    const intakeToken = String(req.query.intakeToken || '').trim();
    const projectId = String(req.query.projectId || '').trim();
    if (!intakeToken && !projectId) {
      next();
      return;
    }
    await renderDeveloperInviteOgHtml(req, res, intakeToken, projectId);
  });
  app.use('/api/projects', projectManagementRoutes.publicRouter);
  app.use('/api/admin/projects', projectManagementRoutes.adminRouter);
  const developerRoutes = createDeveloperRouter({
    db,
    isStaffRole,
    isApprovalRole,
  });
  app.use('/api/developers', developerRoutes.publicRouter);
  app.use('/api/admin/developers', developerRoutes.adminRouter);
  app.get('/api/admin/inventory/reconciliation-status',
    (_req,res,next)=>{res.set('Cache-Control','private, no-store');next();},
    requirePermission(p=>p.tokenVerified===true && p.role===UserRole.SUPER_ADMIN && p.status==='Active','Super Admin required.'),
    async(_req,res)=>{
      try{
        if(!db.isConfigured()||!masterSheet.isConfigured()||!masterSheet.isAuthorizedSheet()) throw Error();
        const [rows,codes]=await Promise.all([db.listProperties(),confirmation()]);
        res.json({ok:true,...reconciliationStatus(rows,codes),checkedAt:new Date().toISOString()});
      }catch{res.status(503).json({ok:false,code:'INVENTORY_RECONCILIATION_UNAVAILABLE'});}
    });
  // Admin-only Dry-Run Preview (ZERO writes to database or Master Sheet)
  app.post(
    '/api/admin/sync/master-sheet/dry-run',
    requirePermission(
      (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
      'Only authorized TLC Admins and Managers can run Master Sheet import previews.'
    ),
    async (req, res) => {
      const startedAt = Date.now();
      console.info('[master-sheet-sync] dry-run start');
      try {
        const principal = req.principal!;
        if (!masterSheet.isAuthorizedSheet()) {
          console.warn('[master-sheet-sync] dry-run blocked: unauthorized sheet id');
          res.status(403).json({
            ok: false,
            code: 'UNAUTHORIZED_SHEET_ID',
            message: `Only authorized TLC Master Sheet (${AUTHORIZED_MASTER_SHEET_ID}) may be previewed.`,
          });
          return;
        }
        if (!masterSheet.isConfigured()) {
          console.warn('[master-sheet-sync] dry-run blocked: credentials missing');
          res.status(503).json({
            ok: false,
            code: 'MASTER_SHEET_NOT_CONFIGURED',
            message:
              'Configure TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL and TLC_GOOGLE_PRIVATE_KEY on the server to preview Master Sheet inventory.',
          });
          return;
        }

        if (!db.isConfigured()) {
          console.warn('[master-sheet-sync] dry-run blocked: database not configured');
          res.status(503).json({
            ok: false,
            code: 'DATABASE_NOT_CONFIGURED',
            message: 'Database is not configured on the server.',
          });
          return;
        }
        const dbStart = Date.now();
        const [existingProperties, existingBrokers, existingProjects, sheetProjectsPayload] =
          await Promise.all([
            db.listProperties(),
            db.listBrokerProfiles(),
            db.listProjects(),
            masterSheet.fetchActiveProjects().catch((err) => {
              console.warn(
                '[master-sheet-sync] fetchActiveProjects failed:',
                err instanceof Error ? err.message : String(err)
              );
              return null;
            }),
          ]);
        const dbDurationMs = Date.now() - dbStart;
        console.info(
          `[master-sheet-sync] bulk load complete in ${dbDurationMs}ms ` +
            `(dbProperties=${existingProperties.length}, dbBrokers=${existingBrokers.length}, ` +
            `dbProjects=${existingProjects.length}, sheetProjects=${sheetProjectsPayload?.projects.length ?? 0})`
        );

        const scanStart = Date.now();
        const preview = await masterSheet.previewInventorySync(existingProperties, existingBrokers);
        const scanDurationMs = Date.now() - scanStart;
        const { diffProjectsMissingFromSheet } = await import(
          '../src/utils/projectDuplicateAudit.js'
        );
        const missingFromSheetProjects = sheetProjectsPayload
          ? diffProjectsMissingFromSheet(existingProjects, sheetProjectsPayload.projects)
          : [];

        console.info(
          `[master-sheet-sync] dry-run diff complete in ${scanDurationMs}ms ` +
            `(totalDurationMs=${Date.now() - startedAt}, scannedRows=${preview.summary.totalScannedRows}, ` +
            `eligible=${preview.summary.eligibleCount}, duplicates=${preview.summary.duplicateCount}, ` +
            `incomplete=${preview.summary.incompleteCount})`
        );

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
            missingFromSheetProjectsCount: missingFromSheetProjects.length,
            brokersCount: preview.brokersCount,
            brokersRawCount: preview.brokersRawCount,
            brokersDeduplicatedCount: preview.brokersDeduplicatedCount,
          },
        });

        res.json({
          ok: true,
          dryRun: true,
          preview: {
            ...preview,
            missingFromSheetProjects,
          },
        });
      } catch (err) {
        console.error(
          `[master-sheet-sync] dry-run failed after ${Date.now() - startedAt}ms:`,
          err instanceof Error ? err.stack || err.message : String(err)
        );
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
      (p) => canViewConfidentialVault(p.role, p.status),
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
      (p) => (p.tokenVerified as unknown) !== false && p.status === 'Active' && isApprovalRole(p.role),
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
        if (!existing.sourceMissingFromMasterSheet || existing.portfolio !== 'Commercial' || existing.archiveStatus === ArchiveStatus.ARCHIVED) {
          res.status(409).json({ok:false,message:'Record is not an active commercial source-missing candidate.'});return;
        }
        if (!['publish','reverification','closed','archive'].includes(mode)) {
          res.status(400).json({ok:false,message:'Invalid review action.'});return;
        }
        // Do not clear missing-source provenance or republish without
        // independently validated source evidence.
        if (mode === 'publish' || body.priceOrRent !== undefined) {
          res.status(409).json({ok:false,code:'SOURCE_EVIDENCE_REQUIRED',message:'Confirm source identity and pricing through the authorized reconciliation workflow.'});return;
        }
        if (mode === 'closed' && body.availabilityStatus !== undefined &&
            ![AvailabilityStatus.SOLD,AvailabilityStatus.LEASED,AvailabilityStatus.WITHDRAWN,AvailabilityStatus.NOT_AVAILABLE].includes(body.availabilityStatus)) {
          res.status(400).json({ok:false,message:'Select a closed availability status.'});return;
        }

        let updated: PropertyItem = {
          ...existing,
          remarks: typeof body.remarks === 'string' ? body.remarks : existing.remarks,
          lastUpdated: today,
        };

        if (mode === 'closed') {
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

        if (databaseAuthority) clearDatabaseApproval(updated);
        const saved = await db.commitPropertyChange(existing,updated,{
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: 'ADMIN_RECONFIRM_SOURCE_MISSING_PROPERTY',
          resourceType: 'property',
          resourceId: existing.id,
          metadata: {
            propertyCode: updated.propertyCode,
            mode,
            availabilityStatus: updated.availabilityStatus,
            verificationStatus: updated.verificationStatus,
          },
        });
        if (!saved) {res.status(409).json({ok:false,message:'Record changed. Reload before retrying.'});return;}
        db.invalidateEgressCache?.('properties');
        res.json({ ok: true, item: saved });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // Super Admin live Master Sheet sync (Master Sheet values win on conflict)
  app.post(
    '/api/admin/sync/master-sheet',
    requirePermission(
      (p) => (p.tokenVerified as unknown) !== false && p.status === 'Active' && p.role === UserRole.SUPER_ADMIN,
      'Only active Super Admin accounts can write Master Sheet synchronization updates.'
    ),
    async (req, res) => {
      const startedAt = Date.now();
      res.set('Cache-Control', 'private, no-store');
      console.info('[master-sheet-sync] write sync start');
      try {
        const principal = req.principal!;
        if (!masterSheet.isAuthorizedSheet()) {
          res.status(403).json({
            ok: false,
            code: 'UNAUTHORIZED_SHEET_ID',
            message: 'The configured Master Sheet is not authorized.',
          });
          return;
        }
        if (!masterSheet.isConfigured()) {
          res.status(503).json({
            ok: false,
            code: 'MASTER_SHEET_NOT_CONFIGURED',
            message:
              'Configure TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL and TLC_GOOGLE_PRIVATE_KEY on the server to sync Master Sheet inventory.',
          });
          return;
        }
        if (!db.isConfigured()) {
          res.status(503).json({
            ok: false,
            code: 'DATABASE_NOT_CONFIGURED',
            message: 'Database is not configured on the server.',
          });
          return;
        }

        const [existingProperties, existingBrokers] = await Promise.all([
          db.listProperties(),
          db.listBrokerProfiles(),
        ]);
        const synced = await masterSheet.syncAll(existingProperties, existingBrokers);
        const propertiesUpserted = await (
          db.bulkUpsertProperties as (
            items: PropertyItem[],
            options?: { masterSheetWins?: boolean }
          ) => Promise<number>
        )(synced.properties, { masterSheetWins: true });

        db.invalidateEgressCache?.('properties');
        if (typeof db.recordAuditLog === 'function') {
          await db.recordAuditLog({
            actorId: principal.id,
            actorEmail: principal.email,
            actorRole: principal.role,
            action: 'MASTER_SHEET_SYNC_WRITE',
            resourceType: 'master_sheet',
            resourceId: AUTHORIZED_MASTER_SHEET_ID,
            metadata: {
              syncedAt: synced.syncedAt,
              propertiesUpserted,
              stats: synced.stats,
              durationMs: Date.now() - startedAt,
            },
          });
        }
        console.info(
          `[master-sheet-sync] write sync complete in ${Date.now() - startedAt}ms ` +
            `(propertiesUpserted=${propertiesUpserted}, tabs=${synced.tabsScanned.length})`
        );
        res.json({
          ok: true,
          syncedAt: synced.syncedAt,
          tabsScanned: synced.tabsScanned,
          stats: {
            ...synced.stats,
            propertiesUpserted,
          },
        });
      } catch (err) {
        console.error(
          `[master-sheet-sync] write sync failed after ${Date.now() - startedAt}ms:`,
          err instanceof Error ? err.stack || err.message : String(err)
        );
        handleRouteError(res, err);
      }
    }
  );

  const siteVisitPool = db.getRawPool?.() ?? deps.pgPool;
  const siteVisitStore = siteVisitPool
    ? createPostgresSiteVisitStore(siteVisitPool)
    : process.env.NODE_ENV === 'production'
      ? null
      : createInMemorySiteVisitStore();
  app.use(
    '/api/crm/site-visits',
    createSiteVisitsRouter({
      store: siteVisitStore,
      getPrincipal: (req) =>
        req.principal
          ? {
              userId: req.principal.id,
              role: req.principal.role,
              status: req.principal.status,
              tokenVerified: req.principal.tokenVerified,
            }
          : null,
    }),
  );

  const brokerageLedgerStore = crmPgPool
    ? createPostgresBrokerageLedgerStore(crmPgPool)
    : process.env.NODE_ENV === 'production' ? null : createInMemoryBrokerageLedgerStore();
  app.use('/api/admin/revenue', createAdminRevenueRouter({
    targets: crmPgPool ? postgresRevenueTargets(crmPgPool) : null,
    ledger: brokerageLedgerStore,
    getPrincipal: req => req.principal ?? null,
  }));
  app.use(
    '/api/crm',
    createBrokerageLedgerRouter({
      store: brokerageLedgerStore,
      getPrincipal: (req) =>
        req.principal
          ? {
              userId: req.principal.id,
              role: req.principal.role,
              status: req.principal.status,
              tokenVerified: req.principal.tokenVerified,
            }
          : null,
    }),
  );

  const betaFeedbackStore = crmPgPool
    ? createPostgresBetaFeedbackStore(crmPgPool)
    : process.env.NODE_ENV === 'production'
      ? null
      : createInMemoryBetaFeedbackStore();

  if (betaFeedbackStore) {
    app.use(
      '/api/beta/feedback',
      createBetaFeedbackRouter({
        store: betaFeedbackStore,
        getPrincipal: (req) =>
          req.principal
            ? {
                userId: req.principal.id,
                role: req.principal.role,
                status: req.principal.status,
                tokenVerified: req.principal.tokenVerified,
              }
            : null,
      }),
    );
  } else {
    app.use('/api/beta/feedback', (_req, res) => {
      res.status(503).json({
        ok: false,
        code: 'BETA_FEEDBACK_DB_REQUIRED',
        message: 'Persistent PostgreSQL feedback store is required in production.',
      });
    });
  }

  const sourcingIntakeStore = crmPgPool
    ? devRepInviteStore
    : process.env.NODE_ENV === 'production'
      ? null
      : sharedInMemoryIntakeStore;

  if (sourcingIntakeStore) {
    listAllSourcingIntakesRef = () => sourcingIntakeStore.listSubmissions('system', true);
    app.use(
      '/api/intake',
      createSourcingIntakeRouter({
        store: sourcingIntakeStore,
        getPrincipal: (req) =>
          req.principal
            ? {
                userId: req.principal.id,
                role: req.principal.role,
                status: req.principal.status,
                tokenVerified: req.principal.tokenVerified,
              }
            : null,
      }),
    );
  } else {
    app.use('/api/intake', (_req, res) => {
      res.status(503).json({
        ok: false,
        code: 'SOURCING_INTAKE_DB_REQUIRED',
        message: 'Persistent PostgreSQL sourcing intake store is required in production.',
      });
    });
  }

  const developerPortalStore = crmPgPool
    ? createPostgresDeveloperPortalStore(crmPgPool)
    : process.env.NODE_ENV === 'production'
      ? null
      : createInMemoryDeveloperPortalStore();

  if (developerPortalStore) {
    listAllDeveloperClaimsRef = () =>
      developerPortalStore.listAllClaims ? developerPortalStore.listAllClaims() : Promise.resolve([]);

    const developerRouter = createDeveloperPortalRouter({
      store: developerPortalStore,
      getPrincipal: (req) =>
        req.principal
          ? {
              userId: req.principal.id,
              name: req.principal.name,
              company: req.principal.company,
              phone: req.principal.phone,
              email: req.principal.email,
              reraNumber: req.principal.reraNumber,
              role: req.principal.role,
              status: req.principal.status,
              tokenVerified: req.principal.tokenVerified,
            }
          : null,
      listProjects: async () => {
        const effective = await loadAllEffectiveCommercialProjectsForPortals();
        return effective.map((target) => {
          const ext = target as typeof target & {
            submittedById?: string;
            authorizedAccountIds?: string[];
            updatedAt?: string;
          };
          return {
            id: target.id,
            officialName: target.officialName,
            division: target.division,
            category: target.category,
            subcategory: target.subcategory,
            locality: target.locality,
            developerName: target.developerName,
            reraNumber: target.reraNumber,
            areaRange: target.areaRange,
            priceRange: target.priceRange,
            configurationsSummary: target.configurationsSummary,
            totalFloors: target.totalFloors,
            developerStockStatus: target.developerStockStatus,
            developerId: target.developerId,
            publicationState: target.publicationState,
            mergedIntoProjectId: (ext as { mergedIntoProjectId?: string }).mergedIntoProjectId,
            submittedById: ext.submittedById,
            authorizedAccountIds: ext.authorizedAccountIds,
            updatedAt: ext.updatedAt,
          };
        });
      },
      getProjectById: async (projectId: string) => {
        const [effective, stored] = await Promise.all([
          loadAllEffectiveCommercialProjectsForPortals(),
          typeof db.listProjects === 'function' ? db.listProjects().catch(() => []) : Promise.resolve([]),
        ]);
        const dbMatch = stored.find((p) => p.id === projectId);
        const target = (effective.find((p) => p.id === projectId) ?? dbMatch) as
          | (DirectoryProject & { submittedById?: string; authorizedAccountIds?: string[]; updatedAt?: string })
          | undefined;
        if (!target) return null;
        return {
          id: target.id,
          officialName: target.officialName,
          division: target.division,
          category: target.category,
          subcategory: target.subcategory,
          locality: target.locality,
          developerName: target.developerName,
          reraNumber: target.reraNumber,
          areaRange: target.areaRange,
          priceRange: target.priceRange,
          configurationsSummary: target.configurationsSummary,
          totalFloors: target.totalFloors,
          developerStockStatus: target.developerStockStatus,
          developerId: target.developerId || dbMatch?.developerId,
          publicationState: target.publicationState || dbMatch?.publicationState,
          mergedIntoProjectId: target.mergedIntoProjectId ?? dbMatch?.mergedIntoProjectId,
          submittedById: target.submittedById || (dbMatch as DirectoryProject & { submittedById?: string } | undefined)?.submittedById,
          authorizedAccountIds: target.authorizedAccountIds?.length
            ? target.authorizedAccountIds
            : (dbMatch as DirectoryProject & { authorizedAccountIds?: string[] } | undefined)?.authorizedAccountIds,
          updatedAt: target.updatedAt,
        };
      },
      getDeveloperProfileSnapshot: async (userId: string) => {
        const profile = await db.getUserProfileById(userId).catch(() => null);
        if (!profile) return null;
        return {
          name: profile.name,
          company: profile.company,
          phone: profile.phone,
          email: profile.email,
          reraNumber: profile.reraNumber,
        };
      },
      associateProjectWithDeveloper: async ({ projectId, developerAccountId }) => {
        const effectiveList = await loadAllEffectiveCommercialProjectsForPortals();
        const found = effectiveList.find((p) => p.id === projectId) ?? null;
        if (!found) {
          return { ok: false, status: 404, message: 'Project not found for association.' };
        }
        const target = found as DirectoryProject & { authorizedAccountIds?: string[] };
        if (target.mergedIntoProjectId?.trim()) {
          return {
            ok: false,
            status: 409,
            message: 'Merged duplicate projects cannot be associated with developer accounts. Associate the canonical target project instead.',
          };
        }
        const existingIds = Array.isArray(target.authorizedAccountIds)
          ? target.authorizedAccountIds.filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
          : [];
        const nextIds = Array.from(new Set([...existingIds, developerAccountId]));
        const patch: Partial<typeof target> = {
          authorizedAccountIds: nextIds,
          ...(!target.developerId ? { developerId: developerAccountId } : {}),
        };
        if (typeof db.saveProjectGovernanceFields === 'function') {
          await db.saveProjectGovernanceFields(found, patch as Record<string, unknown>);
        } else {
          await db.saveProjectEdit(found, patch);
        }
        const devProfile = await db.getUserProfileById(developerAccountId).catch(() => null);
        if (
          devProfile &&
          normalizeRole(devProfile.role) === UserRole.DEVELOPER &&
          normalizeAccountStatus(devProfile.status) === 'Pending Approval'
        ) {
          await db.updateUserProfileAccess(developerAccountId, { status: 'Active' }).catch(() => null);
        }
        return {
          ok: true,
          authorizedAccountIds: nextIds,
          developerId: target.developerId || developerAccountId,
        };
      },
      createDeveloperProjectDraft: async ({ actor, body }) => {
        const mergedBody = {
          ...body,
          developerName:
            typeof body.developerName === 'string' && body.developerName.trim()
              ? body.developerName.trim()
              : actor.company || actor.name || '',
        };
        const parsedDraft = parseProjectDraft(mergedBody);
        if (!parsedDraft) {
          return {
            ok: false,
            status: 400,
            message: 'Enter project name, locality, and confirmed construction status.',
          };
        }
        const draft: DirectoryProject = {
          ...parsedDraft,
          submittedById: actor.userId,
          developerId: actor.userId,
          authorizedAccountIds: [actor.userId],
          canonicalSlug: buildCanonicalProjectSlug(parsedDraft),
          publicationState: 'Draft',
          provenance: 'manual',
          updatedAt: new Date().toISOString(),
        };
        let sources: DirectoryProject[];
        if (databaseProjectAuthority) {
          if (!db.isConfigured()) {
            return { ok: false, status: 503, message: 'Authorized directory unavailable; cannot check duplicates.' };
          }
          sources = await db.listProjects();
        } else {
          const stored = await db.listProjects();
          const live =
            masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()
              ? (await masterSheet.fetchActiveProjects(false)).projects
              : [];
          sources = [...live, ...stored];
        }
        const effective = await db.applyProjectEdits(sources);
        if (projectDraftDuplicate(draft, [...sources, ...effective]) || !(await db.createProjectDraft(draft))) {
          return {
            ok: false,
            status: 409,
            message: 'A matching commercial project already exists in TLC. Use Claim Project to request association instead.',
          };
        }
        return { ok: true, project: draft as unknown as Record<string, unknown> };
      },
      recordAuditLog: async (entry) => {
        await db.recordAuditLog({
          actorId: entry.actorId,
          actorEmail: entry.actorEmail,
          actorRole: entry.actorRole as UserRole,
          action: entry.action,
          resourceType: entry.resourceType,
          resourceId: entry.resourceId,
          metadata: entry.metadata,
        });
      },
      isVerifiedBroker: async (userId: string) => {
        const profiles = await db.listBrokerProfiles().catch(() => []);
        const owned = profiles.find(
          (b) =>
            b.claimedByAccountId === userId &&
            b.verificationStatus === 'Verified' &&
            b.accessStatus === 'Active',
        );
        if (!owned) return { verified: false };
        return {
          verified: true,
          brokerProfileId: owned.id,
          name: owned.name,
          company: owned.company,
          reraNumber: owned.reraNumber,
        };
      },
      onProjectReconfirmed: async (project, record) => {
        const fullProjects = await loadAllEffectiveCommercialProjectsForPortals();
        const full = fullProjects.find((p) => p.id === project.id);
        if (!full) return;
        const mappedStatus =
          record.stockStatus === 'Sold Out'
            ? 'Sold Out'
            : record.stockStatus === 'Limited'
              ? 'Limited Inventory'
              : 'Available';
        if (typeof db.saveProjectGovernanceFields === 'function') {
          await db.saveProjectGovernanceFields(full, { developerStockStatus: mappedStatus });
        } else {
          await db.saveProjectEdit(full, { developerStockStatus: mappedStatus } as Partial<DirectoryProject>);
        }
      },
      countDeveloperUniqueLeads: async (principal, associatedProjectIds) => {
        const allEnquiries = await db.listEnquiries().catch(() => []);
        const projSet = new Set(associatedProjectIds);
        const uniqueKeys = new Set<string>();
        for (const enq of allEnquiries) {
          const matchesDev =
            (enq.projectId && projSet.has(enq.projectId)) ||
            enq.ownerAccountId === principal.userId ||
            enq.leadDelivery?.recipient?.accountId === principal.userId;
          if (!matchesDev) continue;
          const key = (enq.requesterPhone || enq.requesterEmail || enq.requesterId || enq.id).trim().toLowerCase();
          if (key) uniqueKeys.add(key);
        }
        return uniqueKeys.size;
      },
      listVerifiedBrokers: async () => {
        const [profiles, allProps] = await Promise.all([
          db.listBrokerProfiles().catch(() => []),
          db.listProperties().catch(() => []),
        ]);
        const activeCounts = new Map<string, number>();
        for (const prop of allProps) {
          if (prop.submittedById && prop.archiveStatus !== ArchiveStatus.ARCHIVED && prop.portfolio === 'Commercial') {
            activeCounts.set(prop.submittedById, (activeCounts.get(prop.submittedById) || 0) + 1);
          }
        }
        return profiles
          .filter((b) => b.verificationStatus === 'Verified' && b.accessStatus === 'Active')
          .map((b) => {
            const segments = classifyBrokerConnectSegments(b.specializations || [], b.segments || []);
            const zones = Array.from(
              new Set(
                (b.workingLocations || [])
                  .map((loc) => inferPuneZoneFromLocality(loc))
                  .filter((z): z is Exclude<ReturnType<typeof inferPuneZoneFromLocality>, ''> => Boolean(z))
              )
            );
            // Strictly redact private phone, email, notes, and vault fields for Developer Rep directory view
            return {
              id: b.id,
              userId: b.claimedByAccountId,
              name: b.name,
              company: b.company || '',
              locality: (b.workingLocations || [])[0] || 'Pune',
              specializations: b.specializations || [],
              segments,
              zones,
              reraNumber: b.reraNumber || undefined,
              verified: true,
              activeListingsCount: b.claimedByAccountId ? activeCounts.get(b.claimedByAccountId) || 0 : 0,
            };
          })
          .sort((a, b) => {
            const segCmp = (a.segments[0] || '').localeCompare(b.segments[0] || '');
            if (segCmp !== 0) return segCmp;
            return (a.zones[0] || a.locality).localeCompare(b.zones[0] || b.locality);
          });
      },
      computeCpPerformance: async (_principal, associatedProjectIds, empanelments) => {
        const [allEnquiries, allDeals, allVisits] = await Promise.all([
          db.listEnquiries().catch(() => []),
          brokerageLedgerStore ? brokerageLedgerStore.listDeals().catch(() => []) : Promise.resolve([]),
          siteVisitStore ? siteVisitStore.list().catch(() => []) : Promise.resolve([]),
        ]);
        const projSet = new Set(associatedProjectIds);
        const byBroker = new Map<string, {
          brokerUserId: string;
          brokerProfileId?: string;
          brokerName: string;
          brokerCompany: string;
          brokerRera?: string;
          empanelmentStatus: string;
          projectsEmpaneled: Set<string>;
          enquiriesCount: number;
          siteVisitsCount: number;
          dealsCount: number;
          lastActivityAt?: string;
        }>();
        for (const emp of empanelments) {
          const entry = byBroker.get(emp.brokerUserId) ?? {
            brokerUserId: emp.brokerUserId,
            brokerProfileId: emp.brokerProfileId,
            brokerName: emp.brokerName,
            brokerCompany: emp.brokerCompany,
            brokerRera: emp.brokerRera,
            empanelmentStatus: emp.status,
            projectsEmpaneled: new Set<string>(),
            enquiriesCount: 0,
            siteVisitsCount: 0,
            dealsCount: 0,
            lastActivityAt: emp.updatedAt,
          };
          entry.projectsEmpaneled.add(emp.projectName);
          if (emp.status === 'Approved') entry.empanelmentStatus = 'Approved';
          if (!entry.lastActivityAt || emp.updatedAt > entry.lastActivityAt) entry.lastActivityAt = emp.updatedAt;
          byBroker.set(emp.brokerUserId, entry);
        }
        for (const enq of allEnquiries) {
          if (!enq.projectId || !projSet.has(enq.projectId)) continue;
          const brokerKey = enq.requesterRole === UserRole.BROKER ? enq.requesterId : enq.referringBrokerId;
          if (!brokerKey) continue;
          const existing = Array.from(byBroker.values()).find(
            (r) => r.brokerUserId === brokerKey || r.brokerProfileId === brokerKey,
          );
          if (existing) {
            existing.enquiriesCount += 1;
            if (!existing.lastActivityAt || enq.updatedAt > existing.lastActivityAt) existing.lastActivityAt = enq.updatedAt;
          } else {
            byBroker.set(brokerKey, {
              brokerUserId: brokerKey,
              brokerProfileId: enq.referringBrokerId,
              brokerName: enq.referringBrokerName || enq.requesterName || 'Verified CP',
              brokerCompany: enq.referringBrokerCompany || enq.requesterCompany || '',
              empanelmentStatus: 'Active Enquiry',
              projectsEmpaneled: new Set([enq.projectName].filter(Boolean)),
              enquiriesCount: 1,
              siteVisitsCount: 0,
              dealsCount: 0,
              lastActivityAt: enq.updatedAt,
            });
          }
        }
        for (const v of allVisits) {
          const match = byBroker.get(v.createdBy);
          if (match) match.siteVisitsCount += 1;
        }
        for (const d of allDeals) {
          const key = d.brokerId || d.coBrokerId;
          if (key && byBroker.has(key)) {
            byBroker.get(key)!.dealsCount += 1;
          }
        }
        return Array.from(byBroker.values()).map((r) => ({
          ...r,
          projectsEmpaneled: Array.from(r.projectsEmpaneled),
        }));
      },
      enrichClaimsForAdmin: async (claims) => {
        const [users, decisions] = await Promise.all([
          db.listUserProfiles().catch(() => []),
          portalGovernance.listReviewDecisions('developer_claim').catch(() => new Map()),
        ]);
        const userById = new Map(users.map((u) => [u.userId, u]));
        return claims.map((c) => {
          const u = userById.get(c.developerId);
          const rev = decisions.get(c.id);
          return {
            ...c,
            ...(u
              ? {
                  developerName: u.name,
                  developerCompany: u.company,
                  developerEmail: u.email,
                  developerPhone: u.phone,
                  developerAccountStatus: u.status,
                }
              : {}),
            ...(rev
              ? {
                  reviewDecision: rev.decision,
                  reviewReason: rev.reason,
                  requestedDocuments: rev.requestedDocuments,
                  reviewedBy: rev.reviewedBy,
                  reviewedByName: rev.reviewedByName,
                  reviewedAt: rev.reviewedAt,
                }
              : {}),
          };
        });
      },
      onClaimReviewed: async ({ claim, decision, reason, requestedDocuments, actor }) => {
        let associatedProject = false;
        if (decision === 'Approved') {
          associatedProject = await associateDeveloperWithProject(claim.projectId, claim.developerId).catch(() => false);
        }
        await portalGovernance.saveReviewDecision({
          entityType: 'developer_claim',
          entityId: claim.id,
          decision,
          reason: reason || (decision === 'Approved' ? 'Project claim verified and linked.' : 'Claim reviewed.'),
          requestedDocuments,
          reviewedBy: actor.userId,
          reviewedByName: actor.name || 'TLC Super Admin',
          reviewedAt: new Date().toISOString(),
          actorEmail: actor.email || '',
          actorRole: actor.role,
        });
        await portalGovernance.createNotification({
          recipientUserId: claim.developerId,
          recipientRole: UserRole.DEVELOPER,
          category: 'developer_claim',
          title:
            decision === 'Approved'
              ? `Project Claim Approved: ${claim.projectName}`
              : decision === 'Documents Requested'
                ? `Documents Requested for ${claim.projectName}`
                : `Project Claim Declined: ${claim.projectName}`,
          message:
            reason ||
            (decision === 'Approved'
              ? `${claim.projectName} is now linked to your Developer Portal. You can manage Unit Stock, POCs, CP Offers, and project updates.`
              : decision === 'Documents Requested'
                ? `Please submit requested authorization documents: ${(requestedDocuments || ['RERA Registration / Authorization Letter']).join(', ')}.`
                : `Your ${claim.type.toLowerCase()} for ${claim.projectName} was not approved.`),
          status: decision,
          actionRoute: 'project-admin',
          entityType: 'developer_claim',
          entityId: claim.id,
          actorId: actor.userId,
          actorEmail: actor.email || '',
          actorRole: actor.role,
        });
        await db.recordAuditLog({
          actorId: actor.userId,
          actorEmail: actor.email || '',
          actorRole: actor.role,
          action: `ADMIN_REVIEW_DEVELOPER_CLAIM_${decision.toUpperCase().replace(/\s+/g, '_')}`,
          resourceType: 'developer_project_claim',
          resourceId: claim.id,
          metadata: {
            projectId: claim.projectId,
            projectName: claim.projectName,
            developerId: claim.developerId,
            decision,
            associatedProject,
            reason,
          },
        });
        return { associatedProject };
      },
      onEmpanelmentUpdated: async ({ empanelment, actor }) => {
        await portalGovernance.createNotification({
          recipientUserId: empanelment.brokerUserId,
          recipientRole: UserRole.BROKER,
          category: 'cp_empanelment',
          title: `CP Empanelment ${empanelment.status}: ${empanelment.projectName}`,
          message:
            empanelment.decisionReason ||
            `Your Channel Partner empanelment for ${empanelment.projectName} is now ${empanelment.status}.`,
          status: empanelment.status,
          actionRoute: 'tlc-connect',
          entityType: 'cp_empanelment',
          entityId: empanelment.id,
          actorId: actor.userId,
          actorEmail: actor.email || '',
          actorRole: actor.role,
        });
      },
    });

    app.use('/api/developer', developerRouter);
  } else {
    app.use('/api/developer', (_req, res) => {
      res.status(503).json({
        ok: false,
        code: 'DEVELOPER_DB_REQUIRED',
        message: 'Persistent PostgreSQL developer portal store is required in production.',
      });
    });
  }

  // Super Admin: Unified Developer & Sales Team Approvals under Users & Access
  // Aggregates existing user registrations, project claims (incl. Gagan Grant Bay), sourcing manager requests, and project sales POCs.
  const requireActiveSuperAdmin = requirePermission(
    (p) => p.tokenVerified === true && p.role === UserRole.SUPER_ADMIN && p.status === 'Active',
    'Developer & Sales Team Approvals are restricted to active Super Administrators.'
  );

  app.get('/api/admin/developer-sales-approvals', requireActiveSuperAdmin, async (_req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const [users, rawClaims, sourcingRequests, allContacts, reviewNotes, storedProjects] = await Promise.all([
        db.listUserProfiles().catch(() => []),
        developerPortalStore?.listAllClaims ? developerPortalStore.listAllClaims().catch(() => []) : Promise.resolve([]),
        db.listAllSourcingRequests ? db.listAllSourcingRequests().catch(() => []) : Promise.resolve([]),
        developerPortalStore?.listAllProjectContacts
          ? developerPortalStore.listAllProjectContacts().catch(() => [])
          : Promise.resolve([]),
        db.listApprovalReviewNotes ? db.listApprovalReviewNotes().catch(() => []) : Promise.resolve([]),
        db.listProjects().catch(() => []),
      ]);

      const sheetProjects =
        masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()
          ? (await masterSheet.fetchActiveProjects(false).catch(() => ({ projects: [] }))).projects
          : [];
      const projectNameById = new Map<string, { officialName: string; locality: string }>();
      for (const p of [...sheetProjects, ...storedProjects]) {
        projectNameById.set(p.id, { officialName: p.officialName, locality: p.locality });
      }

      const userById = new Map(users.map((u) => [u.userId, u]));
      const latestNoteByResource = new Map<
        string,
        { action: string; note: string; createdAt: string; actorEmail: string }
      >();
      for (const note of reviewNotes) {
        const key = `${note.resourceType}:${note.resourceId}`;
        if (!latestNoteByResource.has(key)) {
          latestNoteByResource.set(key, {
            action: note.action,
            note: note.note,
            createdAt: note.createdAt,
            actorEmail: note.actorEmail,
          });
        }
      }

      const developerAndSalesRoles = new Set<UserRole>([
        UserRole.DEVELOPER,
        UserRole.SALES_EXECUTIVE,
      ]);

      const developerRegistrations = users
        .map((u) => {
          const role = normalizeRole(u.role);
          const status = normalizeAccountStatus(u.status);
          const latestReview = latestNoteByResource.get(`user_profile:${u.userId}`);
          const documentsRequested =
            status === 'Pending Approval' && latestReview?.action === 'ADMIN_DEVELOPER_DOCUMENTS_REQUESTED';
          return {
            id: u.userId,
            name: u.name,
            email: u.email,
            phone: u.phone,
            role,
            status,
            approvalState: documentsRequested
              ? ('Documents Requested' as const)
              : status === 'Pending Approval'
                ? ('Pending Approval' as const)
                : status === 'Active'
                  ? ('Approved' as const)
                  : ('Rejected' as const),
            company: u.company || '',
            reraNumber: u.reraNumber || '',
            adminNote: latestReview?.note || undefined,
            reviewedAt: latestReview?.createdAt || undefined,
            reviewedByEmail: latestReview?.actorEmail || undefined,
          };
        })
        .filter((u) => developerAndSalesRoles.has(u.role))
        .sort((a, b) => {
          const rank = (s: string) =>
            s === 'Pending Approval' ? 0 : s === 'Documents Requested' ? 1 : s === 'Approved' ? 2 : 3;
          return rank(a.approvalState) - rank(b.approvalState) || a.name.localeCompare(b.name);
        });

      const projectClaims = rawClaims.map((claim) => {
        const profile = userById.get(claim.developerId);
        const projMeta = projectNameById.get(claim.projectId);
        return {
          ...claim,
          projectName: claim.projectName || projMeta?.officialName || claim.projectId,
          developerName: claim.developerName || profile?.name,
          developerCompany: claim.developerCompany || profile?.company,
          developerEmail: claim.developerEmail || profile?.email,
          developerPhone: claim.developerPhone || profile?.phone,
          developerRera: claim.developerRera || profile?.reraNumber,
          verificationDocuments: Array.isArray(claim.verificationDocuments) ? claim.verificationDocuments : [],
          auditHistory: Array.isArray(claim.auditHistory) ? claim.auditHistory : [],
        };
      });

      const enrichedSourcingRequests = sourcingRequests.map((sr) => {
        const profile = userById.get(sr.accountId);
        const latestReview = latestNoteByResource.get(`sourcing_request:${sr.projectId}:${sr.accountId}`);
        const docsRequested =
          sr.state === 'Pending' && latestReview?.action === 'ADMIN_SOURCING_DOCUMENTS_REQUESTED';
        return {
          ...sr,
          accountName: profile?.name || sr.accountEmail,
          accountCompany: profile?.company || sr.affiliation,
          accountPhone: profile?.phone || '',
          accountRole: profile ? normalizeRole(profile.role) : UserRole.DEVELOPER,
          approvalState: docsRequested ? ('Documents Requested' as const) : sr.state,
          adminNote: latestReview?.note || undefined,
        };
      });

      const projectSalesTeamContacts = allContacts.flatMap((rec) => {
        const projMeta = projectNameById.get(rec.projectId);
        return (rec.contacts ?? []).map((c) => ({
          id: `${rec.projectId}:${c.id}`,
          projectId: rec.projectId,
          projectName: projMeta?.officialName || rec.projectId,
          locality: projMeta?.locality || '',
          name: c.name,
          role: c.role,
          phone: c.phone,
          email: c.email || '',
          updatedAt: rec.updatedAt,
        }));
      });

      const pendingDeveloperRegistrations = developerRegistrations.filter(
        (u) => u.status === 'Pending Approval'
      ).length;
      const pendingProjectClaims = projectClaims.filter(
        (c) => c.status === 'Submitted' || c.status === 'Under Review'
      ).length;
      const docsRequestedProjectClaims = projectClaims.filter(
        (c) => c.status === 'Documents Requested' || c.status === 'Needs Correction'
      ).length;
      const pendingSourcingRequests = enrichedSourcingRequests.filter((s) => s.state === 'Pending').length;

      res.json({
        ok: true,
        data: {
          developerRegistrations,
          projectClaims,
          sourcingRequests: enrichedSourcingRequests,
          projectSalesTeamContacts,
          counts: {
            pendingDeveloperRegistrations,
            pendingProjectClaims,
            docsRequestedProjectClaims,
            pendingSourcingRequests,
            totalPending: pendingDeveloperRegistrations + pendingProjectClaims + pendingSourcingRequests,
          },
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post(
    '/api/admin/developer-sales-approvals/account/:userId/review',
    requireActiveSuperAdmin,
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      try {
        const principal = req.principal!;
        const targetUserId = String(req.params.userId || '').trim();
        const body = (req.body ?? {}) as { action?: unknown; note?: unknown; projectId?: unknown };
        const action = typeof body.action === 'string' ? body.action.trim() : '';
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';
        const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : '';

        if (!targetUserId || !['approve', 'reject', 'request_documents'].includes(action)) {
          res.status(400).json({ ok: false, message: 'Valid userId and action (approve, reject, request_documents) are required.' });
          return;
        }
        if ((action === 'reject' || action === 'request_documents') && note.length < 3) {
          res.status(400).json({
            ok: false,
            message:
              action === 'reject'
                ? 'Enter a rejection reason (at least 3 characters).'
                : 'Specify which verification documents are needed (at least 3 characters).',
          });
          return;
        }
        if (targetUserId === principal.id) {
          res.status(400).json({ ok: false, message: 'You cannot review your own Super Admin account.' });
          return;
        }

        const existing = await db.getUserProfileById(targetUserId);
        if (!existing) {
          res.status(404).json({ ok: false, message: 'User registration not found.' });
          return;
        }

        let associatedProjectId: string | undefined;
        let projectTargetToAssociate:
          | { found: DirectoryProject; nextIds: string[]; developerId?: string }
          | undefined;
        if (action === 'approve' && projectId) {
          const stored = await db.listProjects().catch(() => []);
          const sheetProjects =
            masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()
              ? (await masterSheet.fetchActiveProjects(false).catch(() => ({ projects: [] }))).projects
              : [];
          const found = [...sheetProjects, ...stored].find((p) => p.id === projectId);
          if (!found) {
            res.status(404).json({ ok: false, message: 'Selected commercial project not found for association.' });
            return;
          }
          const [effective] = await db.applyProjectEdits([found]);
          const target = (effective || found) as DirectoryProject & { authorizedAccountIds?: string[] };
          if (target.mergedIntoProjectId?.trim()) {
            res.status(409).json({
              ok: false,
              code: 'PROJECT_MERGED_LOCKED',
              message: 'Merged duplicate projects cannot be associated with developer accounts.',
            });
            return;
          }
          if (resolveProjectPublicationState(target) === 'Archived') {
            res.status(409).json({
              ok: false,
              code: 'PROJECT_ARCHIVED_LOCKED',
              message: 'Archived projects cannot be associated with developer accounts.',
            });
            return;
          }
          const existingIds = Array.isArray(target.authorizedAccountIds) ? target.authorizedAccountIds : [];
          projectTargetToAssociate = {
            found,
            nextIds: Array.from(new Set([...existingIds, targetUserId])),
            developerId: target.developerId,
          };
        }

        let updated = existing;
        let auditAction = 'ADMIN_DEVELOPER_DOCUMENTS_REQUESTED';
        if (action === 'approve') {
          const saved = await db.updateUserProfileAccess(targetUserId, { status: 'Active' });
          if (!saved) {
            res.status(404).json({ ok: false, message: 'Could not approve account.' });
            return;
          }
          updated = saved;
          auditAction = 'ADMIN_DEVELOPER_ACCOUNT_APPROVED';
        } else if (action === 'reject') {
          const saved = await db.updateUserProfileAccess(targetUserId, { status: 'Suspended' });
          if (!saved) {
            res.status(404).json({ ok: false, message: 'Could not reject account.' });
            return;
          }
          updated = saved;
          auditAction = 'ADMIN_DEVELOPER_ACCOUNT_REJECTED';
        }

        if (projectTargetToAssociate) {
          const patch: Partial<DirectoryProject> = {
            authorizedAccountIds: projectTargetToAssociate.nextIds,
            ...(!projectTargetToAssociate.developerId ? { developerId: targetUserId } : {}),
          };
          if (typeof db.saveProjectGovernanceFields === 'function') {
            await db.saveProjectGovernanceFields(projectTargetToAssociate.found, patch as Record<string, unknown>);
          } else {
            await db.saveProjectEdit(projectTargetToAssociate.found, patch);
          }
          associatedProjectId = projectId;
        }

        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: auditAction,
          resourceType: 'user_profile',
          resourceId: targetUserId,
          metadata: {
            targetEmail: updated.email,
            role: normalizeRole(updated.role),
            status: normalizeAccountStatus(updated.status),
            ...(note ? { note } : {}),
            ...(associatedProjectId ? { associatedProjectId } : {}),
          },
        });

        res.json({
          ok: true,
          data: {
            account: {
              id: updated.userId,
              name: updated.name,
              email: updated.email,
              phone: updated.phone,
              role: normalizeRole(updated.role),
              status: normalizeAccountStatus(updated.status),
              approvalState:
                action === 'request_documents'
                  ? 'Documents Requested'
                  : action === 'approve'
                    ? 'Approved'
                    : 'Rejected',
              company: updated.company || '',
              reraNumber: updated.reraNumber || '',
              adminNote: note || undefined,
            },
            ...(associatedProjectId ? { associatedProjectId } : {}),
          },
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/developer-sales-approvals/sourcing/:projectId/:accountId/review',
    requireActiveSuperAdmin,
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      try {
        const principal = req.principal!;
        const projectId = String(req.params.projectId || '').trim();
        const accountId = String(req.params.accountId || '').trim();
        const body = (req.body ?? {}) as { action?: unknown; revision?: unknown; note?: unknown };
        const action = typeof body.action === 'string' ? body.action.trim() : '';
        const revision = Number(body.revision ?? 1);
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';

        if (!projectId || !accountId || !['approve', 'reject', 'request_documents'].includes(action)) {
          res.status(400).json({ ok: false, message: 'Valid projectId, accountId, and action are required.' });
          return;
        }
        if ((action === 'reject' || action === 'request_documents') && note.length < 3) {
          res.status(400).json({
            ok: false,
            message:
              action === 'reject'
                ? 'Enter a rejection reason (at least 3 characters).'
                : 'Specify which verification documents are required (at least 3 characters).',
          });
          return;
        }

        const stored = await db.listProjects().catch(() => []);
        const sheetProjects =
          masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()
            ? (await masterSheet.fetchActiveProjects(false).catch(() => ({ projects: [] }))).projects
            : [];
        const project = [...sheetProjects, ...stored].find((p) => p.id === projectId);
        if (!project) {
          res.status(404).json({ ok: false, message: 'Commercial project not found.' });
          return;
        }
        const [effectiveSourcingProject] = await db.applyProjectEdits([project]);
        const targetSourcingProject = (effectiveSourcingProject || project) as DirectoryProject & {
          authorizedAccountIds?: string[];
        };
        if (action === 'approve') {
          if (targetSourcingProject.mergedIntoProjectId?.trim()) {
            res.status(409).json({
              ok: false,
              code: 'PROJECT_MERGED_LOCKED',
              message: 'Merged duplicate projects cannot approve sourcing manager association.',
            });
            return;
          }
          if (resolveProjectPublicationState(targetSourcingProject) === 'Archived') {
            res.status(409).json({
              ok: false,
              code: 'PROJECT_ARCHIVED_LOCKED',
              message: 'Archived projects cannot approve sourcing manager association.',
            });
            return;
          }
        }

        let associatedAccountIds: string[] | undefined;
        let auditAction = 'ADMIN_SOURCING_DOCUMENTS_REQUESTED';
        if (action === 'approve' || action === 'reject') {
          if (!db.sourcing) {
            res.status(503).json({ ok: false, message: 'Sourcing request workflow unavailable.' });
            return;
          }
          const rows = await db.sourcing(
            project,
            principal.id,
            principal.email,
            accountId,
            action === 'approve' ? 'approve' : 'decline',
            Number.isSafeInteger(revision) && revision >= 0 ? revision : 1,
            note
          );
          if (!rows.length) {
            res.status(409).json({ ok: false, message: 'Sourcing request changed or was already processed. Reload and retry.' });
            return;
          }
          if (action === 'approve') {
            auditAction = 'ADMIN_SOURCING_APPROVED';
            const [effective] = await db.applyProjectEdits([project]);
            const target = (effective || project) as DirectoryProject & { authorizedAccountIds?: string[] };
            const prevIds = Array.isArray(target.authorizedAccountIds) ? target.authorizedAccountIds : [];
            associatedAccountIds = Array.from(new Set([...prevIds, accountId]));
            const patch: Partial<DirectoryProject> = {
              authorizedAccountIds: associatedAccountIds,
              ...(!target.developerId ? { developerId: accountId } : {}),
            };
            if (typeof db.saveProjectGovernanceFields === 'function') {
              await db.saveProjectGovernanceFields(project, patch as Record<string, unknown>);
            } else {
              await db.saveProjectEdit(project, patch);
            }
            const devProfile = await db.getUserProfileById(accountId).catch(() => null);
            if (
              devProfile &&
              normalizeRole(devProfile.role) === UserRole.DEVELOPER &&
              normalizeAccountStatus(devProfile.status) === 'Pending Approval'
            ) {
              await db.updateUserProfileAccess(accountId, { status: 'Active' }).catch(() => null);
            }
          } else {
            auditAction = 'ADMIN_SOURCING_REJECTED';
          }
        }

        await db.recordAuditLog({
          actorId: principal.id,
          actorEmail: principal.email,
          actorRole: principal.role,
          action: auditAction,
          resourceType: 'sourcing_request',
          resourceId: `${projectId}:${accountId}`,
          metadata: {
            projectId,
            projectName: project.officialName,
            accountId,
            action,
            ...(note ? { note } : {}),
            ...(associatedAccountIds ? { authorizedAccountIds: associatedAccountIds } : {}),
          },
        });

        res.json({
          ok: true,
          data: {
            projectId,
            accountId,
            state: action === 'approve' ? 'Approved' : action === 'reject' ? 'Declined' : 'Documents Requested',
            ...(note ? { adminNote: note } : {}),
            ...(associatedAccountIds ? { authorizedAccountIds: associatedAccountIds } : {}),
          },
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  const whatsappCommStore = crmPgPool
    ? createPostgresWhatsAppCommStore(crmPgPool)
    : process.env.NODE_ENV === 'production'
      ? null
      : createInMemoryWhatsAppCommStore();

  if (whatsappCommStore) {
    app.use(
      '/api/crm/communications',
      createWhatsAppCommRouter({
        store: whatsappCommStore,
        getPrincipal: (req) =>
          req.principal
            ? {
                userId: req.principal.id,
                role: req.principal.role,
                status: req.principal.status,
                tokenVerified: req.principal.tokenVerified,
              }
            : null,
      }),
    );
  } else {
    app.use('/api/crm/communications', (_req, res) => {
      res.status(503).json({
        ok: false,
        code: 'WHATSAPP_COMM_DB_REQUIRED',
        message: 'Persistent PostgreSQL CRM communication store is required in production.',
      });
    });
  }

  const brokerCollabStore = crmPgPool
    ? createPostgresBrokerCollaborationStore(crmPgPool)
    : process.env.NODE_ENV === 'production'
      ? null
      : createInMemoryBrokerCollaborationStore();

  if (brokerCollabStore) {
    app.use(
      '/api/broker-network',
      createBrokerCollaborationRouter({
        store: brokerCollabStore,
        getPrincipal: (req) =>
          req.principal
            ? {
                userId: req.principal.id,
                name: req.principal.name,
                company: req.principal.company,
                role: req.principal.role,
                status: req.principal.status,
                tokenVerified: req.principal.tokenVerified,
              }
            : null,
      }),
    );
  } else {
    app.use('/api/broker-network', (_req, res) => {
      res.status(503).json({
        ok: false,
        code: 'BROKER_COLLAB_DB_REQUIRED',
        message: 'Persistent PostgreSQL broker collaboration store is required in production.',
      });
    });
  }

  const residentialExchangeStore = crmPgPool
    ? createPostgresResidentialExchangeStore(crmPgPool)
    : process.env.NODE_ENV === 'production'
      ? null
      : createInMemoryResidentialExchangeStore();

  if (residentialExchangeStore) {
    app.use(
      '/api/residential-exchange',
      createResidentialExchangeRouter({
        store: residentialExchangeStore,
        resolveProfile: async (principal) => {
          if (principal.role === UserRole.BROKER) {
            const { claimed: match } = await resolveAccountBrokerProfiles(db, principal.id);
            if (!match) return null;
            return {
              verificationStatus: match.verificationStatus,
              accessStatus: match.accessStatus === 'Active' ? 'Active' : match.accessStatus,
            };
          }
          if (principal.role === UserRole.DEVELOPER) {
            const devs = db.listDevelopers ? await db.listDevelopers() : [];
            const match = devs.find(
              (d) =>
                d.archiveStatus !== 'Archived' &&
                Array.isArray(d.authorizedReps) &&
                d.authorizedReps.some(
                  (rep) =>
                    Boolean(principal.email && rep.email?.toLowerCase() === principal.email.toLowerCase()),
                ),
            );
            if (!match) return null;
            return {
              verificationStatus: match.verificationStatus === 'Verified' ? 'Verified' : 'Pending Verification',
              accessStatus: principal.status === 'Active' ? 'Active' : 'Suspended',
            };
          }
          return null;
        },
      }),
    );
  } else {
    app.use('/api/residential-exchange', (_req, res) => {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      res.status(503).json({
        ok: false,
        code: 'RESIDENTIAL_EXCHANGE_DB_REQUIRED',
        message: 'Persistent PostgreSQL residential exchange store is required in production.',
      });
    });
  }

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


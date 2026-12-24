import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type DirectoryProject,
  type PropertyEnquiry,
  type PropertyItem,
} from '../src/types/tlc.js';
import { formatFlexWorkspacePrice } from '../src/utils/flexWorkspaceUtils.js';
import { createDev05DomainRepository } from '../server/dev05DomainRepository.js';

function createTestApp() {
  const enquiries: PropertyEnquiry[] = [];
  const projects: DirectoryProject[] = [
    {
      id: 'prj-cp-0071',
      officialName: 'Nyati Enthral, Kharadi',
      developerId: 'dev-nyati',
      developerName: 'Nyati Group',
      division: 'Commercial',
      category: 'Commercial',
      subcategory: 'Office Space',
      zone: 'East Pune',
      locality: 'Kharadi',
      reraNumber: 'P52100001234',
      verificationStatus: 'Developer Verified',
      constructionStatus: 'Ready to Move',
      expectedPossession: 'Immediate',
      areaRange: '500 - 12000 sq.ft.',
      priceRange: 'Price on Request',
      configurationsSummary: 'Commercial · Office Space',
    },
    {
      id: 'prj-cp-0237',
      officialName: 'Gagan Avencia',
      developerId: 'dev-gagan',
      developerName: 'Gagan Developers',
      division: 'Commercial',
      category: 'Commercial',
      subcategory: 'Office Space',
      zone: 'East Pune',
      locality: 'Kharadi',
      reraNumber: 'P52100005678',
      verificationStatus: 'Portal Listed',
      constructionStatus: 'Ready to Move',
      expectedPossession: 'Immediate',
      areaRange: '600 - 5000 sq.ft.',
      priceRange: 'Price on Request',
      configurationsSummary: 'Commercial · Office Space',
    },
  ];

  const sampleProperty: PropertyItem = {
    id: 'prop-test-101',
    propertyCode: 'CLI-9101',
    dateAdded: '2026-12-23',
    tab: InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectId: 'prj-cp-0071',
    projectName: 'Nyati Enthral, Kharadi',
    location: 'Kharadi',
    floor: '5',
    unitNumber: '502',
    propertyType: 'Office Space',
    carpetAreaSqFt: 2400,
    builtUpAreaSqFt: 3400,
    priceOrRent: 280000,
    rent: 280000,
    priceSale: null,
    priceMode: 'public',
    deposit: 1680000,
    depositText: '6 Months',
    roiPercent: null,
    possession: 'Immediate',
    furnishing: FurnishingType.FURNISHED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    approvalStatus: 'Approved',
    archiveStatus: ArchiveStatus.ACTIVE,
    lastVerifiedDate: '2026-12-23',
    verifiedBy: 'TLC Staff',
    databasePublicationApprovedAt: '2026-12-23T10:00:00.000Z',
    ownerName: 'Confidential Test Owner',
    ownerPhone: '9876543210',
    remarks: '',
    source: 'Verified Owner',
    isFavorite: false,
    submittedById: 'broker-1',
    images: [],
    mediaItems: [
      {
        id: 'm-1',
        url: '/project-media/tlc-0071.webp',
        scope: 'UNIT',
        propertyId: 'prop-test-101',
        propertyCode: 'CLI-9101',
        category: 'Actual Office Interiors',
        approvalStatus: 'Approved',
        approvedForPublic: true,
        watermarked: true,
        addedAt: '2026-12-23',
      },
    ],
  };

  const principals: Record<string, any> = {
    'super-admin-token': {
      id: 'admin-01',
      name: 'TLC Super Admin',
      email: 'admin@theleasingcompany.in',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      tokenVerified: true,
    },
    'broker-token': {
      id: 'broker-1',
      name: 'Verified Broker',
      email: 'broker@example.invalid',
      role: UserRole.BROKER,
      status: 'Active',
      tokenVerified: true,
    },
    'client-token': {
      id: 'client-1',
      name: 'Corporate Occupier',
      email: 'client@example.invalid',
      role: UserRole.CLIENT,
      status: 'Active',
      tokenVerified: true,
    },
  };

  const app = createTlcApiApp({
    config: {
      isProduction: false,
      isVercel: false,
      resolvedAllowedOrigins: ['http://127.0.0.1'],
    } as any,
    authService: {
      verifyAccessToken: async (token: string) => principals[token] ?? null,
    } as any,
    db: {
      isConfigured: () => true,
      listProperties: async () => [sampleProperty],
      getPropertyByIdOrCode: async (idOrCode: string) => {
        const k = idOrCode.toLowerCase();
        return sampleProperty.id.toLowerCase() === k ||
          sampleProperty.propertyCode.toLowerCase() === k
          ? sampleProperty
          : null;
      },
      listProjects: async () => projects,
      listCentralMedia: async () => [],
      applyProjectEdits: async (items: DirectoryProject[]) => items,
      createEnquiry: async (e: PropertyEnquiry) => {
        enquiries.push(e);
        return e;
      },
      listEnquiries: async () => enquiries,
    } as any,
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
      confirmedInventoryCodes: async () => new Set(['CLI-9101']),
    } as any,
  });

  return { app, enquiries };
}

async function withServer<T>(fn: (baseUrl: string, enquiries: PropertyEnquiry[]) => Promise<T>): Promise<T> {
  const prevAuth = process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY = '1';
  const { app, enquiries } = createTestApp();
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind test port');
    return await fn(`http://127.0.0.1:${addr.port}`, enquiries);
  } finally {
    if (prevAuth === undefined) delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
    else process.env.TLC_DATABASE_PROPERTY_AUTHORITY = prevAuth;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('TLC-DEV05-P005: RLS-protected tlc_audit_logs durable snapshot persistence across server restart, 15-migration parity, and authorized MP4 assets', async () => {
  const migrationFiles = fs
    .readdirSync(path.resolve('supabase/migrations'))
    .filter((f) => f.endsWith('.sql'));
  assert.equal(migrationFiles.length, 17, 'Canonical 17-migration manifest parity preserved (incl. 20261224130000_project_claim_requests_workflow.sql)');

  const baseSchema = fs.readFileSync(
    path.resolve('docs/SUPABASE_SCHEMA_REFERENCE.sql'),
    'utf8'
  );
  assert.match(baseSchema, /ALTER TABLE public\.tlc_audit_logs ENABLE ROW LEVEL SECURITY/);

  const shortsSchema = fs.readFileSync(
    path.resolve('supabase/migrations/20261219100000_tlc_shorts_persistence.sql'),
    'utf8'
  );
  assert.match(shortsSchema, /ALTER TABLE public\.tlc_shorts_p1_video ENABLE ROW LEVEL SECURITY/);

  // Simulate durable PostgreSQL public.tlc_audit_logs persistence across a server restart
  type AuditRow = {
    id: number;
    actor_id: string;
    actor_email: string;
    actor_role: string;
    action: string;
    resource_type: string;
    resource_id: string;
    metadata: Record<string, any>;
    created_at: string;
  };
  const pgAuditTable: AuditRow[] = [];
  let seq = 1;
  const mockPool = {
    async query(sql: string, params: any[] = []) {
      if (sql.includes('INSERT INTO public.tlc_audit_logs')) {
        pgAuditTable.push({
          id: seq++,
          actor_id: params[0],
          actor_email: params[1],
          actor_role: params[2],
          action: params[3],
          resource_type: params[4],
          resource_id: params[5],
          metadata: JSON.parse(params[6]),
          created_at: params[7],
        });
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('SELECT DISTINCT ON (resource_id)')) {
        const targetType = params[0];
        const latestByResource = new Map<string, AuditRow>();
        for (const row of [...pgAuditTable].sort((a, b) => b.id - a.id)) {
          if (
            row.resource_type === targetType &&
            row.metadata &&
            Object.prototype.hasOwnProperty.call(row.metadata, 'snapshot') &&
            !latestByResource.has(row.resource_id)
          ) {
            latestByResource.set(row.resource_id, row);
          }
        }
        return {
          rows: Array.from(latestByResource.values()).map((r) => ({ snapshot: r.metadata.snapshot })),
          rowCount: latestByResource.size,
        };
      }
      if (sql.includes('FROM public.tlc_audit_logs') && sql.includes('ORDER BY id DESC')) {
        const cap = Number(params[0]) || 50;
        const rows = [...pgAuditTable]
          .filter((r) =>
            ['flex_operator', 'flex_workspace', 'shorts_reel', 'service_vendor', 'enquiry'].includes(
              r.resource_type
            )
          )
          .sort((a, b) => b.id - a.id)
          .slice(0, cap)
          .map((r) => {
            const { snapshot: _s, ...metaWithoutSnap } = r.metadata || {};
            return { ...r, metadata: metaWithoutSnap };
          });
        return { rows, rowCount: rows.length };
      }
      throw new Error(`Unexpected SQL in mockPool: ${sql}`);
    },
  } as any;

  const actor = { id: 'admin-pg-1', email: 'admin@theleasingcompany.in', role: 'Super Admin' };
  const repoBeforeRestart = createDev05DomainRepository(mockPool);
  const op = await repoBeforeRestart.upsertOperator(
    { name: 'Persistent Flex Ltd', brandName: 'PersistentFlex', verificationStatus: 'Verified' },
    actor
  );
  const ws = await repoBeforeRestart.createWorkspace(
    {
      name: 'Persistent Kharadi Suite',
      operatorId: op.id,
      operatorName: op.name,
      brandName: op.brandName,
      locality: 'Kharadi',
      totalSeatCapacity: 120,
      availableSeats: 45,
      minPrice: 12500,
      maxPrice: 16000,
      pricingUnit: 'per_seat_month',
      verificationStatus: 'Verified',
    },
    actor,
    true
  );
  await repoBeforeRestart.updateWorkspace(ws.id, { availableSeats: 38 }, actor, true);
  const reel = await repoBeforeRestart.submitReel(
    {
      title: 'Persistent Nyati Reel',
      sourceKind: 'uploaded_video',
      videoUrl: '/shorts-media/tlc-nyati-enthral-tour.mp4',
      category: 'project-tour',
      projectId: 'prj-cp-0071',
      autoPublishAsStaff: true,
    },
    actor
  );
  const vendor = await repoBeforeRestart.createVendor(
    {
      companyName: 'Persistent Turnkey Interiors',
      categories: ['Fit-Out & Interiors'],
      cities: ['Pune'],
      serviceAreas: ['Kharadi'],
      verificationStatus: 'Verified',
    },
    actor,
    true
  );

  // Fresh repository instance simulating clean process restart attached to same PostgreSQL pool
  const repoAfterRestart = createDev05DomainRepository(mockPool);
  const reloadedWs = await repoAfterRestart.getWorkspaceById(ws.id);
  assert.ok(reloadedWs, 'Workspace must reload from PostgreSQL after restart');
  assert.equal(reloadedWs.availableSeats, 38, 'Latest workspace seat update must win DISTINCT ON');
  assert.equal(reloadedWs.minPrice, 12500);
  const reloadedOps = await repoAfterRestart.listOperators({ onlyVerified: true });
  assert.equal(reloadedOps.some((o) => o.id === op.id), true);
  const reloadedReels = await repoAfterRestart.listPublishedReelsPage({ limit: 10 });
  assert.equal(reloadedReels.items.some((r) => r.id === reel.id), true);
  const reloadedVendors = await repoAfterRestart.listVendors({ onlyVerified: true });
  assert.equal(reloadedVendors.some((v) => v.id === vendor.id), true);
  const reloadedAudits = await repoAfterRestart.listRecentAudits(20);
  assert.ok(reloadedAudits.length >= 5);
  assert.equal(Object.prototype.hasOwnProperty.call(reloadedAudits[0].metadata, 'snapshot'), false);

  for (const mp4 of [
    'public/shorts-media/tlc-nyati-enthral-tour.mp4',
    'public/shorts-media/tlc-gagan-avencia-tour.mp4',
  ]) {
    const abs = path.resolve(mp4);
    assert.equal(fs.existsSync(abs), true, `${mp4} must exist`);
    const buf = fs.readFileSync(abs);
    assert.ok(buf.byteLength > 20_000, `${mp4} must contain real encoded video frames`);
    assert.equal(buf.subarray(4, 8).toString('ascii'), 'ftyp', `${mp4} must be valid ISO BMFF MP4`);
  }
});

test('TLC-DEV05-P005 Task 01 & 02: Flex operator + workspace CRUD, pricing/capacity persistence, archive/restore, filters, PII safety, and CRM enquiry', async () => {
  await withServer(async (base, enquiries) => {
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer super-admin-token',
    };
    const clientHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer client-token',
    };

    // RBAC check: anonymous & client cannot create workspaces
    const anonCreate = await fetch(`${base}/api/admin/flex/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unauthorized Space', locality: 'Kharadi' }),
    });
    assert.equal(anonCreate.status, 401);

    const clientCreate = await fetch(`${base}/api/admin/flex/workspaces`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({ name: 'Unauthorized Space', locality: 'Kharadi' }),
    });
    assert.equal(clientCreate.status, 403);

    // Create coworking operator with confidential contact
    const opRes = await fetch(`${base}/api/admin/flex/operators`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        name: 'Table Space Technologies Pvt Ltd',
        brandName: 'Table Space',
        hqCity: 'Pune',
        operatingLocalities: ['Kharadi', 'Baner'],
        contactName: 'Private Operator POC',
        contactPhone: '9811122233',
        verificationStatus: 'Verified',
      }),
    });
    assert.equal(opRes.status, 201);
    const operator = (await opRes.json()).item;

    // Public operators endpoint strips confidential contact
    const pubOps = await (await fetch(`${base}/api/flex/operators`)).json();
    assert.equal(pubOps.count, 1);
    assert.equal(pubOps.items[0].brandName, 'Table Space');
    assert.equal(pubOps.items[0].contactPhone, undefined);

    // Create workspace supporting all 6 workspace formats, pricing, capacity, images, floor plans
    const wsCreate = await fetch(`${base}/api/admin/flex/workspaces`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        name: 'Table Space Nyati Enthral Enterprise Suite',
        operatorId: operator.id,
        operatorName: operator.name,
        brandName: operator.brandName,
        projectId: 'prj-cp-0071',
        projectName: 'Nyati Enthral, Kharadi',
        city: 'Pune',
        locality: 'Kharadi',
        workspaceTypes: [
          'Dedicated Desk',
          'Hot Desk',
          'Private Cabin',
          'Managed Office',
          'Meeting Room',
          'Enterprise Office',
        ],
        totalSeatCapacity: 240,
        availableSeats: 85,
        cabinsCount: 8,
        meetingRoomsCount: 4,
        areaSqFt: 14500,
        minPrice: 11500,
        maxPrice: 18500,
        pricingUnit: 'per_seat_month',
        amenities: ['Dual-ISP Fiber', '24x7 Access', 'Acoustic Pods', 'Boardroom'],
        operatingHours: '24x7 Biometric Access',
        images: ['/project-media/tlc-0071.webp'],
        floorPlans: ['/project-media/tlc-0237.webp'],
        contactName: 'Private Centre Manager',
        contactPhone: '9822233344',
        verificationStatus: 'Verified',
      }),
    });
    assert.equal(wsCreate.status, 201);
    const ws = (await wsCreate.json()).item;
    assert.equal(ws.totalSeatCapacity, 240);
    assert.equal(ws.availableSeats, 85);
    assert.equal(ws.minPrice, 11500);
    assert.equal(ws.maxPrice, 18500);
    assert.equal(
      formatFlexWorkspacePrice(ws.minPrice, ws.maxPrice, ws.pricingUnit),
      '₹11,500 – ₹18,500 / seat / mo'
    );

    // Edit workspace capacity, pricing & availability
    const wsPatch = await fetch(`${base}/api/admin/flex/workspaces/${ws.id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        availableSeats: 60,
        minPrice: 12000,
        availabilityStatus: 'Limited Seats',
      }),
    });
    assert.equal(wsPatch.status, 200);
    const patched = (await wsPatch.json()).item;
    assert.equal(patched.availableSeats, 60);
    assert.equal(patched.minPrice, 12000);
    assert.equal(patched.availabilityStatus, 'Limited Seats');

    // Public workspace discovery & filters (locality, type, capacity, budget) + PII redaction
    const pubList = await (
      await fetch(
        `${base}/api/flex/workspaces?locality=Kharadi&type=Enterprise%20Office&minSeats=50&maxBudget=15000`
      )
    ).json();
    assert.equal(pubList.count, 1);
    assert.equal(pubList.items[0].id, ws.id);
    assert.equal(pubList.items[0].contactPhone, undefined);
    assert.equal(pubList.items[0].floorPlans.length, 1);

    // Budget filter excludes when below minPrice
    const lowBudgetList = await (
      await fetch(`${base}/api/flex/workspaces?maxBudget=9000`)
    ).json();
    assert.equal(lowBudgetList.count, 0);

    // Public workspace detail endpoint
    const detailRes = await fetch(`${base}/api/flex/workspaces/${ws.id}`);
    assert.equal(detailRes.status, 200);
    assert.equal((await detailRes.json()).item.availableSeats, 60);

    // Submit workspace tour & enquiry -> persisted in CRM
    const enqRes = await fetch(`${base}/api/flex/workspaces/${ws.id}/enquiries`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        requesterName: 'Aarav Kulkarni',
        requesterPhone: '9820012345',
        seatsNeeded: 45,
        workspaceType: 'Managed Office',
        preferredDate: '2026-12-28',
        contactConsent: true,
      }),
    });
    assert.equal(enqRes.status, 201);
    assert.equal(enquiries.length, 1);
    assert.equal(enquiries[0].kind, 'Site Visit');
    assert.equal(enquiries[0].projectId, 'prj-cp-0071');

    // Archive workspace -> disappears from public discovery
    const archRes = await fetch(`${base}/api/admin/flex/workspaces/${ws.id}/archive`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ reason: 'Floor under renovation' }),
    });
    assert.equal(archRes.status, 200);
    const afterArch = await (await fetch(`${base}/api/flex/workspaces`)).json();
    assert.equal(afterArch.items.some((x: any) => x.id === ws.id), false);

    // Restore workspace -> reappears in public discovery
    const restRes = await fetch(`${base}/api/admin/flex/workspaces/${ws.id}/restore`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(restRes.status, 200);
    const afterRest = await (await fetch(`${base}/api/flex/workspaces`)).json();
    assert.equal(afterRest.items.some((x: any) => x.id === ws.id), true);
  });
});

test('TLC-DEV05-P005 Task 03: Playable Shorts feed non-empty, upload & property association, moderation lifecycle, CRM enquiry, and 220+ reel cursor scalability', async () => {
  await withServer(async (base, enquiries) => {
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer super-admin-token',
    };
    const brokerHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer broker-token',
    };
    const clientHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer client-token',
    };

    // 1. Default feed contains real playable authorized first-party TLC video reels
    const initialFeed = await (await fetch(`${base}/api/public/shorts/reels`)).json();
    assert.equal(initialFeed.ok, true);
    assert.equal(initialFeed.totalPublishedCount, 2);
    assert.equal(initialFeed.items[0].playableInFeed, true);
    assert.match(initialFeed.items[0].videoUrl, /^\/shorts-media\/.*\.mp4$/);
    assert.match(initialFeed.items[0].thumbnailUrl, /^\/project-media\/.*\.webp$/);
    assert.equal(initialFeed.items[0].submitterId, undefined);

    // 2. Broker uploads an MP4 video associated with their commercial property CLI-9101 -> enters Pending Review
    const tinyMp4DataUrl = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDE=';
    const subRes = await fetch(`${base}/api/shorts/reels/submissions`, {
      method: 'POST',
      headers: brokerHeaders,
      body: JSON.stringify({
        title: 'Unit 502 Furnished Office Walkthrough',
        caption: '3,400 sq.ft. plug-and-play floor at Nyati Enthral',
        sourceKind: 'uploaded_video',
        videoUrl: tinyMp4DataUrl,
        thumbnailUrl: '/project-media/tlc-0071.webp',
        category: 'property-tour',
        propertyCode: 'CLI-9101',
      }),
    });
    assert.equal(subRes.status, 201);
    const submitted = (await subRes.json()).item;
    assert.equal(submitted.reviewStatus, 'Pending Review');
    assert.equal(submitted.publicationStatus, 'Draft');
    assert.equal(submitted.propertyCode, 'CLI-9101');
    assert.equal(submitted.projectId, 'prj-cp-0071');

    // Unmoderated submission is NOT visible publicly
    const beforeMod = await (await fetch(`${base}/api/public/shorts/reels`)).json();
    assert.equal(beforeMod.totalPublishedCount, 2);

    // Broker cannot self-moderate
    const brokerMod = await fetch(`${base}/api/admin/shorts/reels/moderate`, {
      method: 'POST',
      headers: brokerHeaders,
      body: JSON.stringify({ id: submitted.id, action: 'publish' }),
    });
    assert.equal(brokerMod.status, 403);

    // Admin approves & publishes -> now live in property-tour feed
    const pubMod = await fetch(`${base}/api/admin/shorts/reels/moderate`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: submitted.id,
        action: 'publish',
        expectedVersion: submitted.version,
      }),
    });
    assert.equal(pubMod.status, 200);

    const propTourFeed = await (
      await fetch(`${base}/api/public/shorts/reels?category=property-tour`)
    ).json();
    assert.equal(propTourFeed.items.length, 1);
    assert.equal(propTourFeed.items[0].id, submitted.id);
    assert.equal(propTourFeed.items[0].propertyCode, 'CLI-9101');

    // Client submits CRM enquiry from the published reel CTA
    const reelEnq = await fetch(`${base}/api/shorts/reels/${submitted.id}/enquiries`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        requesterName: 'Neha Deshmukh',
        requesterPhone: '9823011223',
        contactConsent: true,
      }),
    });
    assert.equal(reelEnq.status, 201);
    assert.equal(enquiries.length, 1);
    assert.equal(enquiries[0].propertyCode, 'CLI-9101');

    // Admin archives, restores, and removes reel
    const archMod = await fetch(`${base}/api/admin/shorts/reels/moderate`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ id: submitted.id, action: 'archive' }),
    });
    assert.equal(archMod.status, 200);
    assert.equal(
      (await (await fetch(`${base}/api/public/shorts/reels?category=property-tour`)).json()).items
        .length,
      0
    );

    const restMod = await fetch(`${base}/api/admin/shorts/reels/moderate`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ id: submitted.id, action: 'restore' }),
    });
    assert.equal(restMod.status, 200);
    assert.equal(
      (await (await fetch(`${base}/api/public/shorts/reels?category=property-tour`)).json()).items
        .length,
      1
    );

    const remMod = await fetch(`${base}/api/admin/shorts/reels/moderate`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ id: submitted.id, action: 'remove' }),
    });
    assert.equal(remMod.status, 200);
    assert.equal(
      (await (await fetch(`${base}/api/public/shorts/reels?category=property-tour`)).json()).items
        .length,
      0
    );

    // 3. Scalability proof: publish 220 approved reels and page through all 222 via cursor pagination
    for (let i = 1; i <= 220; i++) {
      const r = await fetch(`${base}/api/shorts/reels/submissions`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          title: `Authorized Campus Walkthrough #${String(i).padStart(3, '0')}`,
          sourceKind: 'tlc_direct_video',
          videoUrl: '/shorts-media/tlc-nyati-enthral-tour.mp4',
          thumbnailUrl: '/project-media/tlc-0071.webp',
          category: 'project-tour',
          projectId: 'prj-cp-0071',
          publishImmediately: true,
        }),
      });
      assert.equal(r.status, 201);
    }

    const seenIds = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;
    do {
      const qs = cursor ? `?limit=24&cursor=${encodeURIComponent(cursor)}` : '?limit=24';
      const page = await (await fetch(`${base}/api/public/shorts/reels${qs}`)).json();
      assert.equal(page.ok, true);
      assert.equal(page.totalPublishedCount, 222);
      for (const item of page.items) {
        assert.equal(seenIds.has(item.id), false, `Duplicate reel ID in cursor stream: ${item.id}`);
        seenIds.add(item.id);
      }
      cursor = page.nextCursor;
      pages++;
      assert.ok(pages <= 15, 'Pagination exceeded expected page count');
    } while (cursor);

    assert.equal(seenIds.size, 222);
  });
});

test('TLC-DEV05-P005 Task 04 & 05: Commercial service vendor CRUD, confidential contact privacy, property-linked RFQ routing, and operational summary', async () => {
  await withServer(async (base, enquiries) => {
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer super-admin-token',
    };
    const clientHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer client-token',
    };

    // Create vendor across Interiors, Facility Management & Relocation
    const createRes = await fetch(`${base}/api/admin/services/vendors`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        companyName: 'Apex Commercial Fitouts & FM Pvt Ltd',
        brandName: 'Apex Workplace Solutions',
        categories: ['Fit-Out & Interiors', 'Facility Management', 'Relocation & Movers'],
        cities: ['Pune', 'Mumbai'],
        serviceAreas: ['Kharadi', 'Baner', 'Hinjawadi', 'BKC'],
        description: 'Turnkey design-and-build and post-handover facility management.',
        deliverables: ['3D Space Plan', 'Modular Workstations', 'MEP & Fire NOC', '24x7 AMC'],
        minProjectSqFt: 2000,
        indicativeRateLabel: 'Scoped BOQ within 48 hrs',
        contactName: 'Private Vendor Director',
        contactPhone: '9890098900',
        contactEmail: 'director@apex-private.invalid',
        verificationStatus: 'Verified',
      }),
    });
    assert.equal(createRes.status, 201);
    const vendor = (await createRes.json()).item;

    // Public vendor directory strips confidential contact info
    const pubVendors = await (
      await fetch(
        `${base}/api/services/vendors?category=${encodeURIComponent('Fit-Out & Interiors')}&city=Pune`
      )
    ).json();
    assert.equal(pubVendors.count, 1);
    assert.equal(pubVendors.items[0].brandName, 'Apex Workplace Solutions');
    assert.equal(pubVendors.items[0].contactPhone, undefined);
    assert.equal(pubVendors.items[0].contactEmail, undefined);

    // Edit vendor
    const patchRes = await fetch(`${base}/api/admin/services/vendors/${vendor.id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ minProjectSqFt: 2500 }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).item.minProjectSqFt, 2500);

    // Submit property-linked RFQ for this vendor -> routed into CRM enquiries
    const rfqRes = await fetch(`${base}/api/services/rfq`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        vendorId: vendor.id,
        category: 'Fit-Out & Interiors',
        companyName: 'Meridian FinTech India',
        contactPhone: '9821122334',
        city: 'Pune',
        areaSqft: 3400,
        associatedPropertyId: 'CLI-9101',
        scopeNotes: '42 workstations, 3 cabins, server room',
        contactConsent: true,
      }),
    });
    assert.equal(rfqRes.status, 201);
    assert.equal(enquiries.length, 1);
    assert.equal(enquiries[0].propertyCode, 'CLI-9101');
    assert.match(enquiries[0].projectName, /Vendor RFQ: Apex Workplace Solutions/);
    assert.match(enquiries[0].message, /3,400 sq\.ft\./);

    // Archive and restore vendor
    const archRes = await fetch(`${base}/api/admin/services/vendors/${vendor.id}/archive`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(archRes.status, 200);
    assert.equal((await (await fetch(`${base}/api/services/vendors`)).json()).count, 0);

    const restRes = await fetch(`${base}/api/admin/services/vendors/${vendor.id}/restore`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(restRes.status, 200);
    assert.equal((await (await fetch(`${base}/api/services/vendors`)).json()).count, 1);

    // Operational management summary & individual audit log verification
    const summaryRes = await (
      await fetch(`${base}/api/admin/dev05/summary`, { headers: adminHeaders })
    ).json();
    assert.equal(summaryRes.ok, true);
    assert.equal(summaryRes.summary.counts.vendorsVerifiedActive, 1);
    assert.equal(summaryRes.summary.counts.reelsPublishedPlayable, 2);
    assert.ok(summaryRes.recentAudits.length >= 4, 'Individual audit logs recorded for mutations');
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import {
  DEVELOPER_REP_ROLE,
  DEVELOPER_REP_RESTRICTIONS,
  buildDeveloperRepInvitePath,
  buildDeveloperRepInviteWhatsAppMessage,
  buildDeveloperRepInviteWhatsAppUrl,
  buildLeadTagWhatsAppMessage,
  buildLeadTagWhatsAppUrl,
  buildProjectUnitPrefill,
  canDeveloperRepEditProject,
  classifyBrokerConnectSegments,
  generateLeadTagId,
  getDeveloperContactForViewer,
  inferPuneZoneFromLocality,
  isDeveloperInviteValid,
  parseAssetMixChips,
  parseAssetSizeRanges,
  parseRateBandPair,
  serializeAssetMixSubcategory,
  serializeAssetSizeRanges,
  serializeIndicativeRateBands,
} from '../src/utils/developerRepInvite.js';
import { canRenderProjectsSuperAdminStrip } from '../src/screens/ProjectDirectoryScreen.js';
import { buildProjectComparisonRows } from '../src/components/ProjectCompareDrawer.js';
import { filterConnectBrokersBySegmentAndZone } from '../src/components/DeveloperPartnerPortalPanel.js';
import { UserRole, type DirectoryProject, type PropertyEnquiry } from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import type { UserProfileRecord } from '../server/db.js';

test('single-use 7-day invite token validation and burn', () => {
  const now = Date.parse('2026-12-25T05:00:00Z');
  const validInvite = {
    usedAt: null,
    expiresAt: '2027-01-01T05:00:00Z',
  };
  assert.equal(isDeveloperInviteValid(validInvite, now), true);
  assert.equal(isDeveloperInviteValid({ ...validInvite, usedAt: '2026-12-25T05:01:00Z' }, now), false);
  assert.equal(isDeveloperInviteValid({ usedAt: null, expiresAt: '2026-12-24T05:00:00Z' }, now), false);

  const path = buildDeveloperRepInvitePath('tok_abc123');
  assert.equal(path, '/invite/developer/tok_abc123');
  const waUrl = buildDeveloperRepInviteWhatsAppUrl({
    projectName: 'Gera Imperium Alpha',
    inviteUrl: `https://www.theleasingcompany.in${path}`,
    designation: 'Leasing Manager',
  });
  assert.ok(waUrl.startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(waUrl).includes('Gera Imperium Alpha'));
  assert.ok(decodeURIComponent(waUrl).includes('Leasing Manager'));
  assert.ok(decodeURIComponent(waUrl).includes(path));
});

test('Unified /projects RBAC: Super Admin strip hidden for public, brokers, clients, read-only, and developer reps', () => {
  assert.equal(canRenderProjectsSuperAdminStrip(false, UserRole.SUPER_ADMIN), false);
  assert.equal(canRenderProjectsSuperAdminStrip(false, null), false);
  assert.equal(canRenderProjectsSuperAdminStrip(true, UserRole.GUEST), false);
  assert.equal(canRenderProjectsSuperAdminStrip(true, UserRole.CLIENT), false);
  assert.equal(canRenderProjectsSuperAdminStrip(true, UserRole.BROKER), false);
  assert.equal(canRenderProjectsSuperAdminStrip(true, UserRole.OWNER), false);
  assert.equal(canRenderProjectsSuperAdminStrip(true, UserRole.DEVELOPER), false);
  assert.equal(canRenderProjectsSuperAdminStrip(true, UserRole.READ_ONLY), false);

  assert.equal(canRenderProjectsSuperAdminStrip(true, UserRole.SUPER_ADMIN), true);
  assert.equal(canRenderProjectsSuperAdminStrip(true, UserRole.ADMIN), true);
  assert.equal(canRenderProjectsSuperAdminStrip(true, UserRole.COMMERCIAL_MANAGER), true);
});

test('4-Tab Project Edit Drawer helpers: Pune Zone inference, per-asset Carpet size ranges, and Rate bands', () => {
  assert.equal(inferPuneZoneFromLocality('Kharadi'), 'East Pune');
  assert.equal(inferPuneZoneFromLocality('Baner'), 'West Pune');
  assert.equal(inferPuneZoneFromLocality('Pimpri'), 'PCMC');
  assert.equal(inferPuneZoneFromLocality('Shivajinagar'), 'Central Pune');

  const chips = ['Office', 'Retail / Shop', 'Showroom'];
  const sub = serializeAssetMixSubcategory(chips);
  assert.deepEqual(parseAssetMixChips(sub), chips);

  const serializedSizes = serializeAssetSizeRanges(chips, {
    Office: { min: '650', max: '12000' },
    'Retail / Shop': { min: '350', max: '2400' },
  });
  assert.match(serializedSizes.configurationsSummary, /Office: 650 - 12,000 sq\.ft\./);
  assert.match(serializedSizes.configurationsSummary, /Retail \/ Shop: 350 - 2,400 sq\.ft\./);
  assert.equal(serializedSizes.areaRange, '350 - 12,000 sq.ft.');

  const reparsed = parseAssetSizeRanges(serializedSizes.configurationsSummary, serializedSizes.areaRange, chips);
  assert.deepEqual(reparsed.Office, { min: '650', max: '12000' });
  assert.deepEqual(reparsed['Retail / Shop'], { min: '350', max: '2400' });

  const rates = serializeIndicativeRateBands({
    leaseMin: '85',
    leaseMax: '115',
    saleMin: '13500',
    saleMax: '16500',
    priceOnRequest: false,
  });
  assert.equal(rates.indicativeLeaseRate, '₹85 - ₹115 / sq.ft. / mo');
  assert.equal(rates.indicativeSaleRate, '₹13,500 - ₹16,500 / sq.ft.');
  assert.deepEqual(parseRateBandPair(rates.indicativeLeaseRate), { min: '85', max: '115' });

  const por = serializeIndicativeRateBands({
    leaseMin: '85',
    leaseMax: '115',
    saleMin: '',
    saleMax: '',
    priceOnRequest: true,
  });
  assert.equal(por.priceRange, 'Price on Request');
  assert.deepEqual(parseRateBandPair(por.indicativeLeaseRate), { min: '', max: '' });
});

test('+ Add Unit spec inheritance: buildProjectUnitPrefill maps Maps link, RERA, Grade, Loading %, OC, and Fire NOC', () => {
  const prefill = buildProjectUnitPrefill({
    id: 'prj-cp-0197',
    officialName: 'Gera Imperium Alpha',
    developerName: 'Gera Developments',
    locality: 'Kharadi',
    officialUrl: 'https://maps.google.com/?q=18.551,73.941',
    reraNumber: 'P52100012345',
    buildingGrade: 'A+',
    loadingPercent: '45%',
    ocStatus: 'Received',
    fireNocStatus: 'Yes',
    powerBackupDetails: '100% DG Backup',
  });
  assert.equal(prefill.projectId, 'prj-cp-0197');
  assert.equal(prefill.projectName, 'Gera Imperium Alpha');
  assert.equal(prefill.location, 'Kharadi');
  assert.equal(prefill.googleMapsUrl, 'https://maps.google.com/?q=18.551,73.941');
  assert.equal(prefill.reraNumber, 'P52100012345');
  assert.equal(prefill.buildingGrade, 'Grade A+');
  assert.equal(prefill.loadingPreset, 45);
  assert.equal(prefill.ocStatus, 'Document received');
  assert.equal(prefill.fireNocStatus, 'Document received');
  assert.equal(prefill.powerBackupStatus, 'Available');
});

test('scoped edit permission & contact visibility helpers', () => {
  const assigned = ['proj-101', 'proj-202'];
  assert.equal(canDeveloperRepEditProject(DEVELOPER_REP_ROLE, assigned, 'proj-101'), true);
  assert.equal(canDeveloperRepEditProject(DEVELOPER_REP_ROLE, assigned, 'proj-999'), false);
  assert.equal(DEVELOPER_REP_RESTRICTIONS.canDeleteProject, false);
  assert.equal(DEVELOPER_REP_RESTRICTIONS.canViewOtherBrokersOrOwnersPii, false);

  const rep = { name: 'Rahul Sharma', designation: 'Sourcing Manager', mobile: '+919822001122' };
  assert.equal(getDeveloperContactForViewer(null, rep), null);
  assert.equal(getDeveloperContactForViewer('client', rep), null);
  assert.deepEqual(getDeveloperContactForViewer('broker', rep), rep);

  const tagId = generateLeadTagId(42);
  assert.equal(tagId, 'TLC-TAG-0042');
  const msg = buildLeadTagWhatsAppMessage({
    tagId,
    projectName: 'Gera Imperium Alpha',
    clientName: 'Acme Corp',
    requirementSummary: '3,500 sq.ft Furnished Office',
    istTimestamp: '25 Dec 2026, 10:45 am',
  });
  assert.match(msg, /\[TLC OFFICIAL LEAD TAG\]/);
  const url = buildLeadTagWhatsAppUrl({
    phone: '+91 98220 01122',
    tagId,
    projectName: 'Gera Imperium Alpha',
    clientName: 'Acme Corp',
    requirementSummary: '3,500 sq.ft Furnished Office',
    istTimestamp: '25 Dec 2026, 10:45 am',
  });
  assert.ok(url.startsWith('https://wa.me/919822001122?text='));
});

test('End-to-End HTTP: 752-rep search, 7-day magic invite claim & burn, scoped PATCH RBAC, Lead Tagging, and 1-click Revoke', async () => {
  const projects = new Map<string, DirectoryProject>([
    [
      'proj-gera-1',
      {
        id: 'proj-gera-1',
        officialName: 'Gera Imperium Alpha',
        developerName: 'Gera Developments',
        locality: 'Kharadi',
        division: 'Commercial',
        category: 'Commercial',
        constructionStatus: 'Ready to Move',
        reraNumber: 'P52100011111',
        areaRange: '600 - 5,000 sq.ft.',
        priceRange: 'Price on Request',
        verificationStatus: 'Developer Verified',
        publicationState: 'Published',
        authorizedAccountIds: [],
      },
    ],
    [
      'proj-other-2',
      {
        id: 'proj-other-2',
        officialName: 'Panchshil EON Free Zone',
        developerName: 'Panchshil Realty',
        locality: 'Kharadi',
        division: 'Commercial',
        category: 'Commercial',
        constructionStatus: 'Ready to Move',
        reraNumber: 'P52100022222',
        areaRange: '5,000 - 50,000 sq.ft.',
        priceRange: 'Price on Request',
        verificationStatus: 'Developer Verified',
        publicationState: 'Published',
        authorizedAccountIds: [],
      },
    ],
  ]);

  const userProfiles = new Map<string, UserProfileRecord>();
  const enquiries: PropertyEnquiry[] = [
    {
      id: 'enq-gera-101',
      kind: 'Site Visit',
      projectId: 'proj-gera-1',
      projectName: 'Gera Imperium Alpha',
      location: 'Kharadi',
      requesterId: 'client-1',
      requesterName: 'TechNova India Pvt Ltd',
      requesterRole: UserRole.CLIENT,
      requesterPhone: '9890011223',
      requesterEmail: 'expansion@technova.example',
      message: 'Need 4,200 sq.ft. warm shell office in Kharadi',
      status: 'New',
      createdAt: '2026-12-25T06:00:00Z',
      updatedAt: '2026-12-25T06:00:00Z',
    },
  ];

  const deps = {
    config: {
      isProduction: false,
      supabaseServiceRoleKey: 'test-secret-devrep-hmac-key-2026',
      resolvedAllowedOrigins: [],
      databaseProjectAuthority: true,
    },
    authService: {
      verifyAccessToken: async (token: string) => {
        if (token === 'admin-token') {
          return {
            id: 'staff-super-1',
            email: 'admin@theleasingcompany.in',
            name: 'TLC Super Admin',
            phone: '9766880099',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            tokenVerified: true,
          };
        }
        if (token === 'broker-token') {
          return {
            id: 'broker-1',
            email: 'broker@example.com',
            name: 'External Broker',
            phone: '9811122233',
            role: UserRole.BROKER,
            status: 'Active',
            tokenVerified: true,
          };
        }
        if (token === 'other-dev-token') {
          return {
            id: 'dev-unassigned-9',
            email: 'otherdev@example.com',
            name: 'Other Builder Rep',
            phone: '9844455566',
            role: UserRole.DEVELOPER,
            status: 'Active',
            tokenVerified: true,
          };
        }
        return null;
      },
    },
    db: {
      isConfigured: () => true,
      listProjects: async () => Array.from(projects.values()),
      applyProjectEdits: async (rows: DirectoryProject[]) =>
        rows.map((r) => projects.get(r.id) ?? r),
      saveProjectEdit: async (proj: DirectoryProject, patch: Partial<DirectoryProject>) => {
        const cur = projects.get(proj.id) ?? proj;
        const next = { ...cur, ...patch };
        projects.set(proj.id, next);
        return next;
      },
      saveProjectGovernanceFields: async (proj: DirectoryProject, patch: Record<string, unknown>) => {
        const cur = projects.get(proj.id) ?? proj;
        const next = { ...cur, ...(patch as Partial<DirectoryProject>) };
        projects.set(proj.id, next);
        return next;
      },
      listDevelopers: async () => [
        {
          id: 'dev-gera',
          name: 'Gera Developments',
          verificationStatus: 'Verified',
          archiveStatus: 'Active',
          authorizedReps: [
            { name: 'Vikram Deshmukh', phone: '9822334455', role: 'Leasing Manager' },
          ],
        },
      ],
      listPrivateProjectContactRows: async () => [
        {
          project_id: 'proj-other-2',
          contacts: [{ name: 'Neha Joshi', phone: '9877665544', role: 'Sales Person' }],
        },
      ],
      listUserProfiles: async () => Array.from(userProfiles.values()),
      getUserProfileById: async (id: string) => userProfiles.get(id) ?? null,
      upsertUserProfile: async (rec: UserProfileRecord) => {
        userProfiles.set(rec.userId, rec);
        return rec;
      },
      listProperties: async () => [],
      listCentralMedia: async () => [],
      listEnquiries: async () => enquiries,
      getEnquiryById: async (id: string) => enquiries.find((e) => e.id === id) ?? null,
      recordAuditLog: async () => undefined,
      recordProjectFieldAudit: async () => undefined,
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
    },
  } as unknown as TlcServerDeps;

  const server = createTlcApiApp(deps).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    // 1) Directory search blocked for unauthenticated & external broker, succeeds for Admin
    const dirUnauth = await fetch(`${base}/api/admin/developer-reps/directory?projectId=proj-gera-1`);
    assert.equal(dirUnauth.status, 401);

    const dirBroker = await fetch(`${base}/api/admin/developer-reps/directory?projectId=proj-gera-1`, {
      headers: { Authorization: 'Bearer broker-token' },
    });
    assert.equal(dirBroker.status, 403);

    const dirAdmin = await fetch(`${base}/api/admin/developer-reps/directory?projectId=proj-gera-1`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(dirAdmin.status, 200);
    const dirBody = await dirAdmin.json();
    assert.equal(dirBody.ok, true);
    assert.equal(dirBody.totalDirectoryCount, 2);
    assert.equal(dirBody.items[0].name, 'Vikram Deshmukh');
    assert.equal(dirBody.items[0].matchedProjectDeveloper, true);

    // 2) Admin creates 7-day single-use Developer Rep invite
    const createInv = await fetch(`${base}/api/admin/projects/proj-gera-1/developer-invites`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        designation: 'Leasing Manager',
        repName: 'Vikram Deshmukh',
        repPhone: '9822334455',
        origin: 'https://www.theleasingcompany.in',
      }),
    });
    assert.equal(createInv.status, 201);
    const invBody = await createInv.json();
    assert.ok(invBody.invite.invitePath.startsWith('/invite/developer/'));
    assert.ok(invBody.invite.whatsappUrl.startsWith('https://wa.me/919822334455?text='));
    const rawToken = invBody.invite.invitePath.replace('/invite/developer/', '');

    // 3) Public preview & magic claim activation
    const previewRes = await fetch(`${base}/api/public/developer-invites/${encodeURIComponent(rawToken)}`);
    assert.equal(previewRes.status, 200);
    const previewBody = await previewRes.json();
    assert.equal(previewBody.invite.projectName, 'Gera Imperium Alpha');

    const claimRes = await fetch(
      `${base}/api/public/developer-invites/${encodeURIComponent(rawToken)}/activate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Vikram Deshmukh', mobile: '9822334455' }),
      }
    );
    assert.equal(claimRes.status, 200);
    const claimBody = await claimRes.json();
    const repToken: string = claimBody.data.accessToken;
    const repUserId: string = claimBody.data.principal.id;
    assert.ok(repToken.startsWith('tlc_devrep.'));
    assert.equal(claimBody.data.principal.role, UserRole.DEVELOPER);

    // Re-using burned single-use token must fail with 410
    const replayRes = await fetch(
      `${base}/api/public/developer-invites/${encodeURIComponent(rawToken)}/activate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Vikram Deshmukh', mobile: '9822334455' }),
      }
    );
    assert.equal(replayRes.status, 410);

    // 4) Scoped Project Edit RBAC: assigned project allowed for non-identity specs; identity & other projects denied
    const allowedPatch = await fetch(`${base}/api/admin/projects/proj-gera-1`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${repToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        indicativeLeaseRate: '₹95 - ₹115 / sq.ft. / mo',
        totalFloors: 14,
        loadingPercent: '40%',
        ocStatus: 'Received',
      }),
    });
    assert.equal(allowedPatch.status, 200);
    assert.equal(projects.get('proj-gera-1')?.totalFloors, 14);

    // Attempt to mutate RERA / identity on assigned project -> 403
    const blockedIdentityPatch = await fetch(`${base}/api/admin/projects/proj-gera-1`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${repToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reraNumber: 'P52100099999' }),
    });
    assert.equal(blockedIdentityPatch.status, 403);

    // Attempt to edit unassigned project -> 403
    const blockedOtherProjectPatch = await fetch(`${base}/api/admin/projects/proj-other-2`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${repToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ totalFloors: 12 }),
    });
    assert.equal(blockedOtherProjectPatch.status, 403);

    // Attempt to read staff-only 752-rep PII directory -> 403
    const blockedPiiDir = await fetch(`${base}/api/admin/developer-reps/directory`, {
      headers: { Authorization: `Bearer ${repToken}` },
    });
    assert.equal(blockedPiiDir.status, 403);

    // 5) Direct Client Routing Guardrail: before TLC Admin tags the enquiry, Developer Rep sees 0 enquiries
    const untaggedRepEnqRes = await fetch(`${base}/api/enquiries`, {
      headers: { Authorization: `Bearer ${repToken}` },
    });
    assert.equal(untaggedRepEnqRes.status, 200);
    const untaggedRepEnqBody = await untaggedRepEnqRes.json();
    assert.equal(untaggedRepEnqBody.items.length, 0);

    // TLC Admin still sees the direct client enquiry
    const adminEnqRes = await fetch(`${base}/api/enquiries`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(adminEnqRes.status, 200);
    const adminEnqBody = await adminEnqRes.json();
    assert.equal(adminEnqBody.items.length, 1);

    // 5b) 1-Click Lead Tagging: Admin tags enquiry to Vikram -> Vikram sees TLC-TAG-XXXX; other builder rep sees 0
    const tagRes = await fetch(`${base}/api/admin/enquiries/enq-gera-101/tag-developer`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        projectId: 'proj-gera-1',
        developerRepUserId: repUserId,
        repName: 'Vikram Deshmukh',
        repPhone: '9822334455',
        designation: 'Leasing Manager',
        requirementSummary: '4,200 sq.ft. warm shell office in Kharadi',
      }),
    });
    assert.equal(tagRes.status, 201);
    const tagBody = await tagRes.json();
    assert.match(tagBody.tag.tagId, /^TLC-TAG-\d{4}$/);
    assert.ok(tagBody.whatsappUrl.startsWith('https://wa.me/919822334455?text='));

    const repEnqRes = await fetch(`${base}/api/enquiries`, {
      headers: { Authorization: `Bearer ${repToken}` },
    });
    assert.equal(repEnqRes.status, 200);
    const repEnqBody = await repEnqRes.json();
    assert.equal(repEnqBody.items.length, 1);
    assert.equal(repEnqBody.items[0].developerLeadTag.tagId, tagBody.tag.tagId);
    assert.equal(repEnqBody.items[0].requesterName, 'TechNova India Pvt Ltd');
    // Raw client phone/email stay redacted unless explicitly partner-consented
    assert.equal(repEnqBody.items[0].requesterPhone, undefined);

    const otherDevEnqRes = await fetch(`${base}/api/enquiries`, {
      headers: { Authorization: 'Bearer other-dev-token' },
    });
    const otherDevEnqBody = await otherDevEnqRes.json();
    assert.equal(otherDevEnqBody.items.length, 0);

    // 6) 1-Click Revoke immediately blocks subsequent project edits
    const revokeRes = await fetch(
      `${base}/api/admin/projects/proj-gera-1/developer-reps/${encodeURIComponent(repUserId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer admin-token' },
      }
    );
    assert.equal(revokeRes.status, 200);

    const afterRevokePatch = await fetch(`${base}/api/admin/projects/proj-gera-1`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${repToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ totalFloors: 16 }),
    });
    assert.equal(afterRevokePatch.status, 403);
  } finally {
    server.close();
    server.closeAllConnections?.();
  }
});

test('Upgraded WhatsApp Developer Invite copy pitches full TLC commercial ecosystem without cold approval wording', () => {
  const msg = buildDeveloperRepInviteWhatsAppMessage({
    projectName: 'Gera Imperium Alpha',
    locality: 'Kharadi',
    designation: 'Leasing Manager',
    repName: 'Vikram',
    inviteUrl: 'https://www.theleasingcompany.in/invite/developer/tok_eco',
  });
  assert.match(msg, /Hi Vikram,/);
  assert.match(msg, /Gera Imperium Alpha/);
  assert.match(msg, /Kharadi/);
  assert.match(msg, /Leasing Manager/);
  assert.match(msg, /Live Leasing & Sales Inventory/i);
  assert.match(msg, /TLC Connect/i);
  assert.match(msg, /TLC Shorts/i);
  assert.match(msg, /Market Intelligence & Project Compare/i);
  assert.match(msg, /Curated Direct Clients routed via TLC/i);
  assert.match(msg, /free-for-everyone/i);
  assert.doesNotMatch(msg, /subject to TLC approval/i);
});

test('Compare Commercial Projects drawer builds all 10 required side-by-side comparison rows', () => {
  const makeEntry = (overrides: Partial<DirectoryProject>, totalUnits: number, leaseText: string | null) =>
    ({
      project: {
        id: overrides.id || 'p1',
        officialName: overrides.officialName || 'Tower A',
        developerName: overrides.developerName || 'Gera',
        locality: overrides.locality || 'Kharadi',
        zone: overrides.zone || 'East Pune',
        division: 'Commercial',
        category: 'Commercial',
        constructionStatus: 'Ready to Move',
        reraNumber: overrides.reraNumber || 'P52100012345',
        areaRange: '1,200 - 10,000 sq.ft.',
        priceRange: 'Price on Request',
        buildingGrade: overrides.buildingGrade || 'A+',
        floorPlateDetails: overrides.floorPlateDetails || '22000 sq.ft.',
        loadingPercent: overrides.loadingPercent || '40%',
        ocStatus: 'Received',
        fireNocStatus: 'Yes',
        powerBackupDetails: '100% DG Backup',
        verificationStatus: 'Developer Verified',
      },
      safeDeveloperName: overrides.developerName || 'Gera',
      safeReraNumber: overrides.reraNumber || 'P52100012345',
      telemetry: {
        totalUnits,
        verifiedCount: totalUnits,
        leaseCount: totalUnits,
        saleCount: 0,
        preLeasedCount: 0,
        carpetRangeText: '1,200 - 5,000 sq.ft.',
        displayAreaRangeText: '1,200 - 5,000 sq.ft.',
        leaseCarpetRateRangeText: leaseText,
        salePriceRangeText: null,
        commercialSubtypes: ['Office'],
      },
    }) as any;

  const rows = buildProjectComparisonRows([
    makeEntry({ id: 'p1', officialName: 'Gera Imperium', locality: 'Kharadi', zone: 'East Pune', buildingGrade: 'A+' }, 4, '₹90 - ₹110 / sq.ft.'),
    makeEntry({ id: 'p2', officialName: 'Amar Business Park', locality: 'Baner', zone: 'West Pune', buildingGrade: 'A' }, 2, '₹80 - ₹95 / sq.ft.'),
  ]);
  assert.equal(rows.length, 10);
  const byKey = new Map(rows.map((r) => [r.key, r.values]));
  assert.deepEqual(byKey.get('location'), ['Kharadi · East Pune', 'Baner · West Pune']);
  assert.deepEqual(byKey.get('grade'), ['A+', 'A']);
  assert.deepEqual(byKey.get('loading'), ['40%', '40%']);
  assert.match(byKey.get('compliance')![0], /OC: Received.*Fire: Yes.*DG: 100% DG Backup/);
  assert.deepEqual(byKey.get('activeUnits'), ['4 (4 verified)', '2 (2 verified)']);
});

test('TLC Connect CP Directory classifies and filters verified Channel Partners by segment and Pune Zone', () => {
  assert.deepEqual(classifyBrokerConnectSegments(['Showroom Leasing', 'High Street Retail']), ['Retail & Showroom']);
  assert.deepEqual(classifyBrokerConnectSegments(['Logistics Parks']), ['Warehousing / Industrial']);
  assert.deepEqual(classifyBrokerConnectSegments(['Pre-Leased Assets']), ['Pre-Leased / Investment']);

  const brokers = [
    {
      id: 'b1',
      name: 'Rohan Patil',
      company: 'East Office Advisors',
      locality: 'Kharadi',
      specializations: ['IT Park Offices'],
      verified: true,
    },
    {
      id: 'b2',
      name: 'Sneha Joshi',
      company: 'West Retail Hub',
      locality: 'Baner',
      specializations: ['Showroom', 'Retail'],
      verified: true,
    },
    {
      id: 'b3',
      name: 'Amit Kulkarni',
      company: 'PCMC Industrial Desk',
      locality: 'Chakan',
      specializations: ['Warehouse & Logistics'],
      verified: true,
    },
  ];

  const retailWest = filterConnectBrokersBySegmentAndZone(brokers, {
    segment: 'Retail & Showroom',
    zone: 'West Pune',
  });
  assert.equal(retailWest.length, 1);
  assert.equal(retailWest[0].name, 'Sneha Joshi');

  const pcmcOnly = filterConnectBrokersBySegmentAndZone(brokers, {
    zone: 'PCMC',
  });
  assert.equal(pcmcOnly.length, 1);
  assert.equal(pcmcOnly[0].name, 'Amit Kulkarni');

  const allSorted = filterConnectBrokersBySegmentAndZone(brokers, {});
  assert.equal(allSorted.length, 3);
  assert.equal(allSorted[0].name, 'Rohan Patil');
});


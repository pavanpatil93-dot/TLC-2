import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
  type PropertyMediaItem,
} from '../src/types/tlc.js';
import {
  buildPublicDirectoryEntries,
  classifyDirectoryProjects,
  computeProjectPublicTelemetry,
  computeVerifiedDeveloperDirectorySummaries,
  hasInvalidDeveloperName,
  hasInvalidReraNumber,
  isInvalidOrMarketingProjectName,
  matchesLocalityFilter,
  matchesProjectDirectorySearch,
  QUICK_PUNE_LOCALITIES,
  resolvePublicProjectCardMedia,
  resolvePublicProjectRouting,
  sanitizePublicDeveloperName,
  sanitizePublicReraNumber,
  validateProjectAreaRange,
} from '../src/utils/projectDirectoryClassifier.js';
import { ProjectCard } from '../src/components/ProjectCard.js';
import { ProjectUnitMatrix } from '../src/components/ProjectUnitMatrix.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { projectAreaDisplay } from '../src/utils/projectRangeDisplay.js';

function makeUnit(overrides: Partial<PropertyItem>): PropertyItem {
  return {
    id: 'prop-1',
    propertyCode: 'CP-501',
    dateAdded: '2026-12-10',
    tab: InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectName: 'World Trade Center Pune',
    projectId: 'prj-wtc-kharadi',
    location: 'Kharadi',
    unitNumber: '',
    floor: '7th Floor',
    propertyType: 'IT Office',
    subType: 'Furnished',
    carpetAreaSqFt: 3200,
    builtUpAreaSqFt: 4200,
    priceMode: 'public',
    priceOrRent: 378000,
    priceSale: null,
    rent: 378000,
    deposit: 2268000,
    roiPercent: null,
    possession: 'Immediate',
    furnishing: FurnishingType.FURNISHED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    lastVerifiedDate: '2026-12-15',
    verifiedBy: 'TLC Staff',
    ownerName: 'TLC Protected Owner',
    ownerPhone: '',
    source: 'TLC Verified Inventory',
    remarks: '',
    images: [],
    lastUpdated: '2026-12-18',
    ...overrides,
  };
}

function makeProject(overrides: Partial<DirectoryProject>): DirectoryProject {
  return {
    id: 'prj-wtc-kharadi',
    canonicalSlug: 'world-trade-center-pune-kharadi',
    officialName: 'World Trade Center Pune',
    developerId: 'dev-panchshil',
    developerName: 'Panchshil Realty',
    division: 'Commercial',
    category: 'Commercial',
    subcategory: 'IT Park',
    zone: 'East Pune',
    locality: 'Kharadi',
    reraNumber: 'P52100012345',
    verificationStatus: 'Developer Verified',
    constructionStatus: 'Ready to Move',
    expectedPossession: 'Immediate',
    areaRange: '2,500 – 45,000 sq.ft.',
    priceRange: '₹80 – ₹95 / sq.ft.',
    configurationsSummary: 'Grade A SEZ Offices',
    publicationState: 'Published',
    ...overrides,
  };
}

test('Cycle 3 invalid-data suppression removes placeholders and marketing copy without mutating source objects', () => {
  const dirtyProject = makeProject({
    id: 'prj-dirty-1',
    officialName: 'A Grade Building with good ROI! Best investment for rent near Kharadi!!',
    developerName: 'Pune Real Estate Developer',
    reraNumber: 'VERIFICATION_PENDING',
    areaRange: '17',
  });
  const snapshot = structuredClone(dirtyProject);

  assert.equal(hasInvalidDeveloperName('Pune Real Estate Developer'), true);
  assert.equal(hasInvalidDeveloperName('Regional Commercial Developers'), true);
  assert.equal(sanitizePublicDeveloperName('Regional Commercial Developers'), null);
  assert.equal(sanitizePublicDeveloperName('Panchshil Realty'), 'Panchshil Realty');

  assert.equal(hasInvalidReraNumber('VERIFICATION_PENDING'), true);
  assert.equal(hasInvalidReraNumber('NOT_APPLICABLE_PRE_RERA'), true);
  assert.equal(sanitizePublicReraNumber('VERIFICATION_PENDING'), null);
  assert.equal(sanitizePublicReraNumber('NOT_APPLICABLE_PRE_RERA'), null);
  assert.equal(sanitizePublicReraNumber('P52100012345'), 'P52100012345');

  assert.equal(isInvalidOrMarketingProjectName(dirtyProject.officialName), true);
  assert.equal(validateProjectAreaRange('17'), null);
  assert.equal(validateProjectAreaRange('7'), null);
  assert.equal(projectAreaDisplay('17'), 'Area on Request');
  assert.equal(projectAreaDisplay('7'), 'Area on Request');

  assert.deepEqual(dirtyProject, snapshot);
});

test('Cycle 3 media fallback order strictly follows approved cover -> elevation -> common -> render -> map -> compact placeholder and rejects pending/unit photos', () => {
  const project = makeProject({});
  const unapprovedAndUnit: PropertyMediaItem[] = [
    {
      id: 'm-unit-approved',
      url: 'https://cdn.example.invalid/unit.jpg',
      category: 'Office Floor',
      scope: 'UNIT',
      projectId: project.id,
      propertyId: 'prop-1',
      propertyCode: 'CP-501',
      approvedForPublic: true,
      approvalStatus: 'Approved',
      watermarked: false,
      addedAt: '2026-12-10',
    },
    {
      id: 'm-pending',
      url: 'https://cdn.example.invalid/pending-cover.jpg',
      category: 'Building Elevation',
      scope: 'PROJECT',
      projectId: project.id,
      isProjectCover: true,
      approvedForPublic: false,
      approvalStatus: 'Pending Review',
      watermarked: false,
      addedAt: '2026-12-10',
    },
  ];

  // Should never leak UNIT or Pending photos -> falls back to verified map-preview
  const noApproved = resolvePublicProjectCardMedia(project, unapprovedAndUnit, false);
  assert.equal(noApproved.tier, 'map-preview');
  assert.equal(noApproved.media, null);

  // Without locality -> falls back to compact-placeholder
  const noLoc = resolvePublicProjectCardMedia(makeProject({ locality: '' }), unapprovedAndUnit, false);
  assert.equal(noLoc.tier, 'compact-placeholder');
  assert.equal(noLoc.media, null);

  // Render fallback (Tier 4)
  const renderPhoto: PropertyMediaItem = {
    id: 'm-render',
    url: 'https://cdn.example.invalid/render.jpg',
    category: 'Building Elevation',
    caption: "Artist's impression external view",
    scope: 'PROJECT',
    projectId: project.id,
    approvedForPublic: true,
    approvalStatus: 'Approved',
    watermarked: false,
    addedAt: '2026-12-10',
  };
  assert.equal(resolvePublicProjectCardMedia(project, [renderPhoto], false).tier, 'approved-render');

  // Common area (Tier 3 beats Tier 4 render)
  const commonPhoto: PropertyMediaItem = {
    ...renderPhoto,
    id: 'm-lobby',
    url: 'https://cdn.example.invalid/lobby.jpg',
    category: 'Entrance Lobby',
    caption: 'Main lobby',
  };
  assert.equal(
    resolvePublicProjectCardMedia(project, [renderPhoto, commonPhoto], false).tier,
    'approved-common'
  );

  // Elevation (Tier 2 beats Tier 3 common)
  const elevationPhoto: PropertyMediaItem = {
    ...renderPhoto,
    id: 'm-elev',
    url: 'https://cdn.example.invalid/elevation.jpg',
    category: 'Building Elevation',
    caption: 'South elevation',
  };
  assert.equal(
    resolvePublicProjectCardMedia(project, [renderPhoto, commonPhoto, elevationPhoto], false).tier,
    'approved-elevation'
  );

  // Cover (Tier 1 beats Tier 2)
  const coverPhoto: PropertyMediaItem = {
    ...commonPhoto,
    id: 'm-cover',
    url: 'https://cdn.example.invalid/cover.jpg',
    isProjectCover: true,
  };
  const resolvedCover = resolvePublicProjectCardMedia(
    project,
    [renderPhoto, commonPhoto, elevationPhoto, coverPhoto],
    false
  );
  assert.equal(resolvedCover.tier, 'approved-cover');
  assert.equal(resolvedCover.media?.id, 'm-cover');
});

test('Cycle 3 public directory eligibility separates Available Projects vs All Commercial Buildings, allows zero-inventory verified buildings, retains Sold Out, and suppresses invalid/archived/review/duplicate entries', () => {
  const verifiedWithUnits = makeProject({
    id: 'prj-live',
    officialName: 'EON Free Zone Phase 1',
    locality: 'Kharadi',
    reraNumber: 'P52100020101',
  });
  const verifiedZeroInventory = makeProject({
    id: 'prj-zero',
    officialName: 'Solitaire Business Hub',
    developerName: 'Solitaire Group',
    locality: 'Baner',
    reraNumber: 'P52100030202',
    verificationStatus: 'Developer Verified',
  });
  const soldOutProject = makeProject({
    id: 'prj-soldout',
    officialName: 'Amar Business Zone',
    developerName: 'Amar Builders',
    locality: 'Baner',
    reraNumber: 'P52100040303',
    developerStockStatus: 'Sold Out',
  });
  const duplicateLowerScore = makeProject({
    id: 'prj-live-dup',
    officialName: 'EON Free Zone Phase 1',
    developerName: 'Regional Commercial Developers',
    locality: 'Kharadi',
    reraNumber: 'P52100020101',
    verificationStatus: 'Portal Listed',
  });
  const archivedProject = makeProject({
    id: 'prj-archived',
    officialName: 'Old Archived Tower',
    publicationState: 'Archived',
  });
  const returnedProject = makeProject({
    id: 'prj-returned',
    officialName: 'Needs Correction Plaza',
    publicationState: 'Returned for Correction',
  });
  const needsReviewProject = makeProject({
    id: 'prj-review',
    officialName: 'Unverified Review Hub',
    verificationStatus: 'Needs Review',
  });
  const marketingJunkProject = makeProject({
    id: 'prj-junk',
    officialName: 'Prime office space for rent in Kharadi call now!!',
    developerName: 'Pune Real Estate Developer',
    verificationStatus: 'Portal Listed',
  });

  const leaseUnit = makeUnit({ id: 'u1', projectId: 'prj-live', projectName: 'EON Free Zone Phase 1', tab: InventoryTab.OFFICE_LEASE });
  const saleUnit = makeUnit({ id: 'u2', projectId: 'prj-live', projectName: 'EON Free Zone Phase 1', tab: InventoryTab.OFFICE_OUTRIGHT, priceOrRent: 45000000, rent: null, priceSale: 45000000 });
  const preLeasedUnit = makeUnit({ id: 'u3', projectId: 'prj-live', projectName: 'EON Free Zone Phase 1', tab: InventoryTab.PRE_LEASED, priceOrRent: 62000000, rent: null, priceSale: 62000000 });

  const { availableProjects, allCommercialBuildings, classificationSummary } = buildPublicDirectoryEntries(
    [
      verifiedWithUnits,
      verifiedZeroInventory,
      soldOutProject,
      duplicateLowerScore,
      archivedProject,
      returnedProject,
      needsReviewProject,
      marketingJunkProject,
    ],
    [leaseUnit, saleUnit, preLeasedUnit],
    []
  );

  // Available Projects contains ONLY eligible projects with > 0 linked units
  assert.deepEqual(availableProjects.map((e) => e.project.id), ['prj-live']);
  assert.equal(availableProjects[0].telemetry.leaseCount, 1);
  assert.equal(availableProjects[0].telemetry.saleCount, 1);
  assert.equal(availableProjects[0].telemetry.preLeasedCount, 1);

  // All Commercial Buildings includes verified zero-inventory & Sold Out buildings, excludes suppressed items
  const allIds = allCommercialBuildings.map((e) => e.project.id).sort();
  assert.deepEqual(allIds, ['prj-live', 'prj-soldout', 'prj-zero']);

  // Classification counts verify all 8 non-destructive labels without mutating inputs
  assert.equal(classificationSummary.counts.verified_with_inventory, 1);
  assert.equal(classificationSummary.counts.verified_without_inventory, 2);
  assert.ok(classificationSummary.counts.duplicate_candidate >= 2);
  assert.ok(classificationSummary.counts.incorrect_generic_name >= 2);
  assert.ok(classificationSummary.counts.archive_candidate >= 3);
  assert.equal(classificationSummary.suppressedCount, 5);
});

test('Cycle 3 ProjectCard removes Quick View, green WhatsApp square, No linked listings, and invalid generic developer text while switching primary CTA contextually', () => {
  const projectWithUnits = makeProject({
    developerName: 'Pune Real Estate Developer',
    reraNumber: 'VERIFICATION_PENDING',
    areaRange: '17',
  });
  const units = [makeUnit({})];
  const cardMedia = resolvePublicProjectCardMedia(projectWithUnits, [], false);
  const telemetry = computeProjectPublicTelemetry(projectWithUnits, units);

  const htmlWithUnits = renderToStaticMarkup(
    React.createElement(ProjectCard, {
      project: projectWithUnits,
      cardMedia,
      telemetry,
      safeDeveloperName: sanitizePublicDeveloperName(projectWithUnits.developerName),
      safeReraNumber: sanitizePublicReraNumber(projectWithUnits.reraNumber),
      isVerified: true,
      layout: 'grid',
      onViewProperties: () => {},
      onRequestInventory: () => {},
      onOpenFullPage: () => {},
    })
  );

  assert.match(htmlWithUnits, /View 1 Property/);
  assert.match(htmlWithUnits, /Offices for lease/);
  assert.doesNotMatch(htmlWithUnits, /Properties for sale/);
  assert.doesNotMatch(htmlWithUnits, /Pre-leased properties/);
  assert.match(htmlWithUnits, /Project Details/);
  assert.doesNotMatch(htmlWithUnits, /Quick View/i);
  assert.doesNotMatch(htmlWithUnits, /No linked listings/i);
  assert.doesNotMatch(htmlWithUnits, /Pune Real Estate Developer/i);
  assert.doesNotMatch(htmlWithUnits, /VERIFICATION_PENDING/i);

  const zeroUnitProject = makeProject({ id: 'prj-zero-card', areaRange: '7' });
  const zeroHtml = renderToStaticMarkup(
    React.createElement(ProjectCard, {
      project: zeroUnitProject,
      cardMedia: resolvePublicProjectCardMedia(zeroUnitProject, [], false),
      telemetry: computeProjectPublicTelemetry(zeroUnitProject, []),
      safeDeveloperName: 'Kasturi Housing',
      safeReraNumber: 'P52100088999',
      isVerified: true,
      layout: 'list',
      onViewProperties: () => {},
      onRequestInventory: () => {},
      onOpenFullPage: () => {},
    })
  );
  assert.match(zeroHtml, /Request Inventory/);
  assert.match(zeroHtml, /Project Details/);
  assert.doesNotMatch(zeroHtml, /\b7 sq\.ft\b/);
  assert.doesNotMatch(zeroHtml, /No linked listings/i);
});

test('Cycle 3 GET /api/admin/projects/classification is auth-protected and classifies non-destructively without leaking confidential POCs', async () => {
  const sampleProj = makeProject({
    id: 'prj-classified-1',
    officialName: 'Gera Imperium Alpha',
    builderPocName: 'SECRET_BUILDER_NAME',
    builderPocPhone: '9898989898',
  });
  const app = createTlcApiApp({
    config: { isProduction: true, isVercel: false, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) =>
        token === 'staff-tok'
          ? {
              id: 'staff-1',
              name: 'Admin User',
              email: 'admin@example.invalid',
              role: UserRole.ADMIN,
              status: 'Active',
              tokenVerified: true,
            }
          : null,
    },
    db: {
      isConfigured: () => true,
      listProjects: async () => [sampleProj],
      listProperties: async () => [],
      listCentralMedia: async () => [],
      applyProjectEdits: async (rows: DirectoryProject[]) => rows,
    },
    masterSheet: { isConfigured: () => false, isAuthorizedSheet: () => false },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('No address');
    const base = `http://127.0.0.1:${addr.port}`;

    const unauth = await fetch(`${base}/api/admin/projects/classification`);
    assert.equal(unauth.status, 401);

    const authRes = await fetch(`${base}/api/admin/projects/classification?label=verified_without_inventory`, {
      headers: { Authorization: 'Bearer staff-tok' },
    });
    assert.equal(authRes.status, 200);
    const data = await authRes.json();
    assert.equal(data.ok, true);
    assert.equal(data.nonDestructive, true);
    assert.equal(data.count, 1);
    assert.equal(data.records[0].projectId, 'prj-classified-1');
    assert.doesNotMatch(JSON.stringify(data), /SECRET_BUILDER_NAME|9898989898/);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Prompt B telemetry & ProjectCard render exact non-zero Lease/Sale/Pre-Leased counts, yield range, and View X Properties CTA', () => {
  const proj = makeProject({
    id: 'prj-multi-1',
    officialName: 'Panchshil Tech Park One',
    developerName: 'Panchshil Realty',
    locality: 'Kalyani Nagar',
  });
  const units: PropertyItem[] = [
    makeUnit({ id: 'u1', projectId: proj.id, tab: InventoryTab.OFFICE_LEASE }),
    makeUnit({ id: 'u2', projectId: proj.id, propertyCode: 'CP-502', tab: InventoryTab.OFFICE_LEASE }),
    makeUnit({
      id: 'u3',
      projectId: proj.id,
      propertyCode: 'CP-503',
      tab: InventoryTab.PRE_LEASED,
      priceOrRent: 80000000,
      rent: null,
      priceSale: 80000000,
      roiPercent: 8.2,
    }),
  ];
  const telemetry = computeProjectPublicTelemetry(proj, units);
  assert.equal(telemetry.totalUnits, 3);
  assert.equal(telemetry.leaseCount, 2);
  assert.equal(telemetry.saleCount, 0);
  assert.equal(telemetry.preLeasedCount, 1);
  assert.equal(telemetry.yieldRangeText, '8.2% p.a.');

  const html = renderToStaticMarkup(
    React.createElement(ProjectCard, {
      project: proj,
      cardMedia: resolvePublicProjectCardMedia(proj, [], false),
      telemetry,
      safeDeveloperName: 'Panchshil Realty',
      safeReraNumber: proj.reraNumber,
      isVerified: true,
      layout: 'grid',
      onViewProperties: () => {},
      onRequestInventory: () => {},
      onOpenFullPage: () => {},
    })
  );

  assert.match(html, /View 3 Properties/);
  assert.match(html, /Offices for lease/);
  assert.match(html, /Pre-leased properties/);
  assert.match(html, /8\.2% p\.a\./);
  assert.doesNotMatch(html, /Properties for sale/);
});

test('Prompt B RERA search, 5 quick Pune localities (including Hinjewadi/Hinjawadi normalization), and developer unit counts work cleanly', () => {
  assert.deepEqual([...QUICK_PUNE_LOCALITIES], [
    'Kharadi',
    'Viman Nagar',
    'Baner',
    'Hinjawadi',
    'Kalyani Nagar',
  ]);
  assert.equal(matchesLocalityFilter('Hinjewadi Phase 1', 'Hinjawadi'), true);
  assert.equal(matchesLocalityFilter('Baner', 'Kharadi'), false);

  const p1 = makeProject({
    id: 'prj-dev-1',
    officialName: 'Gera Commerzone',
    developerId: 'dev-gera',
    developerName: 'Gera Developments',
    locality: 'Kharadi',
    reraNumber: 'P52100099112',
  });
  const p2 = makeProject({
    id: 'prj-dev-2',
    officialName: 'Gera Imperium Oasis',
    developerId: 'dev-gera',
    developerName: 'Gera Developments',
    locality: 'Hinjewadi',
    reraNumber: 'P52100055443',
  });
  const u1 = makeUnit({ id: 'du-1', projectId: p1.id, projectName: p1.officialName, location: 'Kharadi' });
  const u2 = makeUnit({ id: 'du-2', projectId: p1.id, propertyCode: 'CP-802', projectName: p1.officialName, location: 'Kharadi' });

  const { entries } = buildPublicDirectoryEntries([p1, p2], [u1, u2], []);
  assert.equal(entries.length, 2);

  // RERA search
  assert.equal(matchesProjectDirectorySearch(entries[0], 'P52100099112'), true);
  assert.equal(matchesProjectDirectorySearch(entries[0], 'p52100099112'), true);
  assert.equal(matchesProjectDirectorySearch(entries[0], 'P52100055443'), false);

  const devSummaries = computeVerifiedDeveloperDirectorySummaries(
    [
      {
        id: 'dev-gera',
        name: 'Gera Developments',
        group: 'Gera',
        specialization: 'Commercial & IT Parks',
        hqCity: 'Pune',
        address: 'Pune',
        websiteUrl: 'https://gera.in',
        verificationStatus: 'Verified',
      },
    ],
    entries
  );
  assert.equal(devSummaries.length, 1);
  assert.equal(devSummaries[0].projectCount, 2);
  assert.equal(devSummaries[0].availableCount, 1);
  assert.equal(devSummaries[0].unitCount, 2);
});

test('Prompt B ProjectUnitMatrix renders dedicated Lease/Sale/Pre-Leased tabs and redacts unitNumber & tenantName in public mode', () => {
  const proj = makeProject({ id: 'prj-matrix-1' });
  const units: PropertyItem[] = [
    makeUnit({
      id: 'm1',
      projectId: proj.id,
      propertyCode: 'CP-901',
      tab: InventoryTab.OFFICE_LEASE,
      unitNumber: 'SECRET-DOOR-901',
      tenantName: 'CONFIDENTIAL_CORP',
    }),
    makeUnit({
      id: 'm2',
      projectId: proj.id,
      propertyCode: 'CP-902',
      tab: InventoryTab.PRE_LEASED,
      priceOrRent: 72000000,
      rent: null,
      priceSale: 72000000,
      roiPercent: 8.5,
      tenantName: 'SECRET_TENANT_NAME',
    }),
  ];

  const html = renderToStaticMarkup(
    React.createElement(ProjectUnitMatrix, {
      project: proj,
      units,
      isStaff: false,
      onOpenUnitPage: () => {},
    })
  );

  assert.match(html, /Lease <span[^>]*>\(1\)<\/span>/);
  assert.match(html, /Sale <span[^>]*>\(0\)<\/span>/);
  assert.match(html, /Pre-Leased <span[^>]*>\(1\)<\/span>/);
  assert.doesNotMatch(html, /SECRET-DOOR-901|CONFIDENTIAL_CORP|SECRET_TENANT_NAME|Quick View/);
});

test('Prompt B public project endpoint computes publicRouting fallback safely and never leaks builder POC phone/name', async () => {
  const soldOutProj = makeProject({
    id: 'prj-soldout-api',
    officialName: 'Amar Madhuban',
    locality: 'Baner',
    developerStockStatus: 'Sold Out',
    builderPocName: 'HIDDEN_POC_PERSON',
    builderPocPhone: '9876500001',
  });
  const activeWithSourcingProj = makeProject({
    id: 'prj-sourcing-api',
    officialName: 'EON IT Park',
    locality: 'Kharadi',
    developerStockStatus: 'Available',
    builderPocName: 'HIDDEN_POC_TWO',
    builderPocPhone: '9876500002',
  });

  const soldOutRouting = resolvePublicProjectRouting({
    officialName: soldOutProj.officialName,
    developerStockStatus: 'Sold Out',
  });
  assert.equal(soldOutRouting.isSoldOut, true);
  assert.equal(soldOutRouting.isTlcFallback, true);

  const app = createTlcApiApp({
    config: { isProduction: true, isVercel: false, resolvedAllowedOrigins: [] },
    db: {
      isConfigured: () => true,
      listProjects: async () => [soldOutProj, activeWithSourcingProj],
      listProperties: async () => [],
      listCentralMedia: async () => [],
      applyProjectEdits: async (rows: DirectoryProject[]) => rows,
      listPrivateProjectContactRows: async (ids: string[]) =>
        ids.includes('prj-sourcing-api')
          ? [
              {
                project_id: 'prj-sourcing-api',
                source_name: 'EON IT Park',
                source_locality: 'Kharadi',
                contacts: [{ name: 'HIDDEN_SOURCING_NAME', phone: '9876543210', role: 'Sourcing manager' }],
                revision: 1,
              },
            ]
          : [],
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
      confirmedInventoryCodes: async () => new Set<string>(),
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('No address');
    const base = `http://127.0.0.1:${addr.port}`;

    const soldRes = await fetch(`${base}/api/public/projects/prj-soldout-api`);
    assert.equal(soldRes.status, 200);
    const soldData = await soldRes.json();
    assert.equal(soldData.project.publicRouting.mode, 'tlc-sold-out');
    assert.doesNotMatch(JSON.stringify(soldData), /HIDDEN_POC_PERSON|9876500001/);

    const srcRes = await fetch(`${base}/api/public/projects/prj-sourcing-api`);
    assert.equal(srcRes.status, 200);
    const srcData = await srcRes.json();
    assert.equal(srcData.project.publicRouting.mode, 'tlc-sourcing-assigned');
    assert.doesNotMatch(JSON.stringify(srcData), /HIDDEN_POC_TWO|9876500002|HIDDEN_SOURCING_NAME|9876543210/);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});


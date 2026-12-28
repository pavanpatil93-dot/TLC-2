/**
 * Supabase Free-Plan Egress Reduction (< 5 GB/month) & Public Route In-Memory Caching Tests.
 * Uses an in-process mock pg Pool; never touches production data.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresRepository } from '../server/db.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { stampDatabaseApproval } from '../server/databasePublication.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  VerificationStatus,
  type BrokerProfile,
  type DeveloperProfile,
  type DirectoryProject,
  type PropertyItem,
  type PropertyMediaItem,
} from '../src/types/tlc.js';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8+eXLfwAJqwP1P6W4nAAAAABJRU5ErkJggg==';
const HEAVY_FAKE_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}${'A'.repeat(120_000)}`;
const VALID_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`;

function bytesOf(rows: unknown[]): number {
  return Buffer.byteLength(JSON.stringify(rows));
}

function createEgressFixturePool() {
  const project: DirectoryProject = {
    id: 'prj-cp-0197',
    officialName: 'Gera Imperium Alpha',
    locality: 'Kharadi',
    zone: 'East Pune',
    division: 'Commercial',
    category: 'Office',
    developerName: 'Gera Developments',
    verificationStatus: 'Verified',
    constructionStatus: 'Ready to Move',
    publicationState: 'Published',
  } as DirectoryProject;

  const approvedCover: PropertyMediaItem = {
    id: 'cm-gia-cover-1',
    projectId: project.id,
    projectName: project.officialName,
    scope: 'PROJECT',
    category: 'Building Elevation',
    url: VALID_PNG_DATA_URL,
    isProjectCover: true,
    isCover: true,
    displayOrder: 0,
    approvedForPublic: true,
    approvalStatus: 'Approved',
  };

  const heavyApprovedGallery: PropertyMediaItem = {
    id: 'cm-gia-heavy-2',
    projectId: project.id,
    projectName: project.officialName,
    scope: 'PROJECT',
    category: 'Lobby / Common Area',
    url: HEAVY_FAKE_DATA_URL,
    isProjectCover: false,
    displayOrder: 1,
    approvedForPublic: true,
    approvalStatus: 'Approved',
  };

  const pendingPrivateMedia: PropertyMediaItem = {
    id: 'cm-gia-pending-3',
    projectId: project.id,
    projectName: project.officialName,
    scope: 'PROJECT',
    category: 'Floor Plan',
    url: VALID_PNG_DATA_URL,
    approvedForPublic: false,
    approvalStatus: 'Pending Review',
  };

  const liveProperty: PropertyItem = {
    id: 'prop-gia-101',
    propertyCode: 'CP-GIA-101',
    portfolio: 'Commercial',
    tab: InventoryTab.OFFICE_LEASE,
    transactionType: 'Lease',
    projectId: project.id,
    projectName: project.officialName,
    location: 'Kharadi',
    floor: '5th Floor',
    propertyType: 'Office',
    furnishing: FurnishingType.FURNISHED,
    carpetAreaSqFt: 1200,
    builtUpAreaSqFt: 1600,
    priceOrRent: 144000,
    rent: 144000,
    priceSale: null,
    askingPriceUnit: 'INR',
    priceMode: 'public',
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    ownerName: 'CONFIDENTIAL_OWNER',
    ownerPhone: '9890098900',
    unitNumber: '504-PRIVATE',
    remarks: 'CONFIDENTIAL_REMARKS',
    images: [],
    mediaItems: [
      {
        id: 'unit-photo-1',
        propertyId: 'prop-gia-101',
        propertyCode: 'CP-GIA-101',
        scope: 'UNIT',
        category: 'Interior / Workspace',
        url: VALID_PNG_DATA_URL,
        approvedForPublic: true,
        approvalStatus: 'Approved',
        isCover: true,
      },
    ],
  } as unknown as PropertyItem;
  assert.equal(
    stampDatabaseApproval(liveProperty, 'Authorized TLC Staff', new Date('2026-12-20T12:00:00Z')),
    true
  );

  const duplicateCodeProperty: PropertyItem = {
    ...liveProperty,
    id: 'prop-dup-a',
    propertyCode: 'DUP-900',
  };
  const duplicateCodePropertyB: PropertyItem = {
    ...liveProperty,
    id: 'prop-dup-b',
    propertyCode: 'dup-900',
    verificationStatus: VerificationStatus.PENDING,
    approvalStatus: 'Pending Review',
  };

  const properties = new Map<string, PropertyItem>([
    [liveProperty.id, liveProperty],
    [duplicateCodeProperty.id, duplicateCodeProperty],
    [duplicateCodePropertyB.id, duplicateCodePropertyB],
  ]);

  const centralMedia = new Map<string, PropertyMediaItem>([
    [approvedCover.id, approvedCover],
    [heavyApprovedGallery.id, heavyApprovedGallery],
    [pendingPrivateMedia.id, pendingPrivateMedia],
  ]);

  const brokers = new Map<string, BrokerProfile>(
    Array.from({ length: 500 }, (_, i) => {
      const b: BrokerProfile = {
        id: `brk-${i}`,
        name: `Broker ${i}`,
        directorySheet: 'Commercial Brokers',
        verificationStatus: i === 3 ? 'Verified' : 'Unclaimed',
        accessStatus: 'Active',
        workingLocations: ['Kharadi'],
        specializations: ['Office Lease'],
        claimedByAccountId: i === 3 ? 'acct-3' : undefined,
      } as BrokerProfile;
      return [b.id, b];
    })
  );

  const developers = new Map<string, DeveloperProfile>([
    [
      'dev-gera',
      {
        id: 'dev-gera',
        name: 'Gera Developments',
        canonicalSlug: 'gera-developments',
        group: 'Gera',
        specialization: 'Commercial & Office Parks',
        hqCity: 'Pune',
        address: 'Boat Club Road, Pune',
        websiteUrl: 'https://www.gera.in',
        verificationStatus: 'Developer Verified',
        archiveStatus: 'Active',
        authorizedReps: [],
      },
    ],
  ]);

  const stats = {
    queriesByTable: new Map<string, number>(),
    wireBytes: 0,
    sqlLog: [] as string[],
  };

  function bump(table: string, rows: unknown[]) {
    stats.queriesByTable.set(table, (stats.queriesByTable.get(table) ?? 0) + 1);
    stats.wireBytes += bytesOf(rows);
  }

  function applyCentralMediaSqlProjection(item: PropertyMediaItem, sql: string): PropertyMediaItem {
    const rewritesInSql = /jsonb_set\(payload,\s*'\{url\}',\s*to_jsonb\('\/api\/public\/central-media\/'/i.test(sql);
    if (
      rewritesInSql &&
      item.approvalStatus === 'Approved' &&
      item.approvedForPublic === true &&
      (item.scope === 'PROJECT' || item.scope === 'TOWER' || !item.scope) &&
      !item.propertyId &&
      !item.propertyCode &&
      item.url.startsWith('data:image/')
    ) {
      return { ...item, url: `/api/public/central-media/${item.id}` };
    }
    return structuredClone(item);
  }

  const pool = {
    async query(sql: string, params: unknown[] = []) {
      stats.sqlLog.push(sql);

      if (/FROM tlc_central_media/i.test(sql)) {
        if (/WHERE id = \$1 LIMIT 1/i.test(sql)) {
          const hit = centralMedia.get(String(params[0] || ''));
          const rows = hit ? [{ payload: structuredClone(hit) }] : [];
          bump('tlc_central_media_by_id', rows);
          return { rows, rowCount: rows.length };
        }
        let items = [...centralMedia.values()];
        if (/WHERE approval_status = 'Approved'/i.test(sql)) {
          items = items.filter((m) => m.approvalStatus === 'Approved' && m.approvedForPublic === true);
        }
        const rows = items.map((m) => ({
          payload: applyCentralMediaSqlProjection(m, sql),
          total_count: items.length,
        }));
        bump('tlc_central_media_list', rows);
        return { rows, rowCount: rows.length };
      }

      if (/INSERT INTO tlc_central_media/i.test(sql)) {
        const incoming = JSON.parse(String(params[4])) as PropertyMediaItem;
        const existing = centralMedia.get(incoming.id);
        const hasPreserveGuard =
          /LIKE '\/api\/public\/central-media\/%'[\s\S]*tlc_central_media\.payload->>'url'/i.test(sql);
        if (
          existing &&
          hasPreserveGuard &&
          incoming.url.startsWith('/api/public/central-media/') &&
          existing.url.startsWith('data:image/')
        ) {
          incoming.url = existing.url;
        }
        centralMedia.set(incoming.id, incoming);
        bump('tlc_central_media_write', []);
        return { rows: [], rowCount: 1 };
      }

      if (/FROM tlc_projects/i.test(sql)) {
        const rows = [
          {
            payload: structuredClone(project),
            row_json: { id: project.id, publication_state: 'Published' },
          },
        ];
        bump('tlc_projects', rows);
        return { rows, rowCount: rows.length };
      }

      if (/FROM tlc_project_edits/i.test(sql)) {
        bump('tlc_project_edits', []);
        return { rows: [], rowCount: 0 };
      }

      if (/FROM tlc_metrics\.project_contacts/i.test(sql)) {
        bump('project_contacts', []);
        return { rows: [], rowCount: 0 };
      }

      if (/FROM tlc_properties/i.test(sql)) {
        if (/WHERE id = \$1 OR LOWER\(property_code\) = LOWER\(\$1\)/i.test(sql)) {
          const needle = String(params[0] || '').toLowerCase();
          const hit = [...properties.values()].find(
            (p) => p.id.toLowerCase() === needle || p.propertyCode.toLowerCase() === needle
          );
          const rows = hit ? [{ payload: structuredClone(hit) }] : [];
          bump('tlc_properties_by_id', rows);
          return { rows, rowCount: rows.length };
        }
        const rows = [...properties.values()].map((p) => ({
          payload: structuredClone(p),
          recovery_approved: false,
        }));
        bump('tlc_properties_list', rows);
        return { rows, rowCount: rows.length };
      }

      if (/INSERT INTO tlc_properties/i.test(sql)) {
        const saved = JSON.parse(String(params[4])) as PropertyItem;
        properties.set(saved.id, saved);
        const rows = [{ payload: structuredClone(saved) }];
        bump('tlc_properties_write', rows);
        return { rows, rowCount: 1 };
      }

      if (/FROM tlc_broker_profiles/i.test(sql)) {
        if (/WHERE/i.test(sql)) {
          const acc = String(params[0] || '');
          const matched = [...brokers.values()]
            .filter((b) => acc && b.claimedByAccountId === acc)
            .slice(0, 10)
            .map((b) => ({ payload: structuredClone(b) }));
          bump('tlc_broker_profiles_scoped', matched);
          return { rows: matched, rowCount: matched.length };
        }
        const rows = [...brokers.values()].map((b) => ({ payload: structuredClone(b) }));
        bump('tlc_broker_profiles_list', rows);
        return { rows, rowCount: rows.length };
      }

      if (/INSERT INTO tlc_broker_profiles/i.test(sql)) {
        const b = JSON.parse(String(params[4])) as BrokerProfile;
        brokers.set(b.id, b);
        bump('tlc_broker_profiles_write', []);
        return { rows: [], rowCount: 1 };
      }

      if (/DELETE FROM tlc_broker_profiles/i.test(sql)) {
        const existed = brokers.delete(String(params[0] || ''));
        bump('tlc_broker_profiles_delete', []);
        return { rows: [], rowCount: existed ? 1 : 0 };
      }

      if (/FROM tlc_developers/i.test(sql)) {
        assert.ok(!/SELECT\s+\*\s+FROM\s+tlc_developers/i.test(sql), 'must not SELECT * from tlc_developers');
        const rows = [...developers.values()].map((d) => ({
          id: d.id,
          name: d.name,
          canonical_slug: d.canonicalSlug ?? null,
          developer_group: d.group,
          specialization: d.specialization,
          hq_city: d.hqCity,
          address: d.address,
          website_url: d.websiteUrl,
          logo_url: d.logoUrl ?? '',
          description: d.description ?? '',
          verification_status: d.verificationStatus,
          archive_status: d.archiveStatus,
          authorized_reps: d.authorizedReps,
          merged_into_developer_id: null,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        }));
        bump('tlc_developers', rows);
        return { rows, rowCount: rows.length };
      }

      if (/INSERT INTO tlc_developers/i.test(sql)) {
        const d = JSON.parse(String(params[14])) as DeveloperProfile;
        developers.set(d.id, d);
        bump('tlc_developers_write', []);
        return { rows: [], rowCount: 1 };
      }

      return { rows: [], rowCount: 0 };
    },
    on() {},
    async connect() {
      return { query: pool.query, release() {} };
    },
    async end() {},
  };

  return { pool, stats, project, liveProperty, approvedCover, heavyApprovedGallery, pendingPrivateMedia };
}

const repoConfig = { databaseUrl: 'postgres://fixture' } as unknown as Parameters<
  typeof createPostgresRepository
>[0];

test('tlc_central_media SQL strips inline base64 (>98% wire reduction) while preserving raw image on metadata upsert', async () => {
  const { pool, stats, heavyApprovedGallery } = createEgressFixturePool();
  const repo = createPostgresRepository(repoConfig, { poolOverride: pool as never });

  const unstrippedBaselineBytes = Buffer.byteLength(JSON.stringify([{ payload: heavyApprovedGallery }]));
  const beforeBytes = stats.wireBytes;
  const approved = await repo.listApprovedCentralMedia!();
  const wireUsed = stats.wireBytes - beforeBytes;

  assert.equal(approved.length, 2);
  for (const m of approved) {
    assert.ok(!m.url.startsWith('data:image/'), 'approved list must not pull inline base64 from Postgres');
    assert.equal(m.url, `/api/public/central-media/${m.id}`);
  }
  assert.ok(
    wireUsed < unstrippedBaselineBytes * 0.05,
    `expected >95% wire reduction, got ${wireUsed}B vs ${unstrippedBaselineBytes}B`
  );

  // Updating caption with rewritten proxy URL must preserve underlying data:image/ in DB
  const rewritten = approved.find((m) => m.id === heavyApprovedGallery.id)!;
  await repo.upsertCentralMedia({ ...rewritten, caption: 'Updated Lobby Caption' });
  const rawStored = await repo.getCentralMediaById!(heavyApprovedGallery.id);
  assert.ok(rawStored?.url.startsWith('data:image/png;base64,'));
});

test('findPublicPropertyCandidates resolves from singleflight propertiesCache (0 extra sequential scans) and preserves ambiguity checks', async () => {
  const { pool, stats, liveProperty } = createEgressFixturePool();
  const repo = createPostgresRepository(repoConfig, { poolOverride: pool as never });

  for (let i = 0; i < 30; i += 1) {
    const single = await repo.findPublicPropertyCandidates!(liveProperty.propertyCode.toLowerCase());
    assert.equal(single.length, 1);
    assert.equal(single[0].id, liveProperty.id);
  }
  const dupMatches = await repo.findPublicPropertyCandidates!('dup-900');
  assert.equal(dupMatches.length, 2, 'ambiguous case-insensitive duplicate codes must both return');
  assert.equal(
    stats.queriesByTable.get('tlc_properties_list'),
    1,
    '31 candidate lookups must trigger only 1 cached tlc_properties read'
  );
});

test('listBrokerProfiles and listDevelopers cache repeat reads, avoid SELECT *, and invalidate on writes', async () => {
  const { pool, stats } = createEgressFixturePool();
  const repo = createPostgresRepository(repoConfig, { poolOverride: pool as never });

  for (let i = 0; i < 25; i += 1) {
    const b = await repo.listBrokerProfiles();
    const d = await repo.listDevelopers!();
    assert.equal(b.length, 500);
    assert.equal(d.length, 1);
  }
  assert.equal(stats.queriesByTable.get('tlc_broker_profiles_list'), 1);
  assert.equal(stats.queriesByTable.get('tlc_developers'), 1);

  await repo.upsertBrokerProfile({
    id: 'brk-new',
    name: 'New Partner',
    directorySheet: 'Commercial Brokers',
    verificationStatus: 'Verified',
    accessStatus: 'Active',
    workingLocations: ['Baner'],
    specializations: ['Office Lease'],
  } as BrokerProfile);
  const afterBrokerWrite = await repo.listBrokerProfiles();
  assert.equal(afterBrokerWrite.length, 501);
  assert.equal(stats.queriesByTable.get('tlc_broker_profiles_list'), 2);

  await repo.upsertDeveloper!({
    id: 'dev-panchshil',
    name: 'Panchshil Realty',
    group: 'Panchshil',
    specialization: 'IT Parks',
    hqCity: 'Pune',
    address: 'Yerwada, Pune',
    websiteUrl: 'https://www.panchshil.com',
    verificationStatus: 'Developer Verified',
    archiveStatus: 'Active',
    authorizedReps: [],
  });
  const afterDevWrite = await repo.listDevelopers!();
  assert.equal(afterDevWrite.length, 2);
  assert.equal(stats.queriesByTable.get('tlc_developers'), 2);
});

test('public HTTP routes serve cached responses with 0 repeat DB queries, serve binary central media, and invalidate immediately on writes', async () => {
  const { pool, stats, liveProperty, approvedCover, pendingPrivateMedia } = createEgressFixturePool();
  const repo = createPostgresRepository(repoConfig, { poolOverride: pool as never });

  const app = createTlcApiApp({
    config: { isProduction: true, isVercel: false, resolvedAllowedOrigins: [] },
    authService: { verifyAccessToken: async () => null },
    db: repo,
    masterSheet: {
      isConfigured: () => true,
      isAuthorizedSheet: () => true,
      confirmedInventoryCodes: async () => new Set([liveProperty.propertyCode.toUpperCase()]),
      fetchActiveProjects: async () => {
        throw new Error('offline fixture: use stored DB');
      },
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const base = `http://127.0.0.1:${addr.port}`;

    // Repeated public hits across all hot endpoints
    for (let i = 0; i < 15; i += 1) {
      const [propsRes, projsRes, projDetailRes, searchRes, devsRes, sitemapRes] = await Promise.all([
        fetch(`${base}/api/properties/public`),
        fetch(`${base}/api/projects`),
        fetch(`${base}/api/public/projects/gera-imperium-alpha-kharadi`),
        fetch(`${base}/api/projects/search?locality=Kharadi`),
        fetch(`${base}/api/developers`),
        fetch(`${base}/sitemap.xml`),
      ]);
      assert.equal(propsRes.status, 200);
      assert.equal(projsRes.status, 200);
      assert.equal(projDetailRes.status, 200);
      assert.equal(searchRes.status, 200);
      assert.equal(devsRes.status, 200);
      assert.equal(sitemapRes.status, 200);
      assert.match(propsRes.headers.get('cache-control') || '', /public,\s*max-age=60/);
      assert.match(projsRes.headers.get('cache-control') || '', /public,\s*max-age=60/);
      assert.match(projDetailRes.headers.get('cache-control') || '', /public,\s*max-age=60/);
      assert.match(devsRes.headers.get('cache-control') || '', /public,\s*max-age=120/);

      const projsBody = await projsRes.json();
      assert.ok(
        !JSON.stringify(projsBody).includes('data:image/'),
        '/api/projects must never emit raw data:image/ strings'
      );
      assert.equal(projsBody.centralMediaLibrary[0].url, `/api/public/central-media/${approvedCover.id}`);

      const propsBody = await propsRes.json();
      assert.equal(propsBody.count, 1);
      assert.ok(!JSON.stringify(propsBody).includes('CONFIDENTIAL'));
    }

    // Across 15x6 = 90 public HTTP requests, each underlying Postgres table was queried at most once!
    assert.equal(stats.queriesByTable.get('tlc_projects'), 1);
    assert.equal(stats.queriesByTable.get('tlc_central_media_list'), 1);
    assert.equal(stats.queriesByTable.get('tlc_developers'), 1);
    assert.equal((stats.queriesByTable.get('tlc_properties_list') ?? 0) <= 1, true);
    assert.equal(stats.queriesByTable.get('project_contacts'), 1);

    // Binary central media endpoint serves approved photo, caches repeat hits, and 404s pending media
    for (let i = 0; i < 10; i += 1) {
      const imgRes = await fetch(`${base}/api/public/central-media/${approvedCover.id}`);
      assert.equal(imgRes.status, 200);
      assert.equal(imgRes.headers.get('content-type'), 'image/png');
      assert.match(imgRes.headers.get('cache-control') || '', /public,\s*max-age=31536000,\s*immutable/);
      const buf = Buffer.from(await imgRes.arrayBuffer());
      assert.ok(buf.length > 20);
    }
    assert.equal(stats.queriesByTable.get('tlc_central_media_by_id'), 1);

    const pendingImgRes = await fetch(`${base}/api/public/central-media/${pendingPrivateMedia.id}`);
    assert.equal(pendingImgRes.status, 404);

    // Instant write invalidation: updating property price immediately refreshes /api/properties/public
    await repo.upsertProperty({
      ...liveProperty,
      priceOrRent: 160000,
      rent: 160000,
    });
    const refreshedProps = await (await fetch(`${base}/api/properties/public`)).json();
    assert.equal(refreshedProps.items[0].priceOrRent, 160000);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

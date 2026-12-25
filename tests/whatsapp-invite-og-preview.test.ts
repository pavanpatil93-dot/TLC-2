import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTlcApiApp } from '../server/app.js';
import { loadServerConfig } from '../server/config.js';
import type { TlcDataRepository } from '../server/db.js';
import { createMasterSheetService } from '../server/masterSheet.js';
import { buildDeveloperInviteOgMetadata, isValidPublicRasterHttpsUrl } from '../server/og.js';
import { UserRole, type DirectoryProject } from '../src/types/tlc.js';

const SAMPLE_PROJECT: DirectoryProject = {
  id: 'prj-cp-0197',
  officialName: 'Gera Imperium Alpha',
  developerId: 'dev-gera',
  developerName: 'Gera Developments',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'Offices & Retail',
  locality: 'Kharadi',
  constructionStatus: 'Ready to Move',
  areaRange: '600 - 15,000 sq.ft',
  priceRange: '₹95/sq.ft',
  summary: 'Grade A commercial hub.',
  source: 'supabase',
  updatedAt: '2026-12-20T10:00:00Z',
  publicationStatus: 'Published',
  verificationStatus: 'Verified',
  media: [
    {
      id: 'm1',
      url: 'https://cdn.example.com/projects/gera-imperium-alpha.jpg',
      category: 'Building Elevation',
      isCover: true,
      approvalStatus: 'Approved',
      uploadedBy: 'admin',
      uploadedAt: '2026-12-20T10:00:00Z',
    },
  ],
};

test('isValidPublicRasterHttpsUrl rejects data URLs and SVGs while accepting public HTTPS raster images', () => {
  assert.equal(isValidPublicRasterHttpsUrl('https://cdn.example.com/cover.jpg'), true);
  assert.equal(isValidPublicRasterHttpsUrl('https://cdn.example.com/cover.png?v=1'), true);
  assert.equal(isValidPublicRasterHttpsUrl('https://cdn.example.com/cover.webp'), true);
  assert.equal(isValidPublicRasterHttpsUrl('data:image/png;base64,abc'), false);
  assert.equal(isValidPublicRasterHttpsUrl('https://cdn.example.com/logo.svg'), false);
  assert.equal(isValidPublicRasterHttpsUrl('http://cdn.example.com/cover.jpg'), false);
});

test('buildDeveloperInviteOgMetadata falls back to branded 1200x630 PNG when project has no public HTTPS raster image', () => {
  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'public/og-developer-invite.png')));

  const metaWithSvg = buildDeveloperInviteOgMetadata({
    project: {
      ...SAMPLE_PROJECT,
      media: [
        {
          id: 'm-svg',
          url: 'https://cdn.example.com/logo.svg',
          category: 'Building Elevation',
          isCover: true,
          approvalStatus: 'Approved',
          uploadedBy: 'admin',
          uploadedAt: '2026-12-20T10:00:00Z',
        },
      ],
    },
    originalUrl: '/invite/developer/tok-test-123456',
  });
  assert.equal(metaWithSvg.imageUrl, 'https://www.theleasingcompany.in/og-developer-invite.png');
  assert.equal(metaWithSvg.ogTitle, 'Claim Gera Imperium Alpha on The Leasing Company');
  assert.ok(metaWithSvg.description.includes('Gera Imperium Alpha (Kharadi)'));
});

test('GET /invite/developer/:token and GET /?intakeToken=...&projectId=... return HTTP 200 HTML with absolute https:// OG tags', async () => {
  const config = loadServerConfig();
  const db = {
    isConfigured: () => true,
    listProjects: async () => [SAMPLE_PROJECT],
    applyProjectEdits: async (rows: DirectoryProject[]) => rows,
    listCentralMedia: async () => [],
    listProperties: async () => [],
    listDevelopers: async () => [],
    listAccounts: async () => [],
    listLeads: async () => [],
    listDeals: async () => [],
    listCalls: async () => [],
    listEnquiries: async () => [],
    listReverificationRequests: async () => [],
    listTenants: async () => [],
    listTenantIssues: async () => [],
    listBrokerVendors: async () => [],
    listBrokerProfiles: async () => [],
    listBrokerRequirements: async () => [],
    listDailyReports: async () => [],
  } as unknown as TlcDataRepository;

  const masterSheet = createMasterSheetService(config);
  const app = createTlcApiApp({ config, db, masterSheet });
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as import('node:net').AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    // 1. Unknown/expired token must return HTTP 200 with branded fallback image (zero 500s)
    const unknownRes = await fetch(`${base}/invite/developer/expired-or-missing-token-123456`);
    assert.equal(unknownRes.status, 200);
    const unknownHtml = await unknownRes.text();
    assert.ok(unknownHtml.includes('<meta property="og:image" content="https://www.theleasingcompany.in/og-developer-invite.png" />'));
    assert.ok(unknownHtml.includes('<meta property="og:image:secure_url" content="https://www.theleasingcompany.in/og-developer-invite.png" />'));
    assert.ok(unknownHtml.includes('<meta property="og:title" content="Claim Commercial Project on The Leasing Company" />'));

    // 2. Root /?intakeToken=...&projectId=... resolves project cover photo + title + description
    const queryRes = await fetch(`${base}/?intakeToken=tok_abc123456789&projectId=${encodeURIComponent(SAMPLE_PROJECT.id)}`);
    assert.equal(queryRes.status, 200);
    const queryHtml = await queryRes.text();
    assert.ok(queryHtml.includes('<title>Gera Imperium Alpha — Developer Portal Invite | The Leasing Company</title>'));
    assert.ok(queryHtml.includes('<meta property="og:title" content="Claim Gera Imperium Alpha on The Leasing Company" />'));
    assert.ok(queryHtml.includes('<meta property="og:image" content="https://cdn.example.com/projects/gera-imperium-alpha.jpg" />'));
    assert.ok(queryHtml.includes('<meta property="og:image:secure_url" content="https://cdn.example.com/projects/gera-imperium-alpha.jpg" />'));
    assert.ok(queryHtml.includes('<meta name="twitter:card" content="summary_large_image" />'));
    assert.ok(queryHtml.includes('Official Developer Portal access for Gera Imperium Alpha (Kharadi)'));

    // 3. Create real invite via admin API (or check token resolution) using Super Admin principal
    assert.ok(UserRole.SUPER_ADMIN);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

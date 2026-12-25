import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request } from 'express';
import { buildOgMetadataForRoutePath, injectOgMetaIntoHtml } from '../server/og.js';
import type { ServerRuntimeConfig } from '../server/config.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetService } from '../server/masterSheet.js';
import type { DirectoryProject } from '../src/types/tlc.js';
import { resolveProjectBySlugOrId } from '../server/seo/projectSlugs.js';

const SAMPLE_PROJECT: DirectoryProject = {
  id: 'prj-cp-0197',
  officialName: 'Gera Imperium Alpha',
  developerId: 'dev-gera',
  developerName: 'Gera Developments',
  division: 'Commercial',
  category: 'IT / Commercial Office',
  subcategory: 'Grade A Commercial',
  zone: 'East Pune',
  locality: 'Kharadi',
  sublocality: 'Grant Road',
  reraNumber: 'P52100012345',
  verificationStatus: 'Developer Verified',
  constructionStatus: 'Completed',
  expectedPossession: 'Ready to Move',
  totalFloors: 14,
  areaRange: '500 - 5000 sq.ft',
  priceRange: '₹85 - ₹110/sq.ft',
  configurationsSummary: 'Bare Shell & Furnished Offices',
  floorPlateDetails: '28,000 sq.ft',
  parkingRatioDetails: '1:1000 sq.ft',
  liftDetails: '6 High-Speed Passenger Lifts',
  powerBackupDetails: '100% DG Backup',
  hvacDetails: 'Central Chiller',
  builderPocName: 'Secret Builder Contact',
  builderPocPhone: '9999988888',
  publicationState: 'Published',
};

const mockReq = {
  headers: { host: 'www.theleasingcompany.in' },
  protocol: 'https',
} as unknown as Request;

const mockConfig = {
  publicBaseUrl: 'https://www.theleasingcompany.in',
} as unknown as ServerRuntimeConfig;

const mockDb = {
  isConfigured: () => true,
  listProjects: async () => [SAMPLE_PROJECT],
  applyProjectEdits: async (projects: DirectoryProject[]) => projects,
  listProperties: async () => [],
} as unknown as TlcDataRepository;

const mockMasterSheet = {
  isConfigured: () => false,
  isAuthorizedSheet: () => false,
} as unknown as MasterSheetService;

test('Canonical /projects/:slug injects semantic fallback HTML inside #root with HTTP 200 and no PII', async () => {
  const meta = await buildOgMetadataForRoutePath(
    '/projects/gera-imperium-alpha-kharadi',
    mockReq,
    mockConfig,
    mockDb,
    mockMasterSheet
  );
  assert.ok(meta);
  assert.equal(meta.httpStatus, 200);
  assert.equal(meta.noIndex, false);
  assert.equal(meta.robots, 'index, follow');

  const shellHtml =
    '<!doctype html><html><head><title>TLC</title></head><body><div id="root"></div></body></html>';
  const rendered = injectOgMetaIntoHtml(shellHtml, meta);

  assert.match(rendered, /<div id="root"><main><article><h1>Gera Imperium Alpha<\/h1>/);
  assert.ok(rendered.includes('Gera Developments'));
  assert.ok(rendered.includes('Kharadi, East Pune, Pune, Maharashtra'));
  assert.ok(rendered.includes('500 - 5000 sq.ft'));
  assert.ok(rendered.includes('P52100012345'));
  assert.ok(rendered.includes('14 Floors'));
  assert.ok(!rendered.includes('Secret Builder Contact'));
  assert.ok(!rendered.includes('9999988888'));
});

test('Unknown /projects/:slug returns real HTTP 404 with noindex and semantic 404 fallback HTML', async () => {
  const meta = await buildOgMetadataForRoutePath(
    '/projects/nonexistent-building-xyz',
    mockReq,
    mockConfig,
    mockDb,
    mockMasterSheet
  );
  assert.ok(meta);
  assert.equal(meta.httpStatus, 404);
  assert.equal(meta.noIndex, true);
  assert.equal(meta.robots, 'noindex, nofollow');

  const shellHtml =
    '<!doctype html><html><head><title>TLC</title></head><body><div id="root"></div></body></html>';
  const rendered = injectOgMetaIntoHtml(shellHtml, meta);
  assert.match(rendered, /<meta name="robots" content="noindex, nofollow"/);
  assert.ok(rendered.includes('<h1>Commercial Project Not Found</h1>'));
});

test('Shorter legacy project slug resolves to canonical slug with needsCanonicalRedirect=true', () => {
  const resolved = resolveProjectBySlugOrId([SAMPLE_PROJECT], 'gera-imperium-alpha');
  assert.ok(resolved);
  assert.equal(resolved.needsCanonicalRedirect, true);
  assert.equal(resolved.canonicalSlug, 'gera-imperium-alpha-kharadi');
});

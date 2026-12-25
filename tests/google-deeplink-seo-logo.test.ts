import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { loadServerConfig } from '../server/config.js';
import { buildOgMetadataForRoutePath, injectOgMetaIntoHtml } from '../server/og.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetService } from '../server/masterSheet.js';
import type { DirectoryProject } from '../src/types/tlc.js';
import { resolveBrowserLocationState } from '../src/utils/seoUrls.js';

const SAMPLE_PROJECT: DirectoryProject = {
  id: 'prj-cp-0197',
  officialName: 'Gera Imperium Alpha',
  developerId: 'dev-gera',
  developerName: 'Gera Developments',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'Offices & Retail',
  buildingGrade: 'Grade A',
  reraNumber: 'P52100012345',
  locality: 'Kharadi',
  constructionStatus: 'Ready to Move',
  areaRange: '600 - 15,000 sq.ft',
  priceRange: '₹95/sq.ft - ₹140/sq.ft',
  summary: 'Grade A commercial hub in Kharadi.',
  source: 'supabase',
  updatedAt: '2026-12-20T10:00:00Z',
  publicationStatus: 'Published',
  verificationStatus: 'Verified',
};

test('Cold-load GET /projects/:slug returns HTTP 200 with project-specific title, canonical, and Organization + Place JSON-LD', async () => {
  const app = express();
  const mockDb = {
    isConfigured: () => true,
    listProjects: async () => [SAMPLE_PROJECT],
    applyProjectEdits: async (items: DirectoryProject[]) => items,
    listProperties: async () => [],
  } as unknown as TlcDataRepository;
  const mockMs = {
    isConfigured: () => false,
    isAuthorizedSheet: () => false,
  } as unknown as MasterSheetService;

  app.get('/projects/:slug', async (req, res) => {
    const meta = await buildOgMetadataForRoutePath(req.path, req, loadServerConfig(), mockDb, mockMs);
    const shell = '<!doctype html><html><head><title>Fallback</title></head><body><div id="root"></div></body></html>';
    const html = meta ? injectOgMetaIntoHtml(shell, meta) : shell;
    res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).send(html);
  });

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address() as import('node:net').AddressInfo;
    const res = await fetch(`http://127.0.0.1:${addr.port}/projects/gera-imperium-alpha-kharadi`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(
      html.includes('<title>Gera Imperium Alpha, Kharadi Pune — Offices, Retail &amp; Rent/Sale | The Leasing Company</title>'),
      `Unexpected title in HTML: ${html}`
    );
    assert.ok(
      html.includes('<link rel="canonical" href="https://www.theleasingcompany.in/projects/gera-imperium-alpha-kharadi" />'),
      'Canonical link missing'
    );
    assert.ok(html.includes('"@type":"Organization"'), 'Organization JSON-LD missing');
    assert.ok(html.includes('https://www.theleasingcompany.in/icon-192.png'), 'Organization logo missing');
    assert.ok(html.includes('"@type":"Place"'), 'Place JSON-LD missing');
    assert.ok(html.includes('"@type":"BreadcrumbList"'), 'BreadcrumbList JSON-LD missing');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Cold-load client route resolution maps /projects/:slug, /projects, and /properties directly without falling back to home', () => {
  const projDetail = resolveBrowserLocationState('/projects/gera-imperium-alpha-kharadi');
  assert.equal(projDetail.route, 'project-detail');
  assert.equal(projDetail.projectSlug, 'gera-imperium-alpha-kharadi');

  const projDir = resolveBrowserLocationState('/projects');
  assert.equal(projDir.route, 'projects');

  const propExplore = resolveBrowserLocationState('/properties');
  assert.equal(propExplore.route, 'explore');

  const propFiltered = resolveBrowserLocationState('/properties', '?q=Gera+Imperium');
  assert.equal(propFiltered.route, 'explore');
  assert.equal(propFiltered.initialQuery, 'Gera Imperium');

  const propDetail = resolveBrowserLocationState('/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123');
  assert.equal(propDetail.route, 'property-detail');
  assert.equal(propDetail.propertySlug, 'gera-imperium-alpha-office-for-lease-kharadi-tlc123');

  // Verify useTlcStore preserves public deep-linked routes on session restore
  const storeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/store/useTlcStore.ts'), 'utf8');
  assert.ok(storeSrc.includes('PRESERVABLE_PUBLIC_ROUTES'), 'Store must preserve public deep-link routes on session restore');
  assert.ok(storeSrc.includes("'explore'") && storeSrc.includes("'projects'"), 'Store must preserve explore and projects routes');

  // Verify ProjectCard uses crawlable <a href={projectHref}> links
  const cardSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ProjectCard.tsx'), 'utf8');
  assert.ok(cardSrc.includes('href={projectHref}'), 'ProjectCard must render crawlable <a href={projectHref}> links');
});

test('Google Search 48x48 / 96x96 / 192x192 favicons and upgraded header brand lockup exist', () => {
  const requiredFiles = [
    'public/favicon.ico',
    'public/favicon-48x48.png',
    'public/favicon-96x96.png',
    'public/apple-touch-icon.png',
    'public/icon-192.png',
    'public/site.webmanifest',
    'public/assets/tlc-emblem-cropped.png',
  ];
  for (const rel of requiredFiles) {
    const full = path.resolve(process.cwd(), rel);
    assert.ok(fs.existsSync(full), `Missing required asset: ${rel}`);
    assert.ok(fs.statSync(full).size > 200, `Asset looks empty/corrupt: ${rel}`);
  }

  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('href="/favicon.ico" sizes="48x48"'));
  assert.ok(indexHtml.includes('href="/favicon-48x48.png" sizes="48x48"'));
  assert.ok(indexHtml.includes('href="/favicon-96x96.png" sizes="96x96"'));
  assert.ok(indexHtml.includes('href="/icon-192.png" sizes="192x192"'));
  assert.ok(indexHtml.includes('href="/site.webmanifest"'));
  assert.ok(indexHtml.includes('https://www.theleasingcompany.in/icon-192.png'));

  const logoSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TlcLogo.tsx'), 'utf8');
  assert.ok(logoSrc.includes('tlc-brand-lockup'));
  assert.ok(logoSrc.includes('THE LEASING COMPANY'));
  assert.ok(logoSrc.includes('tlc-emblem-cropped.png'));
});

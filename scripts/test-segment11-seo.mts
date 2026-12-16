import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { sitemap, directoryLinks } from '../server/searchPages.js';
import { indexableProjectRecords, type ProjectSeoRecord } from '../server/projectSeoPolicy.js';
import { buildOgMetadataForRoutePath, injectOgMetaIntoHtml } from '../server/og.js';
import type { TlcDataRepository } from '../server/db.js';
import type { PropertyItem, DirectoryProject } from '../src/types/tlc.js';

const verified = { id: 'fixture-1', propertyCode: 'SEO-FIXTURE', portfolio: 'Commercial', tab: 'Off Lease', projectName: 'Synthetic Office', location: 'Kharadi', propertyType: 'Office', transactionType: 'Lease', furnishing: 'Furnished', carpetAreaSqFt: 700, builtUpAreaSqFt: 1000, priceOrRent: 60000, approvalStatus: 'Approved', verificationStatus: 'Verified', availabilityStatus: 'Available', archiveStatus: 'Active', ownerName: 'PRIVATE_OWNER_SENTINEL', ownerPhone: 'PRIVATE_PHONE_SENTINEL', brokerName: 'PRIVATE_BROKER_SENTINEL', unitNumber: 'PRIVATE_UNIT_SENTINEL', remarks: 'PRIVATE_REMARK_SENTINEL' } as unknown as PropertyItem;
const variants = [
  { propertyCode: 'HIDDEN-DRAFT', approvalStatus: 'Draft' },
  { propertyCode: 'HIDDEN-PENDING', verificationStatus: 'Pending' },
  { propertyCode: 'HIDDEN-SOLD', availabilityStatus: 'Sold' },
  { propertyCode: 'HIDDEN-ARCHIVE', archiveStatus: 'Archived' },
  { propertyCode: 'HIDDEN-RESI', portfolio: 'Residential' },
  { propertyCode: 'HIDDEN-MISSING', sourceMissingFromMasterSheet: true },
  { propertyCode: 'HIDDEN-ZERO', priceOrRent: 0 },
  { propertyCode: 'TEST-HIDDEN' },
].map(p => ({ ...verified, ...p } as PropertyItem));
const project = { id: 'synthetic-commercial', division: 'Commercial', officialName: 'Synthetic Commercial', locality: 'Kharadi', approvalStatus: 'Approved', verificationStatus: 'Portal Listed', builderPocName: 'PRIVATE_PROJECT_CONTACT', builderPocPhone: '9999999999', priceRange: 'PRIVATE_PROJECT_PRICE', areaRange: 'PRIVATE_PROJECT_AREA', developerName: 'PRIVATE_PROJECT_DEVELOPER' } as ProjectSeoRecord;
const projects: ProjectSeoRecord[] = [project, { ...project, id: 'hidden-residential', division: 'Residential' }, { ...project, id: 'hidden-unapproved', approvalStatus: undefined }, { ...project, id: 'hidden-review', verificationStatus: 'Needs Review' }, { ...project, id: 'hidden-pending-project', approvalStatus: 'Pending Review' }];
const db = {
  isConfigured: () => true,
  listProperties: async () => [verified, ...variants],
  listProjects: async () => projects,
  getPropertyByIdOrCode: async (code: string) => [verified, ...variants].find(p => p.propertyCode.toLowerCase() === code.toLowerCase() || p.id === code) ?? null,
} as unknown as TlcDataRepository;
const request = {} as Parameters<typeof buildOgMetadataForRoutePath>[1];
const config = {} as Parameters<typeof buildOgMetadataForRoutePath>[2];
const sheet = { isConfigured: () => false } as unknown as Parameters<typeof buildOgMetadataForRoutePath>[4];

test('public sitemap contains only eligible commercial fixtures, canonical URLs and no private fields', async () => {
  const xml = await sitemap(db);
  assert.match(xml, /https:\/\/www\.theleasingcompany\.in\/properties\/seo-fixture<\/loc>/);
  assert.match(xml, /\/projects\/synthetic-commercial<\/loc>/);
  assert.doesNotMatch(xml, /hidden-|test-hidden|PRIVATE_/i);
  const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(urls.every(u => u.startsWith('https://www.theleasingcompany.in/')));
});

test('directory links omit confidential records and fields', async () => {
  const links = await directoryLinks(db, 'properties');
  assert.equal(links.length, 1);
  assert.equal(links[0].path, '/properties/seo-fixture');
  assert.doesNotMatch(JSON.stringify(links), /PRIVATE_/);
});

test('property metadata uses canonical URL and does not leak private fields', async () => {
  const metadata = await buildOgMetadataForRoutePath('/properties/SEO-FIXTURE', request, config, db, sheet);
  assert.ok(metadata);
  assert.equal(metadata.canonicalUrl, 'https://www.theleasingcompany.in/properties/seo-fixture');
  assert.notEqual(metadata.noIndex, true);
  const html = injectOgMetaIntoHtml(readFileSync('index.html', 'utf8'), metadata);
  assert.doesNotMatch(html, /PRIVATE_/);
  assert.match(html, /rel="canonical" href="https:\/\/www\.theleasingcompany\.in\/properties\/seo-fixture"/);
});

test('unapproved and unknown listing URLs receive noindex metadata', async () => {
  for (const code of ['HIDDEN-DRAFT', 'HIDDEN-PENDING', 'HIDDEN-SOLD', 'HIDDEN-RESI', 'DOES-NOT-EXIST']) {
    const metadata = await buildOgMetadataForRoutePath('/properties/' + code, request, config, db, sheet);
    assert.equal(metadata?.noIndex, true);
    assert.doesNotMatch(JSON.stringify(metadata), /PRIVATE_/);
  }
});

test('residential project metadata is not indexable', async () => {
  const metadata = await buildOgMetadataForRoutePath('/projects/hidden-residential', request, config, db, sheet);
  assert.equal(metadata?.noIndex, true);
});

test('robots file advertises canonical sitemap and does not globally block crawling', () => {
  const robots = readFileSync('public/robots.txt', 'utf8');
  assert.match(robots, /^Sitemap:\s*https:\/\/www\.theleasingcompany\.in\/sitemap\.xml\s*$/mi);
  assert.doesNotMatch(robots, /^Disallow:\s*\/\s*$/mi);
});

test('Vercel protects non-public SPA and direct API routes without blocking current public pages or PWA assets', () => {
  const config = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const rule = config.headers.find((r: { source: string; headers: { key: string; value: string }[] }) =>
    r.headers.some(h => h.key.toLowerCase() === 'x-robots-tag' && h.value === 'noindex, nofollow'));
  assert.ok(rule);
  const matcher = new RegExp('^' + rule.source + '$');
  for (const path of ['/admin', '/admin/users', '/crm', '/settings', '/auth/reset-callback', '/my-listings', '/saved', '/index.html', '/api/enquiries', '/api/og/page/properties', '/unknown', '/properties/abc/extra', '/projects-private', '/locations', '/locations/kharadi']) {
    assert.ok(matcher.test(path), path + ' must be noindex');
  }
  for (const path of ['/', '/properties', '/properties/', '/properties/seo-fixture', '/projects', '/projects/synthetic-commercial', '/robots.txt', '/sitemap.xml', '/assets/example.js', '/pwa/icon-192.png', '/project-media/example.webp', '/manifest.webmanifest', '/sw.js']) {
    assert.ok(!matcher.test(path), path + ' must not match the private route rule');
  }
  const home = config.headers.find((r: { source: string }) => r.source === '/');
  assert.ok(home.headers.some((h: {key: string; value: string}) => h.key === 'Link' && h.value === '<https://www.theleasingcompany.in/>; rel="canonical"'));
});

test('project SEO gate requires explicit approval and known commercial verification state', () => {
  assert.deepEqual(indexableProjectRecords(projects), [{ id: project.id, officialName: project.officialName, locality: project.locality }]);
  assert.equal(indexableProjectRecords([{...project, verificationStatus: 'Developer Verified', approvalStatus: undefined}]).length, 0);
  assert.equal(indexableProjectRecords([{...project, approvalStatus: 'approved'}]).length, 0);
});

test('project SEO gate rejects ambiguous IDs and contact-like public labels', () => {
  assert.equal(indexableProjectRecords([project, {...project,id:project.id.toUpperCase()}]).length, 0);
  for (const fields of [{officialName:'Office 9999999999'}, {locality:'PRIVATE_PROJECT_CONTACT'}, {officialName:'name@example.com'}, {id:'../secret'}, {officialName:'<script>'}]) {
    assert.equal(indexableProjectRecords([{...project,...fields}]).length, 0);
  }
});

test('approved project metadata uses only safe identity fields and canonical ID', async () => {
  const meta = await buildOgMetadataForRoutePath('/projects/synthetic-commercial-kharadi', request, config, db, sheet);
  assert.ok(meta);
  assert.equal(meta.canonicalUrl, 'https://www.theleasingcompany.in/projects/synthetic-commercial');
  assert.notEqual(meta.noIndex,true);
  assert.doesNotMatch(JSON.stringify(meta), /PRIVATE_|9999999999/);
});

test('unapproved, malformed and unknown project metadata is generic and noindex', async () => {
  for (const slug of ['hidden-unapproved','hidden-review','hidden-pending-project','hidden-residential','PRIVATE_INPUT_SENTINEL','%ZZ']) {
    const meta = await buildOgMetadataForRoutePath('/projects/'+slug, request, config, db, sheet);
    assert.equal(meta?.noIndex,true);
    assert.equal(meta?.canonicalUrl,'https://www.theleasingcompany.in/projects');
    assert.doesNotMatch(JSON.stringify(meta), /PRIVATE_|9999999999/);
  }
});

test('project SEO fails closed when database reads fail', async () => {
  const unavailable = {...db, listProjects: async () => { throw new Error('unavailable'); }} as TlcDataRepository;
  const meta = await buildOgMetadataForRoutePath('/projects/synthetic-commercial',request,config,unavailable,sheet);
  assert.equal(meta?.noIndex,true);
});

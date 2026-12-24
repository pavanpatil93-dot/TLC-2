import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPropertyPath, buildPropertySlug, resolvePropertyBySlugOrCode } from '../src/utils/propertySlug.js';
import { getCanonicalProjectUrl, getCanonicalPropertyUrl } from '../src/utils/whatsapp.js';
import { sitemap } from '../server/searchPages.js';
import type { DirectoryProject, PropertyItem } from '../src/types/tlc.js';

const sampleProperty = {
  id: 'prop-123',
  propertyCode: 'TLC123',
  projectName: 'Gera Imperium Alpha',
  propertyType: 'Office',
  transactionType: 'Lease',
  tab: 'Commercial Lease',
  location: 'Kharadi',
  division: 'Commercial',
  approvalStatus: 'Approved',
  availabilityStatus: 'Available',
  status: 'Active',
  sourceType: 'Owner',
  carpetAreaSqFt: 2500,
  builtUpAreaSqFt: 3200,
  rentPerMonth: 185000,
  priceMode: 'Public',
  verificationStatus: 'Verified',
} as unknown as PropertyItem;

const sampleProject = {
  id: 'prj-cp-0197',
  officialName: 'Gera Imperium Alpha',
  locality: 'Kharadi',
  division: 'Commercial',
  approvalStatus: 'Approved',
  status: 'Active',
} as unknown as DirectoryProject;

test('DEV04-SEO-AI-FINAL-P001: property slug and path match /property/{project}-{type}-for-{tx}-{location}-{code}', () => {
  assert.equal(buildPropertySlug(sampleProperty), 'gera-imperium-alpha-office-for-lease-kharadi-tlc123');
  assert.equal(buildPropertyPath(sampleProperty), '/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123');

  const preLeased = { ...sampleProperty, propertyCode: 'TLC456', transactionType: 'Pre-Leased', tab: 'Pre-Leased' };
  assert.equal(buildPropertyPath(preLeased), '/property/gera-imperium-alpha-office-for-pre-leased-kharadi-tlc456');

  const sale = { ...sampleProperty, propertyCode: 'TLC789', transactionType: 'Sale', tab: 'Commercial Sale' };
  assert.equal(buildPropertyPath(sale), '/property/gera-imperium-alpha-office-for-sale-kharadi-tlc789');
});

test('DEV04-SEO-AI-FINAL-P001: resolvePropertyBySlugOrCode supports legacy codes (301) and canonical slugs (no loop)', () => {
  const legacy = resolvePropertyBySlugOrCode([sampleProperty], 'tlc123');
  assert.ok(legacy);
  assert.equal(legacy.isCanonical, false);
  assert.equal(legacy.canonicalSlug, 'gera-imperium-alpha-office-for-lease-kharadi-tlc123');

  const canonical = resolvePropertyBySlugOrCode([sampleProperty], 'gera-imperium-alpha-office-for-lease-kharadi-tlc123');
  assert.ok(canonical);
  assert.equal(canonical.isCanonical, true);
  assert.equal(canonical.property.propertyCode, 'TLC123');
});

test('DEV04-SEO-AI-FINAL-P001: WhatsApp canonical share URLs use descriptive /property/ and /projects/ paths', () => {
  assert.equal(
    getCanonicalPropertyUrl(sampleProperty),
    'https://www.theleasingcompany.in/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123',
  );
  assert.equal(
    getCanonicalProjectUrl(sampleProject),
    'https://www.theleasingcompany.in/projects/gera-imperium-alpha-kharadi',
  );
});

test('DEV04-SEO-AI-FINAL-P001: sitemap emits descriptive /property/ and /projects/ URLs', async () => {
  const fakeDb = {
    listProperties: async () => [sampleProperty],
    listProjects: async () => [sampleProject],
  } as unknown as Parameters<typeof sitemap>[0];
  const xml = await sitemap(fakeDb);
  assert.match(xml, /https:\/\/www\.theleasingcompany\.in\/property\/gera-imperium-alpha-office-for-lease-kharadi-tlc123/);
  assert.match(xml, /https:\/\/www\.theleasingcompany\.in\/projects\/gera-imperium-alpha-kharadi/);
});

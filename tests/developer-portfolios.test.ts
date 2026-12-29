import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TlcProvider } from '../src/store/useTlcStore.ts';
import {
  buildDeveloperPortfolios,
  generateDeveloperSitemapPaths,
  normalizeDeveloperKey,
  slugifyDeveloperName,
  type DeveloperProjectInput,
} from '../src/utils/developerPortfolios.ts';
import { DevelopersDirectoryScreen } from '../src/screens/DevelopersDirectoryScreen.tsx';
import { DeveloperPortfolioScreen } from '../src/screens/DeveloperPortfolioScreen.tsx';

test('developerPortfolios: normalizes corporate suffixes, filters placeholders, and rolls up projects + live listings', () => {
  assert.equal(normalizeDeveloperKey('Panchshil Realty Pvt. Ltd.'), 'panchshil realty');
  assert.equal(normalizeDeveloperKey('PANCHSHIL REALTY LLP'), 'panchshil realty');
  assert.equal(slugifyDeveloperName('Gera Developments Pvt Ltd'), 'gera-developments');
  assert.equal(slugifyDeveloperName('Unknown'), '');
  assert.equal(slugifyDeveloperName('N/A'), '');
  assert.equal(slugifyDeveloperName('Private'), '');
  assert.equal(slugifyDeveloperName(''), '');

  const projects: DeveloperProjectInput[] = [
    {
      id: 'CP-1',
      officialName: 'World Trade Center Kharadi',
      developerName: 'Panchshil Realty Pvt. Ltd.',
      locality: 'Kharadi',
      division: 'Commercial',
      isPublic: true,
      developerRepPhone: '9876543210',
      developerRepEmail: 'secret@panchshil.internal',
    },
    {
      id: 'CP-2',
      officialName: 'Panchshil Business Park',
      developerName: 'Panchshil Realty',
      locality: 'Viman Nagar',
      division: 'Commercial',
      isPublic: true,
    },
    {
      id: 'CP-3',
      officialName: 'Gera Imperium Alpha',
      developerName: 'Gera Developments',
      locality: 'Kharadi',
      division: 'Commercial',
      isPublic: true,
    },
    {
      id: 'CP-4',
      officialName: 'Placeholder Building',
      developerName: 'Unknown',
      locality: 'Baner',
      division: 'Commercial',
      isPublic: true,
    },
    {
      id: 'CP-5',
      officialName: 'Draft Tower',
      developerName: 'Kundan Spaces',
      locality: 'Baner',
      division: 'Commercial',
      isPublic: false,
    },
    {
      id: 'CP-6',
      officialName: 'Residential Project',
      developerName: 'Gera Developments',
      locality: 'Kharadi',
      division: 'Residential',
      isPublic: true,
    },
  ];

  const properties = [
    {
      id: 'PROP-1',
      propertyCode: 'TLC-101',
      projectId: 'CP-1',
      projectName: 'World Trade Center Kharadi',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'lease',
      carpetAreaSqFt: 3000,
      priceOrRent: 270000,
      status: 'Available',
      isPublic: true,
      ownerPhone: '9111122222',
      unitNumber: 'Unit 505',
    },
    {
      id: 'PROP-2',
      propertyCode: 'TLC-102',
      projectId: 'CP-2',
      projectName: 'Panchshil Business Park',
      location: 'Viman Nagar',
      propertyType: 'Office',
      transactionType: 'lease',
      carpetAreaSqFt: 4500,
      priceOrRent: 405000,
      status: 'Leased',
      isPublic: true,
    },
  ];

  const portfolios = buildDeveloperPortfolios(projects, properties);
  assert.equal(portfolios.length, 2);

  // Sorted by project count descending
  assert.equal(portfolios[0].slug, 'panchshil-realty');
  assert.equal(portfolios[0].projectCount, 2);
  assert.equal(portfolios[0].activeListingCount, 1);
  assert.deepEqual(portfolios[0].microMarkets, ['Kharadi', 'Viman Nagar']);

  assert.equal(portfolios[1].slug, 'gera-developments');
  assert.equal(portfolios[1].projectCount, 1);
  assert.equal(portfolios[1].activeListingCount, 0);

  // Strict vault PII exclusion
  const json = JSON.stringify(portfolios);
  assert.ok(!json.includes('9876543210'));
  assert.ok(!json.includes('secret@panchshil.internal'));
  assert.ok(!json.includes('9111122222'));
  assert.ok(!json.includes('Unit 505'));

  // Sitemap paths exclude Unknown/N/A/Draft/Residential
  const sitemapPaths = generateDeveloperSitemapPaths(projects);
  assert.deepEqual(sitemapPaths, [
    '/developers',
    '/developers/panchshil-realty',
    '/developers/gera-developments',
  ]);
});

test('DevelopersDirectoryScreen & DeveloperPortfolioScreen render cleanly in Node SSR without window', () => {
  const dirHtml = renderToStaticMarkup(
    React.createElement(TlcProvider, null, React.createElement(DevelopersDirectoryScreen))
  );
  assert.match(dirHtml, /Commercial Developers Directory/);

  const emptyPortfolioHtml = renderToStaticMarkup(
    React.createElement(
      TlcProvider,
      null,
      React.createElement(DeveloperPortfolioScreen, { slug: 'non-existent-developer' })
    )
  );
  assert.match(emptyPortfolioHtml, /Developer Portfolio Unavailable/);
  assert.match(emptyPortfolioHtml, /href="\/developers"/);
});

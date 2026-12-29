import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildProjectMarketingPack,
  buildPropertyMarketingPack,
  scrubVaultPii,
} from '../src/utils/marketingCopyPack.js';
import { MarketingCopyPackModal } from '../src/components/MarketingCopyPackModal.js';

test('buildPropertyMarketingPack generates all 4 channels with canonical URL, hashtags, and strict PII scrubbing', () => {
  assert.equal(scrubVaultPii('Contact +91 98765 43210 or 97660 80099').includes('98765'), false);

  const pack = buildPropertyMarketingPack(
    {
      id: 'prop-99',
      projectName: 'Gera Imperium Alpha',
      propertyType: 'Office',
      tab: 'Office Lease',
      location: 'Kharadi',
      carpetAreaSqFt: 2200,
      monthlyRent: 198000,
      furnishing: 'Warm Shell',
      description: 'Corner office call 9876543210 or owner 9999988888 directly',
      canonicalUrl: 'https://www.theleasingcompany.in/property/gera-imperium-alpha-kharadi',
      ownerName: 'Secret Landlord',
      ownerPhone: '9876543210',
      unitNumber: 'A-904',
      brokerPhone: '9123456789',
      tenantBrandPrivate: 'Hidden Bank',
    },
    { officialName: 'Gera Imperium Alpha', locality: 'Kharadi' }
  );

  for (const [channel, text] of Object.entries(pack)) {
    assert.ok(text.length > 40, `Expected non-empty copy for ${channel}`);
    assert.ok(text.includes('https://www.theleasingcompany.in/property/gera-imperium-alpha-kharadi'), `Missing URL in ${channel}`);
    assert.equal(text.includes('Secret Landlord'), false, `Leaked ownerName in ${channel}`);
    assert.equal(text.includes('9876543210'), false, `Leaked ownerPhone in ${channel}`);
    assert.equal(text.includes('9999988888'), false, `Leaked raw phone in ${channel}`);
    assert.equal(text.includes('A-904'), false, `Leaked unitNumber in ${channel}`);
    assert.equal(text.includes('9123456789'), false, `Leaked brokerPhone in ${channel}`);
    assert.equal(text.includes('Hidden Bank'), false, `Leaked private tenant in ${channel}`);
  }

  assert.ok(pack.linkedin.includes('#PuneCommercialRealEstate'));
  assert.ok(pack.linkedin.includes('#KharadiOffice'));
  assert.ok(pack.instagram.includes("DM 'DETAILS'"));
  assert.ok(pack.instagram.includes('#MaharashtraRealEstate'));
  assert.ok(pack.youtubeDescription.includes('SEO Title:'));
});

test('buildProjectMarketingPack generates all 4 channels safely for commercial projects', () => {
  const pack = buildProjectMarketingPack({
    id: 'prj-cp-0001',
    officialName: 'World Trade Center Pune',
    locality: 'Kharadi',
    developerName: 'Panchshil Realty',
    category: 'Commercial',
    constructionStatus: 'Ready to Move',
    canonicalUrl: 'https://www.theleasingcompany.in/projects/world-trade-center-pune-kharadi',
    ownerPhone: '9876543210',
  });

  assert.ok(pack.linkedin.includes('World Trade Center Pune'));
  assert.ok(pack.instagram.includes('#KharadiPune'));
  assert.ok(pack.whatsappBroadcast.includes('Ready to Move'));
  assert.ok(pack.youtubeDescription.includes('SEO Title:'));
  assert.equal(JSON.stringify(pack).includes('9876543210'), false);
});

test('MarketingCopyPackModal renders cleanly in Node SSR without window errors', () => {
  const pack = buildProjectMarketingPack({
    id: 'prj-1',
    officialName: 'Gera Imperium Alpha',
    locality: 'Kharadi',
  });

  const closedHtml = renderToStaticMarkup(
    React.createElement(MarketingCopyPackModal, {
      open: false,
      title: 'Gera Imperium Alpha',
      pack,
      onClose: () => {},
    })
  );
  assert.equal(closedHtml, '');

  const openHtml = renderToStaticMarkup(
    React.createElement(MarketingCopyPackModal, {
      open: true,
      title: 'Gera Imperium Alpha',
      pack,
      onClose: () => {},
    })
  );
  assert.ok(openHtml.includes('Marketing Copy Pack'));
  assert.ok(openHtml.includes('LinkedIn'));
  assert.ok(openHtml.includes('Instagram'));
  assert.ok(openHtml.includes('WhatsApp'));
  assert.ok(openHtml.includes('YouTube'));
  assert.ok(openHtml.includes('Copy Post'));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildPropertyReelStoryboard,
  buildReelCaption,
} from '../src/utils/propertyReelBuilder.js';
import { PropertyReelModal } from '../src/components/PropertyReelModal.js';

test('buildPropertyReelStoryboard mixes project exterior + property interior photos, deduplicates, and checks >= 2 photo rule', () => {
  const onePhoto = buildPropertyReelStoryboard(
    {
      id: 'u1',
      projectName: 'Gera Imperium Alpha',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'Lease',
      images: ['https://cdn.example.com/only-one.webp'],
    },
    null
  );
  assert.equal(onePhoto.photoCount, 1);
  assert.equal(onePhoto.canGenerateReel, false);

  const mixed = buildPropertyReelStoryboard(
    {
      id: 'u2',
      propertyCode: 'TLC-900',
      projectName: 'Solitaire Business Hub 3',
      location: 'Baner',
      propertyType: 'Showroom',
      transactionType: 'Lease',
      carpetAreaSqFt: 4020,
      priceOrRent: 924600,
      furnishing: 'Warm Shell',
      images: [
        'https://cdn.example.com/interior-1.webp',
        'https://cdn.example.com/ext-cover.webp', // duplicate of project cover
        'https://cdn.example.com/floorplan.webp',
      ],
      ownerPhone: '9850011223',
      ownerName: 'Secret Owner',
      unitNumber: 'G-01-PVT',
      tenantBrandPrivate: 'Confidential Bank',
    },
    {
      officialName: 'Solitaire Business Hub 3',
      locality: 'Baner',
      coverImageUrl: 'https://cdn.example.com/ext-cover.webp',
      images: ['https://cdn.example.com/ext-2.webp'],
    }
  );

  assert.equal(mixed.canGenerateReel, true);
  assert.equal(mixed.photoCount, 4);
  assert.equal(mixed.slides[0].kind, 'hook');
  assert.equal(mixed.slides[0].imageUrl, 'https://cdn.example.com/ext-cover.webp');
  assert.equal(mixed.slides[mixed.slides.length - 1].kind, 'outro');
  assert.equal(mixed.slides[mixed.slides.length - 1].headline, 'THE LEASING COMPANY');

  // Strict vault privacy check on entire storyboard JSON & caption
  const serialized = JSON.stringify(mixed);
  assert.doesNotMatch(serialized, /9850011223/);
  assert.doesNotMatch(serialized, /Secret Owner/);
  assert.doesNotMatch(serialized, /G-01-PVT/);
  assert.doesNotMatch(serialized, /Confidential Bank/);

  const caption = buildReelCaption(mixed, 'https://www.theleasingcompany.in/properties/sbh3-baner');
  assert.match(caption, /#TheLeasingCompany/);
  assert.match(caption, /https:\/\/www\.theleasingcompany\.in\/properties\/sbh3-baner/);
  assert.doesNotMatch(caption, /9850011223/);
  assert.doesNotMatch(caption, /Secret Owner/);
  assert.doesNotMatch(caption, /G-01-PVT/);
});

test('PropertyReelModal renders cleanly in Node SSR without window or HTMLCanvasElement', () => {
  const storyboard = buildPropertyReelStoryboard(
    {
      id: 'u3',
      projectName: 'WTC Kharadi',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'Lease',
      carpetAreaSqFt: 2000,
      priceOrRent: 200000,
      images: [
        'https://cdn.example.com/a.webp',
        'https://cdn.example.com/b.webp',
      ],
    },
    null
  );
  const html = renderToStaticMarkup(
    React.createElement(PropertyReelModal, {
      open: true,
      storyboard,
      canonicalUrl: 'https://www.theleasingcompany.in/properties/wtc-kharadi',
      onClose: () => {},
    })
  );
  assert.match(html, /9:16 Reel Preview/);
  assert.match(html, /Download Reel Video/);
  assert.match(html, /Copy Reel Caption/);
  assert.match(html, /WTC Kharadi/);
});

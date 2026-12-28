import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildVaultSafeTearSheetData } from '../src/utils/propertyTearSheet.js';
import { generateQrMatrix } from '../src/utils/qrCodeSvg.js';
import { PropertyTearSheetPrint } from '../src/components/PropertyTearSheetPrint.js';

test('buildVaultSafeTearSheetData strictly redacts vault PII and limits images to 3', () => {
  const data = buildVaultSafeTearSheetData(
    {
      id: 'prop-1',
      propertyCode: 'TLC-501',
      projectName: 'Gera Imperium Alpha Call 9876543210',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'Lease',
      carpetAreaSqFt: 1200,
      priceOrRent: 120_000,
      furnishing: 'Furnished',
      images: [
        'https://cdn.example.com/u1.webp',
        'https://cdn.example.com/u2.webp',
        'https://cdn.example.com/u3.webp',
        'https://cdn.example.com/u4.webp',
      ],
      ownerPhone: '9876500000',
      ownerName: 'SECRET_OWNER',
      unitNumber: 'UNIT-808',
      brokerPhone: '9123456789',
      tenantBrandPrivate: 'SECRET_TENANT',
    },
    {
      officialName: 'Gera Imperium Alpha',
      locality: 'Kharadi',
      developerName: 'Gera Developments',
      reraNumber: 'P52100012345',
      coverImageUrl: 'https://cdn.example.com/cover.webp',
    }
  );

  assert.equal(data.referenceId, 'TLC-501');
  assert.equal(data.heroImageUrl, 'https://cdn.example.com/u1.webp');
  assert.equal(data.secondaryImageUrls.length, 2);
  assert.equal(data.allImageUrls.length, 3);
  assert.equal(data.reraNumber, 'P52100012345');
  assert.equal(data.ratePsfText, '₹100 /sq.ft./mo');
  assert.match(data.canonicalUrl, /^https:\/\/www\.theleasingcompany\.in\/properties\//);

  const json = JSON.stringify(data);
  for (const secret of [
    '9876543210',
    '9876500000',
    'SECRET_OWNER',
    'UNIT-808',
    '9123456789',
    'SECRET_TENANT',
  ]) {
    assert.equal(json.includes(secret), false, `Must not leak ${secret}`);
  }
});

test('buildVaultSafeTearSheetData handles 0 and 1 photo listings gracefully', () => {
  const zero = buildVaultSafeTearSheetData({
    id: 'p0',
    projectName: 'Solitaire Business Hub',
    location: 'Baner',
    images: [],
  });
  assert.equal(zero.heroImageUrl, null);
  assert.equal(zero.secondaryImageUrls.length, 0);

  const one = buildVaultSafeTearSheetData({
    id: 'p1',
    projectName: 'Solitaire Business Hub',
    location: 'Baner',
    images: ['https://cdn.example.com/only.webp'],
  });
  assert.equal(one.heroImageUrl, 'https://cdn.example.com/only.webp');
  assert.equal(one.secondaryImageUrls.length, 0);
});

test('generateQrMatrix outputs a valid square QR matrix with finder pattern', () => {
  const matrix = generateQrMatrix('https://www.theleasingcompany.in/properties/tlc-501');
  assert.ok(matrix.length >= 21);
  assert.equal(matrix.length, matrix[0].length);
  // Top-left finder corner must be dark
  assert.equal(matrix[0][0], true);
  assert.equal(matrix[3][3], true);
  assert.equal(matrix[1][1], false);
});

test('PropertyTearSheetPrint renders cleanly in Node SSR without window', () => {
  const data = buildVaultSafeTearSheetData({
    id: 'p-ssr',
    propertyCode: 'TLC-777',
    projectName: 'Eon Free Zone',
    location: 'Kharadi',
    propertyType: 'Office',
    transactionType: 'Lease',
    carpetAreaSqFt: 2500,
    priceOrRent: 250_000,
  });

  const closedHtml = renderToStaticMarkup(
    React.createElement(PropertyTearSheetPrint, { open: false, data, onClose: () => {} })
  );
  assert.equal(closedHtml, '');

  const openHtml = renderToStaticMarkup(
    React.createElement(PropertyTearSheetPrint, { open: true, data, onClose: () => {} })
  );
  assert.match(openHtml, /THE LEASING COMPANY/);
  assert.match(openHtml, /Eon Free Zone/);
  assert.match(openHtml, /TLC-777/);
  assert.match(openHtml, /Print \/ Save PDF/);
  assert.match(openHtml, /<svg[^>]*role="img"/);
});

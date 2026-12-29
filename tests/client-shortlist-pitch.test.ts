import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildShortlistWhatsAppPitch,
  generateShortlistSlug,
  projectSafeShortlistCard,
} from '../server/clientShortlistRoute.ts';
import {
  ClientShortlistPitchScreen,
  type ClientShortlistPitchPayload,
} from '../src/screens/ClientShortlistPitchScreen.tsx';
import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  type PropertyItem,
  VerificationStatus,
} from '../src/types/tlc.ts';

test('clientShortlistRoute: generates clean slugs, WhatsApp pitch, and strictly strips vault PII', () => {
  const slug = generateShortlistSlug(9);
  assert.match(slug, /^[a-z0-9]{9}$/);

  const pitch = buildShortlistWhatsAppPitch({
    clientName: 'Rohan Kulkarni',
    companyName: 'Apex FinTech',
    propertyCount: 3,
    shareUrl: `https://www.theleasingcompany.in/shortlist/${slug}`,
    advisorNote: 'Shortlisted Grade-A options near EON Kharadi.',
  });
  assert.match(pitch, /Rohan Kulkarni \(Apex FinTech\)/);
  assert.match(pitch, /The Leasing Company, Pune/);
  assert.match(pitch, new RegExp(`/shortlist/${slug}`));

  const raw = {
    id: 'p-1',
    propertyCode: 'TLC-KH-101',
    portfolio: 'Commercial',
    tab: InventoryTab.OFFICE_LEASE,
    transactionType: 'Lease',
    propertyType: 'Office',
    projectName: 'World Trade Center Kharadi',
    location: 'Kharadi, Pune',
    carpetAreaSqFt: 2500,
    builtUpAreaSqFt: 3200,
    priceOrRent: 288000,
    rent: 288000,
    furnishing: 'Furnished',
    workstations: 35,
    cabins: 3,
    carParkingCount: 3,
    twoWheelerParkingCount: 15,
    possession: 'Immediate',
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    ownerName: 'Secret Landlord',
    ownerPhone: '9876543210',
    contactNumber: '9876543210',
    unitNo: 'Unit 804-B',
  } as unknown as PropertyItem;

  const safe = projectSafeShortlistCard(raw);
  assert.equal(safe.projectName, 'World Trade Center Kharadi');
  assert.equal(safe.carpetAreaSqFt, 2500);
  assert.equal(safe.chargeableAreaSqFt, 3200);
  assert.equal(safe.workstationsCabinsLabel, '35 WS / 3 Cabins');
  assert.equal(safe.parkingLabel, '3 Car · 15 2W');
  const serialized = JSON.stringify(safe);
  assert.ok(!serialized.includes('Secret Landlord'));
  assert.ok(!serialized.includes('9876543210'));
  assert.ok(!serialized.includes('Unit 804-B'));
});

test('ClientShortlistPitchScreen: renders executive comparison table & swipe cards in Node SSR without window', () => {
  const payload: ClientShortlistPitchPayload = {
    slug: 'abc123xyz',
    clientName: 'Priya Deshmukh',
    companyName: 'CloudScale India',
    advisorNote: 'Top 2 ready-to-move options in Kharadi.',
    advisorContact: 'The Leasing Company, Pune',
    selectedPropertyIds: ['p-1'],
    expiresAt: '2027-01-29T00:00:00.000Z',
    viewCount: 3,
    lastViewedAt: '2026-12-29T10:00:00.000Z',
    properties: [
      {
        id: 'p-1',
        propertyCode: 'TLC-KH-1',
        projectName: 'EON Free Zone Tower B',
        microMarket: 'Kharadi, Pune',
        propertyType: 'Office',
        transactionLabel: 'Lease',
        isRental: true,
        carpetAreaSqFt: 3000,
        chargeableAreaSqFt: 4000,
        priceLabel: '₹3.20 L/mo',
        psfLabel: '₹80/sq.ft/mo',
        depositLabel: '6 Months',
        furnishing: 'Furnished',
        workstationsCabinsLabel: '45 WS / 4 Cabins',
        parkingLabel: '4 Car · 20 2W',
        possessionLabel: 'Immediate',
        heroImageUrl: '/fallbacks/office/01.webp',
        isFallbackImage: true,
        href: '/property/eon-free-zone-tower-b-kharadi-tlc-kh-1',
      },
      {
        id: 'p-2',
        propertyCode: 'TLC-KH-2',
        projectName: 'World Trade Center Kharadi',
        microMarket: 'Kharadi, Pune',
        propertyType: 'Office',
        transactionLabel: 'Lease',
        isRental: true,
        carpetAreaSqFt: 3500,
        chargeableAreaSqFt: 4600,
        priceLabel: '₹3.91 L/mo',
        psfLabel: '₹85/sq.ft/mo',
        depositLabel: '6 Months',
        furnishing: 'Warm Shell',
        workstationsCabinsLabel: 'Flexible layout',
        parkingLabel: '5 Car · 25 2W',
        possessionLabel: 'Ready to Move',
        heroImageUrl: '/fallbacks/office/02.webp',
        isFallbackImage: true,
        href: '/property/world-trade-center-kharadi-tlc-kh-2',
      },
    ],
  };

  const html = renderToStaticMarkup(
    React.createElement(ClientShortlistPitchScreen, {
      slug: 'abc123xyz',
      initialShortlist: payload,
    })
  );
  assert.match(html, /Executive Shortlist for Priya Deshmukh · CloudScale India/);
  assert.match(html, /EON Free Zone Tower B/);
  assert.match(html, /World Trade Center Kharadi/);
  assert.match(html, /Request Site Visit/);
  assert.match(html, /Shortlist Selected/);
  assert.match(html, /The Leasing Company, Pune/);
});

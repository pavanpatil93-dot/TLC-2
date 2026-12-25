import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  AvailabilityStatus,
  InventoryTab,
  type DirectoryProject,
  type PropertyItem,
  type PropertyMediaItem,
  VerificationStatus,
} from '../src/types/tlc.js';
import {
  normalizeMediaDisplayCategory,
  resolvePropertyMedia,
} from '../src/utils/projectMedia.js';

test('normalizeMediaDisplayCategory & resolvePropertyMedia fix exterior/brochure photos mislabeled as Floor Plan while preserving genuine floor plans', () => {
  // 1. Project-level exterior photo mislabeled as Actual Unit Floor Plan -> Building Exterior
  assert.equal(
    normalizeMediaDisplayCategory({
      category: 'Actual Unit Floor Plan',
      scope: 'PROJECT',
      caption: 'Gera Imperium Alpha Front View',
      url: 'https://cdn.example.com/projects/gera-facade.webp',
    }),
    'Building Exterior'
  );

  // 2. PDF brochure page-1 cover uploaded via PropertyUploadScreen (-pdf id / .pdf caption) -> Building Exterior
  assert.equal(
    normalizeMediaDisplayCategory({
      id: 'media-1735123456-pdf',
      category: 'Floor Plan',
      scope: 'UNIT',
      caption: 'Techpoint Presentation Brochure.pdf',
      fileName: 'Techpoint Presentation Brochure.pdf',
      url: 'data:image/webp;base64,UklGR...',
    }),
    'Building Exterior'
  );

  // 3. Tower-scoped photo mislabeled as Floor Plan -> Tower Exterior
  assert.equal(
    normalizeMediaDisplayCategory({
      category: 'Floor Plan',
      scope: 'TOWER',
      caption: 'Tower B Elevation',
    }),
    'Tower Exterior'
  );

  // 4. Genuine unit floor plan with explicit floor-plan filename/caption -> preserved
  assert.equal(
    normalizeMediaDisplayCategory({
      id: 'media-1735123999-plan',
      category: 'Actual Unit Floor Plan',
      scope: 'UNIT',
      caption: 'Unit 402 2D Floor Plan Layout.pdf',
      fileName: 'unit-402-floor-plan.pdf',
    }),
    'Actual Unit Floor Plan'
  );

  // 5. End-to-end resolvePropertyMedia normalizes both unit brochure covers and project photos
  const mockProject: DirectoryProject = {
    id: 'prj-cp-0001',
    officialName: 'Gera Imperium Alpha',
    developerName: 'Gera Developments',
    locality: 'Kharadi',
    division: 'Commercial',
    projectCategory: 'IT / Business Park',
    constructionStatus: 'Completed',
    completionTimeline: 'Ready',
    lastVerifiedAt: '2026-12-25',
    verificationStatus: 'Verified',
  };

  const mockProperty: PropertyItem = {
    id: 'prop-101',
    propertyCode: 'CLI-0101',
    dateAdded: '2026-12-25',
    tab: InventoryTab.COMMERCIAL_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectId: 'prj-cp-0001',
    projectName: 'Gera Imperium Alpha',
    location: 'Kharadi',
    unitNumber: '402',
    floor: '4th',
    propertyType: 'Office',
    subType: 'Furnished Office',
    carpetAreaSqFt: 1850,
    builtUpAreaSqFt: 2450,
    rent: 220000,
    furnishing: 'Fully Furnished',
    possession: 'Immediate',
    parking: '2 Covered',
    ownerName: 'Confidential Owner',
    ownerPhone: '9822012345',
    source: 'Direct',
    verificationStatus: VerificationStatus.VERIFIED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    remarks: '',
    lastUpdated: '2026-12-25',
    mediaItems: [
      {
        id: 'media-900-pdf',
        url: 'https://cdn.example.com/brochure-cover.webp',
        category: 'Floor Plan',
        caption: 'Gera Imperium Alpha Brochure.pdf',
        scope: 'UNIT',
        propertyId: 'prop-101',
        propertyCode: 'CLI-0101',
        projectId: 'prj-cp-0001',
        isCover: true,
        approvedForPublic: true,
        approvalStatus: 'Approved',
        watermarked: true,
        addedAt: '2026-12-25',
      },
    ],
  };

  const centralMedia: PropertyMediaItem[] = [
    {
      id: 'cm-1',
      url: 'https://cdn.example.com/gera-building.webp',
      category: 'Actual Unit Floor Plan',
      caption: 'Building Facade',
      scope: 'PROJECT',
      projectId: 'prj-cp-0001',
      projectName: 'Gera Imperium Alpha',
      isProjectCover: true,
      approvedForPublic: true,
      approvalStatus: 'Approved',
      watermarked: false,
      addedAt: '2026-12-25',
    },
  ];

  const resolved = resolvePropertyMedia(mockProperty, centralMedia, [mockProject], false);
  assert.equal(resolved.actualUnitPhotos[0]?.category, 'Building Exterior');
  assert.equal(resolved.projectBuildingPhotos[0]?.category, 'Building Exterior');
});

test('PropertyDetailPage enforces photo-first top hero card, 4-action row, deduplicated Maps/area, strict staff vault, and clean mobile bottom chrome', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/PropertyDetailPage.tsx'),
    'utf8'
  );

  // 1. Photo-first hero card appears BEFORE the compact 4-button utility action row
  const heroIdx = src.indexOf('aria-label="Property photo hero"');
  const actionRowIdx = src.indexOf('aria-label="Quick property actions"');
  const yieldIdx = src.indexOf('<FinancialYieldBreakdown');
  assert.ok(heroIdx > 0, 'Photo hero section must exist');
  assert.ok(actionRowIdx > heroIdx, 'Quick property actions row must follow the photo hero card');
  assert.ok(yieldIdx > actionRowIdx, 'Financial/area breakdown must follow the compact action row');

  // 2. Top/bottom gradient scrims, floating Back / role-or-owner Edit / Shortlist / Zoom, 1 / N counter, and lower hero overlay
  assert.match(src, /bg-gradient-to-b from-black\/75/);
  assert.match(src, /bg-gradient-to-t from-\[#0A0D10\]\/95/);
  assert.match(src, /<span>Back<\/span>/);
  assert.match(src, /canEditUnit && onEditProperty/);
  assert.match(src, /property\.submittedById === activeAccount\.id/);
  assert.match(src, /toggleShortlist\(property\.id\)/);
  assert.match(src, /\{safeHeroIndex \+ 1\} \/ \{heroSlides\.length\}/);
  assert.match(src, /aria-label="Zoom and inspect full photograph"/);
  assert.match(src, /<h1[^>]*>\s*\{property\.projectName \|\| property\.propertyType\}\s*<\/h1>/);

  // 3. Single compact 4-button action row: WhatsApp, Site Visit, Brochure, Copy Link
  const actionSlice = src.slice(actionRowIdx, yieldIdx);
  assert.match(actionSlice, /WhatsApp/);
  assert.match(actionSlice, /Site Visit/);
  assert.match(actionSlice, /Brochure/);
  assert.match(actionSlice, /Copy Link/);

  // 4. Deduplicated Google Maps link (only 1 href={mapsUrl} in PropertyDetailPage, mapsUrl={null} passed to StickyEnquiryBookingRail)
  const mapsHrefMatches = src.match(/href=\{mapsUrl\}/g) || [];
  assert.equal(
    mapsHrefMatches.length,
    1,
    'Google Maps link should appear once in Location & Micro-Market Context without duplication'
  );
  assert.match(src, /mapsUrl=\{null\}/);

  // 5. Strict staff/admin vault gating
  assert.match(src, /isInternalStaffRole\(activeAccount\.role\)/);
  assert.match(src, /\{isStaff && \(\s*<section\s+aria-label="TLC Confidential Staff Vault"/);

  // 6. Prevent double-stacked fixed bottom bars above AppShell navigation
  assert.match(src, /hideMobileStickyBar/);
  assert.ok(
    !src.includes('fixed inset-x-0 bottom-16'),
    'PropertyDetailPage must not stack a second fixed bar above AppShell mobile bottom navigation'
  );
  assert.match(src, /env\(safe-area-inset-bottom/);
});

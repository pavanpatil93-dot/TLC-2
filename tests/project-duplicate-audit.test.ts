import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { DirectoryProject } from '../src/types/tlc.js';
import { normalizeMahaRera } from '../src/utils/projectDuplicateMatcher.js';
import {
  buildDuplicateProjectAudit,
  diffProjectsMissingFromSheet,
} from '../src/utils/projectDuplicateAudit.js';

function proj(
  id: string,
  officialName: string,
  locality = 'Kharadi',
  reraNumber = '',
  publicationState: DirectoryProject['publicationState'] = 'Published'
): DirectoryProject {
  return {
    id,
    officialName,
    developerName: 'Developer',
    locality,
    division: 'Commercial',
    category: 'Commercial',
    reraNumber,
    constructionStatus: 'Ready to Move',
    areaRange: '1,000 - 5,000 sq.ft.',
    priceRange: 'Price on Request',
    verificationStatus: 'Developer Verified',
    publicationState,
  };
}

test('normalizeMahaRera strictly accepts valid /^P\\d{10,12}$/ IDs and rejects placeholders', () => {
  assert.equal(normalizeMahaRera('P52100028491'), 'P52100028491');
  assert.equal(normalizeMahaRera('p521-0002-8491'), 'P52100028491');
  assert.equal(normalizeMahaRera('On Request'), '');
  assert.equal(normalizeMahaRera('ONREQUEST'), '');
  assert.equal(normalizeMahaRera('VERIFICATION_PENDING'), '');
  assert.equal(normalizeMahaRera('Verification Pending'), '');
  assert.equal(normalizeMahaRera('Exempt'), '');
  assert.equal(normalizeMahaRera('N/A'), '');
  assert.equal(normalizeMahaRera('01122022'), '');
  assert.equal(normalizeMahaRera(''), '');
});

test('buildDuplicateProjectAudit groups high-confidence matches, excludes distinct phases/Free Zone, and flags Group C micro-locations', () => {
  const list: DirectoryProject[] = [
    proj('prj-cp-0003', 'World Trade Center Pune', 'Kharadi'),
    proj('prj-cp-0003-2', 'World Trade Centre', 'Kharadi'),
    proj('prj-cp-0100', 'EON Free Zone Phase 1', 'Kharadi', 'P52100011111'),
    proj('prj-cp-0101', 'EON Free Zone Phase 2', 'Kharadi', 'P52100022222'),
    proj('prj-cp-0102', 'EON IT Park', 'Kharadi', ''),
    proj('prj-cp-0200', 'Nyati Enthral', 'Kharadi', 'On Request'),
    proj('prj-cp-0201', 'Amar Business Park', 'Baner', 'Verification Pending'),
    proj('prj-rp-0187', 'East Pune', 'Kalyani Nagar', ''),
    proj('prj-cp-0900', 'Archived Copy', 'Kharadi', 'P52100011111', 'Archived'),
  ];

  const report = buildDuplicateProjectAudit(list, {
    'prj-cp-0003': { properties: 2, media: 1 },
  });

  // Only WTC Pune + WTC Centre should cluster in Group A
  assert.equal(report.groupA.length, 1);
  assert.equal(report.groupA[0].master.id, 'prj-cp-0003');
  assert.equal(report.groupA[0].duplicates[0].id, 'prj-cp-0003-2');

  // Distinct phases & Free Zone remain separate; placeholders never group Nyati with Amar
  assert.equal(
    report.groupA.some((c) => c.duplicates.some((d) => d.id === 'prj-cp-0101' || d.id === 'prj-cp-0201')),
    false
  );

  // Group C flags micro-location entry
  assert.equal(report.groupC.length, 1);
  assert.equal(report.groupC[0].project.id, 'prj-rp-0187');
});

test('diffProjectsMissingFromSheet identifies active ghost rows missing from Master Sheet', () => {
  const supabase = [
    proj('prj-cp-0001', 'Gera Imperium Alpha', 'Kharadi', 'P52100015242'),
    proj('prj-cp-0002', 'Ghost Building', 'Baner', ''),
    proj('prj-cp-0003', 'Old Archived', 'Baner', '', 'Archived'),
  ];
  const sheet = [
    proj('prj-cp-0001', 'Gera Imperium Alpha', 'Kharadi', 'P52100015242'),
  ];
  const missing = diffProjectsMissingFromSheet(supabase, sheet);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].id, 'prj-cp-0002');
});

test('Phase 3 Admin Merge routes, Sheet diff, and UI wiring exist', () => {
  const routeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'server/projectManagementRoute.ts'),
    'utf8'
  );
  assert.match(routeSrc, /\/duplicates-audit/);
  assert.match(routeSrc, /\/merge-execute/);
  assert.match(routeSrc, /invalidateEgressCache\?\.\('all'\)/);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/app.ts'), 'utf8');
  assert.match(appSrc, /missingFromSheetProjects/);
  assert.match(appSrc, /diffProjectsMissingFromSheet/);

  const dirSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ProjectDirectoryScreen.tsx'),
    'utf8'
  );
  assert.match(dirSrc, /DuplicateMergeModal/);
  assert.match(dirSrc, /Merge Duplicates/);
});

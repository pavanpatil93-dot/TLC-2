import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { DirectoryProject } from '../src/types/tlc.js';
import {
  findLikelyDuplicateProjects,
  formatProjectCodeLabel,
  hasConflictingPhaseOrTower,
  normalizeMahaRera,
} from '../src/utils/projectDuplicateMatcher.js';

function makeProject(overrides: Partial<DirectoryProject> & Pick<DirectoryProject, 'id' | 'officialName'>): DirectoryProject {
  return {
    id: overrides.id,
    officialName: overrides.officialName,
    alternateName: overrides.alternateName,
    developerName: overrides.developerName || 'Developer',
    locality: overrides.locality || 'Pune',
    division: 'Commercial',
    category: 'Commercial',
    reraNumber: overrides.reraNumber || '',
    constructionStatus: 'Ready to Move',
    areaRange: '1,000 - 5,000 sq.ft.',
    priceRange: 'Price on Request',
    verificationStatus: 'Developer Verified',
    publicationState: 'Published',
    mergedIntoProjectId: overrides.mergedIntoProjectId,
  };
}

const EXISTING_PROJECTS: DirectoryProject[] = [
  makeProject({
    id: 'prj-cp-0142',
    officialName: 'Epitome Business Centre (Hadapsar)',
    locality: 'Hadapsar',
    reraNumber: 'P52100028491',
  }),
  makeProject({
    id: 'prj-cp-0197',
    officialName: 'Gera Imperium Phase 1',
    locality: 'Kharadi',
    reraNumber: 'P52100011111',
  }),
  makeProject({
    id: 'prj-cp-0205',
    officialName: 'EON Free Zone',
    locality: 'Kharadi',
    reraNumber: 'P52100022222',
  }),
  makeProject({
    id: 'prj-cp-0221',
    officialName: 'World Trade Center Tower A',
    locality: 'Kharadi',
    reraNumber: 'P52100033333',
  }),
  makeProject({
    id: 'prj-cp-0300',
    officialName: 'Amar Business Park',
    locality: 'Baner',
    reraNumber: 'P52100044444',
  }),
];

test('formatProjectCodeLabel formats internal IDs into CP-XXXX badges', () => {
  assert.equal(formatProjectCodeLabel('prj-cp-0142'), 'CP-0142');
  assert.equal(formatProjectCodeLabel('prj-cp-0197'), 'CP-0197');
  assert.equal(formatProjectCodeLabel('custom-tower-9'), 'CUSTOM-TOWER-9');
});

test('normalizeMahaRera strips formatting and ignores placeholder values', () => {
  assert.equal(normalizeMahaRera('P521-0002-8491'), 'P52100028491');
  assert.equal(normalizeMahaRera(' p52100028491 '), 'P52100028491');
  assert.equal(normalizeMahaRera('Exempt'), '');
  assert.equal(normalizeMahaRera('N/A'), '');
  assert.equal(normalizeMahaRera(''), '');
});

test('exact MahaRERA match flags strongest Same MahaRERA duplicate warning', () => {
  const matches = findLikelyDuplicateProjects(
    {
      projectName: 'New Commercial Tower',
      mahareraNumber: 'p521-0002-8491',
      microMarket: 'Hadapsar',
    },
    EXISTING_PROJECTS
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].project.id, 'prj-cp-0142');
  assert.equal(matches[0].projectCodeLabel, 'CP-0142');
  assert.equal(matches[0].reason, 'Same MahaRERA');
  assert.equal(matches[0].isStrong, true);
});

test('normalized name matching catches Center vs Centre, punctuation, and abbreviations like EBC', () => {
  const matchesCenter = findLikelyDuplicateProjects(
    {
      projectName: 'Epitome Business Center (EBC)',
      mahareraNumber: null,
      microMarket: 'Hadapsar',
    },
    EXISTING_PROJECTS
  );
  assert.equal(matchesCenter.length, 1);
  assert.equal(matchesCenter[0].project.id, 'prj-cp-0142');
  assert.equal(matchesCenter[0].reason, 'Similar Name');
  assert.equal(matchesCenter[0].isStrong, true);

  const matchesAcronym = findLikelyDuplicateProjects(
    {
      projectName: 'EBC Hadapsar',
      microMarket: 'Hadapsar',
    },
    EXISTING_PROJECTS
  );
  assert.equal(matchesAcronym.length, 1);
  assert.equal(matchesAcronym[0].project.id, 'prj-cp-0142');
  assert.equal(matchesAcronym[0].reason, 'Similar Name');
  assert.equal(matchesAcronym[0].isStrong, true);
});

test('distinct phases, towers, wings, Free Zone, and different developers remain separate', () => {
  assert.equal(hasConflictingPhaseOrTower('Gera Imperium Phase 2', 'Gera Imperium Phase 1'), true);
  assert.equal(hasConflictingPhaseOrTower('Panchshil Tech Park Phase II', 'Panchshil Tech Park Phase 1'), true);
  assert.equal(hasConflictingPhaseOrTower('World Trade Center Tower B', 'World Trade Center Tower A'), true);
  assert.equal(hasConflictingPhaseOrTower('EON IT Park', 'EON Free Zone'), true);

  assert.equal(
    findLikelyDuplicateProjects({ projectName: 'Gera Imperium Phase 2', microMarket: 'Kharadi' }, EXISTING_PROJECTS).length,
    0
  );
  assert.equal(
    findLikelyDuplicateProjects({ projectName: 'EON IT Park', microMarket: 'Kharadi' }, EXISTING_PROJECTS).length,
    0
  );
  assert.equal(
    findLikelyDuplicateProjects({ projectName: 'World Trade Center Tower B', microMarket: 'Kharadi' }, EXISTING_PROJECTS).length,
    0
  );
  assert.equal(
    findLikelyDuplicateProjects({ projectName: 'Gera Business Park', microMarket: 'Baner' }, EXISTING_PROJECTS).length,
    0
  );
});

test('ShareIntakeScreen wires 3-step AI-first layout, Attach vs Create tabs, duplicate banner, and safe-area spacing', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ShareIntakeScreen.tsx'),
    'utf8'
  );
  assert.match(src, /Extract Details with Gemini AI/);
  assert.match(src, /Attach to Existing/);
  assert.match(src, /Create New Draft/);
  assert.match(src, /Attach to Existing Instead/);
  assert.match(src, /findLikelyDuplicateProjects/);
  assert.match(src, /env\(safe-area-inset-bottom\)/);
  assert.match(src, /isPublishBlockedByDuplicate/);
  assert.doesNotMatch(src, /2A\. Attach Photos/);
  assert.doesNotMatch(src, /2B\. Create New Draft/);
});

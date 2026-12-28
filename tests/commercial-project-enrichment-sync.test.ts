import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCommercialProjectSyncPlan,
  buildProjectCanonicalSlug,
  isCommercialProjectTabTitle,
  parseCommercialProjectSheetRows,
  type ExistingDbProjectRow,
} from '../scripts/sync-commercial-projects-enrichment.js';

test('isCommercialProjectTabTitle matches only Commercial Projects tab', () => {
  assert.equal(isCommercialProjectTabTitle('Commercial Projects'), true);
  assert.equal(isCommercialProjectTabTitle('TLC Commercial Project Master'), true);
  assert.equal(isCommercialProjectTabTitle('Residential Projects'), false);
  assert.equal(isCommercialProjectTabTitle('CRM Leads'), false);
  assert.equal(isCommercialProjectTabTitle('Broker Directory'), false);
});

test('blank sheet media cells never overwrite existing Supabase media or canonical slug', () => {
  const existing: ExistingDbProjectRow[] = [
    {
      id: 'CP-1001',
      official_name: 'Solitaire Business Hub',
      location: 'Hinjawadi',
      publication_state: 'published',
      archive_reason: null,
      canonical_slug: 'solitaire-business-hub-hinjewadi-legacy',
      merged_into_project_id: null,
      payload: {
        coverImageUrl: 'https://cdn.example.com/sbh-cover.webp',
        brochureUrl: 'https://cdn.example.com/sbh-brochure.pdf',
        hasPrivatePdf: true,
        galleryImages: ['https://cdn.example.com/g1.webp'],
      },
    },
  ];

  const sheetRows = parseCommercialProjectSheetRows([
    ['ID', 'Official Name', 'Locality', 'Developer Name', 'MahaRERA', 'Cover Image URL', 'Brochure URL', 'Highlights'],
    ['CP-1001', 'Solitaire Business Hub', 'Hinjawadi', 'Solitaire Group', 'P52100012345', '', '', 'Grade A, Metro Access'],
  ]);

  const summary = buildCommercialProjectSyncPlan(sheetRows, existing);
  assert.equal(summary.matchedAndUpdated, 1);
  assert.equal(summary.newInserted, 0);
  assert.equal(summary.duplicatesArchived, 0);

  const action = summary.actions[0];
  assert.equal(action.kind, 'update');
  assert.equal(action.nextLocation, 'Hinjewadi');
  assert.equal(action.nextCanonicalSlug, 'solitaire-business-hub-hinjewadi-legacy');
  assert.equal(action.nextPayload?.coverImageUrl, 'https://cdn.example.com/sbh-cover.webp');
  assert.equal(action.nextPayload?.brochureUrl, 'https://cdn.example.com/sbh-brochure.pdf');
  assert.equal(action.nextPayload?.hasPrivatePdf, true);
  assert.deepEqual(action.nextPayload?.galleryImages, ['https://cdn.example.com/g1.webp']);
  assert.equal(action.nextPayload?.reraNumber, 'P52100012345');
  assert.deepEqual(action.nextPayload?.highlights, ['Grade A', 'Metro Access']);
});

test('duplicate merge plans safe property re-point and archive without hard delete', () => {
  const existing: ExistingDbProjectRow[] = [
    {
      id: 'CP-2001',
      official_name: 'Gera Imperium Alpha',
      location: 'Kharadi',
      publication_state: 'published',
      archive_reason: null,
      canonical_slug: 'gera-imperium-alpha-kharadi',
      merged_into_project_id: null,
      payload: {},
    },
    {
      id: 'CP-2099',
      official_name: 'Gera Imperium Alpha Dup',
      location: 'Kharadi',
      publication_state: 'published',
      archive_reason: null,
      canonical_slug: 'gera-imperium-alpha-dup-kharadi',
      merged_into_project_id: null,
      payload: {},
    },
  ];

  const sheetRows = parseCommercialProjectSheetRows([
    ['ID', 'Official Name', 'Locality', 'Status', 'Merged Into'],
    ['CP-2099', 'Gera Imperium Alpha Dup', 'Kharadi', 'merged', 'CP-2001'],
    ['CP-3005', 'Eon Free Zone II', 'Kharadi', 'active', ''],
  ]);

  const summary = buildCommercialProjectSyncPlan(sheetRows, existing);
  assert.equal(summary.duplicatesArchived, 1);
  assert.equal(summary.newInserted, 1);

  const archiveAction = summary.actions.find((a) => a.id === 'CP-2099');
  assert.equal(archiveAction?.kind, 'archive_merge');
  assert.equal(archiveAction?.mergedInto, 'CP-2001');
  assert.equal(archiveAction?.nextPublicationState, 'archived');
  assert.equal(archiveAction?.nextPayload?.publicationState, 'archived');
  assert.equal(archiveAction?.nextPayload?.mergedIntoProjectId, 'CP-2001');

  const insertAction = summary.actions.find((a) => a.id === 'CP-3005');
  assert.equal(insertAction?.kind, 'insert');
  assert.equal(insertAction?.nextCanonicalSlug, buildProjectCanonicalSlug('Eon Free Zone II', 'Kharadi'));
});

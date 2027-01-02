import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCanonicalProjectRow,
  normalizeCanonicalPropertyRow,
  parseSimpleCsv,
  runAutoSyncInventory,
} from '../server/autoSyncInventory.ts';

test('autoSyncInventory: filters strictly Active/Verified commercial rows and keeps Drive URLs & vault contacts isolated', () => {
  const projCsv = [
    'project_id,official_name,locality,division,status,brochure_url,floor_plan_url,developer_rep_phone',
    'CP-0093,World Trade Center Kharadi,Kharadi,Commercial,Active,https://drive.google.com/file/d/abc/view,https://drive.google.com/file/d/xyz/view,9876543210',
    'CP-0410,Panchshil Business Park,Viman Nagar,Commercial,Verified,,,9123456789',
    'TEST-99,Test Tower,Baner,Commercial,Active,,,',
    'CP-900,Draft Tower,Baner,Commercial,Draft,,,',
    'CP-901,Closed Tower,Wakad,Commercial,Closed,,,',
    'CP-902,Residential Height,Kharadi,Residential,Active,,,',
  ].join('\n');

  const parsedProjects = parseSimpleCsv(projCsv);
  assert.equal(parsedProjects.length, 6);

  const normalized = parsedProjects
    .map(normalizeCanonicalProjectRow)
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].id, 'CP-0093');
  assert.equal(normalized[0].brochureUrl, 'https://drive.google.com/file/d/abc/view');
  assert.equal(normalized[0].floorPlanUrl, 'https://drive.google.com/file/d/xyz/view');
  assert.equal(normalized[0].privateContacts.developerRepPhone, '9876543210');
  assert.equal(normalized[1].id, 'CP-0410');

  const propCsv = [
    'property_code,project_id,project_name,location,property_type,transaction_type,carpet_area_sqft,price_or_rent,status,owner_name,owner_phone',
    'TLC-KH-101,CP-0093,World Trade Center Kharadi,Kharadi,Office,Lease,3000,270000,Available,Secret Owner,9988776655',
    'TLC-KH-102,CP-0093,World Trade Center Kharadi,Kharadi,Office,Lease,2000,180000,Archived,Secret Owner,9988776655',
    'TEST-PROP,CP-0093,Test Unit,Kharadi,Office,Lease,1000,90000,Available,Test,9988776655',
    'TLC-PROVISIONAL,CP-0093,Prov Unit,Kharadi,Office,Lease,1000,90000,Provisional,Test,9988776655',
  ].join('\n');

  const normalizedProps = parseSimpleCsv(propCsv)
    .map(normalizeCanonicalPropertyRow)
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
  assert.equal(normalizedProps.length, 1);
  assert.equal(normalizedProps[0].propertyCode, 'TLC-KH-101');
  assert.equal(normalizedProps[0].vaultContacts.ownerPhone, '9988776655');
  assert.ok(!('ownerPhone' in normalizedProps[0]));
});

test('autoSyncInventory: dry-run mode fetches CSV fallback and counts adds/skips without duplicates', async () => {
  const projCsv = [
    'project_id,official_name,locality,status',
    'CP-0093,World Trade Center Kharadi,Kharadi,Active',
    'CP-0093,Duplicate Row,Kharadi,Active',
    'CP-999,Draft Project,Baner,Draft',
  ].join('\n');
  const propCsv = [
    'property_code,project_id,project_name,location,status',
    'TLC-KH-101,CP-0093,World Trade Center Kharadi,Kharadi,Available',
  ].join('\n');

  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('projects')) return new Response(projCsv, { status: 200 });
    return new Response(propCsv, { status: 200 });
  };

  const summary = await runAutoSyncInventory({
    dryRun: true,
    pool: null,
    projectsCsvUrl: 'https://example.local/projects.csv',
    propertiesCsvUrl: 'https://example.local/properties.csv',
    fetchImpl: fakeFetch,
  });
  assert.equal(summary.dryRun, true);
  assert.equal(summary.source, 'csv-export');
  assert.equal(summary.projectsEligible, 1);
  assert.equal(summary.propertiesEligible, 1);
  assert.equal(summary.projectsAdded, 1);
  assert.equal(summary.propertiesAdded, 1);
  assert.equal(summary.skippedCount, 2);
});

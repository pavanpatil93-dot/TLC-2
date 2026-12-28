import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ADDITIVE_MIGRATION_MANIFEST } from '../server/db.js';
import {
  isProjectUnitVaultRole,
  serializeProjectUnitForPublic,
  serializeProjectUnitForVault,
  type ProjectUnitMasterRow,
} from '../server/projectUnitMasterRoute.js';
import { UserRole } from '../src/types/tlc.js';
import {
  ProjectUnitAvailabilityTable,
  type PublicAvailableProjectUnit,
} from '../src/components/ProjectUnitAvailabilityTable.js';

const SAMPLE_ROW: ProjectUnitMasterRow = {
  id: '11111111-1111-4111-8111-111111111111',
  project_id: 'prj-cp-0001',
  wing: 'A',
  floor_label: '6th Floor',
  unit_number: 'A-604-PRIVATE',
  asset_type: 'office',
  transaction_type: 'lease',
  carpet_area_sqft: '2450',
  built_up_area_sqft: '3200',
  asking_rent_psf: '95',
  asking_sale_psf: null,
  furnishing: 'Warm Shell',
  availability_status: 'available',
  owner_name: 'Secret Owner Name',
  owner_phone: '9876543210',
  created_at: '2026-12-28T10:00:00Z',
  updated_at: '2026-12-28T12:00:00Z',
};

test('unit master public serializer strictly strips unit_number, owner_name, and owner_phone', () => {
  const pub = serializeProjectUnitForPublic(SAMPLE_ROW);
  const json = JSON.stringify(pub);

  assert.equal(pub.id, SAMPLE_ROW.id);
  assert.equal(pub.projectId, 'prj-cp-0001');
  assert.equal(pub.wing, 'A');
  assert.equal(pub.floorLabel, '6th Floor');
  assert.equal(pub.carpetAreaSqft, 2450);
  assert.equal(pub.askingRentPsf, 95);
  assert.equal('unitNumber' in pub, false);
  assert.equal('unit_number' in pub, false);
  assert.equal('ownerName' in pub, false);
  assert.equal('owner_name' in pub, false);
  assert.equal('ownerPhone' in pub, false);
  assert.equal('owner_phone' in pub, false);
  assert.equal(json.includes('A-604-PRIVATE'), false);
  assert.equal(json.includes('Secret Owner Name'), false);
  assert.equal(json.includes('9876543210'), false);

  const vault = serializeProjectUnitForVault(SAMPLE_ROW);
  assert.equal(vault.unitNumber, 'A-604-PRIVATE');
  assert.equal(vault.ownerName, 'Secret Owner Name');
  assert.equal(vault.ownerPhone, '9876543210');

  assert.equal(isProjectUnitVaultRole(UserRole.SUPER_ADMIN), true);
  assert.equal(isProjectUnitVaultRole(UserRole.DEVELOPER), true);
  assert.equal(isProjectUnitVaultRole(UserRole.BROKER), false);
  assert.equal(isProjectUnitVaultRole(null), false);
});

test('ADDITIVE_MIGRATION_MANIFEST registers order 21 project unit master migration', () => {
  const entry = ADDITIVE_MIGRATION_MANIFEST.find(
    (m) => m.file === '20261228153000_project_unit_master.sql'
  );
  assert.ok(entry, 'Expected 20261228153000_project_unit_master.sql in ADDITIVE_MIGRATION_MANIFEST');
  assert.equal(entry?.order, 21);
});

test('ProjectUnitAvailabilityTable auto-hides when empty and renders public-safe table in SSR', () => {
  const emptyHtml = renderToStaticMarkup(
    React.createElement(ProjectUnitAvailabilityTable, {
      projectName: 'Gera Imperium Alpha',
      units: [],
    })
  );
  assert.equal(emptyHtml, '');

  const pubUnit: PublicAvailableProjectUnit = serializeProjectUnitForPublic(SAMPLE_ROW);
  const html = renderToStaticMarkup(
    React.createElement(ProjectUnitAvailabilityTable, {
      projectName: 'Gera Imperium Alpha',
      units: [pubUnit],
    })
  );

  assert.ok(html.includes('Available Units'));
  assert.ok(html.includes('6th Floor'));
  assert.ok(html.includes('Wing A'));
  assert.ok(html.includes('2,450 sq.ft'));
  assert.ok(html.includes('Warm Shell'));
  assert.ok(html.includes('Enquire'));
  assert.equal(html.includes('A-604-PRIVATE'), false);
  assert.equal(html.includes('Secret Owner Name'), false);
  assert.equal(html.includes('9876543210'), false);
});

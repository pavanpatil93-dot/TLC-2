import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { UserRole } from '../src/types/tlc.js';
import { canAccessRoute } from '../src/utils/permissions.js';

const root = path.resolve(import.meta.dirname, '..');

test('TLC-DEV03-P003: Developer role accesses TLC Connect without login redirect and wires CP modules', () => {
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'tlc-connect'), true);
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'project-admin'), true);

  const connectScreen = fs.readFileSync(path.join(root, 'src/screens/TlcConnectScreen.tsx'), 'utf8');
  assert.match(connectScreen, /if\s*\(activeAccount\.role === UserRole\.DEVELOPER\)/);
  assert.match(connectScreen, /<DeveloperTlcConnectView/);
  assert.match(connectScreen, /mode="tlc-connect"/);

  const devPanel = fs.readFileSync(path.join(root, 'src/components/DeveloperPartnerPortalPanel.tsx'), 'utf8');
  assert.match(devPanel, /'cp-network'\s*\|\s*'cp-offers'\s*\|\s*'empanelment'(?:\s*\|\s*'performance')?\s*\|\s*'enquiries'/);
});

test('TLC-DEV03-P003: AdminDeveloperSalesApprovalsPanel integrates WhatsApp invitations with approval and project permissions', () => {
  const approvalsPanel = fs.readFileSync(
    path.join(root, 'src/components/AdminDeveloperSalesApprovalsPanel.tsx'),
    'utf8',
  );
  assert.match(approvalsPanel, /tlcApi\.createIntakeInvitation/);
  assert.match(approvalsPanel, /tlcApi\.listIntakeInvitations/);
  assert.match(approvalsPanel, /tlcApi\.revokeIntakeInvitation/);
  assert.match(approvalsPanel, /https:\/\/wa\.me\/\?text=/);
  assert.match(approvalsPanel, /WhatsApp Salesperson &amp; Sourcing Invitations/);
});

test('TLC-DEV03-P003: brokerCollaborationPostgres uses explicit scoped columns and LIMIT 200 (no SELECT *)', () => {
  const pgStore = fs.readFileSync(path.join(root, 'server/brokerCollaborationPostgres.ts'), 'utf8');
  assert.doesNotMatch(pgStore, /SELECT \*/i);
  assert.doesNotMatch(pgStore, /RETURNING \*/i);
  assert.match(pgStore, /COLLAB_COLUMNS/);
  assert.match(pgStore, /DISPUTE_COLUMNS/);
  assert.match(pgStore, /LIMIT 200/);
});

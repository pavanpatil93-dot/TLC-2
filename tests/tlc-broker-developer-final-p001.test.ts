import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canAccessRoute, canAccessTlcConnect } from '../src/utils/permissions';
import { UserRole } from '../src/types/tlc';

test('TLC-DEV03-PORTAL-CRITICAL-P001: Developer can access TLC Connect and My Projects when Active, blocked when Suspended', () => {
  assert.equal(canAccessTlcConnect(UserRole.DEVELOPER, 'Active'), true);
  assert.equal(canAccessTlcConnect(UserRole.DEVELOPER, 'Suspended'), false);
  assert.equal(canAccessTlcConnect(UserRole.BROKER, 'Active'), true);
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'project-admin'), true);
});

test('TLC-DEV03-PORTAL-CRITICAL-P001: DeveloperProjectsWorkspace and SuperAdminApprovalsCenter are wired', () => {
  const devProjectsPath = path.resolve('src/components/DeveloperProjectsWorkspace.tsx');
  const superAdminPath = path.resolve('src/components/SuperAdminApprovalsCenter.tsx');
  const appPath = path.resolve('src/App.tsx');
  const settingsPath = path.resolve('src/screens/SettingsScreen.tsx');

  assert.equal(fs.existsSync(devProjectsPath), true);
  assert.equal(fs.existsSync(superAdminPath), true);

  const appSrc = fs.readFileSync(appPath, 'utf8');
  assert.match(appSrc, /DeveloperProjectsWorkspace/);

  const settingsSrc = fs.readFileSync(settingsPath, 'utf8');
  assert.match(settingsSrc, /SuperAdminApprovalsCenter/);
});

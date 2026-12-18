import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessRoute } from '../src/utils/permissions.ts';
import { createShortsFeedController } from '../src/features/shorts/shortsFeedController.mjs';
import { buildPublicGeography } from '../src/utils/publicGeography.ts';

test('DEV2 public routes are accessible to Guest while internal CRM/upload remain restricted', () => {
  const publicRoutes = ['dashboard', 'explore', 'projects', 'flex', 'shorts', 'services', 'saved'] as const;
  for (const r of publicRoutes) {
    assert.equal(canAccessRoute('Guest', r), true, `Expected Guest access for ${r}`);
  }
  const restrictedRoutes = ['crm', 'upload', 'pipeline'] as const;
  for (const r of restrictedRoutes) {
    assert.equal(canAccessRoute('Guest', r), false, `Expected Guest blocked for ${r}`);
  }
});

test('ShortsFeedController lifecycle transitions cleanly from idle and supports cancel()', async () => {
  const controller = createShortsFeedController(async () => ({ items: [], nextCursor: null }));
  assert.equal(controller.getSnapshot().status, 'idle');
  await controller.refresh();
  assert.notEqual(controller.getSnapshot().status, 'idle');
  controller.cancel();
});

test('GeographicDiscovery buildPublicGeography returns empty summary safely when no coordinates exist', () => {
  const summary = buildPublicGeography([], [], []);
  assert.deepEqual(summary.groups, []);
  assert.deepEqual(summary.markets, []);
  assert.equal(summary.recordedCount, 0);
});

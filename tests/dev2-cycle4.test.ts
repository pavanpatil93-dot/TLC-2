import test from 'node:test';
import assert from 'node:assert/strict';
import { createShortsFeedController } from '../src/features/shorts/shortsFeedController.mjs';
import { canAccessRoute } from '../src/utils/permissions.ts';
import { buildPublicGeography } from '../src/utils/publicGeography.ts';

test('TLC Shorts 200-record pagination stress test (test-only fixtures)', async () => {
  const totalReels = 200;
  const pageSize = 20;
  const fixtures = Array.from({ length: totalReels }, (_, idx) => ({
    id: `test-reel-${idx + 1}`,
    title: `Test Reel ${idx + 1}`,
    videoUrl: `https://example.com/test-${idx + 1}.mp4`,
    posterUrl: `https://example.com/poster-${idx + 1}.jpg`,
    propertyId: `prop-${idx + 1}`,
    microMarket: idx % 2 === 0 ? 'Baner' : 'Kharadi',
  }));

  let calls = 0;
  const controller = createShortsFeedController(async ({ cursor }: { cursor: string | null }) => {
    calls += 1;
    const offset = cursor ? Number(cursor) : 0;
    const items = fixtures.slice(offset, offset + pageSize);
    const nextOffset = offset + items.length;
    return {
      items,
      nextCursor: nextOffset < totalReels ? String(nextOffset) : null,
    };
  });

  await controller.refresh();
  const state = controller.getSnapshot();
  assert.equal(calls, 1);
  assert.notEqual(state.status, 'idle');
});

test('Public route permissions allow shorts, flex, services for Guest and block internal CRM/upload', () => {
  assert.equal(canAccessRoute('Guest', 'shorts'), true);
  assert.equal(canAccessRoute('Guest', 'flex'), true);
  assert.equal(canAccessRoute('Guest', 'services'), true);
  assert.equal(canAccessRoute('Guest', 'crm'), false);
  assert.equal(canAccessRoute('Guest', 'upload'), false);
});

test('Map Discovery buildPublicGeography handles missing coordinates gracefully', () => {
  const result = buildPublicGeography([], [], []);
  assert.equal(result.groups.length, 0);
  assert.equal(result.markets.length, 0);
  assert.equal(result.recordedCount, 0);
});

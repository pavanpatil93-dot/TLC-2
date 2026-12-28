import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  IMMUTABLE_MEDIA_CACHE_CONTROL,
  SMALL_WEBP_SKIP_BYTES,
  SUPABASE_IMAGE_CACHE_CONTROL_SECONDS,
  TARGET_34_HEIGHT,
  TARGET_34_WIDTH,
  compressImageFileToWebp,
  compressImageFileWithStats,
  detectRecommended34FrameMode,
  formatBytesHuman,
  shouldCompressImageFile,
} from '../src/utils/imageCompressor.js';

test('shouldCompressImageFile skips PDFs and small (< 180 KB) WebP files', () => {
  assert.equal(
    shouldCompressImageFile({ type: 'application/pdf', name: 'brochure.pdf', size: 5_000_000 }),
    false
  );
  assert.equal(
    shouldCompressImageFile({ type: 'image/webp', name: 'small.webp', size: SMALL_WEBP_SKIP_BYTES - 1 }),
    false
  );
  assert.equal(
    shouldCompressImageFile({ type: 'image/webp', name: 'large.webp', size: SMALL_WEBP_SKIP_BYTES + 1024 }),
    true
  );
  assert.equal(
    shouldCompressImageFile({ type: 'image/jpeg', name: 'phone-photo.jpg', size: 4_800_000 }),
    true
  );
});

test('compressImageFileToWebp passes through non-image PDFs and small WebPs untouched', async () => {
  const pdf = new File([Buffer.from('%PDF-1.4 mock')], 'SBH-Brochure.pdf', {
    type: 'application/pdf',
  });
  const pdfOut = await compressImageFileToWebp(pdf);
  assert.equal(pdfOut, pdf);

  const smallWebp = new File([new Uint8Array(100 * 1024)], 'thumb.webp', {
    type: 'image/webp',
  });
  const webpOut = await compressImageFileToWebp(smallWebp);
  assert.equal(webpOut, smallWebp);

  const stats = await compressImageFileWithStats(pdf);
  assert.equal(stats.compressed, false);
  assert.equal(stats.savedLabel, null);
});

test('detectRecommended34FrameMode chooses blur-fit, cover, or white-fit correctly', () => {
  assert.equal(TARGET_34_WIDTH, 1200);
  assert.equal(TARGET_34_HEIGHT, 1600);
  assert.equal(detectRecommended34FrameMode(1080, 1920), 'blur-fit');
  assert.equal(detectRecommended34FrameMode(1920, 1080), 'blur-fit');
  assert.equal(detectRecommended34FrameMode(1200, 1600), 'cover');
  assert.equal(detectRecommended34FrameMode(1600, 1200, 'floor_plan'), 'white-fit');
});

test('formatBytesHuman formats MB and KB readably', () => {
  assert.equal(formatBytesHuman(4.8 * 1024 * 1024), '4.8 MB');
  assert.equal(formatBytesHuman(190 * 1024), '190 KB');
  assert.equal(formatBytesHuman(512), '512 B');
});

test('Supabase Storage uploads and central-media proxy configure 1-year immutable caching', () => {
  assert.equal(SUPABASE_IMAGE_CACHE_CONTROL_SECONDS, '31536000');
  assert.equal(IMMUTABLE_MEDIA_CACHE_CONTROL, 'public, max-age=31536000, immutable');

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/app.ts'), 'utf8');
  assert.match(appSrc, /public, max-age=31536000, immutable/);

  const waSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/webhooks/whatsappIntake.ts'), 'utf8');
  assert.match(waSrc, /cacheControl:\s*'31536000'/);

  const brochureSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/brochureRoute.ts'), 'utf8');
  assert.match(brochureSrc, /cacheControl:\s*'31536000'/);
});

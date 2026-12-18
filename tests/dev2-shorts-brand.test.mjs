import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const styles = readFileSync(new URL('../src/features/shorts/shortsFeed.css', import.meta.url), 'utf8');

test('Shorts public visual identity matches TLC white, charcoal and orange', () => {
  assert.match(styles, /--shorts-bg:#fff/);
  assert.match(styles, /--shorts-card:#fff/);
  assert.match(styles, /--shorts-ink:#20272c/);
  assert.match(styles, /background:#e96932;color:#fff;border-color:#e96932/);
});

test('Shorts mobile categories are scrollable and tap targets remain accessible', () => {
  assert.match(styles, /min-height:44px/);
  assert.match(styles, /\.tlc-shorts__filters\{flex-wrap:nowrap;overflow-x:auto/);
  assert.match(styles, /safe-area-inset-bottom/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
});

test('Video poster and consent keep readable text contrast', () => {
  assert.match(styles, /\.tlc-shorts__poster .tlc-shorts__provider,\.tlc-shorts__poster p\{color:#eef1f3\}/);
  assert.match(styles, /\.tlc-shorts__poster button:not\(:disabled\)\{color:#fff/);
  assert.match(styles, /\.tlc-shorts__consent\{[^}]*color:#eef1f3/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  hashPassword,
  signLocalJwt,
  verifyLocalJwt,
  verifyPassword,
} from '../server/localAuth.ts';
import {
  createSignedPrivateUploadUrl,
  deleteLocalUpload,
  readLocalUpload,
  saveLocalUpload,
  verifySignedPrivateUploadToken,
} from '../server/storageLocal.ts';

test('Hostinger local auth: scrypt hash/verify and HMAC JWT sign/verify work without Supabase', () => {
  const hash = hashPassword('StrongPass!2027');
  assert.ok(hash.startsWith('scrypt:'));
  assert.equal(verifyPassword('StrongPass!2027', hash), true);
  assert.equal(verifyPassword('WrongPass', hash), false);

  const { token } = signLocalJwt({
    sub: 'user-123',
    email: 'admin@theleasingcompany.in',
    role: 'Super Administrator',
    sid: 'sess-1',
    ttlSeconds: 300,
  });
  const decoded = verifyLocalJwt(token);
  assert.ok(decoded);
  assert.equal(decoded.sub, 'user-123');
  assert.equal(decoded.email, 'admin@theleasingcompany.in');
  assert.equal(verifyLocalJwt(token + 'x'), null);
});

test('Hostinger local storage: save/read/delete and HMAC signed private PDF URLs work without Supabase', async () => {
  const rel = 'test-hostinger-unit/sample.pdf';
  const payload = Buffer.from('%PDF-1.4 hostinger test');
  const saved = await saveLocalUpload(rel, payload);
  assert.equal(saved.publicUrl, `/uploads/${rel}`);

  const readBack = await readLocalUpload(rel);
  assert.ok(readBack);
  assert.equal(readBack.toString('utf8'), payload.toString('utf8'));

  const signed = createSignedPrivateUploadUrl(rel, 120);
  const url = new URL(signed, 'https://www.theleasingcompany.in');
  const pathParam = url.searchParams.get('path') || '';
  const expParam = url.searchParams.get('exp') || '';
  const sigParam = url.searchParams.get('sig') || '';
  assert.equal(verifySignedPrivateUploadToken(pathParam, expParam, sigParam), true);
  assert.equal(verifySignedPrivateUploadToken(pathParam, '1', sigParam), false);

  await deleteLocalUpload(rel);
  assert.equal(await readLocalUpload(rel), null);
});

test('package.json has zero @supabase/* dependencies and Hostinger PM2 config exists', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const allDeps = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) });
  assert.ok(!allDeps.some((d) => d.startsWith('@supabase/')));
  assert.ok(fs.existsSync('ecosystem.config.cjs'));
  assert.ok(fs.existsSync('.env.example'));
  const pm2 = fs.readFileSync('ecosystem.config.cjs', 'utf8');
  assert.match(pm2, /\/opt\/tlc-2/);
  assert.match(pm2, /tlc-2/);
  assert.match(pm2, /\/opt\/tlc-uploads/);
});

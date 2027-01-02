import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';

export const DEFAULT_LOCAL_UPLOADS_DIR = '/opt/tlc-uploads';

function resolveSigningSecret(): string {
  const envSecret = (
    process.env.TLC_SESSION_SECRET ||
    process.env.JWT_SECRET ||
    ''
  ).trim();
  if (envSecret) return envSecret;
  return 'tlc-local-dev-ephemeral-signing-key';
}

export function getLocalUploadsRoot(): string {
  const configured = (process.env.TLC_UPLOADS_DIR || DEFAULT_LOCAL_UPLOADS_DIR).trim();
  try {
    fs.mkdirSync(configured, { recursive: true });
    return configured;
  } catch {
    const fallback = path.resolve(process.cwd(), 'uploads');
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

export function sanitizeUploadSubpath(rawSubpath: string): string {
  const normalized = String(rawSubpath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\.\.(\/|$)/g, '')
    .replace(/[^a-zA-Z0-9._\-/]/g, '_');
  if (!normalized || normalized.includes('..') || normalized.startsWith('/')) {
    throw new Error('Invalid upload path.');
  }
  return normalized;
}

export function resolveSafeDiskPath(subpath: string): { root: string; safeRel: string; absPath: string } {
  const root = path.resolve(getLocalUploadsRoot());
  const safeRel = sanitizeUploadSubpath(subpath);
  const absPath = path.resolve(root, safeRel);
  if (absPath !== root && !absPath.startsWith(root + path.sep)) {
    throw new Error('Upload path escapes root directory.');
  }
  return { root, safeRel, absPath };
}

export async function saveLocalUpload(
  subpath: string,
  buffer: Buffer
): Promise<{ objectPath: string; publicUrl: string; absPath: string }> {
  const { safeRel, absPath } = resolveSafeDiskPath(subpath);
  await fs.promises.mkdir(path.dirname(absPath), { recursive: true });
  await fs.promises.writeFile(absPath, buffer);
  return {
    objectPath: safeRel,
    publicUrl: getPublicLocalUploadUrl(safeRel),
    absPath,
  };
}

export async function readLocalUpload(subpath: string): Promise<Buffer | null> {
  const { absPath } = resolveSafeDiskPath(subpath);
  try {
    return await fs.promises.readFile(absPath);
  } catch {
    return null;
  }
}

export async function deleteLocalUpload(subpath: string): Promise<void> {
  const { absPath } = resolveSafeDiskPath(subpath);
  await fs.promises.rm(absPath, { force: true }).catch(() => {});
}

export function getPublicLocalUploadUrl(subpath: string): string {
  const safeRel = sanitizeUploadSubpath(subpath);
  const baseUrl = (process.env.MEDIA_BASE_URL || '').trim().replace(/\/+$/, '');
  return baseUrl ? `${baseUrl}/${safeRel}` : `/uploads/${safeRel}`;
}

export function createSignedPrivateUploadUrl(
  subpath: string,
  expiresInSeconds = 300
): string {
  const safeRel = sanitizeUploadSubpath(subpath);
  const exp = Math.floor(Date.now() / 1000) + Math.max(30, Math.min(3600, expiresInSeconds));
  const payload = `${safeRel}:${exp}`;
  const sig = crypto
    .createHmac('sha256', resolveSigningSecret())
    .update(payload)
    .digest('hex');
  return `/api/uploads/private?path=${encodeURIComponent(safeRel)}&exp=${exp}&sig=${sig}`;
}

export function verifySignedPrivateUploadToken(
  subpath: string,
  expRaw: string,
  sigRaw: string
): boolean {
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  if (!sigRaw || !/^[0-9a-f]{64}$/i.test(sigRaw)) return false;
  let safeRel = '';
  try {
    safeRel = sanitizeUploadSubpath(subpath);
  } catch {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', resolveSigningSecret())
    .update(`${safeRel}:${exp}`)
    .digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(sigRaw, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const MIME_BY_EXT: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

export function createLocalUploadsRouter(): Router {
  const router = Router();

  // Short-lived HMAC-signed download route for private brochure PDFs
  router.get('/api/uploads/private', async (req: Request, res: Response) => {
    const rawPath = String(req.query.path || '');
    const exp = String(req.query.exp || '');
    const sig = String(req.query.sig || '');
    if (!verifySignedPrivateUploadToken(rawPath, exp, sig)) {
      res.status(403).json({ ok: false, message: 'Invalid or expired download link.' });
      return;
    }
    try {
      const { absPath, safeRel } = resolveSafeDiskPath(rawPath);
      const data = await fs.promises.readFile(absPath);
      const ext = path.extname(safeRel).toLowerCase();
      res
        .status(200)
        .set({
          'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream',
          'Cache-Control': 'private, no-store',
          'Content-Disposition': `inline; filename="${path.basename(safeRel)}"`,
        })
        .send(data);
    } catch {
      res.status(404).json({ ok: false, message: 'File not found.' });
    }
  });

  // Public local disk media route under /uploads/* (blocks private-* paths)
  router.get('/uploads/{*splat}', async (req: Request, res: Response) => {
    const rawSplat = req.params.splat;
    const rel = Array.isArray(rawSplat) ? rawSplat.join('/') : String(rawSplat || '');
    if (!rel || /^private[-/]/i.test(rel) || rel.includes('/private-')) {
      res.status(403).json({ ok: false, message: 'Access denied.' });
      return;
    }
    try {
      const { absPath, safeRel } = resolveSafeDiskPath(rel);
      const data = await fs.promises.readFile(absPath);
      const ext = path.extname(safeRel).toLowerCase();
      res
        .status(200)
        .set({
          'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream',
          'Cache-Control': 'public, max-age=31536000, immutable',
        })
        .send(data);
    } catch {
      res.status(404).end();
    }
  });

  return router;
}

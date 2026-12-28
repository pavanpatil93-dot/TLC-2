import { Router, type Request, type Response } from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import type { Pool } from 'pg';
import { UserRole, type DirectoryProject } from '../src/types/tlc.js';
import type { ServerRuntimeConfig } from './config.js';
import type { AuthenticatedPrincipal } from './roles.js';
import { resolveProjectBySlugOrId } from './seo/projectSlugs.js';
import { generateTlcLeadTag, normalizeIndianMobile } from './leadsRoute.js';

const execFileAsync = promisify(execFile);

export const MAX_BROCHURE_PAGES = 15;
export const BROCHURE_SIGNED_URL_TTL_SECONDS = 600; // 10 minutes
const DEFAULT_STORAGE_BUCKET = 'tlc-media';

export interface BrochurePageRecord {
  pageNumber: number;
  imageUrl: string;
}

export interface ProjectBrochureBundle {
  projectId: string;
  pages: BrochurePageRecord[];
  pageCount: number;
  privatePdfPath: string;
  updatedAt: string;
}

export function capBrochurePages<T extends { pageNumber?: number }>(
  pages: readonly T[],
  maxPages = MAX_BROCHURE_PAGES
): T[] {
  return [...pages]
    .filter((p) => p && typeof p === 'object')
    .sort((a, b) => Number(a.pageNumber ?? 0) - Number(b.pageNumber ?? 0))
    .slice(0, maxPages);
}

function isMissingRelationError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === '42P01' || code === '42703';
}

function isStaffOrAuthorizedUploader(role?: UserRole | string | null): boolean {
  return (
    role === UserRole.SUPER_ADMIN ||
    role === UserRole.ADMIN ||
    role === UserRole.COMMERCIAL_MANAGER ||
    role === UserRole.INVENTORY_MANAGER ||
    role === UserRole.SALES_EXECUTIVE ||
    role === UserRole.DEVELOPER ||
    role === 'developer_rep'
  );
}

function decodeBase64DataUrl(
  input: string
): { buffer: Buffer; mimeType: string } | null {
  const trimmed = String(input || '').trim();
  const match = trimmed.match(/^data:([^;]+);base64,([\s\S]+)$/i);
  if (!match) return null;
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) return null;
  return { buffer, mimeType: match[1].toLowerCase() };
}

/**
 * Optional local CLI PDF-to-WebP/PNG fallback when `pdftoppm` is present on host.
 * Never throws; returns [] + warning if local CLI tools are absent.
 */
export async function tryConvertPdfBufferWithLocalTools(
  pdfBuffer: Buffer
): Promise<{ pages: Array<{ pageNumber: number; dataUrl: string }>; warning?: string }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlc-brochure-'));
  const pdfPath = path.join(tmpDir, 'input.pdf');
  try {
    fs.writeFileSync(pdfPath, pdfBuffer);
    await execFileAsync(
      'pdftoppm',
      ['-png', '-r', '144', '-f', '1', '-l', String(MAX_BROCHURE_PAGES), '-scale-to-x', '1400', '-scale-to-y', '-1', pdfPath, path.join(tmpDir, 'page')],
      { timeout: 25000 }
    );
    const files = fs
      .readdirSync(tmpDir)
      .filter((f) => /^page-\d+\.png$/i.test(f))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .slice(0, MAX_BROCHURE_PAGES);

    const pages: Array<{ pageNumber: number; dataUrl: string }> = [];
    for (let i = 0; i < files.length; i += 1) {
      const fullPath = path.join(tmpDir, files[i]);
      const buf = fs.readFileSync(fullPath);
      pages.push({
        pageNumber: i + 1,
        dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
      });
    }
    return { pages };
  } catch {
    return {
      pages: [],
      warning:
        'Server-side pdftoppm conversion unavailable; PDF stored privately without preview images.',
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export interface BrochureStorageAdapter {
  uploadPublicPage(
    projectId: string,
    pageNumber: number,
    buffer: Buffer,
    contentType: string
  ): Promise<string>;
  uploadPrivatePdf(projectId: string, buffer: Buffer): Promise<string>;
  createSignedPdfUrl(
    privatePdfPath: string,
    expiresInSeconds: number
  ): Promise<string>;
}

function createSupabaseStorageAdapter(
  config: ServerRuntimeConfig
): BrochureStorageAdapter | null {
  const url = config.supabaseUrl?.trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.TLC_SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  if (!url || !key || url.includes('example.supabase.co')) return null;

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const bucket = process.env.TLC_STORAGE_BUCKET?.trim() || DEFAULT_STORAGE_BUCKET;

  return {
    async uploadPublicPage(projectId, pageNumber, buffer, contentType) {
      const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const ext = contentType.includes('webp') ? 'webp' : 'png';
      const objectPath = `${safeId}/brochure-pages/page-${String(pageNumber).padStart(2, '0')}.${ext}`;
      const { error } = await client.storage.from(bucket).upload(objectPath, buffer, {
        contentType,
        upsert: true,
        cacheControl: '31536000',
      });
      if (error) throw new Error(error.message);
      const { data } = client.storage.from(bucket).getPublicUrl(objectPath);
      return data.publicUrl;
    },
    async uploadPrivatePdf(projectId, buffer) {
      const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const objectPath = `private-brochures/${safeId}/brochure.pdf`;
      const { error } = await client.storage.from(bucket).upload(objectPath, buffer, {
        contentType: 'application/pdf',
        upsert: true,
      });
      if (error) throw new Error(error.message);
      return objectPath;
    },
    async createSignedPdfUrl(privatePdfPath, expiresInSeconds) {
      const { data, error } = await client.storage
        .from(bucket)
        .createSignedUrl(privatePdfPath, expiresInSeconds);
      if (error || !data?.signedUrl) {
        throw new Error(error?.message || 'Failed to generate signed brochure URL.');
      }
      return data.signedUrl;
    },
  };
}

export function createBrochureRouter(deps: {
  pool?: Pool | null;
  config: ServerRuntimeConfig;
  resolvePrincipal: (req: Request) => Promise<AuthenticatedPrincipal | null>;
  loadProjects: () => Promise<DirectoryProject[]>;
  storageOverride?: BrochureStorageAdapter;
  onBrochureInquiry?: (inquiry: {
    inquiryId: string;
    source: 'brochure_download';
    projectId: string;
    projectName: string;
    userId: string;
    name: string;
    email: string;
    phone: string;
    timestamp: string;
  }) => Promise<void> | void;
}): Router {
  const router = Router();
  const inMemoryBundles = new Map<string, ProjectBrochureBundle>();
  const recentMemberInquiries = new Map<
    string,
    { inquiryId: string; tlcTag: string; createdAtMs: number }
  >();
  const BROCHURE_INQUIRY_DEDUPE_MS = 24 * 60 * 60 * 1000;
  const storage = deps.storageOverride ?? createSupabaseStorageAdapter(deps.config);

  const loadBundle = async (projectId: string): Promise<ProjectBrochureBundle | null> => {
    if (deps.pool) {
      try {
        const res = await deps.pool.query<{
          page_number: number;
          image_url: string;
          private_pdf_path: string;
          page_count: number;
          updated_at: string;
        }>(
          `SELECT page_number, image_url, private_pdf_path, page_count, updated_at::text
           FROM public.project_brochure_pages
           WHERE project_id = $1
           ORDER BY page_number ASC
           LIMIT $2`,
          [projectId, MAX_BROCHURE_PAGES]
        );
        if (res.rows.length > 0) {
          return {
            projectId,
            pages: res.rows.map((r) => ({
              pageNumber: Number(r.page_number),
              imageUrl: String(r.image_url),
            })),
            pageCount: Number(res.rows[0].page_count || res.rows.length),
            privatePdfPath: String(res.rows[0].private_pdf_path || ''),
            updatedAt: String(res.rows[0].updated_at || new Date().toISOString()),
          };
        }
      } catch (err) {
        if (!isMissingRelationError(err)) {
          // Fall back to memory
        }
      }
    }
    return inMemoryBundles.get(projectId) ?? null;
  };

  const saveBundle = async (bundle: ProjectBrochureBundle): Promise<void> => {
    inMemoryBundles.set(bundle.projectId, bundle);
    if (!deps.pool) return;
    try {
      await deps.pool.query(`DELETE FROM public.project_brochure_pages WHERE project_id = $1`, [
        bundle.projectId,
      ]);
      for (const page of bundle.pages) {
        await deps.pool.query(
          `INSERT INTO public.project_brochure_pages
             (project_id, page_number, image_url, private_pdf_path, page_count)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            bundle.projectId,
            page.pageNumber,
            page.imageUrl,
            bundle.privatePdfPath,
            bundle.pageCount,
          ]
        );
      }
    } catch (err) {
      if (!isMissingRelationError(err)) {
        // Non-fatal fallback
      }
    }
  };

  // Public preview pages endpoint: NEVER exposes raw privatePdfPath
  router.get('/api/public/projects/:slug/brochure-pages', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'public, max-age=60');
    try {
      const projects = await deps.loadProjects().catch(() => []);
      const resolved = resolveProjectBySlugOrId(projects, String(req.params.slug || ''));
      const projectId = resolved?.project.id || String(req.params.slug || '').trim();
      const bundle = await loadBundle(projectId);
      if (!bundle || (bundle.pages.length === 0 && !bundle.privatePdfPath)) {
        res.status(200).json({ ok: true, pages: [], pageCount: 0, hasPrivatePdf: false });
        return;
      }
      res.status(200).json({
        ok: true,
        pages: bundle.pages,
        pageCount: bundle.pageCount,
        hasPrivatePdf: Boolean(bundle.privatePdfPath),
      });
    } catch {
      res.status(200).json({ ok: true, pages: [], pageCount: 0, hasPrivatePdf: false });
    }
  });

  // Admin / authorized upload: stores private PDF + up to 15 WebP preview pages
  router.post('/api/admin/projects/:id/brochure', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!principal || principal.status !== 'Active' || !isStaffOrAuthorizedUploader(principal.role)) {
      res.status(403).json({ ok: false, message: 'Authorized TLC team access required.' });
      return;
    }

    const projectId = String(req.params.id || '').trim();
    if (!projectId) {
      res.status(400).json({ ok: false, message: 'Project ID is required.' });
      return;
    }

    const body = (req.body ?? {}) as {
      pdfDataUrl?: string;
      pages?: Array<{ pageNumber?: number; dataUrl?: string }>;
    };

    let privatePdfPath = '';
    let conversionWarning: string | undefined;

    const rawPdf = typeof body.pdfDataUrl === 'string' ? decodeBase64DataUrl(body.pdfDataUrl) : null;
    if (rawPdf) {
      if (storage) {
        try {
          privatePdfPath = await storage.uploadPrivatePdf(projectId, rawPdf.buffer);
        } catch {
          privatePdfPath = `private-brochures/${projectId}/brochure.pdf`;
        }
      } else {
        privatePdfPath = `private-brochures/${projectId}/brochure.pdf`;
      }
    }

    const incomingPages = Array.isArray(body.pages)
      ? body.pages
          .filter((p) => typeof p?.dataUrl === 'string' && p.dataUrl.trim())
          .map((p, idx) => ({
            pageNumber: Number(p.pageNumber || idx + 1),
            dataUrl: String(p.dataUrl),
          }))
      : [];

    let candidatePages = capBrochurePages(incomingPages, MAX_BROCHURE_PAGES);
    if (candidatePages.length === 0 && rawPdf) {
      const converted = await tryConvertPdfBufferWithLocalTools(rawPdf.buffer);
      candidatePages = capBrochurePages(converted.pages, MAX_BROCHURE_PAGES);
      if (converted.warning) conversionWarning = converted.warning;
    }

    const persistedPages: BrochurePageRecord[] = [];
    for (let i = 0; i < candidatePages.length; i += 1) {
      const p = candidatePages[i];
      const pageNumber = i + 1;
      const decoded = decodeBase64DataUrl(p.dataUrl);
      let imageUrl = p.dataUrl;
      if (decoded && storage) {
        try {
          imageUrl = await storage.uploadPublicPage(
            projectId,
            pageNumber,
            decoded.buffer,
            decoded.mimeType
          );
        } catch {
          // Graceful fallback if storage upload fails
        }
      }
      persistedPages.push({ pageNumber, imageUrl });
    }

    const bundle: ProjectBrochureBundle = {
      projectId,
      pages: persistedPages,
      pageCount: persistedPages.length,
      privatePdfPath,
      updatedAt: new Date().toISOString(),
    };
    await saveBundle(bundle);

    res.status(200).json({
      ok: true,
      projectId,
      pages: persistedPages,
      pageCount: persistedPages.length,
      hasPrivatePdf: Boolean(privatePdfPath),
      ...(conversionWarning ? { conversionWarning } : {}),
    });
  });

  // Gated Full PDF Download: requires active TLC session OR valid lead capture (TLC-TAG-XXXX)
  router.post('/api/projects/:slug/brochure-download', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    const isLoggedInMember = Boolean(principal && principal.status === 'Active');

    const body = (req.body ?? {}) as {
      name?: unknown;
      phone?: unknown;
      company?: unknown;
      tlcTag?: unknown;
    };

    let tlcTag = typeof body.tlcTag === 'string' && /^TLC-TAG-[A-Z0-9]{4,}$/i.test(body.tlcTag.trim())
      ? body.tlcTag.trim().toUpperCase()
      : '';

    const projects = await deps.loadProjects().catch(() => []);
    const resolved = resolveProjectBySlugOrId(projects, String(req.params.slug || ''));
    const projectId = resolved?.project.id || String(req.params.slug || '').trim();
    const projectName = resolved?.project.officialName || projectId;
    const microMarket = resolved?.project.locality || '';

    let inquiryId = '';
    let deduplicated = false;
    const bundle = await loadBundle(projectId);

    if (!isLoggedInMember) {
      const hasAnyLeadInput = Boolean(
        String(body.name || '').trim() || String(body.phone || '').trim()
      );
      if (!hasAnyLeadInput) {
        res.status(401).json({
          ok: false,
          code: 'LOGIN_REQUIRED',
          message: 'Please log in to download the full PDF brochure.',
        });
        return;
      }

      const clientName = String(body.name || '').trim();
      const phone = normalizeIndianMobile(body.phone);
      if (clientName.length < 2 || !phone) {
        res.status(400).json({
          ok: false,
          message: 'Valid name (min 2 characters) and 10-digit mobile number are required.',
        });
        return;
      }

      if (!bundle || !bundle.privatePdfPath) {
        res.status(404).json({
          ok: false,
          message: 'Original PDF brochure is not yet uploaded for this project.',
        });
        return;
      }

      if (!tlcTag) tlcTag = generateTlcLeadTag();
      inquiryId = tlcTag;
      if (deps.pool) {
        try {
          const ins = await deps.pool.query<{ id: string }>(
            `INSERT INTO public.tlc_leads (
               tlc_tag, project_id, project_name, micro_market, page_url,
               requirement_type, carpet_area_band, fit_out, client_name, phone, intent, status
             )
             VALUES ($1,$2,$3,$4,$5,'Lease','Brochure Download','Furnished',$6,$7,'brochure_download','New')
             ON CONFLICT (tlc_tag) DO NOTHING
             RETURNING id::text`,
            [
              tlcTag,
              projectId,
              projectName,
              microMarket,
              `/projects/${encodeURIComponent(String(req.params.slug || ''))}`,
              clientName,
              phone,
            ]
          );
          if (ins.rows[0]?.id) inquiryId = ins.rows[0].id;
        } catch {
          // Non-fatal fallback
        }
      }
    } else {
      if (!bundle || !bundle.privatePdfPath) {
        res.status(404).json({
          ok: false,
          message: 'Original PDF brochure is not yet uploaded for this project.',
        });
        return;
      }

      const pAny = principal as {
        userId?: string;
        id?: string;
        email?: string;
        name?: string;
        fullName?: string;
        phone?: string;
        mobile?: string;
      };
      const memberUserId = String(pAny?.userId || pAny?.id || pAny?.email || 'member').trim();
      const memberName = String(pAny?.fullName || pAny?.name || pAny?.email || 'TLC Member').trim();
      const memberEmail = String(pAny?.email || '').trim();
      const memberPhone =
        normalizeIndianMobile(pAny?.phone || pAny?.mobile || '') ||
        String(pAny?.phone || pAny?.mobile || '').trim();
      const dedupeKey = `${memberUserId}:${projectId}`;
      const nowMs = Date.now();
      const cached = recentMemberInquiries.get(dedupeKey);

      if (cached && nowMs - cached.createdAtMs < BROCHURE_INQUIRY_DEDUPE_MS) {
        inquiryId = cached.inquiryId;
        tlcTag = cached.tlcTag;
        deduplicated = true;
      } else {
        let existingDbId: string | null = null;
        let existingDbTag: string | null = null;
        if (deps.pool) {
          try {
            const existing = await deps.pool.query<{ id: string; tlc_tag: string }>(
              `SELECT id::text, tlc_tag
               FROM public.tlc_leads
               WHERE project_id = $1
                 AND intent = 'brochure_download'
                 AND created_at >= NOW() - INTERVAL '24 hours'
                 AND (
                   ($2 <> '' AND phone = $2)
                   OR ($3 <> '' AND LOWER(client_name) = LOWER($3))
                 )
               ORDER BY created_at DESC
               LIMIT 1`,
              [projectId, memberPhone, memberName]
            );
            if (existing.rows[0]?.id) {
              existingDbId = existing.rows[0].id;
              existingDbTag = existing.rows[0].tlc_tag;
            }
          } catch {
            // Non-fatal fallback
          }
        }

        if (existingDbId) {
          inquiryId = existingDbId;
          tlcTag = existingDbTag || tlcTag || generateTlcLeadTag();
          deduplicated = true;
          recentMemberInquiries.set(dedupeKey, {
            inquiryId,
            tlcTag,
            createdAtMs: nowMs,
          });
        } else {
          if (!tlcTag) tlcTag = generateTlcLeadTag();
          inquiryId = tlcTag;
          if (deps.pool) {
            try {
              const ins = await deps.pool.query<{ id: string }>(
                `INSERT INTO public.tlc_leads (
                   tlc_tag, project_id, project_name, micro_market, page_url,
                   requirement_type, carpet_area_band, fit_out, client_name, phone, intent, status
                 )
                 VALUES ($1,$2,$3,$4,$5,'Lease','Brochure Download','Furnished',$6,$7,'brochure_download','New')
                 ON CONFLICT (tlc_tag) DO NOTHING
                 RETURNING id::text`,
                [
                  tlcTag,
                  projectId,
                  projectName,
                  microMarket,
                  `/projects/${encodeURIComponent(String(req.params.slug || ''))}`,
                  memberName,
                  memberPhone || 'N/A',
                ]
              );
              if (ins.rows[0]?.id) inquiryId = ins.rows[0].id;
            } catch {
              // Non-fatal fallback
            }
          }
          recentMemberInquiries.set(dedupeKey, {
            inquiryId,
            tlcTag,
            createdAtMs: nowMs,
          });
          await deps.onBrochureInquiry?.({
            inquiryId,
            source: 'brochure_download',
            projectId,
            projectName,
            userId: memberUserId,
            name: memberName,
            email: memberEmail,
            phone: memberPhone,
            timestamp: new Date(nowMs).toISOString(),
          });
        }
      }
    }

    const safeFileSlug =
      projectName
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase() || projectId;
    const fileName = `${safeFileSlug}-brochure.pdf`;

    let signedUrl = '';
    if (storage) {
      signedUrl = await storage.createSignedPdfUrl(
        bundle.privatePdfPath,
        BROCHURE_SIGNED_URL_TTL_SECONDS
      );
    } else {
      const sig = crypto
        .createHash('sha256')
        .update(`${bundle.privatePdfPath}:${tlcTag || principal?.id || 'member'}`)
        .digest('hex')
        .slice(0, 16);
      signedUrl = `/api/private-brochure-signed/${encodeURIComponent(projectId)}?token=${sig}&expiresIn=${BROCHURE_SIGNED_URL_TTL_SECONDS}`;
    }

    res.status(200).json({
      ok: true,
      signedUrl,
      downloadUrl: signedUrl,
      fileName,
      inquiryId,
      deduplicated,
      expiresInSeconds: BROCHURE_SIGNED_URL_TTL_SECONDS,
      ...(tlcTag ? { tlcTag } : {}),
    });
  });

  return router;
}

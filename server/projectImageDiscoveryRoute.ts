import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { Pool } from 'pg';
import { UserRole, type DirectoryProject, type PropertyMediaItem } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import type { TlcDataRepository } from './db.js';

export const WIKIMEDIA_BOT_USER_AGENT =
  'TheLeasingCompanyBot/1.0 (https://www.theleasingcompany.in; Pawan@theleasingcompany.in)';

const ALLOWED_WIKIMEDIA_HOSTS = new Set([
  'commons.wikimedia.org',
  'upload.wikimedia.org',
]);

const EAST_PUNE_PRIORITY_LOCALITIES = new Set([
  'viman nagar',
  'wadgaon sheri',
  'kalyani nagar',
  'koregaon park',
  'mundhwa',
  'magarpatta',
  'hadapsar',
  'wagholi',
  'yerwada',
  'keshav nagar',
]);

export interface ProjectImageCandidate {
  id: string;
  project_id: string;
  source_url: string;
  source_provider: string;
  license: string;
  title: string;
  status: 'needs_review' | 'approved' | 'rejected';
  is_cover: boolean;
  created_at: string;
}

export interface ProjectImageDiscoveryDeps {
  db: TlcDataRepository;
  pool?: Pool | null;
  resolvePrincipal: (req: Request) => Promise<AuthenticatedPrincipal | null>;
  loadCommercialProjects: () => Promise<DirectoryProject[]>;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  cronSecret?: string;
}

export function isAllowedWikimediaHttpsUrl(raw?: string | null): raw is string {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_WIKIMEDIA_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isCleanLandscapeRasterCandidate(info: {
  url?: string;
  mime?: string;
  width?: number;
  height?: number;
}): boolean {
  if (!isAllowedWikimediaHttpsUrl(info.url)) return false;
  const lowerUrl = info.url.split('?')[0].toLowerCase();
  if (lowerUrl.endsWith('.svg')) return false;
  const mime = (info.mime || '').toLowerCase();
  if (mime && !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime)) {
    return false;
  }
  if (!mime && !/\.(?:jpe?g|png|webp)$/i.test(lowerUrl)) {
    return false;
  }
  const w = Number(info.width || 0);
  const h = Number(info.height || 0);
  if (w > 0 && h > 0 && w < h) return false;
  return true;
}

export function computeDiscoveryPriority(locality?: string | null): number {
  const norm = (locality || '').trim().toLowerCase();
  if (norm.includes('kharadi')) return 10;
  for (const loc of EAST_PUNE_PRIORITY_LOCALITIES) {
    if (norm.includes(loc)) return 20;
  }
  return 100;
}

function timingSafeBearerMatch(authHeader: string, expectedSecret: string): boolean {
  if (!expectedSecret) return false;
  const prefix = 'Bearer ';
  if (!authHeader.startsWith(prefix)) return false;
  const token = authHeader.slice(prefix.length).trim();
  const a = Buffer.from(token);
  const b = Buffer.from(expectedSecret);
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function isMissingRelationError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === '42P01' || code === '42883' || code === '42703';
}

export function parseRetryAfterMs(headerVal: string | null, attempt: number): number {
  if (headerVal) {
    const secs = Number(headerVal.trim());
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(secs * 1000, 30000);
    }
    const dateMs = Date.parse(headerVal);
    if (Number.isFinite(dateMs)) {
      return Math.min(Math.max(dateMs - Date.now(), 250), 30000);
    }
  }
  return Math.min(400 * Math.pow(2, attempt), 8000);
}

export async function queryWikimediaProjectCandidates(
  projectName: string,
  locality: string,
  options: {
    fetchFn?: typeof fetch;
    sleepFn?: (ms: number) => Promise<void>;
  } = {}
): Promise<{
  candidates: Array<{ sourceUrl: string; license: string; title: string }>;
  retryAfterMs: number | null;
  error?: string;
}> {
  const fetchImpl = options.fetchFn || fetch;
  const sleepImpl = options.sleepFn || ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const searchQuery = [projectName, locality, 'Pune'].filter(Boolean).join(' ').trim();
  if (!searchQuery) return { candidates: [], retryAfterMs: null };

  const endpoint = new URL('https://commons.wikimedia.org/w/api.php');
  endpoint.searchParams.set('action', 'query');
  endpoint.searchParams.set('format', 'json');
  endpoint.searchParams.set('generator', 'search');
  endpoint.searchParams.set('gsrnamespace', '6');
  endpoint.searchParams.set('gsrsearch', searchQuery);
  endpoint.searchParams.set('gsrlimit', '5');
  endpoint.searchParams.set('prop', 'imageinfo');
  endpoint.searchParams.set('iiprop', 'url|mime|size|extmetadata');

  if (!isAllowedWikimediaHttpsUrl(endpoint.toString())) {
    return { candidates: [], retryAfterMs: null, error: 'Blocked non-allowlisted URL' };
  }

  let lastRetryAfterMs: number | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const resp = await fetchImpl(endpoint.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': WIKIMEDIA_BOT_USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (resp.status === 429 || resp.status === 503) {
      const waitMs = parseRetryAfterMs(resp.headers.get('retry-after'), attempt);
      lastRetryAfterMs = waitMs;
      if (attempt < 2) {
        await sleepImpl(waitMs);
        continue;
      }
      return { candidates: [], retryAfterMs: waitMs, error: `HTTP ${resp.status}` };
    }
    if (!resp.ok) {
      return { candidates: [], retryAfterMs: null, error: `HTTP ${resp.status}` };
    }
    const payload = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              url?: string;
              mime?: string;
              width?: number;
              height?: number;
              extmetadata?: {
                LicenseShortName?: { value?: string };
                License?: { value?: string };
              };
            }>;
          }
        >;
      };
    };
    const pages = Object.values(payload?.query?.pages || {});
    const results: Array<{ sourceUrl: string; license: string; title: string }> = [];
    for (const page of pages) {
      const ii = page.imageinfo?.[0];
      if (!ii || !isCleanLandscapeRasterCandidate(ii)) continue;
      const license =
        ii.extmetadata?.LicenseShortName?.value ||
        ii.extmetadata?.License?.value ||
        'Wikimedia Commons';
      results.push({
        sourceUrl: ii.url!,
        license: String(license).replace(/<[^>]+>/g, '').trim(),
        title: String(page.title || projectName).replace(/^File:/i, '').trim(),
      });
    }
    return { candidates: results, retryAfterMs: null };
  }
  return { candidates: [], retryAfterMs: lastRetryAfterMs, error: 'Rate limited' };
}

export function createProjectImageDiscoveryRouter(deps: ProjectImageDiscoveryDeps): Router {
  const router = Router();
  const memoryCandidates = new Map<string, ProjectImageCandidate[]>();

  const upsertMemoryCandidate = (
    projectId: string,
    cand: { sourceUrl: string; license: string; title: string }
  ) => {
    const existing = memoryCandidates.get(projectId) || [];
    if (existing.some((c) => c.source_url === cand.sourceUrl)) return false;
    existing.unshift({
      id: `cand-${crypto.randomUUID()}`,
      project_id: projectId,
      source_url: cand.sourceUrl,
      source_provider: 'wikimedia_commons',
      license: cand.license,
      title: cand.title,
      status: 'needs_review',
      is_cover: false,
      created_at: new Date().toISOString(),
    });
    memoryCandidates.set(projectId, existing);
    return true;
  };

  router.post('/api/cron/project-image-discovery', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const cronSecret = deps.cronSecret ?? process.env.CRON_SECRET ?? '';
    const authHeader = String(req.headers.authorization || '');
    const isCronAuthorized = timingSafeBearerMatch(authHeader, cronSecret);

    let principal: AuthenticatedPrincipal | null = null;
    if (!isCronAuthorized) {
      principal = await deps.resolvePrincipal(req).catch(() => null);
      if (!principal || principal.role !== UserRole.SUPER_ADMIN || principal.status !== 'Active') {
        res.status(401).json({ ok: false, message: 'Unauthorized cron or Super Admin token required.' });
        return;
      }
    }

    const rawLimit = Number(req.body?.limit ?? req.query.limit ?? 10);
    const batchLimit = Math.min(Math.max(Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 10, 1), 10);

    try {
      const [projects, centralMedia] = await Promise.all([
        deps.loadCommercialProjects().catch(() => []),
        typeof deps.db.listCentralMedia === 'function'
          ? deps.db.listCentralMedia().catch(() => [] as PropertyMediaItem[])
          : Promise.resolve([] as PropertyMediaItem[]),
      ]);

      const projectIdsWithMedia = new Set<string>();
      for (const m of centralMedia) {
        if (m.projectId && m.url && m.approvalStatus !== 'Rejected') {
          projectIdsWithMedia.add(m.projectId);
        }
      }

      const missingProjects = projects
        .filter((p) => {
          const ext = p as DirectoryProject & { media?: PropertyMediaItem[] };
          const hasInlineMedia = Array.isArray(ext.media) && ext.media.length > 0;
          return !hasInlineMedia && !projectIdsWithMedia.has(p.id);
        })
        .sort((a, b) => computeDiscoveryPriority(a.locality) - computeDiscoveryPriority(b.locality));

      let tableReady = true;
      let claimedRows: Array<{ project_id: string; project_name: string; locality: string }> = [];

      if (deps.pool) {
        try {
          for (const p of missingProjects.slice(0, 50)) {
            await deps.pool.query(
              `INSERT INTO public.project_image_queue (project_id, project_name, locality, priority, status)
               VALUES ($1, $2, $3, $4, 'pending')
               ON CONFLICT (project_id) DO NOTHING`,
              [p.id, p.officialName, p.locality || '', computeDiscoveryPriority(p.locality)]
            );
          }
          const batchRes = await deps.pool.query<{
            project_id: string;
            project_name: string;
            locality: string;
          }>(`SELECT project_id, project_name, locality FROM public.claim_image_discovery_batch($1)`, [
            batchLimit,
          ]);
          claimedRows = batchRes.rows;
        } catch (err) {
          if (isMissingRelationError(err)) {
            tableReady = false;
          } else {
            throw err;
          }
        }
      } else {
        tableReady = false;
      }

      if (!tableReady && claimedRows.length === 0) {
        claimedRows = missingProjects.slice(0, batchLimit).map((p) => ({
          project_id: p.id,
          project_name: p.officialName,
          locality: p.locality || '',
        }));
      }

      let candidatesFound = 0;
      const concurrency = Math.min(3, Math.max(1, claimedRows.length));
      let cursor = 0;

      const worker = async () => {
        while (cursor < claimedRows.length) {
          const idx = cursor++;
          const row = claimedRows[idx];
          const discovered = await queryWikimediaProjectCandidates(row.project_name, row.locality, {
            fetchFn: deps.fetchFn,
            sleepFn: deps.sleepFn,
          });

          if (discovered.retryAfterMs && deps.pool && tableReady) {
            await deps.pool
              .query(
                `UPDATE public.project_image_queue
                 SET status = 'failed', retry_after = now() + ($2 || ' milliseconds')::interval, last_error = $3, updated_at = now()
                 WHERE project_id = $1`,
                [row.project_id, String(discovered.retryAfterMs), discovered.error || 'Rate limited']
              )
              .catch(() => {});
            continue;
          }

          let insertedForProject = 0;
          for (const cand of discovered.candidates) {
            if (deps.pool && tableReady) {
              try {
                const ins = await deps.pool.query(
                  `INSERT INTO public.project_media_assets (project_id, source_url, source_provider, license, title, status, is_cover)
                   VALUES ($1, $2, 'wikimedia_commons', $3, $4, 'needs_review', false)
                   ON CONFLICT (project_id, source_url) DO NOTHING`,
                  [row.project_id, cand.sourceUrl, cand.license, cand.title]
                );
                if ((ins.rowCount || 0) > 0) insertedForProject++;
              } catch (err) {
                if (isMissingRelationError(err)) {
                  tableReady = false;
                  if (upsertMemoryCandidate(row.project_id, cand)) insertedForProject++;
                }
              }
            } else {
              if (upsertMemoryCandidate(row.project_id, cand)) insertedForProject++;
            }
          }
          candidatesFound += insertedForProject;

          if (deps.pool && tableReady) {
            await deps.pool
              .query(
                `UPDATE public.project_image_queue
                 SET status = $2, updated_at = now(), last_error = NULL
                 WHERE project_id = $1`,
                [row.project_id, discovered.candidates.length > 0 ? 'needs_review' : 'rejected']
              )
              .catch(() => {});
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));

      res.status(200).json({
        ok: true,
        queuedCount: claimedRows.length,
        processedCount: claimedRows.length,
        candidatesFound,
        tableReady,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Discovery run failed.',
      });
    }
  });

  router.get('/api/admin/projects/:projectId/image-candidates', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!principal || principal.role !== UserRole.SUPER_ADMIN || principal.status !== 'Active') {
      res.status(403).json({ ok: false, message: 'Super Admin access required.' });
      return;
    }
    const projectId = String(req.params.projectId || '').trim();
    if (!projectId) {
      res.status(400).json({ ok: false, message: 'Missing projectId' });
      return;
    }
    if (deps.pool) {
      try {
        const result = await deps.pool.query<ProjectImageCandidate>(
          `SELECT id::text, project_id, source_url, source_provider, license, title, status, is_cover, created_at::text
           FROM public.project_media_assets
           WHERE project_id = $1 AND status = 'needs_review'
           ORDER BY created_at DESC`,
          [projectId]
        );
        res.status(200).json({ ok: true, candidates: result.rows });
        return;
      } catch (err) {
        if (!isMissingRelationError(err)) {
          res.status(500).json({ ok: false, message: 'Failed to load candidates.' });
          return;
        }
      }
    }
    const fallback = (memoryCandidates.get(projectId) || []).filter((c) => c.status === 'needs_review');
    res.status(200).json({ ok: true, candidates: fallback });
  });

  router.post(
    '/api/admin/projects/:projectId/image-candidates/:candidateId/review',
    async (req: Request, res: Response) => {
      res.set('Cache-Control', 'private, no-store');
      const principal = await deps.resolvePrincipal(req).catch(() => null);
      if (!principal || principal.role !== UserRole.SUPER_ADMIN || principal.status !== 'Active') {
        res.status(403).json({ ok: false, message: 'Super Admin access required.' });
        return;
      }
      const projectId = String(req.params.projectId || '').trim();
      const candidateId = String(req.params.candidateId || '').trim();
      const action = String(req.body?.action || '').trim();
      if (!['approve_cover', 'reject'].includes(action)) {
        res.status(400).json({ ok: false, message: 'Invalid review action.' });
        return;
      }

      let candidate: ProjectImageCandidate | null = null;
      if (deps.pool) {
        try {
          const nextStatus = action === 'approve_cover' ? 'approved' : 'rejected';
          const upd = await deps.pool.query<ProjectImageCandidate>(
            `UPDATE public.project_media_assets
             SET status = $3,
                 is_cover = $4,
                 reviewed_at = now(),
                 reviewed_by = $5
             WHERE id::text = $1 AND project_id = $2
             RETURNING id::text, project_id, source_url, source_provider, license, title, status, is_cover, created_at::text`,
            [candidateId, projectId, nextStatus, action === 'approve_cover', principal.id]
          );
          candidate = upd.rows[0] ?? null;
          if (candidate && action === 'approve_cover') {
            await deps.pool
              .query(
                `UPDATE public.project_image_queue SET status = 'approved', updated_at = now() WHERE project_id = $1`,
                [projectId]
              )
              .catch(() => {});
          }
        } catch (err) {
          if (!isMissingRelationError(err)) {
            res.status(500).json({ ok: false, message: 'Failed to update candidate.' });
            return;
          }
        }
      }

      if (!candidate) {
        const list = memoryCandidates.get(projectId) || [];
        const found = list.find((c) => c.id === candidateId) ?? null;
        if (found) {
          found.status = action === 'approve_cover' ? 'approved' : 'rejected';
          found.is_cover = action === 'approve_cover';
          candidate = found;
        }
      }

      if (!candidate) {
        res.status(404).json({ ok: false, message: 'Candidate not found.' });
        return;
      }

      if (action === 'approve_cover' && typeof deps.db.upsertCentralMedia === 'function') {
        const nowIso = new Date().toISOString();
        const newMedia: PropertyMediaItem = {
          id: `prj-wm-${Date.now().toString(36)}`,
          projectId,
          scope: 'PROJECT',
          category: 'Building Elevation',
          url: candidate.source_url,
          caption: candidate.title || `${candidate.license} (Wikimedia Commons)`,
          isCover: true,
          approvedForPublic: true,
          watermarked: false,
          addedAt: nowIso,
          approvalStatus: 'Approved',
          uploadedBy: principal.name || principal.id,
        };
        await deps.db.upsertCentralMedia(newMedia).catch(() => {});
      }

      res.status(200).json({ ok: true, candidate });
    }
  );

  return router;
}

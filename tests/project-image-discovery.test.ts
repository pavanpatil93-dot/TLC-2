import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  WIKIMEDIA_BOT_USER_AGENT,
  computeDiscoveryPriority,
  createProjectImageDiscoveryRouter,
  isAllowedWikimediaHttpsUrl,
  isCleanLandscapeRasterCandidate,
  queryWikimediaProjectCandidates,
} from '../server/projectImageDiscoveryRoute.js';
import type { TlcDataRepository } from '../server/db.js';
import { UserRole, type DirectoryProject, type PropertyMediaItem } from '../src/types/tlc.js';

const KHARADI_PROJECT: DirectoryProject = {
  id: 'prj-kharadi-1',
  officialName: 'Gera Imperium Alpha',
  developerId: 'dev-1',
  developerName: 'Gera Developments',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'Offices & Retail',
  locality: 'Kharadi',
  constructionStatus: 'Ready to Move',
  areaRange: '600 - 15,000 sq.ft',
  priceRange: '₹95/sq.ft',
  summary: 'Grade A commercial hub.',
  source: 'supabase',
  updatedAt: '2026-12-20T10:00:00Z',
  publicationStatus: 'Published',
  verificationStatus: 'Verified',
};

test('Discovery priority & SSRF/raster filters prioritize Kharadi and block non-Wikimedia or SVG URLs', () => {
  assert.ok(computeDiscoveryPriority('Kharadi') < computeDiscoveryPriority('Viman Nagar'));
  assert.ok(computeDiscoveryPriority('Viman Nagar') < computeDiscoveryPriority('Baner'));

  assert.equal(isAllowedWikimediaHttpsUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/Building.jpg'), true);
  assert.equal(isAllowedWikimediaHttpsUrl('http://upload.wikimedia.org/wikipedia/commons/a/ab/Building.jpg'), false);
  assert.equal(isAllowedWikimediaHttpsUrl('https://evil.example.com/a.jpg'), false);

  assert.equal(
    isCleanLandscapeRasterCandidate({
      url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Building.jpg',
      mime: 'image/jpeg',
      width: 1600,
      height: 900,
    }),
    true
  );
  assert.equal(
    isCleanLandscapeRasterCandidate({
      url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Icon.svg',
      mime: 'image/svg+xml',
      width: 800,
      height: 600,
    }),
    false
  );
  assert.equal(
    isCleanLandscapeRasterCandidate({
      url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Portrait.jpg',
      mime: 'image/jpeg',
      width: 600,
      height: 1200,
    }),
    false
  );
});

test('queryWikimediaProjectCandidates sends compliant User-Agent and honors 429 Retry-After backoff', async () => {
  let calls = 0;
  let capturedUa = '';
  let sleptMs = 0;
  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls++;
    capturedUa = String((init?.headers as Record<string, string>)?.['User-Agent'] || '');
    if (calls === 1) {
      return new Response('rate limited', {
        status: 429,
        headers: { 'Retry-After': '1' },
      });
    }
    return new Response(
      JSON.stringify({
        query: {
          pages: {
            '1': {
              title: 'File:Gera Imperium Alpha Kharadi.jpg',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/1/11/Gera_Imperium_Alpha.jpg',
                  mime: 'image/jpeg',
                  width: 1600,
                  height: 1000,
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY-SA 4.0' },
                  },
                },
              ],
            },
          },
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const res = await queryWikimediaProjectCandidates('Gera Imperium Alpha', 'Kharadi', {
    fetchFn: mockFetch,
    sleepFn: async (ms) => {
      sleptMs += ms;
    },
  });

  assert.equal(calls, 2);
  assert.equal(capturedUa, WIKIMEDIA_BOT_USER_AGENT);
  assert.equal(sleptMs, 1000);
  assert.equal(res.candidates.length, 1);
  assert.equal(res.candidates[0].license, 'CC BY-SA 4.0');
});

test('POST /api/cron/project-image-discovery enforces CRON_SECRET 401 and stages candidates as needs_review', async () => {
  const addedMedia: PropertyMediaItem[] = [];
  const mockDb = {
    listCentralMedia: async () => [],
    upsertCentralMedia: async (item: PropertyMediaItem) => {
      addedMedia.push(item);
      return item;
    },
  } as unknown as TlcDataRepository;

  const app = express();
  app.use(express.json());
  app.use(
    createProjectImageDiscoveryRouter({
      db: mockDb,
      pool: null,
      cronSecret: 'test-cron-secret-xyz',
      resolvePrincipal: async (req) => {
        if (req.headers['x-test-super-admin'] === '1') {
          return {
            id: 'sa-1',
            name: 'Super Admin',
            email: 'admin@theleasingcompany.in',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
          };
        }
        return null;
      },
      loadCommercialProjects: async () => [KHARADI_PROJECT],
      fetchFn: (async () =>
        new Response(
          JSON.stringify({
            query: {
              pages: {
                '10': {
                  title: 'File:Gera Kharadi Exterior.jpg',
                  imageinfo: [
                    {
                      url: 'https://upload.wikimedia.org/wikipedia/commons/2/22/Gera_Exterior.jpg',
                      mime: 'image/jpeg',
                      width: 1280,
                      height: 720,
                      extmetadata: { LicenseShortName: { value: 'CC BY 4.0' } },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch,
      sleepFn: async () => {},
    })
  );

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as import('node:net').AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    // 1. Missing or invalid CRON_SECRET -> 401
    const unauth = await fetch(`${base}/api/cron/project-image-discovery`, { method: 'POST' });
    assert.equal(unauth.status, 401);

    const badSecret = await fetch(`${base}/api/cron/project-image-discovery`, {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong-secret' },
    });
    assert.equal(badSecret.status, 401);

    // 2. Valid CRON_SECRET -> 200, discovers 1 candidate in needs_review
    const cronOk = await fetch(`${base}/api/cron/project-image-discovery`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-cron-secret-xyz',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ limit: 5 }),
    });
    assert.equal(cronOk.status, 200);
    const cronJson = (await cronOk.json()) as {
      ok: boolean;
      queuedCount: number;
      candidatesFound: number;
    };
    assert.equal(cronJson.ok, true);
    assert.equal(cronJson.queuedCount, 1);
    assert.equal(cronJson.candidatesFound, 1);

    // 3. Super Admin lists candidates -> status === 'needs_review'
    const listRes = await fetch(`${base}/api/admin/projects/${KHARADI_PROJECT.id}/image-candidates`, {
      headers: { 'x-test-super-admin': '1' },
    });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as {
      candidates: Array<{ id: string; status: string; is_cover: boolean }>;
    };
    assert.equal(listJson.candidates.length, 1);
    assert.equal(listJson.candidates[0].status, 'needs_review');
    assert.equal(listJson.candidates[0].is_cover, false);

    // 4. Super Admin approves as cover -> adds to central media with isCover: true
    const approveRes = await fetch(
      `${base}/api/admin/projects/${KHARADI_PROJECT.id}/image-candidates/${listJson.candidates[0].id}/review`,
      {
        method: 'POST',
        headers: {
          'x-test-super-admin': '1',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'approve_cover' }),
      }
    );
    assert.equal(approveRes.status, 200);
    assert.equal(addedMedia.length, 1);
    assert.equal(addedMedia[0].isCover, true);
    assert.equal(addedMedia[0].approvalStatus, 'Approved');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

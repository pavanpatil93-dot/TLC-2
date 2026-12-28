import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { UserRole, type DirectoryProject } from '../src/types/tlc.js';
import type { ServerRuntimeConfig } from '../server/config.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';
import {
  BROCHURE_SIGNED_URL_TTL_SECONDS,
  MAX_BROCHURE_PAGES,
  capBrochurePages,
  createBrochureRouter,
  type BrochureStorageAdapter,
} from '../server/brochureRoute.js';
import { buildOgMetadataForRoutePath, injectOgMetaIntoHtml } from '../server/og.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetService } from '../server/masterSheet.js';

const SAMPLE_PROJECT: DirectoryProject = {
  id: 'prj-gera-alpha',
  officialName: 'Gera Imperium Alpha',
  developerId: 'dev-1',
  developerName: 'Gera Developments',
  division: 'Commercial',
  category: 'IT / Commercial Office',
  subcategory: 'Grade A Commercial',
  zone: 'East Pune',
  locality: 'Kharadi',
  reraNumber: 'P52100012345',
  verificationStatus: 'Developer Verified',
  constructionStatus: 'Completed',
  expectedPossession: 'Ready to Move',
  areaRange: '500 - 5000 sq.ft',
  priceRange: '₹95/sq.ft',
  configurationsSummary: 'Offices & Retail',
  publicationState: 'Published',
};

test('capBrochurePages enforces MAX_BROCHURE_PAGES (15) in ascending page order', () => {
  const twentyPages = Array.from({ length: 20 }, (_, i) => ({
    pageNumber: 20 - i,
    dataUrl: `data:image/webp;base64,page${20 - i}`,
  }));
  const capped = capBrochurePages(twentyPages);
  assert.equal(capped.length, MAX_BROCHURE_PAGES);
  assert.equal(capped[0].pageNumber, 1);
  assert.equal(capped[14].pageNumber, 15);
});

test('Brochure upload, 15-page cap, graceful conversion fallback, public payload privacy, and gated download', async () => {
  let activePrincipal: AuthenticatedPrincipal | null = null;

  const mockStorage: BrochureStorageAdapter = {
    async uploadPublicPage(projectId, pageNumber) {
      return `https://cdn.example.com/storage/v1/object/public/tlc-media/${projectId}/brochure-pages/page-${String(pageNumber).padStart(2, '0')}.webp`;
    },
    async uploadPrivatePdf(projectId) {
      return `private-brochures/${projectId}/brochure.pdf`;
    },
    async createSignedPdfUrl(privatePdfPath, expiresInSeconds) {
      return `https://cdn.example.com/storage/v1/object/sign/tlc-media/${privatePdfPath}?token=signed123&expiresIn=${expiresInSeconds}`;
    },
  };

  const recordedInquiries: Array<{
    inquiryId: string;
    source: 'brochure_download';
    projectId: string;
    userId: string;
  }> = [];

  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use(
    createBrochureRouter({
      pool: null,
      config: { publicBaseUrl: 'https://www.theleasingcompany.in' } as ServerRuntimeConfig,
      resolvePrincipal: async () => activePrincipal,
      loadProjects: async () => [SAMPLE_PROJECT],
      storageOverride: mockStorage,
      onBrochureInquiry: (inq) => {
        recordedInquiries.push({
          inquiryId: inq.inquiryId,
          source: inq.source,
          projectId: inq.projectId,
          userId: inq.userId,
        });
      },
    })
  );

  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Unauthenticated admin brochure upload -> 403
    const unauthUpload = await fetch(
      `${baseUrl}/api/admin/projects/${SAMPLE_PROJECT.id}/brochure`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    );
    assert.equal(unauthUpload.status, 403);

    // 2. Authorized admin upload with 18 pages -> capped at 15, private PDF path stored
    activePrincipal = {
      userId: 'admin-1',
      email: 'admin@theleasingcompany.in',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
    } as AuthenticatedPrincipal;

    const eighteenPages = Array.from({ length: 18 }, (_, i) => ({
      pageNumber: i + 1,
      dataUrl: `data:image/webp;base64,${Buffer.from(`webp-${i + 1}`).toString('base64')}`,
    }));
    const uploadRes = await fetch(
      `${baseUrl}/api/admin/projects/${SAMPLE_PROJECT.id}/brochure`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pdfDataUrl: `data:application/pdf;base64,${Buffer.from('%PDF-1.4\nmock').toString('base64')}`,
          pages: eighteenPages,
        }),
      }
    );
    assert.equal(uploadRes.status, 200);
    const uploaded = (await uploadRes.json()) as {
      ok: boolean;
      pageCount: number;
      pages: Array<{ pageNumber: number; imageUrl: string }>;
      hasPrivatePdf: boolean;
    };
    assert.equal(uploaded.ok, true);
    assert.equal(uploaded.pageCount, 15);
    assert.equal(uploaded.pages.length, 15);
    assert.equal(uploaded.hasPrivatePdf, true);
    assert.ok(uploaded.pages[0].imageUrl.endsWith('/brochure-pages/page-01.webp'));

    // 3. Public preview pages endpoint excludes privatePdfPath / raw private PDF URL
    activePrincipal = null;
    const publicRes = await fetch(
      `${baseUrl}/api/public/projects/gera-imperium-alpha-kharadi/brochure-pages`
    );
    assert.equal(publicRes.status, 200);
    const publicText = await publicRes.text();
    assert.ok(!publicText.includes('private-brochures'));
    assert.ok(!publicText.includes('brochure.pdf'));
    const publicJson = JSON.parse(publicText) as {
      ok: boolean;
      pageCount: number;
      hasPrivatePdf: boolean;
    };
    assert.equal(publicJson.pageCount, 15);
    assert.equal(publicJson.hasPrivatePdf, true);

    // 4. Gated download rejects unauthenticated empty request (401 LOGIN_REQUIRED) and bad lead (400)
    const unauthDownload = await fetch(
      `${baseUrl}/api/projects/gera-imperium-alpha-kharadi/brochure-download`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    );
    assert.equal(unauthDownload.status, 401);
    assert.match(unauthDownload.headers.get('cache-control') || '', /no-store/i);
    const unauthJson = (await unauthDownload.json()) as { ok: boolean; code?: string };
    assert.equal(unauthJson.ok, false);
    assert.equal(unauthJson.code, 'LOGIN_REQUIRED');

    const badLeadDownload = await fetch(
      `${baseUrl}/api/projects/gera-imperium-alpha-kharadi/brochure-download`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'A', phone: '123' }),
      }
    );
    assert.equal(badLeadDownload.status, 400);

    // 5. Valid lead returns signed URL + TLC-TAG-XXXX
    const leadDownload = await fetch(
      `${baseUrl}/api/projects/gera-imperium-alpha-kharadi/brochure-download`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Rohan Deshmukh',
          phone: '9822012345',
          company: 'Acme Tech',
        }),
      }
    );
    assert.equal(leadDownload.status, 200);
    const leadJson = (await leadDownload.json()) as {
      ok: boolean;
      signedUrl: string;
      downloadUrl: string;
      fileName: string;
      inquiryId: string;
      expiresInSeconds: number;
      tlcTag: string;
    };
    assert.equal(leadJson.ok, true);
    assert.equal(leadJson.expiresInSeconds, BROCHURE_SIGNED_URL_TTL_SECONDS);
    assert.match(leadJson.tlcTag, /^TLC-TAG-[A-F0-9]{4}$/);
    assert.ok(leadJson.signedUrl.includes('token=signed123'));
    assert.equal(leadJson.downloadUrl, leadJson.signedUrl);
    assert.equal(leadJson.fileName, 'gera-imperium-alpha-brochure.pdf');
    assert.ok(leadJson.inquiryId);

    // 6. Logged-in TLC member downloads immediately, logs 1 inquiry, and deduplicates repeat downloads within 24h
    activePrincipal = {
      userId: 'client-1',
      email: 'client@example.com',
      role: UserRole.CLIENT,
      status: 'Active',
    } as AuthenticatedPrincipal;
    const memberDownload = await fetch(
      `${baseUrl}/api/projects/gera-imperium-alpha-kharadi/brochure-download`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    );
    assert.equal(memberDownload.status, 200);
    assert.match(memberDownload.headers.get('cache-control') || '', /no-store/i);
    const memberJson = (await memberDownload.json()) as {
      ok: boolean;
      signedUrl: string;
      downloadUrl: string;
      fileName: string;
      inquiryId: string;
      deduplicated: boolean;
    };
    assert.equal(memberJson.ok, true);
    assert.ok(memberJson.signedUrl.includes('token=signed123'));
    assert.equal(memberJson.downloadUrl, memberJson.signedUrl);
    assert.equal(memberJson.fileName, 'gera-imperium-alpha-brochure.pdf');
    assert.equal(memberJson.deduplicated, false);
    assert.equal(recordedInquiries.length, 1);
    assert.equal(recordedInquiries[0].source, 'brochure_download');
    assert.equal(recordedInquiries[0].projectId, SAMPLE_PROJECT.id);
    assert.equal(recordedInquiries[0].userId, 'client-1');

    // Repeat download by same user for same project within 24h -> deduplicated!
    const repeatDownload = await fetch(
      `${baseUrl}/api/projects/gera-imperium-alpha-kharadi/brochure-download`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    );
    assert.equal(repeatDownload.status, 200);
    const repeatJson = (await repeatDownload.json()) as {
      ok: boolean;
      inquiryId: string;
      deduplicated: boolean;
    };
    assert.equal(repeatJson.ok, true);
    assert.equal(repeatJson.deduplicated, true);
    assert.equal(repeatJson.inquiryId, memberJson.inquiryId);
    assert.equal(recordedInquiries.length, 1, 'Repeat download within 24h must not create duplicate inquiry');

    // 7. Graceful fallback when PDF is uploaded without pre-rendered pages and pdftoppm is absent
    activePrincipal = {
      userId: 'admin-1',
      email: 'admin@theleasingcompany.in',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
    } as AuthenticatedPrincipal;
    const fallbackUpload = await fetch(
      `${baseUrl}/api/admin/projects/prj-fallback-1/brochure`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pdfDataUrl: `data:application/pdf;base64,${Buffer.from('not-a-real-pdf').toString('base64')}`,
        }),
      }
    );
    assert.equal(fallbackUpload.status, 200);
    const fallbackJson = (await fallbackUpload.json()) as {
      ok: boolean;
      pages: unknown[];
      hasPrivatePdf: boolean;
    };
    assert.equal(fallbackJson.ok, true);
    assert.equal(fallbackJson.hasPrivatePdf, true);
  } finally {
    server.close();
  }
});

test('SSR #root HTML for /projects/:slug never leaks raw private brochure PDF paths', async () => {
  const mockDb = {
    isConfigured: () => true,
    listProjects: async () => [SAMPLE_PROJECT],
    applyProjectEdits: async (projects: DirectoryProject[]) => projects,
    listProperties: async () => [],
  } as unknown as TlcDataRepository;

  const meta = await buildOgMetadataForRoutePath(
    '/projects/gera-imperium-alpha-kharadi',
    { headers: { host: 'www.theleasingcompany.in' }, protocol: 'https' } as unknown as express.Request,
    { publicBaseUrl: 'https://www.theleasingcompany.in' } as ServerRuntimeConfig,
    mockDb,
    { isConfigured: () => false, isAuthorizedSheet: () => false } as unknown as MasterSheetService
  );
  assert.ok(meta);
  const html = injectOgMetaIntoHtml(
    '<!doctype html><html><head><title>TLC</title></head><body><div id="root"></div></body></html>',
    meta
  );
  assert.ok(!html.includes('private-brochures'));
  assert.ok(!html.includes('brochure.pdf'));
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express, { type NextFunction, type Request, type Response } from 'express';
import { UserRole } from '../src/types/tlc.js';
import { createAuthMiddlewares, type AuthService } from '../server/auth.js';
import { isStaffRole, type AuthenticatedPrincipal } from '../server/roles.js';
import type { GeminiContentPart, GeminiInteractionsClient } from '../server/ai/client.js';
import { AI_INTAKE_RAW_BUCKET, AI_LIMITS, loadGeminiConfig } from '../server/ai/config.js';
import {
  createGeminiFilesApiClient,
  GEMINI_FILES_API_BASE,
  GEMINI_FILES_UPLOAD_ENDPOINT,
  validateAiIntakeStoragePath,
  withGeminiStoredPdfHandle,
  type AiIntakeStorageAdapter,
} from '../server/ai/geminiFilesClient.js';
import { createAiRouter } from '../server/ai/routes.js';
import { extractShareIntakePackage } from '../server/ai/shareIntakeExtractor.js';

function createMockAuthService(principalsByToken: Record<string, AuthenticatedPrincipal | null>): AuthService {
  const unimplemented = async () => ({
    ok: false,
    statusCode: 501,
    message: 'Not used in unit test',
  });
  return {
    isConfigured: () => true,
    verifyAccessToken: async (token: string) => principalsByToken[token] ?? null,
    refreshSession: unimplemented,
    signInWithPassword: unimplemented,
    registerUser: unimplemented,
    sendPhoneOtp: unimplemented,
    verifyPhoneOtp: unimplemented,
    requestPasswordReset: unimplemented,
    completePasswordReset: unimplemented,
    signOut: unimplemented,
  };
}

function createMockStorageAdapter(options?: {
  pdfBytes?: Uint8Array;
  reportedByteLength?: number;
}): AiIntakeStorageAdapter & { signedRequests: Array<{ userId: string; mimeType?: string; byteSize?: number }> } {
  const signedRequests: Array<{ userId: string; mimeType?: string; byteSize?: number }> = [];
  const pdfBytes = options?.pdfBytes ?? new TextEncoder().encode('%PDF-1.7\n%mock 30MB commercial brochure');

  return {
    signedRequests,
    async createSignedPdfUploadUrl(params) {
      if ((params.mimeType ?? 'application/pdf').toLowerCase() !== 'application/pdf') {
        const { assertValidSignedPdfUploadParams } = await import('../server/ai/geminiFilesClient.js');
        assertValidSignedPdfUploadParams({ mimeType: params.mimeType, byteSize: params.byteSize });
      } else if (params.byteSize !== undefined) {
        const { assertValidSignedPdfUploadParams } = await import('../server/ai/geminiFilesClient.js');
        assertValidSignedPdfUploadParams({ mimeType: params.mimeType, byteSize: params.byteSize });
      }
      signedRequests.push({
        userId: params.userId,
        mimeType: params.mimeType,
        byteSize: params.byteSize,
      });
      const objectPath = `${params.userId}/8f9b7e21-4c11-4f99-a01b-91f2a773d910.pdf`;
      return {
        bucket: AI_INTAKE_RAW_BUCKET,
        objectPath,
        signedUploadUrl: `https://storage.supabase.test/object/upload/sign/${AI_INTAKE_RAW_BUCKET}/${objectPath}?token=tok_signed_123`,
        token: 'tok_signed_123',
      };
    },
    async openStoredPdf(params) {
      validateAiIntakeStoragePath(params.storagePath);
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(pdfBytes);
          controller.close();
        },
      });
      return {
        body: stream,
        byteLength: options?.reportedByteLength ?? pdfBytes.byteLength,
        mimeType: 'application/pdf',
      };
    },
  };
}

test('POST /api/ai/assistant/upload-url enforces 401/403 staff auth guard and 50 MB PDF rules', async () => {
  const authService = createMockAuthService({
    tok_broker: {
      id: 'broker-101',
      email: 'broker@example.com',
      role: UserRole.BROKER,
      status: 'Active',
      tokenVerified: true,
    },
    tok_readonly: {
      id: 'staff-ro-1',
      email: 'audit@theleasingcompany.in',
      role: UserRole.READ_ONLY,
      status: 'Active',
      tokenVerified: true,
    },
    tok_staff: {
      id: 'staff_user_42',
      email: 'ops@theleasingcompany.in',
      role: UserRole.INVENTORY_MANAGER,
      status: 'Active',
      tokenVerified: true,
    },
  });

  const { attachPrincipal, requirePermission } = createAuthMiddlewares(authService);
  const storageAdapter = createMockStorageAdapter();

  const app = express();
  app.use('/api', express.json({ limit: '10mb' }));
  app.use('/api', attachPrincipal);
  app.use(
    '/api/ai/assistant',
    createAiRouter({
      storageAdapter,
      authMiddleware: requirePermission(
        (p) =>
          p.tokenVerified === true &&
          p.status === 'Active' &&
          isStaffRole(p.role) &&
          p.role !== UserRole.READ_ONLY,
        'TLC AI Assistant is restricted to active authorized TLC staff.'
      ),
      getActor: (req) =>
        req.principal ? { id: req.principal.id, accessToken: req.accessToken } : null,
    })
  );

  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Unauthenticated -> 401
    const unauthRes = await fetch(`${baseUrl}/api/ai/assistant/upload-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mimeType: 'application/pdf', byteSize: 30 * 1024 * 1024 }),
    });
    assert.equal(unauthRes.status, 401);

    // 2. Non-staff (BROKER) -> 403
    const brokerRes = await fetch(`${baseUrl}/api/ai/assistant/upload-url`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok_broker',
      },
      body: JSON.stringify({ mimeType: 'application/pdf', byteSize: 30 * 1024 * 1024 }),
    });
    assert.equal(brokerRes.status, 403);

    // 3. Staff READ_ONLY -> 403
    const readOnlyRes = await fetch(`${baseUrl}/api/ai/assistant/upload-url`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok_readonly',
      },
      body: JSON.stringify({ mimeType: 'application/pdf', byteSize: 30 * 1024 * 1024 }),
    });
    assert.equal(readOnlyRes.status, 403);

    // 4. Active TLC staff with 32 MB PDF -> 200 signed ticket
    const staffRes = await fetch(`${baseUrl}/api/ai/assistant/upload-url`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok_staff',
      },
      body: JSON.stringify({ mimeType: 'application/pdf', byteSize: 32 * 1024 * 1024 }),
    });
    assert.equal(staffRes.status, 200);
    const ticket = (await staffRes.json()) as {
      ok: boolean;
      bucket: string;
      objectPath: string;
      signedUploadUrl: string;
      token: string;
    };
    assert.equal(ticket.ok, true);
    assert.equal(ticket.bucket, 'ai-intake-raw');
    assert.match(ticket.objectPath, /^staff_user_42\/[a-f0-9-]+\.pdf$/i);
    assert.ok(ticket.signedUploadUrl.includes('ai-intake-raw/staff_user_42/'));
    assert.equal(ticket.token, 'tok_signed_123');

    // 5. PDF > 50 MB -> 413 with clear limit messaging
    const tooLargeRes = await fetch(`${baseUrl}/api/ai/assistant/upload-url`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok_staff',
      },
      body: JSON.stringify({ mimeType: 'application/pdf', byteSize: 55 * 1024 * 1024 }),
    });
    assert.equal(tooLargeRes.status, 413);
    const tooLargeBody = (await tooLargeRes.json()) as { code: string; message: string };
    assert.equal(tooLargeBody.code, 'PAYLOAD_TOO_LARGE');
    assert.match(tooLargeBody.message, /55\.0 MB/);
    assert.match(tooLargeBody.message, /50 MB/);

    // 6. Non-PDF MIME -> 400
    const badMimeRes = await fetch(`${baseUrl}/api/ai/assistant/upload-url`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok_staff',
      },
      body: JSON.stringify({ mimeType: 'image/png', byteSize: 1024 }),
    });
    assert.equal(badMimeRes.status, 400);
  } finally {
    server.close();
  }
});

test('Gemini Files API client streams PDF upload and deletes temporary file handle in finally on success and failure', async () => {
  const httpCalls: Array<{ url: string; method: string; headers: Record<string, string> }> = [];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    const rawHeaders = new Headers(init?.headers);
    const headers: Record<string, string> = {};
    rawHeaders.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    httpCalls.push({ url, method, headers });

    if (url === GEMINI_FILES_UPLOAD_ENDPOINT && method === 'POST') {
      return new Response(null, {
        status: 200,
        headers: {
          'x-goog-upload-url': `${GEMINI_FILES_UPLOAD_ENDPOINT}?upload_id=resumable_abc123`,
        },
      });
    }

    if (url.startsWith(`${GEMINI_FILES_UPLOAD_ENDPOINT}?upload_id=`) && method === 'POST') {
      // Drain ReadableStream if streamed
      if (init?.body && typeof (init.body as ReadableStream).getReader === 'function') {
        const reader = (init.body as ReadableStream<Uint8Array>).getReader();
        while (true) {
          const { done } = await reader.read();
          if (done) break;
        }
      }
      return new Response(
        JSON.stringify({
          file: {
            name: 'files/temp_brochure_991',
            uri: `${GEMINI_FILES_API_BASE}/files/temp_brochure_991`,
            mimeType: 'application/pdf',
            state: 'ACTIVE',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url === `${GEMINI_FILES_API_BASE}/files/temp_brochure_991` && method === 'DELETE') {
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    return new Response('Not found', { status: 404 });
  };

  const geminiFilesClient = createGeminiFilesApiClient({
    apiKey: 'test-gemini-key',
    fetchImpl: mockFetch,
  });
  const storageAdapter = createMockStorageAdapter({
    reportedByteLength: 35 * 1024 * 1024,
  });

  // Case A: Successful extraction -> upload + callback + DELETE in finally
  const seenUri = await withGeminiStoredPdfHandle(
    {
      storagePath: 'staff_user_42/techpoint-brochure.pdf',
      storageAdapter,
      geminiFilesClient,
    },
    async (handle) => {
      assert.equal(handle.name, 'files/temp_brochure_991');
      assert.equal(handle.fileUri, 'https://generativelanguage.googleapis.com/v1beta/files/temp_brochure_991');
      return handle.fileUri;
    }
  );
  assert.equal(seenUri, 'https://generativelanguage.googleapis.com/v1beta/files/temp_brochure_991');
  assert.equal(httpCalls.length, 3);
  assert.equal(httpCalls[0].url, GEMINI_FILES_UPLOAD_ENDPOINT);
  assert.equal(httpCalls[0].headers['x-goog-upload-protocol'], 'resumable');
  assert.equal(httpCalls[1].headers['x-goog-upload-command'], 'upload, finalize');
  assert.equal(httpCalls[2].method, 'DELETE');
  assert.equal(httpCalls[2].url, `${GEMINI_FILES_API_BASE}/files/temp_brochure_991`);

  // Case B: Callback throws -> finally block STILL deletes temporary Gemini file handle
  httpCalls.length = 0;
  await assert.rejects(
    () =>
      withGeminiStoredPdfHandle(
        {
          storagePath: 'staff_user_42/techpoint-brochure.pdf',
          storageAdapter,
          geminiFilesClient,
        },
        async () => {
          throw new Error('Simulated downstream Gemini structured parse error');
        }
      ),
    /Simulated downstream Gemini structured parse error/
  );
  assert.equal(httpCalls.length, 3);
  assert.equal(httpCalls[2].method, 'DELETE');
  assert.equal(httpCalls[2].url, `${GEMINI_FILES_API_BASE}/files/temp_brochure_991`);
});

test('POST /api/ai/assistant/extract-share-intake processes 30 MB PDF metadata bypassing 10 MB /api JSON limit', async () => {
  let capturedParts: GeminiContentPart[] = [];
  let deletedHandleName: string | null = null;

  const storageAdapter = createMockStorageAdapter({
    reportedByteLength: 30 * 1024 * 1024, // 30 MB PDF in Supabase Storage
  });

  const geminiFilesClient = {
    async uploadPdf() {
      return {
        name: 'files/techpoint_30mb_handle',
        fileUri: 'https://generativelanguage.googleapis.com/v1beta/files/techpoint_30mb_handle',
        mimeType: 'application/pdf',
        sizeBytes: 30 * 1024 * 1024,
      };
    },
    async deleteFile(name: string) {
      deletedHandleName = name;
    },
  };

  const mockGeminiClient: GeminiInteractionsClient = {
    interactions: {
      create: async (params) => {
        capturedParts = Array.isArray(params.input) ? params.input : [];
        return {
          output_text: JSON.stringify({
            projectName: 'Techpoint Presentation Park',
            developerName: 'Panchshil Corporate',
            mahareraNumber: 'P52100077889',
            microMarket: 'Viman Nagar',
            address: 'Nagar Road, Viman Nagar, Pune',
            totalTowers: 2,
            totalFloors: 12,
            totalUnits: 48,
            possessionStatus: 'Ready to Move',
            possessionDate: 'Immediate',
            unitSizes: '4,500 - 28,000 sq.ft',
            typicalFloorPlate: '28,000 sq.ft',
            carpetAreaSqft: 12000,
            loadingPercent: 30,
            parkingRatio: '1:1000',
            powerBackup: '100% DG Backup',
            floorHeight: '4.0m',
            askingPsf: 115,
            askingRent: null,
            amenities: ['Grade A Lobby', 'Food Court'],
            highlights: ['30 MB Full Presentation Extracted'],
            description: 'Grade-A IT corporate tower in Viman Nagar.',
          }),
        };
      },
    },
  };

  // Mount under exact production `/api` 10 MB express.json limit
  const app = express();
  app.use('/api', express.json({ limit: '10mb' }));
  app.use('/api', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      err &&
      typeof err === 'object' &&
      ((err as { type?: string }).type === 'entity.too.large' ||
        (err as { status?: number }).status === 413)
    ) {
      res.status(413).json({
        ok: false,
        code: 'PAYLOAD_TOO_LARGE',
        message:
          'Request body exceeds the 10 MB inline API JSON limit. Upload large PDF brochures (up to 50 MB) via POST /api/ai/assistant/upload-url.',
      });
      return;
    }
    next(err);
  });
  app.use(
    '/api/ai/assistant',
    createAiRouter({
      authMiddleware: (_req, _res, next) => next(),
      getActor: () => ({ id: 'staff_user_42' }),
      storageAdapter,
      geminiFilesClient,
      clientOverride: mockGeminiClient,
      config: loadGeminiConfig({ GEMINI_API_KEY: 'test-key' }),
    })
  );

  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const extractRes = await fetch(`${baseUrl}/api/ai/assistant/extract-share-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storagePath: 'staff_user_42/8f9b7e21-4c11-4f99-a01b-91f2a773d910.pdf',
        mimeType: 'application/pdf',
        text: 'Techpoint Presentation Viman Nagar',
        imageUrls: ['https://cdn.theleasingcompany.in/projects/techpoint/facade.webp'],
      }),
    });
    assert.equal(extractRes.status, 200);
    const payload = (await extractRes.json()) as {
      ok: boolean;
      result: {
        usedAi: boolean;
        warnings: string[];
        extracted: { projectName: string | null; microMarket: string | null; askingPsf: number | null };
      };
    };
    assert.equal(payload.ok, true);
    assert.equal(payload.result.usedAi, true);
    assert.equal(payload.result.extracted.projectName, 'Techpoint Presentation Park');
    assert.equal(payload.result.extracted.microMarket, 'Viman Nagar');
    assert.equal(payload.result.extracted.askingPsf, 115);

    // Verify Gemini received the file_uri document part + imageUrl URI part (zero inline base64)
    const docPart = capturedParts.find((p) => p.type === 'document');
    assert.deepEqual(docPart, {
      type: 'document',
      uri: 'https://generativelanguage.googleapis.com/v1beta/files/techpoint_30mb_handle',
      mime_type: 'application/pdf',
    });
    const imgPart = capturedParts.find((p) => p.type === 'image');
    assert.deepEqual(imgPart, {
      type: 'image',
      uri: 'https://cdn.theleasingcompany.in/projects/techpoint/facade.webp',
      mime_type: 'image/webp',
    });

    // Verify temporary Gemini file handle was cleaned up in finally
    assert.equal(deletedHandleName, 'files/techpoint_30mb_handle');

    // Verify oversized >10 MB raw inline JSON returns explicit limit JSON (never misleading photo batch text)
    const giantInline = 'A'.repeat(10.5 * 1024 * 1024);
    const inlineTooBig = await fetch(`${baseUrl}/api/ai/assistant/extract-share-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: giantInline }),
    });
    assert.equal(inlineTooBig.status, 413);
    const errJson = (await inlineTooBig.json()) as { code: string; message: string };
    assert.equal(errJson.code, 'PAYLOAD_TOO_LARGE');
    assert.ok(errJson.message.includes('50 MB'));
    assert.ok(!errJson.message.includes('Remove some photos'));
  } finally {
    server.close();
  }
});

test('extractShareIntakePackage falls back cleanly when GEMINI_API_KEY is missing or Gemini file handle fails', async () => {
  const storageAdapter = createMockStorageAdapter();

  // 1. Missing GEMINI_API_KEY -> clean deterministic fallback without crash
  const noKeyResult = await extractShareIntakePackage({
    storagePath: 'staff_user_42/brochure-1.pdf',
    mimeType: 'application/pdf',
    text: 'Gera Imperium Alpha\nKharadi, Pune\n2400 sq.ft carpet\n₹105/sqft',
    storageAdapter,
    config: loadGeminiConfig({ GEMINI_API_KEY: '' }),
  });
  assert.equal(noKeyResult.usedAi, false);
  assert.equal(noKeyResult.extracted.projectName, 'Gera Imperium Alpha');
  assert.equal(noKeyResult.extracted.microMarket, 'Kharadi');
  assert.equal(noKeyResult.extracted.carpetAreaSqft, 2400);
  assert.equal(noKeyResult.extracted.askingPsf, 105);
  assert.ok(noKeyResult.warnings.length > 0);
  assert.match(noKeyResult.warnings[0], /GEMINI_API_KEY missing/i);

  // 2. Gemini Files API upload throws upstream failure -> clean deterministic fallback without crash
  const failingFilesClient = {
    async uploadPdf(): Promise<never> {
      throw new Error('Gemini Files API upstream 503');
    },
    async deleteFile() {},
  };
  const failedHandleResult = await extractShareIntakePackage({
    storagePath: 'staff_user_42/brochure-2.pdf',
    mimeType: 'application/pdf',
    text: 'World Trade Center\nKharadi\n5000 sq.ft',
    storageAdapter,
    geminiFilesClient: failingFilesClient,
    config: loadGeminiConfig({ GEMINI_API_KEY: 'test-key' }),
  });
  assert.equal(failedHandleResult.usedAi, false);
  assert.equal(failedHandleResult.extracted.projectName, 'World Trade Center');
  assert.equal(failedHandleResult.extracted.microMarket, 'Kharadi');
  assert.equal(failedHandleResult.extracted.carpetAreaSqft, 5000);
  assert.ok(failedHandleResult.warnings.some((w) => w.includes('Gemini Files API upstream 503')));

  // 3. Verify misleading hardcoded 413 photo-batch message is removed from apiClient.ts
  const apiClientSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/apiClient.ts'),
    'utf8'
  );
  assert.ok(
    !apiClientSrc.includes('Upload too large. Remove some photos and save in smaller batches.'),
    'Misleading 413 message must be replaced with accurate file-size limit messaging'
  );
  assert.ok(apiClientSrc.includes('max 50 MB'));
});

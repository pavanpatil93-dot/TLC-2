import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AI_INTAKE_RAW_BUCKET, AI_LIMITS } from './config.js';
import { AiModuleError } from './types.js';

export const GEMINI_FILES_UPLOAD_ENDPOINT =
  'https://generativelanguage.googleapis.com/upload/v1beta/files';
export const GEMINI_FILES_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface SignedUploadUrlTicket {
  bucket: string;
  objectPath: string;
  signedUploadUrl: string;
  token: string;
}

export interface StoredPdfStreamHandle {
  body: ReadableStream<Uint8Array> | Uint8Array;
  byteLength?: number;
  mimeType: string;
}

export interface AiIntakeStorageAdapter {
  createSignedPdfUploadUrl(params: {
    userId: string;
    mimeType?: string;
    byteSize?: number;
    accessToken?: string;
  }): Promise<SignedUploadUrlTicket>;
  openStoredPdf(params: {
    storagePath: string;
    accessToken?: string;
  }): Promise<StoredPdfStreamHandle>;
}

export interface UploadedGeminiFileHandle {
  /** Resource name returned by Gemini Files API, e.g. `files/abc123xyz` */
  name: string;
  /** Canonical `file_uri` passed to Gemini generation/interactions, e.g. `https://generativelanguage.googleapis.com/v1beta/files/abc123xyz` */
  fileUri: string;
  mimeType: string;
  sizeBytes?: number;
}

export interface GeminiFilesApiClient {
  uploadPdf(params: {
    body: ReadableStream<Uint8Array> | Uint8Array;
    byteLength?: number;
    mimeType?: string;
    displayName?: string;
    signal?: AbortSignal;
  }): Promise<UploadedGeminiFileHandle>;
  deleteFile(fileName: string): Promise<void>;
}

export function sanitizeStorageUserSegment(userId: string): string {
  const cleaned = String(userId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 96);
  return cleaned || 'staff';
}

export function buildAiIntakePdfObjectPath(userId: string, uuid = crypto.randomUUID()): string {
  const safeUser = sanitizeStorageUserSegment(userId);
  const safeId = String(uuid || crypto.randomUUID())
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return `${safeUser}/${safeId || crypto.randomUUID()}.pdf`;
}

export function validateAiIntakeStoragePath(rawPath: string): string {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) {
    throw new AiModuleError('INVALID_INPUT', 'storagePath is required.', 400, false);
  }
  if (
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.startsWith('/') ||
    /^[a-z]+:\/\//i.test(trimmed) ||
    !/^[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9._-]{1,160}\.pdf$/i.test(trimmed)
  ) {
    throw new AiModuleError(
      'INVALID_INPUT',
      `Invalid storagePath "${trimmed}". Expected "<user_id>/<uuid>.pdf" inside bucket "${AI_INTAKE_RAW_BUCKET}".`,
      400,
      false
    );
  }
  return trimmed;
}

export function assertValidSignedPdfUploadParams(params: {
  mimeType?: string;
  byteSize?: number;
}): { mimeType: 'application/pdf'; byteSize?: number } {
  const rawMime = String(params.mimeType ?? 'application/pdf').trim().toLowerCase();
  const normalizedMime = rawMime || 'application/pdf';
  if (normalizedMime !== 'application/pdf') {
    throw new AiModuleError(
      'INVALID_INPUT',
      `Direct signed upload only accepts PDF brochures (application/pdf), received "${params.mimeType}".`,
      400,
      false
    );
  }

  if (params.byteSize !== undefined && params.byteSize !== null) {
    const size = Number(params.byteSize);
    if (!Number.isFinite(size) || size <= 0) {
      throw new AiModuleError(
        'INVALID_INPUT',
        'PDF file byteSize must be a positive number.',
        400,
        false
      );
    }
    if (size > AI_LIMITS.MAX_SIGNED_PDF_BYTES) {
      const sizeMb = (size / (1024 * 1024)).toFixed(1);
      const maxMb = Math.round(AI_LIMITS.MAX_SIGNED_PDF_BYTES / (1024 * 1024));
      throw new AiModuleError(
        'PAYLOAD_TOO_LARGE',
        `PDF brochure (${sizeMb} MB) exceeds the ${maxMb} MB maximum upload limit.`,
        413,
        false
      );
    }
    return { mimeType: 'application/pdf', byteSize: Math.floor(size) };
  }

  return { mimeType: 'application/pdf' };
}

function resolveSupabaseCredentials(env: NodeJS.ProcessEnv = process.env): {
  url: string;
  serviceRoleKey: string;
  anonKey: string;
} {
  const url = (
    env.TLC_SUPABASE_URL ||
    env.SUPABASE_URL ||
    env.NEXT_PUBLIC_TLC_SUPABASE_URL ||
    ''
  ).trim();
  const serviceRoleKey = (
    env.TLC_SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  const anonKey = (
    env.TLC_SUPABASE_ANON_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.TLC_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  return { url, serviceRoleKey, anonKey };
}

export function createSupabaseAiIntakeStorageAdapter(options?: {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  bucket?: string;
}): AiIntakeStorageAdapter {
  const env = options?.env ?? process.env;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const bucket = options?.bucket ?? AI_INTAKE_RAW_BUCKET;
  let bucketEnsured = false;

  const buildClient = (accessToken?: string): { client: SupabaseClient; hasServiceRole: boolean } => {
    const { url, serviceRoleKey, anonKey } = resolveSupabaseCredentials(env);
    const key = serviceRoleKey || anonKey;
    if (!url || !key || url.includes('example.supabase.co')) {
      throw new AiModuleError(
        'UPSTREAM_ERROR',
        'Supabase Storage is not configured for direct large-PDF uploads in this environment.',
        503,
        false
      );
    }
    const hasServiceRole = Boolean(serviceRoleKey);
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: fetchImpl,
        ...(!hasServiceRole && accessToken
          ? { headers: { Authorization: `Bearer ${accessToken}` } }
          : {}),
      },
    });
    return { client, hasServiceRole };
  };

  const ensureBucketIfAdmin = async (client: SupabaseClient, hasServiceRole: boolean) => {
    if (bucketEnsured || !hasServiceRole) return;
    bucketEnsured = true;
    try {
      await client.storage.createBucket(bucket, {
        public: false,
        fileSizeLimit: AI_LIMITS.MAX_SIGNED_PDF_BYTES,
        allowedMimeTypes: ['application/pdf'],
      });
    } catch {
      // Ignore if bucket already exists or cannot be created dynamically
    }
  };

  return {
    async createSignedPdfUploadUrl(params) {
      assertValidSignedPdfUploadParams({
        mimeType: params.mimeType,
        byteSize: params.byteSize,
      });
      const objectPath = buildAiIntakePdfObjectPath(params.userId);
      const { client, hasServiceRole } = buildClient(params.accessToken);
      await ensureBucketIfAdmin(client, hasServiceRole);

      const { data, error } = await client.storage
        .from(bucket)
        .createSignedUploadUrl(objectPath);
      if (error || !data?.signedUrl || !data?.token) {
        throw new AiModuleError(
          'UPSTREAM_ERROR',
          `Failed to create Supabase Storage signed upload URL for bucket "${bucket}": ${error?.message || 'missing signedUrl/token'}`,
          502,
          true
        );
      }

      return {
        bucket,
        objectPath,
        signedUploadUrl: data.signedUrl,
        token: data.token,
      };
    },

    async openStoredPdf(params) {
      const safePath = validateAiIntakeStoragePath(params.storagePath);
      const { client } = buildClient(params.accessToken);
      const { data, error } = await client.storage
        .from(bucket)
        .createSignedUrl(safePath, 180);
      if (error || !data?.signedUrl) {
        throw new AiModuleError(
          'INVALID_INPUT',
          `Unable to locate uploaded PDF "${safePath}" in bucket "${bucket}": ${error?.message || 'not found'}`,
          404,
          false
        );
      }

      const response = await fetchImpl(data.signedUrl);
      if (!response.ok) {
        throw new AiModuleError(
          'UPSTREAM_ERROR',
          `Failed to read stored PDF from Supabase Storage (HTTP ${response.status}).`,
          response.status === 404 ? 404 : 502,
          response.status >= 500
        );
      }

      const contentLengthHeader = response.headers.get('content-length');
      const byteLength =
        contentLengthHeader && /^\d+$/.test(contentLengthHeader)
          ? Number(contentLengthHeader)
          : undefined;
      if (byteLength !== undefined && byteLength > AI_LIMITS.MAX_SIGNED_PDF_BYTES) {
        if (response.body) {
          await response.body.cancel().catch(() => {});
        }
        const sizeMb = (byteLength / (1024 * 1024)).toFixed(1);
        const maxMb = Math.round(AI_LIMITS.MAX_SIGNED_PDF_BYTES / (1024 * 1024));
        throw new AiModuleError(
          'PAYLOAD_TOO_LARGE',
          `Stored PDF brochure (${sizeMb} MB) exceeds the ${maxMb} MB maximum processing limit.`,
          413,
          false
        );
      }

      if (response.body) {
        return {
          body: response.body,
          byteLength,
          mimeType: 'application/pdf',
        };
      }

      const arrayBuf = await response.arrayBuffer();
      if (arrayBuf.byteLength > AI_LIMITS.MAX_SIGNED_PDF_BYTES) {
        const sizeMb = (arrayBuf.byteLength / (1024 * 1024)).toFixed(1);
        const maxMb = Math.round(AI_LIMITS.MAX_SIGNED_PDF_BYTES / (1024 * 1024));
        throw new AiModuleError(
          'PAYLOAD_TOO_LARGE',
          `Stored PDF brochure (${sizeMb} MB) exceeds the ${maxMb} MB maximum processing limit.`,
          413,
          false
        );
      }
      return {
        body: new Uint8Array(arrayBuf),
        byteLength: arrayBuf.byteLength,
        mimeType: 'application/pdf',
      };
    },
  };
}

function parseGeminiFilePayload(raw: unknown): {
  name: string;
  fileUri: string;
  mimeType: string;
  state?: string;
} | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const fileObj =
    root.file && typeof root.file === 'object'
      ? (root.file as Record<string, unknown>)
      : root;
  const uri =
    typeof fileObj.uri === 'string' && fileObj.uri.trim()
      ? fileObj.uri.trim()
      : typeof fileObj.file_uri === 'string' && fileObj.file_uri.trim()
        ? fileObj.file_uri.trim()
        : '';
  if (!uri) return null;
  let name = typeof fileObj.name === 'string' ? fileObj.name.trim() : '';
  if (!name) {
    const match = uri.match(/\/(files\/[A-Za-z0-9_-]+)$/);
    if (match) name = match[1];
  }
  const mimeType =
    typeof fileObj.mimeType === 'string' && fileObj.mimeType.trim()
      ? fileObj.mimeType.trim()
      : typeof fileObj.mime_type === 'string' && fileObj.mime_type.trim()
        ? fileObj.mime_type.trim()
        : 'application/pdf';
  const state = typeof fileObj.state === 'string' ? fileObj.state.trim().toUpperCase() : undefined;
  return { name: name || uri, fileUri: uri, mimeType, state };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createGeminiFilesApiClient(options: {
  apiKey: string;
  fetchImpl?: typeof fetch;
  uploadEndpoint?: string;
  apiBase?: string;
  pollIntervalMs?: number;
}): GeminiFilesApiClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const uploadEndpoint = options.uploadEndpoint ?? GEMINI_FILES_UPLOAD_ENDPOINT;
  const apiBase = (options.apiBase ?? GEMINI_FILES_API_BASE).replace(/\/+$/, '');
  const pollIntervalMs = options.pollIntervalMs ?? 500;

  return {
    async uploadPdf(params) {
      const apiKey = String(options.apiKey || '').trim();
      if (!apiKey) {
        throw new AiModuleError(
          'API_KEY_MISSING',
          'GEMINI_API_KEY is not configured for Gemini Files API upload.',
          503,
          false
        );
      }

      const mimeType = (params.mimeType || 'application/pdf').trim() || 'application/pdf';
      const startHeaders: Record<string, string> = {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Type': mimeType,
      };
      if (params.byteLength && params.byteLength > 0) {
        startHeaders['X-Goog-Upload-Header-Content-Length'] = String(params.byteLength);
      }

      const startResp = await fetchImpl(uploadEndpoint, {
        method: 'POST',
        headers: startHeaders,
        body: JSON.stringify({
          file: { display_name: params.displayName || 'tlc-intake-brochure.pdf' },
        }),
        signal: params.signal,
      });

      if (!startResp.ok) {
        const detail = await startResp.text().catch(() => '');
        throw new AiModuleError(
          'UPSTREAM_ERROR',
          `Gemini Files API start upload failed (HTTP ${startResp.status}): ${detail.slice(0, 240)}`,
          startResp.status === 429 ? 429 : 502,
          startResp.status >= 500 || startResp.status === 429
        );
      }

      const uploadUrl =
        startResp.headers.get('x-goog-upload-url') ||
        startResp.headers.get('X-Goog-Upload-URL');

      let parsedFile: ReturnType<typeof parseGeminiFilePayload> = null;

      if (uploadUrl) {
        const uploadHeaders: Record<string, string> = {
          'X-Goog-Upload-Offset': '0',
          'X-Goog-Upload-Command': 'upload, finalize',
          'Content-Type': mimeType,
        };
        if (params.byteLength && params.byteLength > 0) {
          uploadHeaders['Content-Length'] = String(params.byteLength);
        }

        const isStream = !(params.body instanceof Uint8Array);
        const uploadInit: RequestInit & { duplex?: 'half' } = {
          method: 'POST',
          headers: uploadHeaders,
          body:
            params.body instanceof Uint8Array
              ? Buffer.from(params.body)
              : (params.body as unknown as BodyInit),
          signal: params.signal,
          ...(isStream ? { duplex: 'half' } : {}),
        };

        const finalizeResp = await fetchImpl(uploadUrl, uploadInit);
        if (!finalizeResp.ok) {
          const detail = await finalizeResp.text().catch(() => '');
          throw new AiModuleError(
            'UPSTREAM_ERROR',
            `Gemini Files API stream finalize failed (HTTP ${finalizeResp.status}): ${detail.slice(0, 240)}`,
            finalizeResp.status === 429 ? 429 : 502,
            finalizeResp.status >= 500 || finalizeResp.status === 429
          );
        }
        const finalizeJson = await finalizeResp.json().catch(() => null);
        parsedFile = parseGeminiFilePayload(finalizeJson);
      } else {
        if ( !(params.body instanceof Uint8Array) && typeof params.body?.cancel === 'function') {
          await params.body.cancel().catch(() => {});
        }
        const directJson = await startResp.json().catch(() => null);
        parsedFile = parseGeminiFilePayload(directJson);
      }

      if (!parsedFile || !parsedFile.fileUri) {
        throw new AiModuleError(
          'UPSTREAM_ERROR',
          'Gemini Files API response did not include a valid file.uri.',
          502,
          false
        );
      }

      if (parsedFile.state === 'FAILED') {
        throw new AiModuleError(
          'UPSTREAM_ERROR',
          `Gemini Files API failed processing file "${parsedFile.name}".`,
          502,
          false
        );
      }

      if (parsedFile.state === 'PROCESSING' && parsedFile.name.startsWith('files/')) {
        for (let poll = 0; poll < 8; poll += 1) {
          await sleep(pollIntervalMs);
          const pollResp = await fetchImpl(`${apiBase}/${parsedFile.name}`, {
            method: 'GET',
            headers: { 'x-goog-api-key': apiKey },
            signal: params.signal,
          });
          if (!pollResp.ok) break;
          const pollJson = await pollResp.json().catch(() => null);
          const updated = parseGeminiFilePayload(pollJson);
          if (updated?.state === 'FAILED') {
            throw new AiModuleError(
              'UPSTREAM_ERROR',
              `Gemini Files API failed processing file "${parsedFile.name}".`,
              502,
              false
            );
          }
          if (!updated?.state || updated.state === 'ACTIVE') {
            parsedFile = updated ?? parsedFile;
            break;
          }
        }
      }

      return {
        name: parsedFile.name,
        fileUri: parsedFile.fileUri,
        mimeType: parsedFile.mimeType,
        sizeBytes: params.byteLength,
      };
    },

    async deleteFile(fileName: string) {
      const apiKey = String(options.apiKey || '').trim();
      const rawName = String(fileName || '').trim();
      if (!apiKey || !rawName) return;
      const resourcePath = rawName.startsWith('files/')
        ? rawName
        : rawName.includes('/files/')
          ? rawName.slice(rawName.indexOf('files/'))
          : `files/${rawName}`;

      const resp = await fetchImpl(`${apiBase}/${resourcePath}`, {
        method: 'DELETE',
        headers: { 'x-goog-api-key': apiKey },
      });
      if (!resp.ok && resp.status !== 404) {
        throw new AiModuleError(
          'UPSTREAM_ERROR',
          `Failed to delete temporary Gemini file "${resourcePath}" (HTTP ${resp.status}).`,
          502,
          false
        );
      }
    },
  };
}

/**
 * Streams a stored PDF from Supabase Storage into the Gemini Files API, invokes `fn`
 * with the uploaded `fileUri`, and guarantees temporary Gemini file deletion in `finally`.
 */
export async function withGeminiStoredPdfHandle<T>(
  params: {
    storagePath: string;
    accessToken?: string;
    displayName?: string;
    storageAdapter: AiIntakeStorageAdapter;
    geminiFilesClient: GeminiFilesApiClient;
    signal?: AbortSignal;
  },
  fn: (handle: UploadedGeminiFileHandle) => Promise<T>
): Promise<T> {
  const stored = await params.storageAdapter.openStoredPdf({
    storagePath: params.storagePath,
    accessToken: params.accessToken,
  });

  let handle: UploadedGeminiFileHandle | null = null;
  try {
    handle = await params.geminiFilesClient.uploadPdf({
      body: stored.body,
      byteLength: stored.byteLength,
      mimeType: stored.mimeType,
      displayName: params.displayName || params.storagePath.split('/').pop(),
      signal: params.signal,
    });
    return await fn(handle);
  } finally {
    if (handle?.name) {
      await params.geminiFilesClient.deleteFile(handle.name).catch(() => {});
    }
  }
}

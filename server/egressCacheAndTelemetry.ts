import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export type EgressDomainBucket =
  | 'projects'
  | 'project_edits'
  | 'properties'
  | 'properties_public'
  | 'brokers'
  | 'central_media'
  | 'user_profiles'
  | 'other';

export interface EgressBucketMetrics {
  queryCount: number;
  rowsReturned: number;
  estimatedWireBytes: number;
  cacheHits: number;
  cacheMisses: number;
  singleflightCoalesced: number;
  invalidations: number;
  errors: number;
}

export interface ApiRouteEgressMetrics {
  responses: number;
  totalBytes: number;
  maxBytes: number;
}

export interface EgressTelemetrySnapshot {
  startedAt: string;
  uptimeSeconds: number;
  totals: {
    dbQueries: number;
    dbRowsReturned: number;
    dbEstimatedWireBytes: number;
    cacheHits: number;
    cacheMisses: number;
    singleflightCoalesced: number;
    cacheHitRatio: number;
    apiResponses: number;
    apiResponseBytes: number;
  };
  buckets: Record<EgressDomainBucket, EgressBucketMetrics>;
  routes: Record<string, ApiRouteEgressMetrics>;
}

const ALL_BUCKETS: readonly EgressDomainBucket[] = [
  'projects',
  'project_edits',
  'properties',
  'properties_public',
  'brokers',
  'central_media',
  'user_profiles',
  'other',
] as const;

function emptyBucket(): EgressBucketMetrics {
  return {
    queryCount: 0,
    rowsReturned: 0,
    estimatedWireBytes: 0,
    cacheHits: 0,
    cacheMisses: 0,
    singleflightCoalesced: 0,
    invalidations: 0,
    errors: 0,
  };
}

/**
 * Classify a SQL statement strictly by target table without inspecting any
 * bound parameter values or confidential identifiers.
 */
export function classifySqlBucket(sql: string): EgressDomainBucket {
  const s = sql.toLowerCase();
  if (s.includes('tlc_metrics.project_edits')) return 'project_edits';
  if (s.includes('tlc_projects')) return 'projects';
  if (s.includes('inv_recovery_restore') || s.includes('inventory_recovery_restore')) {
    return 'properties_public';
  }
  if (s.includes('tlc_properties')) return 'properties';
  if (s.includes('tlc_broker_profiles')) return 'brokers';
  if (s.includes('tlc_central_media')) return 'central_media';
  if (s.includes('tlc_user_profiles')) return 'user_profiles';
  return 'other';
}

/**
 * Fast, side-effect-free wire-byte estimate for returned rows.
 * Never logs, stores, or retains any row values or PII.
 */
export function estimateRowsWireBytes(rows: readonly unknown[]): number {
  if (!Array.isArray(rows) || rows.length === 0) return 0;
  try {
    let total = 0;
    for (let i = 0; i < rows.length; i += 1) {
      total += Buffer.byteLength(JSON.stringify(rows[i]) || '', 'utf8');
    }
    return total;
  } catch {
    return 0;
  }
}

export class EgressTelemetryCollector {
  private startedAtMs = Date.now();
  private startedAtIso = new Date(this.startedAtMs).toISOString();
  private buckets: Record<EgressDomainBucket, EgressBucketMetrics> = {
    projects: emptyBucket(),
    project_edits: emptyBucket(),
    properties: emptyBucket(),
    properties_public: emptyBucket(),
    brokers: emptyBucket(),
    central_media: emptyBucket(),
    user_profiles: emptyBucket(),
    other: emptyBucket(),
  };
  private routes = new Map<string, ApiRouteEgressMetrics>();

  recordDbQuery(bucket: EgressDomainBucket, rowsReturned: number, estimatedWireBytes: number): void {
    const b = this.buckets[bucket];
    b.queryCount += 1;
    b.rowsReturned += Math.max(0, rowsReturned);
    b.estimatedWireBytes += Math.max(0, estimatedWireBytes);
  }

  recordDbError(bucket: EgressDomainBucket): void {
    this.buckets[bucket].errors += 1;
  }

  recordCacheHit(bucket: EgressDomainBucket): void {
    this.buckets[bucket].cacheHits += 1;
  }

  recordCacheMiss(bucket: EgressDomainBucket): void {
    this.buckets[bucket].cacheMisses += 1;
  }

  recordSingleflightCoalesced(bucket: EgressDomainBucket): void {
    this.buckets[bucket].singleflightCoalesced += 1;
  }

  recordInvalidation(bucket: EgressDomainBucket): void {
    this.buckets[bucket].invalidations += 1;
  }

  recordApiResponse(routePattern: string, byteLength: number): void {
    const safeBytes = Math.max(0, Math.trunc(byteLength));
    const key =
      this.routes.has(routePattern) || this.routes.size < 48 ? routePattern : 'OTHER /api/*';
    const existing = this.routes.get(key);
    if (existing) {
      existing.responses += 1;
      existing.totalBytes += safeBytes;
      if (safeBytes > existing.maxBytes) existing.maxBytes = safeBytes;
    } else {
      this.routes.set(key, {
        responses: 1,
        totalBytes: safeBytes,
        maxBytes: safeBytes,
      });
    }
  }

  reset(): void {
    this.startedAtMs = Date.now();
    this.startedAtIso = new Date(this.startedAtMs).toISOString();
    for (const k of ALL_BUCKETS) {
      this.buckets[k] = emptyBucket();
    }
    this.routes.clear();
  }

  snapshot(): EgressTelemetrySnapshot {
    let dbQueries = 0;
    let dbRowsReturned = 0;
    let dbEstimatedWireBytes = 0;
    let cacheHits = 0;
    let cacheMisses = 0;
    let singleflightCoalesced = 0;
    const bucketsOut = {} as Record<EgressDomainBucket, EgressBucketMetrics>;

    for (const k of ALL_BUCKETS) {
      const b = this.buckets[k];
      bucketsOut[k] = { ...b };
      dbQueries += b.queryCount;
      dbRowsReturned += b.rowsReturned;
      dbEstimatedWireBytes += b.estimatedWireBytes;
      cacheHits += b.cacheHits;
      cacheMisses += b.cacheMisses;
      singleflightCoalesced += b.singleflightCoalesced;
    }

    let apiResponses = 0;
    let apiResponseBytes = 0;
    const routesOut: Record<string, ApiRouteEgressMetrics> = {};
    for (const [k, v] of this.routes.entries()) {
      routesOut[k] = { ...v };
      apiResponses += v.responses;
      apiResponseBytes += v.totalBytes;
    }

    const totalLookups = cacheHits + cacheMisses + singleflightCoalesced;
    const savedLookups = cacheHits + singleflightCoalesced;
    const cacheHitRatio =
      totalLookups > 0 ? Number((savedLookups / totalLookups).toFixed(4)) : 0;

    return {
      startedAt: this.startedAtIso,
      uptimeSeconds: Math.max(0, Math.round((Date.now() - this.startedAtMs) / 1000)),
      totals: {
        dbQueries,
        dbRowsReturned,
        dbEstimatedWireBytes,
        cacheHits,
        cacheMisses,
        singleflightCoalesced,
        cacheHitRatio,
        apiResponses,
        apiResponseBytes,
      },
      buckets: bucketsOut,
      routes: routesOut,
    };
  }
}

/**
 * Normalize an incoming API request path into a fixed, PII-free route bucket
 * (never retains IDs, slugs, phone numbers, emails, or query parameters).
 */
export function normalizeTelemetryRoutePattern(method: string, pathOnly: string): string {
  const m = method.toUpperCase();
  const p = pathOnly.split('?')[0] || '/';
  if (p === '/api/projects') return `${m} /api/projects`;
  if (p === '/api/projects/search') return `${m} /api/projects/search`;
  if (p.startsWith('/api/public/projects/')) return `${m} /api/public/projects/:slug`;
  if (p === '/api/properties/public') return `${m} /api/properties/public`;
  if (p === '/api/properties/reverification') return `${m} /api/properties/reverification`;
  if (p === '/api/properties/my-summaries') return `${m} /api/properties/my-summaries`;
  if (p.startsWith('/api/public/properties/')) return `${m} /api/public/properties/:id`;
  if (p === '/api/properties' || p.startsWith('/api/properties/')) return `${m} /api/properties/*`;
  if (p === '/api/brokers') return `${m} /api/brokers`;
  if (p === '/api/brokers/me') return `${m} /api/brokers/me`;
  if (p.startsWith('/api/brokers/')) return `${m} /api/brokers/*`;
  if (p === '/api/admin/central-media' || p.startsWith('/api/admin/central-media/')) {
    return `${m} /api/admin/central-media`;
  }
  if (p.startsWith('/api/auth/')) return `${m} /api/auth/*`;
  if (p.startsWith('/api/referrals/')) return `${m} /api/referrals/*`;
  if (p === '/api/traffic' || p === '/api/admin/traffic') return `${m} ${p}`;
  if (p === '/api/health') return `${m} /api/health`;
  if (p.startsWith('/api/admin/')) return `${m} /api/admin/*`;
  if (p.startsWith('/api/')) return `OTHER /api/*`;
  return `${m} SSR/HTML`;
}

/**
 * Lightweight Express middleware measuring outgoing response byte counts without
 * buffering or logging response payloads.
 */
export function createApiResponseSizeMonitor(collector: EgressTelemetryCollector) {
  return (req: Request, res: Response, next: NextFunction): void => {
    let bytesWritten = 0;
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = ((chunk: unknown, ...args: unknown[]) => {
      if (chunk) {
        bytesWritten += Buffer.isBuffer(chunk)
          ? chunk.byteLength
          : typeof chunk === 'string'
            ? Buffer.byteLength(chunk, 'utf8')
            : 0;
      }
      return (origWrite as (...a: unknown[]) => boolean)(chunk, ...args);
    }) as typeof res.write;

    res.end = ((chunk?: unknown, ...args: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        bytesWritten += Buffer.isBuffer(chunk)
          ? chunk.byteLength
          : typeof chunk === 'string'
            ? Buffer.byteLength(chunk, 'utf8')
            : 0;
      }
      const headerLen = Number(res.getHeader('content-length'));
      const finalBytes = Number.isFinite(headerLen) && headerLen > 0 ? headerLen : bytesWritten;
      collector.recordApiResponse(
        normalizeTelemetryRoutePattern(req.method, req.originalUrl || req.url || '/'),
        finalBytes
      );
      return (origEnd as (...a: unknown[]) => Response)(chunk, ...args);
    }) as typeof res.end;

    next();
  };
}

/**
 * Epoch-guarded single-entry cache with bounded TTL, concurrent request
 * deduplication (singleflight), defensive cloning, and instant write invalidation.
 *
 * If `invalidate()` is called while a load is already in flight, the in-flight
 * promise still resolves for its callers, but does NOT populate the cache for
 * the new epoch — preventing stale write races.
 */
export class BoundedSingleflightCache<T> {
  private value: T | undefined;
  private hasValue = false;
  private expiresAt = 0;
  private epoch = 1;
  private inflight: Promise<T> | null = null;
  private inflightEpoch = 0;
  private readonly ttlMs: number;
  private readonly bucket: EgressDomainBucket;
  private readonly telemetry?: EgressTelemetryCollector;
  private readonly cloneFn: (val: T) => T;

  constructor(options: {
    ttlMs: number;
    maxTtlMs?: number;
    bucket: EgressDomainBucket;
    telemetry?: EgressTelemetryCollector;
    cloneFn?: (val: T) => T;
  }) {
    const cap = options.maxTtlMs ?? 600_000;
    this.ttlMs = Math.min(cap, Math.max(0, Math.trunc(options.ttlMs)));
    this.bucket = options.bucket;
    this.telemetry = options.telemetry;
    this.cloneFn = options.cloneFn ?? ((val: T) => structuredClone(val));
  }

  getEpoch(): number {
    return this.epoch;
  }

  peek(): T | undefined {
    if (this.ttlMs > 0 && this.hasValue && Date.now() < this.expiresAt) {
      this.telemetry?.recordCacheHit(this.bucket);
      return this.value;
    }
    return undefined;
  }

  invalidate(): void {
    this.epoch += 1;
    this.hasValue = false;
    this.value = undefined;
    this.expiresAt = 0;
    this.inflight = null;
    this.telemetry?.recordInvalidation(this.bucket);
  }

  async getOrLoad(loader: () => Promise<T>, options?: { forceRefresh?: boolean }): Promise<T> {
    if (this.ttlMs <= 0) {
      return loader();
    }
    const now = Date.now();
    if (!options?.forceRefresh && this.hasValue && now < this.expiresAt) {
      this.telemetry?.recordCacheHit(this.bucket);
      return this.cloneFn(this.value as T);
    }

    if (!options?.forceRefresh && this.inflight && this.inflightEpoch === this.epoch) {
      this.telemetry?.recordSingleflightCoalesced(this.bucket);
      const shared = await this.inflight;
      return this.cloneFn(shared);
    }

    if (options?.forceRefresh) {
      this.epoch += 1;
      this.hasValue = false;
      this.value = undefined;
      this.expiresAt = 0;
    }

    this.telemetry?.recordCacheMiss(this.bucket);
    const startEpoch = this.epoch;
    const promise = loader();
    this.inflight = promise;
    this.inflightEpoch = startEpoch;

    try {
      const fresh = await promise;
      if (this.epoch === startEpoch) {
        this.value = this.cloneFn(fresh);
        this.hasValue = true;
        this.expiresAt = Date.now() + this.ttlMs;
      }
      return this.cloneFn(fresh);
    } finally {
      if (this.inflight === promise) {
        this.inflight = null;
      }
    }
  }
}

interface KeyedEntry<V> {
  value: V;
  expiresAt: number;
  tags: string[];
}

/**
 * Bounded LRU-evicting keyed cache with per-key singleflight deduplication,
 * strict TTL ceiling, and tag-based instant eviction (used for short-lived
 * user profile & verified-token lookups so role/status revocation is immediate).
 */
export class BoundedKeyedSingleflightCache<V> {
  private entries = new Map<string, KeyedEntry<V>>();
  private inflight = new Map<string, { epoch: number; promise: Promise<V> }>();
  private keyEpochs = new Map<string, number>();
  private globalEpoch = 1;
  private readonly defaultTtlMs: number;
  private readonly maxEntries: number;
  private readonly bucket: EgressDomainBucket;
  private readonly telemetry?: EgressTelemetryCollector;
  private readonly cloneFn: (val: V) => V;

  constructor(options: {
    ttlMs: number;
    maxEntries: number;
    bucket: EgressDomainBucket;
    telemetry?: EgressTelemetryCollector;
    cloneFn?: (val: V) => V;
  }) {
    this.defaultTtlMs = Math.max(0, Math.trunc(options.ttlMs));
    this.maxEntries = Math.max(16, Math.trunc(options.maxEntries));
    this.bucket = options.bucket;
    this.telemetry = options.telemetry;
    this.cloneFn = options.cloneFn ?? ((val: V) => structuredClone(val));
  }

  private bumpKeyEpoch(key: string): void {
    this.keyEpochs.set(key, (this.keyEpochs.get(key) ?? 0) + 1);
    if (this.keyEpochs.size > this.maxEntries * 2) {
      this.keyEpochs.clear();
      this.globalEpoch += 1;
    }
  }

  invalidateKey(key: string): void {
    this.entries.delete(key);
    this.inflight.delete(key);
    this.bumpKeyEpoch(key);
    this.telemetry?.recordInvalidation(this.bucket);
  }

  invalidateByTag(tag: string): void {
    if (!tag) return;
    let evicted = false;
    for (const [k, entry] of this.entries.entries()) {
      if (entry.tags.includes(tag)) {
        this.entries.delete(k);
        this.inflight.delete(k);
        this.bumpKeyEpoch(k);
        evicted = true;
      }
    }
    // Also bump global epoch if any in-flight load has not yet registered its tags
    if (!evicted && this.inflight.size > 0) {
      this.globalEpoch += 1;
      this.inflight.clear();
    }
    this.telemetry?.recordInvalidation(this.bucket);
  }

  clearAll(): void {
    this.entries.clear();
    this.inflight.clear();
    this.keyEpochs.clear();
    this.globalEpoch += 1;
    this.telemetry?.recordInvalidation(this.bucket);
  }

  async getOrLoad(
    key: string,
    loader: () => Promise<{ value: V; tags?: string[]; maxExpiresAtMs?: number; cacheable?: boolean }>
  ): Promise<V> {
    if (this.defaultTtlMs <= 0) {
      const out = await loader();
      return out.value;
    }

    const now = Date.now();
    const cached = this.entries.get(key);
    if (cached) {
      if (now < cached.expiresAt) {
        // Refresh LRU order
        this.entries.delete(key);
        this.entries.set(key, cached);
        this.telemetry?.recordCacheHit(this.bucket);
        return this.cloneFn(cached.value);
      }
      this.entries.delete(key);
    }

    const currentGlobal = this.globalEpoch;
    const currentKeyEpoch = this.keyEpochs.get(key) ?? 0;
    const existingFlight = this.inflight.get(key);
    if (existingFlight && existingFlight.epoch === currentGlobal + currentKeyEpoch) {
      this.telemetry?.recordSingleflightCoalesced(this.bucket);
      const val = await existingFlight.promise;
      return this.cloneFn(val);
    }

    this.telemetry?.recordCacheMiss(this.bucket);
    const startStamp = currentGlobal + currentKeyEpoch;
    const promise = (async () => {
      const loaded = await loader();
      const afterNow = Date.now();
      let expiresAt = afterNow + this.defaultTtlMs;
      if (typeof loaded.maxExpiresAtMs === 'number' && Number.isFinite(loaded.maxExpiresAtMs)) {
        expiresAt = Math.min(expiresAt, loaded.maxExpiresAtMs);
      }
      const stillValid =
        loaded.cacheable !== false &&
        expiresAt > afterNow &&
        this.globalEpoch + (this.keyEpochs.get(key) ?? 0) === startStamp;

      if (stillValid) {
        if (this.entries.size >= this.maxEntries) {
          const oldestKey = this.entries.keys().next().value;
          if (oldestKey !== undefined) {
            this.entries.delete(oldestKey);
          }
        }
        this.entries.set(key, {
          value: this.cloneFn(loaded.value),
          expiresAt,
          tags: loaded.tags ?? [],
        });
      }
      return loaded.value;
    })();

    this.inflight.set(key, { epoch: startStamp, promise });
    try {
      const result = await promise;
      return this.cloneFn(result);
    } finally {
      const cur = this.inflight.get(key);
      if (cur?.promise === promise) {
        this.inflight.delete(key);
      }
    }
  }
}

export function hashBearerTokenForCacheKey(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Decode JWT `exp` claim (without trusting unverified claims for auth — strictly
 * used as an upper bound so cached verification NEVER outlives token expiry).
 */
export function extractJwtExpiryMs(token: string): number | undefined {
  const parts = token.split('.');
  if (parts.length !== 3) return undefined;
  try {
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(payloadJson) as { exp?: unknown };
    if (typeof parsed.exp === 'number' && Number.isFinite(parsed.exp) && parsed.exp > 0) {
      return parsed.exp * 1000;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

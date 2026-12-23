/**
 * Server-only runtime configuration for The Leasing Company (TLC V2.0).
 * Uses the existing TLC2-Staging Supabase project (cphnghmxnylcmpusmnvl) with the
 * anon/publishable key for authentication and TLC_DATABASE_URL for PostgreSQL persistence.
 * Does NOT require TLC_SUPABASE_SERVICE_ROLE_KEY.
 */

export const EXPECTED_SUPABASE_PROJECT_REF = 'cphnghmxnylcmpusmnvl';
export const DEFAULT_SUPABASE_URL = `https://${EXPECTED_SUPABASE_PROJECT_REF}.supabase.co`;
export const AUTHORIZED_MASTER_SHEET_ID = '1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
export const OFFICIAL_TLC_WHATSAPP_NUMBER = '919766880099';
export const STAFF_EMAIL_DOMAIN = '@theleasingcompany.in';

/**
 * Exact authorized browser origins (NO wildcard `*` or broad subdomain wildcards).
 * Additional exact origins may be provided via comma-separated TLC_ALLOWED_ORIGINS.
 */
export const AUTHORIZED_DEFAULT_ORIGINS = [
  'https://theleasingcompany.in',
  'https://www.theleasingcompany.in',
  'https://ais-dev-ydu2c6fpztb5rvqbnk3p7a-816867713669.asia-southeast1.run.app',
  'https://ais-pre-ydu2c6fpztb5rvqbnk3p7a-816867713669.asia-southeast1.run.app',
  'https://tlc2-web-preview.vercel.app',
] as const;

export interface ServerRuntimeConfig {
  nodeEnv: string;
  isProduction: boolean;
  isVercel: boolean;
  port: number;
  publicHostname: string;
  allowedOrigins: string[];
  resolvedAllowedOrigins: string[];
  supabaseUrl: string;
  supabaseProjectRef: string;
  supabaseProjectMatchesExpected: boolean;
  supabaseUrlSource: 'TLC_SUPABASE_URL' | 'NEXT_PUBLIC_TLC_SUPABASE_URL' | 'default';
  supabaseKeySource:
    | 'TLC_SUPABASE_ANON_KEY'
    | 'NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY'
    | 'TLC_SUPABASE_PUBLISHABLE_KEY'
    | 'NEXT_PUBLIC_TLC_SUPABASE_PUBLISHABLE_KEY'
    | 'TLC_AUTH_ANON_KEY'
    | 'none';
  supabaseAnonKey: string;
  databaseUrl: string;
  authJwksUrl: string;
  authIssuer: string;
  authAudience: string;
  masterSheetId: string;
  googleServiceAccountEmail: string;
  googlePrivateKey: string;
  masterApprovalWritesEnabled: boolean;
  staffSignInEnabled: boolean;
  staffSheetPublishingEnabled: boolean;
}

function cleanEnvValue(raw: string | undefined, keyNames: string[] = []): string {
  if (!raw) return '';
  let trimmed = raw.trim().replace(/^["']|["']$/g, '').trim();
  for (const keyName of keyNames) {
    const prefix = `${keyName}=`;
    if (trimmed.startsWith(prefix)) {
      trimmed = trimmed.slice(prefix.length).trim().replace(/^["']|["']$/g, '').trim();
      break;
    }
  }
  if (!trimmed) return '';
  // Reject unreplaced template placeholders so unconfigured environments fail closed cleanly
  if (
    /^(MY_|YOUR_|REPLACE_|PLACEHOLDER_|CHANGEME)/i.test(trimmed) ||
    /^<[^>]+>$/.test(trimmed)
  ) {
    return '';
  }
  return trimmed;
}

function normalizePrivateKey(raw: string | undefined, keyNames: string[] = []): string {
  let cleaned = cleanEnvValue(raw, keyNames);
  if (!cleaned) return '';
  cleaned = cleaned.replace(/,\s*$/, '').replace(/^["']|["']$/g, '').trim();
  cleaned = cleaned
    .replace(/\\u003d/gi, '=')
    .replace(/\\u002b/gi, '+')
    .replace(/\\u002f/gi, '/')
    .replace(/\\\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const pemMatch = cleaned.match(
    /-----(BEGIN (?:RSA )?PRIVATE KEY)-----([\s\S]*?)-----(END (?:RSA )?PRIVATE KEY)-----/
  );
  if (pemMatch) {
    const header = pemMatch[1];
    const footer = pemMatch[3];
    const b64 = pemMatch[2].replace(/[^A-Za-z0-9+/=]/g, '');
    const lines = b64.match(/.{1,64}/g) ?? [];
    return `-----${header}-----\n${lines.join('\n')}\n-----${footer}-----\n`;
  }
  return cleaned;
}

function extractGoogleSheetId(raw: string | undefined, keyNames: string[] = []): string {
  const cleaned = cleanEnvValue(raw, keyNames);
  if (!cleaned) return AUTHORIZED_MASTER_SHEET_ID;
  const match = cleaned.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (match?.[1]) return match[1];
  return cleaned;
}

function normalizeExactOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!trimmed || trimmed === '*' || trimmed.includes('*')) {
    return null;
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname || u.hostname.includes('*')) return null;
    return u.origin.toLowerCase();
  } catch {
    return null;
  }
}

function isValidHttpUrl(value: string): boolean {
  return normalizeExactOrigin(value) !== null;
}

export function extractSupabaseProjectRef(supabaseUrl: string): string {
  try {
    const parsed = new URL(supabaseUrl);
    const match = parsed.hostname.toLowerCase().match(/^([a-z0-9-]+)\.supabase\.co$/);
    if (match?.[1]) return match[1];
  } catch {
    // fall through
  }
  return 'unknown';
}

function normalizeExactHostnameToOrigin(rawHost: string | undefined): string | null {
  if (!rawHost) return null;
  const cleaned = rawHost.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned || cleaned.includes('*') || cleaned.includes('/')) return null;
  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  return normalizeExactOrigin(withScheme);
}

function unwrapPgEnvInput(raw: string | undefined, keyNames: string[]): string {
  let cleaned = cleanEnvValue(raw, keyNames);
  if (!cleaned) return '';
  if (/^psql\s+/i.test(cleaned)) {
    cleaned = cleaned.replace(/^psql\s+/i, '').trim().replace(/^["']|["']$/g, '').trim();
  }
  return cleaned;
}

function normalizePostgresUri(rawValue: string): string {
  if (!rawValue) return '';
  if (!/^postgres(?:ql)?:\/\//i.test(rawValue)) return '';
  try {
    const u = new URL(rawValue);
    if ((u.protocol === 'postgres:' || u.protocol === 'postgresql:') && u.hostname && !u.hash) {
      return rawValue;
    }
  } catch {
    // Fall through to resilient URI split when password contains unencoded special chars (e.g. /, @, #, ?, :)
  }

  const m = rawValue.match(
    /^(postgres(?:ql)?):\/\/([^:\/?#]+):(.+)@([a-zA-Z0-9.-]+)(?::(\d+))?(?:\/([^?#]*))?(?:\?([^#]*))?$/i
  );
  if (!m) return '';
  const [, scheme, rawUser, rawPassword, host, port, dbName, query] = m;
  let decodedUser = rawUser;
  let decodedPassword = rawPassword;
  try {
    decodedUser = decodeURIComponent(rawUser);
  } catch {
    // keep raw
  }
  try {
    // Only decode if it doesn't contain unescaped '%' sequences
    if (/%[0-9A-Fa-f]{2}/.test(rawPassword) && !/%(?![0-9A-Fa-f]{2})/.test(rawPassword)) {
      decodedPassword = decodeURIComponent(rawPassword);
    }
  } catch {
    decodedPassword = rawPassword;
  }
  const normalizedPort = port ? `:${port}` : ':5432';
  const normalizedDb = dbName !== undefined ? `/${dbName}` : '/postgres';
  const normalizedQuery = query ? `?${query}` : '';
  return `${scheme.toLowerCase()}://${encodeURIComponent(decodedUser)}:${encodeURIComponent(
    decodedPassword
  )}@${host}${normalizedPort}${normalizedDb}${normalizedQuery}`;
}

function isValidPostgresUrl(value: string): boolean {
  if (!value) return false;
  try {
    const u = new URL(value);
    return (u.protocol === 'postgres:' || u.protocol === 'postgresql:') && Boolean(u.hostname);
  } catch {
    return false;
  }
}

export function parseAllowedOriginsEnv(raw: string | undefined): string[] {
  const cleaned = cleanEnvValue(raw, ['TLC_ALLOWED_ORIGINS']);
  if (!cleaned) return [];
  const parsed = new Set<string>();
  for (const part of cleaned.split(',')) {
    const exact = normalizeExactOrigin(part);
    if (exact) parsed.add(exact);
  }
  return Array.from(parsed);
}

export function loadServerConfig(): ServerRuntimeConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isVercel = Boolean(process.env.VERCEL);

  const tlcSupabaseUrl = cleanEnvValue(process.env.TLC_SUPABASE_URL, ['TLC_SUPABASE_URL']);
  const nextPublicSupabaseUrl = cleanEnvValue(process.env.NEXT_PUBLIC_TLC_SUPABASE_URL, [
    'NEXT_PUBLIC_TLC_SUPABASE_URL',
  ]);
  const supabaseUrlSource: ServerRuntimeConfig['supabaseUrlSource'] = tlcSupabaseUrl
    ? 'TLC_SUPABASE_URL'
    : nextPublicSupabaseUrl
      ? 'NEXT_PUBLIC_TLC_SUPABASE_URL'
      : 'default';
  const rawSupabaseUrl = tlcSupabaseUrl || nextPublicSupabaseUrl || DEFAULT_SUPABASE_URL;
  const supabaseUrl = (isValidHttpUrl(rawSupabaseUrl) ? rawSupabaseUrl : DEFAULT_SUPABASE_URL).replace(
    /\/+$/,
    ''
  );
  const supabaseProjectRef = extractSupabaseProjectRef(supabaseUrl);
  const supabaseProjectMatchesExpected = supabaseProjectRef === EXPECTED_SUPABASE_PROJECT_REF;

  // Supports both anon key and Supabase's newer publishable key naming
  const tlcAnonKey = cleanEnvValue(process.env.TLC_SUPABASE_ANON_KEY, ['TLC_SUPABASE_ANON_KEY']);
  const nextPublicAnonKey = cleanEnvValue(process.env.NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY, [
    'NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY',
  ]);
  const tlcPublishableKey = cleanEnvValue(process.env.TLC_SUPABASE_PUBLISHABLE_KEY, [
    'TLC_SUPABASE_PUBLISHABLE_KEY',
  ]);
  const nextPublicPublishableKey = cleanEnvValue(
    process.env.NEXT_PUBLIC_TLC_SUPABASE_PUBLISHABLE_KEY,
    ['NEXT_PUBLIC_TLC_SUPABASE_PUBLISHABLE_KEY']
  );
  // Existing preview aliases are accepted only for the pinned project and public key class.
  const previewKey = (() => {
    if (process.env.VERCEL_ENV !== 'preview' || supabaseUrl !== DEFAULT_SUPABASE_URL) return '';
    const origin = cleanEnvValue(process.env.TLC_AUTH_URL, ['TLC_AUTH_URL']).replace(/\/+$/, '');
    if (origin !== DEFAULT_SUPABASE_URL) return '';
    const key = cleanEnvValue(process.env.TLC_AUTH_ANON_KEY, ['TLC_AUTH_ANON_KEY']);
    if (/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) return key;
    const parts = key.split('.');
    if (parts.length !== 3) return '';
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      return payload?.role === 'anon' && payload.ref === EXPECTED_SUPABASE_PROJECT_REF ? key : '';
    } catch { return ''; }
  })();
  const supabaseKeySource: ServerRuntimeConfig['supabaseKeySource'] = tlcAnonKey
    ? 'TLC_SUPABASE_ANON_KEY'
    : nextPublicAnonKey
      ? 'NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY'
      : tlcPublishableKey
        ? 'TLC_SUPABASE_PUBLISHABLE_KEY'
        : nextPublicPublishableKey
          ? 'NEXT_PUBLIC_TLC_SUPABASE_PUBLISHABLE_KEY'
          : previewKey ? 'TLC_AUTH_ANON_KEY' : 'none';
  const supabaseAnonKey =
    tlcAnonKey || nextPublicAnonKey || tlcPublishableKey || nextPublicPublishableKey || previewKey;

  // Explicit pooler override lets a newly injected secret supersede a stale legacy URI.
  // If supplied (non-empty) but invalid, fail closed rather than silently using the legacy connection.
  const rawPoolerEnv = unwrapPgEnvInput(process.env.TLC_DATABASE_POOLER_URL, [
    'TLC_DATABASE_POOLER_URL',
    'TLC_DATABASE_URL',
    'DATABASE_URL',
  ]);
  const rawPrimaryDbEnv = unwrapPgEnvInput(process.env.TLC_DATABASE_URL, [
    'TLC_DATABASE_URL',
    'TLC_DATABASE_POOLER_URL',
    'DATABASE_URL',
  ]);
  const hasPoolerOverride = rawPoolerEnv.length > 0;
  const candidateRawDb = hasPoolerOverride ? rawPoolerEnv : rawPrimaryDbEnv;
  const normalizedDbUrl = normalizePostgresUri(candidateRawDb);
  const poolerStatus = classifyDatabaseUrlSafe(normalizedDbUrl);
  const validOverride =
    !hasPoolerOverride ||
    ((poolerStatus.hostType === 'session-pooler' || poolerStatus.hostType === 'transaction-pooler') &&
      poolerStatus.poolerUserScoped);
  const databaseUrl = validOverride && isValidPostgresUrl(normalizedDbUrl) ? normalizedDbUrl : '';

  const configuredSheetId = extractGoogleSheetId(
    process.env.TLC_MASTER_SHEET_ID || process.env.TLC_GOOGLE_MASTER_SHEET_ID,
    ['TLC_MASTER_SHEET_ID', 'TLC_GOOGLE_MASTER_SHEET_ID']
  );

  const rawHostname =
    cleanEnvValue(process.env.TLC_PUBLIC_HOSTNAME, ['TLC_PUBLIC_HOSTNAME']) ||
    'https://theleasingcompany.in';
  const publicHostname =
    normalizeExactOrigin(rawHostname) || 'https://theleasingcompany.in';

  const allowedOrigins = parseAllowedOriginsEnv(process.env.TLC_ALLOWED_ORIGINS);
  // Allow exact runtime deployment hostnames injected by Vercel (single exact origins only, never wildcards)
  const vercelExactOrigins = isVercel
    ? [
        normalizeExactHostnameToOrigin(process.env.VERCEL_URL),
        normalizeExactHostnameToOrigin(process.env.VERCEL_BRANCH_URL),
        normalizeExactHostnameToOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL),
      ].filter((origin): origin is string => Boolean(origin))
    : [];

  const resolvedAllowedOrigins = Array.from(
    new Set<string>([
      ...AUTHORIZED_DEFAULT_ORIGINS,
      publicHostname,
      ...vercelExactOrigins,
      ...allowedOrigins,
    ])
  );

  const rawServiceEmail = cleanEnvValue(process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL, [
    'TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL',
    'GOOGLE_SERVICE_ACCOUNT_EMAIL',
  ]);
  const googleServiceAccountEmail =
    rawServiceEmail.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)?.[0] || '';
  const googlePrivateKey = normalizePrivateKey(process.env.TLC_GOOGLE_PRIVATE_KEY, [
    'TLC_GOOGLE_PRIVATE_KEY',
    'GOOGLE_PRIVATE_KEY',
  ]);

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    isVercel,
    port: Number(process.env.PORT || 3000),
    publicHostname,
    allowedOrigins,
    resolvedAllowedOrigins,
    supabaseUrl,
    supabaseProjectRef,
    supabaseProjectMatchesExpected,
    supabaseUrlSource,
    supabaseKeySource,
    supabaseAnonKey,
    databaseUrl: previewDatabaseUrl(databaseUrl),
    authJwksUrl: (
      cleanEnvValue(process.env.TLC_AUTH_JWKS_URL) || `${supabaseUrl}/auth/v1/.well-known/jwks.json`
    ).trim(),
    authIssuer: (cleanEnvValue(process.env.TLC_AUTH_ISSUER) || `${supabaseUrl}/auth/v1`).trim(),
    authAudience: (cleanEnvValue(process.env.TLC_AUTH_AUDIENCE) || 'authenticated').trim(),
    masterSheetId: configuredSheetId,
    googleServiceAccountEmail: googleServiceAccountEmail.includes('@')
      ? googleServiceAccountEmail
      : '',
    googlePrivateKey: googlePrivateKey.includes('BEGIN') ? googlePrivateKey : '',
    masterApprovalWritesEnabled: cleanEnvValue(process.env.TLC_MASTER_APPROVAL_WRITES) === 'true',
    staffSignInEnabled: cleanEnvValue(process.env.TLC_STAFF_SIGN_IN) !== 'false',
    staffSheetPublishingEnabled: cleanEnvValue(process.env.TLC_STAFF_SHEET_PUBLISHING) === 'true',
  };
}

export type SafeDatabaseHostType =
  | 'none'
  | 'session-pooler'
  | 'transaction-pooler'
  | 'direct-ipv6-only'
  | 'localhost'
  | 'other';

function classifyDatabaseUrlSafe(databaseUrl: string): {
  hostType: SafeDatabaseHostType;
  port: number | null;
  poolerUserScoped: boolean;
} {
  if (!databaseUrl) {
    return { hostType: 'none', port: null, poolerUserScoped: false };
  }
  try {
    const u = new URL(databaseUrl);
    const host = u.hostname.toLowerCase();
    const port = u.port ? Number(u.port) : 5432;
    const poolerUserScoped = decodeURIComponent(u.username || '').includes(
      `.${EXPECTED_SUPABASE_PROJECT_REF}`
    );
    if (host.endsWith('.pooler.supabase.com')) {
      return {
        hostType: port === 6543 ? 'transaction-pooler' : 'session-pooler',
        port,
        poolerUserScoped,
      };
    }
    if (
      host === `db.${EXPECTED_SUPABASE_PROJECT_REF}.supabase.co` ||
      /^db\.[a-z0-9]+\.supabase\.co$/.test(host)
    ) {
      return { hostType: 'direct-ipv6-only', port, poolerUserScoped };
    }
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return { hostType: 'localhost', port, poolerUserScoped };
    }
    return { hostType: 'other', port, poolerUserScoped };
  } catch {
    return { hostType: 'other', port: null, poolerUserScoped: false };
  }
}

const PROCESS_STARTED_AT = new Date().toISOString();

/**
 * Dev-only, strictly non-secret diagnostic snapshot of database-related process.env keys.
 * NEVER outputs raw values, hostnames, usernames, passwords, or tokens.
 */
export function inspectDatabaseEnvDiagnosticsSafe() {
  const dbKeys = Object.keys(process.env)
    .filter((k) => /DATABASE|POSTGRES|DIRECT_URL|POOLER|PGHOST|PGPORT/i.test(k))
    .sort()
    .map((key) => {
      const unwrapped = unwrapPgEnvInput(process.env[key], [
        key.trim(),
        'TLC_DATABASE_URL',
        'TLC_DATABASE_POOLER_URL',
        'DATABASE_URL',
      ]);
      const normalized = normalizePostgresUri(unwrapped);
      const validPg = isValidPostgresUrl(normalized);
      const classified = validPg
        ? classifyDatabaseUrlSafe(normalized)
        : { hostType: 'none' as SafeDatabaseHostType, port: null, poolerUserScoped: false };
      let passwordPresent = false;
      let hasBracketPlaceholder = false;
      let hasUnencodedSpecialCharHint = false;
      let normalizedFromRaw = Boolean(normalized && normalized !== unwrapped);
      if (validPg) {
        try {
          const u = new URL(normalized);
          const decodedPass = decodeURIComponent(u.password || '');
          passwordPresent = decodedPass.length > 0;
          hasBracketPlaceholder =
            /^\[.*\]$/.test(decodedPass) ||
            /\[YOUR[-_]?PASSWORD\]/i.test(decodedPass) ||
            /YOUR[-_]?PASSWORD/i.test(decodedPass);
          hasUnencodedSpecialCharHint = Boolean(u.hash);
        } catch {
          // ignore
        }
      }
      return {
        key,
        hasWhitespaceInKey: key !== key.trim(),
        hasValue: Boolean(unwrapped),
        startsWithPostgresScheme: /^postgres(?:ql)?:\/\//i.test(unwrapped),
        normalizedFromRaw,
        isValidPostgresUrl: validPg,
        hostType: classified.hostType,
        port: classified.port,
        poolerUserScoped: classified.poolerUserScoped,
        passwordPresent,
        hasBracketPlaceholder,
        hasUnencodedSpecialCharHint,
      };
    });

  const supabaseEnvKeys = Object.keys(process.env)
    .filter((k) => /SUPABASE/i.test(k))
    .sort()
    .map((key) => {
      const cleaned = cleanEnvValue(process.env[key], [key.trim()]);
      const isUrlKey = /URL$/i.test(key.trim());
      const parsedRef = isUrlKey && cleaned ? extractSupabaseProjectRef(cleaned) : null;
      return {
        key,
        hasValue: Boolean(cleaned),
        isUrlKey,
        ...(isUrlKey
          ? {
              projectRefMatchesExpected: parsedRef === EXPECTED_SUPABASE_PROJECT_REF,
            }
          : {
              keyFormat: !cleaned
                ? 'empty'
                : cleaned.startsWith('sb_publishable_')
                  ? 'sb-publishable'
                  : cleaned.split('.').length === 3
                    ? 'jwt'
                    : 'other',
            }),
      };
    });

  return {
    processPid: process.pid,
    processStartedAt: PROCESS_STARTED_AT,
    databaseEnvKeys: dbKeys,
    supabaseEnvKeys,
  };
}

const SAFE_GIT_COMMIT_REGEX = /^[0-9a-f]{7,40}$/i;

const RELEASE_COMMIT_ENV_KEYS = [
  'TLC_RELEASE_COMMIT',
  'RENDER_GIT_COMMIT',
  'VERCEL_GIT_COMMIT_SHA',
  'GIT_COMMIT_SHA',
  'COMMIT_SHA',
] as const;

export function resolveSafeReleaseCommit(env: NodeJS.ProcessEnv = process.env): string | null {
  for (const key of RELEASE_COMMIT_ENV_KEYS) {
    const raw = env[key];
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (SAFE_GIT_COMMIT_REGEX.test(trimmed)) {
      return trimmed.toLowerCase();
    }
  }
  return null;
}

export function getSafeIntegrationStatus(config: ServerRuntimeConfig) {
  const dbSafe = classifyDatabaseUrlSafe(config.databaseUrl);
  return {
    releaseCommit: resolveSafeReleaseCommit(),
    supabaseProjectRef: config.supabaseProjectRef,
    expectedSupabaseProjectRef: EXPECTED_SUPABASE_PROJECT_REF,
    supabaseProjectMatchesExpected: config.supabaseProjectMatchesExpected,
    supabaseUrlConfigured: Boolean(config.supabaseUrl),
    supabaseUrlSource: config.supabaseUrlSource,
    supabaseKeySource: config.supabaseKeySource,
    supabaseAuthConfigured: Boolean(
      config.supabaseUrl && config.supabaseAnonKey && config.supabaseProjectMatchesExpected
    ),
    supabaseAuthMode: 'anon-publishable-key',
    databaseConfigured: Boolean(config.databaseUrl),
    databaseConfigSource:
      process.env.TLC_DATABASE_POOLER_URL !== undefined
        ? 'TLC_DATABASE_POOLER_URL'
        : 'TLC_DATABASE_URL',
    databaseHostType: dbSafe.hostType,
    databasePort: dbSafe.port,
    databasePoolerUserScoped: dbSafe.poolerUserScoped,
    masterSheetAuthorized: config.masterSheetId === AUTHORIZED_MASTER_SHEET_ID,
    masterSheetIdLength: config.masterSheetId.length,
    masterSheetCredentialsConfigured: Boolean(
      config.googleServiceAccountEmail && config.googlePrivateKey
    ),
    masterApprovalWritesEnabled: config.masterApprovalWritesEnabled,
    allowedOriginsCount: config.resolvedAllowedOrigins.length,
    wildcardCorsBlocked: true,
    deploymentTarget: config.isVercel ? 'vercel-serverless' : 'node-express',
    environment: config.nodeEnv,
  };
}

/** Branch-scoped, read-only inventory validation. Never use another project's credentials. */
export function previewDatabaseUrl(raw:string):string {
  if(process.env.VERCEL_ENV!=='preview'||process.env.TLC_READ_ONLY_INVENTORY!=='true') return raw;
  if(!raw) return '';
  try {
    const u=new URL(raw);
    const user=decodeURIComponent(u.username);
    if(!/^postgres(ql)?:$/.test(u.protocol)||!u.password||u.hash||u.pathname!=='/postgres') return '';
    if(u.hostname.endsWith('.pooler.supabase.com')){
      if(!user.endsWith('.'+EXPECTED_SUPABASE_PROJECT_REF)) return '';
    } else if(u.hostname!=='db.'+EXPECTED_SUPABASE_PROJECT_REF+'.supabase.co') return '';
    // Restrict libpq settings and ensure startup cannot enable writes.
    u.search='';
    u.searchParams.set('options','-c default_transaction_read_only=on');
    return u.toString();
  } catch { return ''; }
}

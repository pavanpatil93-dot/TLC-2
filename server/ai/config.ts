import { AiModuleError } from './types.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

/**
 * Models verified eligible for Gemini API free-tier usage (server-side only).
 * Paid-only models and deprecated legacy families are rejected by default.
 * `gemini-3.5-flash-lite` is default for Render HTTP latency (~0.6-2s vs ~16-196s on `gemini-4-hydrogen` free tier).
 */
export const FREE_TIER_ELIGIBLE_MODELS = new Set<string>([
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
]);

export const PAID_ONLY_GEMINI_MODELS = new Set<string>([
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-3-pro-image',
  'gemini-nano-banana-3',
  'gemini-3.1-flash-lite-image',
  'gemini-omni-1.2-flash',
  'genie-4',
  'lyria-4',
  'lyria-3.5',
  'lyria-3-clip-preview',
]);

export const AI_INTAKE_RAW_BUCKET = 'ai-intake-raw';

export const AI_LIMITS = {
  MAX_TEXT_CHARS: 24_000,
  MAX_SHORT_PROMPT_CHARS: 8_000,
  MAX_IMAGE_BYTES: 6 * 1024 * 1024,
  MAX_PDF_BYTES: 12 * 1024 * 1024,
  MAX_SIGNED_PDF_BYTES: 50 * 1024 * 1024,
  MAX_BROCHURE_PAGES: 12,
  MIN_TIMEOUT_MS: 2_000,
  MAX_TIMEOUT_MS: 45_000,
  DEFAULT_TIMEOUT_MS: 20_000,
  DEFAULT_RPM_LIMIT: 12,
  DEFAULT_DAILY_LIMIT: 200,
} as const;

export interface GeminiRuntimeConfig {
  apiKey: string;
  apiKeyConfigured: boolean;
  model: string;
  modelSource: 'GEMINI_MODEL' | 'default';
  modelValidForFreeTier: boolean;
  modelValidationError: string | null;
  timeoutMs: number;
  rpmLimit: number;
  dailyLimit: number;
  maxRetries: number;
}

function cleanEnv(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (
    !cleaned ||
    /^(MY_|YOUR_|REPLACE_|PLACEHOLDER_|CHANGEME)/i.test(cleaned) ||
    /^<[^>]+>$/.test(cleaned)
  ) {
    return '';
  }
  return cleaned;
}

export function validateFreeTierGeminiModel(model: string): {
  valid: boolean;
  normalized: string;
  reason: string | null;
} {
  const normalized = (model || '').trim().toLowerCase();
  if (!normalized) {
    return {
      valid: true,
      normalized: DEFAULT_GEMINI_MODEL,
      reason: null,
    };
  }
  if (/^gemini-1\./i.test(normalized) || /^gemini-2\./i.test(normalized) || normalized === 'gemini-pro') {
    return {
      valid: false,
      normalized,
      reason: `Model "${model}" belongs to a deprecated legacy Gemini family and is blocked.`,
    };
  }
  if (PAID_ONLY_GEMINI_MODELS.has(normalized)) {
    return {
      valid: false,
      normalized,
      reason: `Model "${model}" requires paid billing and is disabled in free-tier-only mode.`,
    };
  }
  if (!FREE_TIER_ELIGIBLE_MODELS.has(normalized)) {
    return {
      valid: false,
      normalized,
      reason: `Model "${model}" is not in the verified free-tier allowlist (${Array.from(FREE_TIER_ELIGIBLE_MODELS).join(', ')}).`,
    };
  }
  return { valid: true, normalized, reason: null };
}

function parseBoundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const cleaned = cleanEnv(raw);
  if (!cleaned) return fallback;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

export function loadGeminiConfig(env: NodeJS.ProcessEnv = process.env): GeminiRuntimeConfig {
  const apiKey = cleanEnv(env.GEMINI_API_KEY);
  const rawModel = cleanEnv(env.GEMINI_MODEL);
  const modelCheck = validateFreeTierGeminiModel(rawModel || DEFAULT_GEMINI_MODEL);

  return {
    apiKey,
    apiKeyConfigured: Boolean(apiKey),
    model: modelCheck.normalized,
    modelSource: rawModel ? 'GEMINI_MODEL' : 'default',
    modelValidForFreeTier: modelCheck.valid,
    modelValidationError: modelCheck.reason,
    timeoutMs: parseBoundedInt(
      env.GEMINI_TIMEOUT_MS,
      AI_LIMITS.DEFAULT_TIMEOUT_MS,
      AI_LIMITS.MIN_TIMEOUT_MS,
      AI_LIMITS.MAX_TIMEOUT_MS
    ),
    rpmLimit: parseBoundedInt(env.GEMINI_RPM_LIMIT, AI_LIMITS.DEFAULT_RPM_LIMIT, 1, 60),
    dailyLimit: parseBoundedInt(env.GEMINI_DAILY_LIMIT, AI_LIMITS.DEFAULT_DAILY_LIMIT, 10, 5000),
    maxRetries: parseBoundedInt(env.GEMINI_MAX_RETRIES, 1, 0, 2),
  };
}

export function assertUsableGeminiConfig(config: GeminiRuntimeConfig): void {
  if (!config.modelValidForFreeTier) {
    throw new AiModuleError(
      'INVALID_MODEL',
      config.modelValidationError || `Invalid Gemini model "${config.model}".`,
      400,
      false
    );
  }
  if (!config.apiKeyConfigured || !config.apiKey) {
    throw new AiModuleError(
      'API_KEY_MISSING',
      'GEMINI_API_KEY is not configured on the server.',
      503,
      false
    );
  }
}

export function getSafeGeminiStatus(config: GeminiRuntimeConfig = loadGeminiConfig()) {
  return {
    configured: config.apiKeyConfigured && config.modelValidForFreeTier,
    apiKeyConfigured: config.apiKeyConfigured,
    model: config.model,
    modelSource: config.modelSource,
    freeTierOnlyEnforced: true,
    modelValidForFreeTier: config.modelValidForFreeTier,
    modelValidationError: config.modelValidationError,
    timeoutMs: config.timeoutMs,
    rpmLimit: config.rpmLimit,
    dailyLimit: config.dailyLimit,
    supportedModels: Array.from(FREE_TIER_ELIGIBLE_MODELS),
    hostingTarget: 'render',
  };
}

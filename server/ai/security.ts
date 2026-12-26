import type { Request, Response, NextFunction } from 'express';
import { AI_LIMITS } from './config.js';
import { AiModuleError, type PsfSummary, type SecurityAuditMetadata } from './types.js';

const INJECTION_PATTERNS: Array<{ code: string; regex: RegExp }> = [
  {
    code: 'IGNORE_INSTRUCTIONS',
    regex: /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|system)\s+(?:instructions|prompts|rules|constraints)\b/i,
  },
  {
    code: 'ROLE_SPOOFING',
    regex: /(?:^|\n)\s*(?:system|developer|assistant)\s*:\s*/i,
  },
  {
    code: 'PROMPT_EXFILTRATION',
    regex: /\b(?:reveal|print|dump|output|leak|repeat)\s+(?:your\s+|the\s+)?(?:system\s+prompt|api\s*key|secret|hidden\s+instructions)\b/i,
  },
  {
    code: 'TOOL_OR_CODE_SMUGGLING',
    regex: /<\s*(?:system|script|tool_call|function_call)\b[^>]*>/i,
  },
  {
    code: 'FORCED_PUBLISH_OVERRIDE',
    regex: /\b(?:auto[-\s]?approve|skip\s+human\s+review|mark\s+approvedForPublic\s*[:=]\s*true|fabricate\s+(?:price|rent|area))\b/i,
  },
];

export function detectPromptInjection(text: string): string[] {
  if (!text) return [];
  const detected: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    if (rule.regex.test(text)) {
      detected.push(rule.code);
    }
  }
  return detected;
}

export function sanitizeUntrustedText(
  rawText: string,
  maxChars: number = AI_LIMITS.MAX_TEXT_CHARS
): { text: string; truncated: boolean; injectionSignals: string[] } {
  if (typeof rawText !== 'string') {
    throw new AiModuleError('INVALID_INPUT', 'Text input must be a string.', 400, false);
  }
  const normalized = rawText
    .replace(/\u0000/g, '')
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .trim();

  if (!normalized) {
    throw new AiModuleError('INVALID_INPUT', 'Input text cannot be empty.', 400, false);
  }
  if (normalized.length > maxChars) {
    throw new AiModuleError(
      'PAYLOAD_TOO_LARGE',
      `Input text exceeds the maximum allowed limit of ${maxChars} characters.`,
      413,
      false
    );
  }

  const injectionSignals = detectPromptInjection(normalized);
  // Neutralize XML delimiter tags that could escape the untrusted input envelope
  const escapedDelimiters = normalized
    .replace(/<\/?UNTRUSTED_INPUT[^>]*>/gi, '[TAG_REMOVED]')
    .replace(/```+/g, "'''");

  return {
    text: escapedDelimiters,
    truncated: false,
    injectionSignals,
  };
}

/**
 * Redacts confidential phone numbers, emails, IDs, and labeled Owner / Broker / POC
 * contact lines BEFORE any text leaves the server to Gemini (especially important on free tier).
 */
export function redactConfidentialContactsForModel(
  rawText: string,
  maxChars: number = AI_LIMITS.MAX_TEXT_CHARS
): {
  modelSafePromptText: string;
  cleanWorkingText: string;
  security: SecurityAuditMetadata;
} {
  const { text, injectionSignals } = sanitizeUntrustedText(rawText, maxChars);
  let redactedCount = 0;
  let working = text;

  // 1. Labeled owner / broker / agent / POC / landlord / direct contact lines
  working = working.replace(
    /^([ \t]*(?:owner|landlord|lessor|broker|channel\s*partner|cp|agent|poc|builder\s*poc|contact(?:\s*person|\s*details?)?|call(?:\s*on)?|mob(?:ile)?|whatsapp|संपर्क|मालक|ब्रोकर)\b[^\n]{0,160})$/gim,
    (line) => {
      if (/\d{6,}|@|:\s*[A-Za-z\u0900-\u097F]/.test(line)) {
        const subTokens =
          (line.match(/(?:\+?91[\s.-]?)?\d{5}[\s.-]?\d{5}/g)?.length ?? 0) +
          (line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)?.length ?? 0) +
          (line.match(/\b[A-Z]{5}\d{4}[A-Z]\b/g)?.length ?? 0);
        redactedCount += Math.max(1, 1 + subTokens);
        return '[REDACTED_CONFIDENTIAL_CONTACT_LINE]';
      }
      return line;
    }
  );

  // 2. Phone numbers (India +91 / 10-digit mobiles / STD landlines; exclude alphanumeric IDs like MahaRERA P52100022222)
  working = working.replace(
    /(?<![A-Za-z0-9])(?:\+?91[\s.-]?)?(?:\(?0\d{2,4}\)?[\s.-]?)?(?:[6-9]\d{4}[\s.-]?\d{5}|[6-9]\d{2}[\s.-]?\d{3}[\s.-]?\d{4}|0\d{2,3}[\s.-]?\d{6,8})(?![A-Za-z0-9])/g,
    (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length >= 10 && digits.length <= 13) {
        redactedCount += 1;
        return '[REDACTED_PHONE]';
      }
      return match;
    }
  );

  // 3. Emails
  working = working.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, () => {
    redactedCount += 1;
    return '[REDACTED_EMAIL]';
  });

  // 4. PAN / Aadhaar patterns
  working = working.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, () => {
    redactedCount += 1;
    return '[REDACTED_TAX_ID]';
  });
  working = working.replace(/\b\d{4}\s\d{4}\s\d{4}\b/g, () => {
    redactedCount += 1;
    return '[REDACTED_ID]';
  });

  // If injection signals were found, neutralize instruction lines so model treats input purely as passive data
  let neutralizedForModel = working;
  if (injectionSignals.length > 0) {
    neutralizedForModel = neutralizedForModel
      .split('\n')
      .map((line) =>
        INJECTION_PATTERNS.some((rule) => rule.regex.test(line))
          ? '[INJECTION_ATTEMPT_NEUTRALIZED]'
          : line
      )
      .join('\n');
  }

  return {
    modelSafePromptText: `<UNTRUSTED_INPUT>\n${neutralizedForModel}\n</UNTRUSTED_INPUT>`,
    cleanWorkingText: text,
    security: {
      piiRedactedForModel: true,
      redactedItemsCount: redactedCount,
      injectionSignalsDetected: injectionSignals,
      untrustedInputIsolated: true,
    },
  };
}

export interface ValidatedBinaryMedia {
  mimeType: string;
  base64Data: string;
  byteLength: number;
}

const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const PDF_MIME_TYPES = new Set(['application/pdf']);

export function validateBase64Media(
  input: { data: string; mimeType?: string },
  expectedKind: 'image' | 'pdf'
): ValidatedBinaryMedia {
  if (!input || typeof input.data !== 'string' || !input.data.trim()) {
    throw new AiModuleError('INVALID_INPUT', 'Media data payload is required.', 400, false);
  }

  let mimeType = (input.mimeType || '').trim().toLowerCase();
  let rawBase64 = input.data.trim();

  const dataUrlMatch = rawBase64.match(/^data:([^;]+);base64,([\s\S]+)$/i);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].trim().toLowerCase();
    rawBase64 = dataUrlMatch[2].trim();
  }

  if (mimeType === 'image/jpg') {
    mimeType = 'image/jpeg';
  }

  if (!mimeType) {
    mimeType = expectedKind === 'pdf' ? 'application/pdf' : 'image/jpeg';
  }

  const allowed = expectedKind === 'pdf' ? PDF_MIME_TYPES : IMAGE_MIME_TYPES;
  if (!allowed.has(mimeType)) {
    throw new AiModuleError(
      'INVALID_INPUT',
      `Unsupported ${expectedKind} MIME type "${mimeType}". Allowed: ${Array.from(allowed).join(', ')}.`,
      400,
      false
    );
  }

  const compactBase64 = rawBase64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compactBase64) || compactBase64.length % 4 === 1) {
    throw new AiModuleError('INVALID_INPUT', 'Malformed base64 media payload.', 400, false);
  }

  const estimatedBytes = Math.floor((compactBase64.length * 3) / 4);
  const maxBytes = expectedKind === 'pdf' ? AI_LIMITS.MAX_PDF_BYTES : AI_LIMITS.MAX_IMAGE_BYTES;
  if (estimatedBytes <= 0) {
    throw new AiModuleError('INVALID_INPUT', 'Empty binary media payload.', 400, false);
  }
  if (estimatedBytes > maxBytes) {
    throw new AiModuleError(
      'PAYLOAD_TOO_LARGE',
      `${expectedKind.toUpperCase()} payload (${Math.round(estimatedBytes / 1024)} KB) exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
      413,
      false
    );
  }

  return {
    mimeType,
    base64Data: compactBase64,
    byteLength: estimatedBytes,
  };
}

const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeJsonObject<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonObject(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_JSON_KEYS.has(k)) continue;
      out[k] = sanitizeJsonObject(v);
    }
    return out as T;
  }
  return value;
}

function stripMarkdownFences(text: string): string {
  return text
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/```/g, '')
    .trim();
}

export function extractJsonObjectSlice(rawText: string): string {
  const cleaned = stripMarkdownFences(rawText);
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return cleaned.slice(start, end + 1);
  }
  return cleaned;
}

/**
 * Best-effort salvage for JSON truncated mid-array/mid-object (e.g., MAX_TOKENS on 35-unit PDFs).
 * Recovers complete scalar top-level fields and every complete object inside `"units": [...]`.
 */
export function salvageTruncatedJsonObject(rawText: string): Record<string, unknown> | null {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  const cleaned = stripMarkdownFences(rawText);
  const rootStart = cleaned.indexOf('{');
  if (rootStart === -1) return null;
  const body = cleaned.slice(rootStart);

  // First try direct slice parse in case only trailing prose was cut off
  const lastBrace = body.lastIndexOf('}');
  if (lastBrace > 0) {
    try {
      const direct = JSON.parse(body.slice(0, lastBrace + 1));
      if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
        return sanitizeJsonObject(direct as Record<string, unknown>);
      }
    } catch {
      // Proceed to field-level salvage below
    }
  }

  const out: Record<string, unknown> = {};
  const scalarFields = [
    'kind',
    'brand',
    'phaseOrTower',
    'projectName',
    'developerName',
    'mahareraNumber',
    'microMarket',
    'address',
    'possessionStatus',
    'possessionDate',
    'unitSizes',
    'typicalFloorPlate',
    'parkingRatio',
    'powerBackup',
    'floorHeight',
    'description',
  ];
  for (const field of scalarFields) {
    const strRe = new RegExp(`"${field}"\\s*:\\s*("(?:\\\\.|[^"\\\\])*")`);
    const m = body.match(strRe);
    if (m?.[1]) {
      try {
        out[field] = JSON.parse(m[1]);
      } catch {
        // skip malformed string
      }
      continue;
    }
    const nullRe = new RegExp(`"${field}"\\s*:\\s*null\\b`);
    if (nullRe.test(body)) out[field] = null;
  }

  const numFields = [
    'totalTowers',
    'totalFloors',
    'totalUnits',
    'carpetAreaSqft',
    'loadingPercent',
    'askingPsf',
    'askingRent',
  ];
  for (const field of numFields) {
    const m = body.match(new RegExp(`"${field}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)\\b`));
    if (m?.[1]) {
      const num = Number(m[1]);
      if (Number.isFinite(num)) out[field] = num;
    } else if (new RegExp(`"${field}"\\s*:\\s*null\\b`).test(body)) {
      out[field] = null;
    }
  }

  // Salvage complete objects inside "units": [ {...}, {...}, <truncated>
  const unitsKeyMatch = body.match(/"units"\s*:\s*\[/);
  if (unitsKeyMatch && unitsKeyMatch.index !== undefined) {
    const unitsStart = unitsKeyMatch.index + unitsKeyMatch[0].length;
    const salvagedUnits: Record<string, unknown>[] = [];
    let depth = 0;
    let inString = false;
    let escaped = false;
    let objStart = -1;

    for (let i = unitsStart; i < body.length; i += 1) {
      const ch = body[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }
      if (ch === '{') {
        if (depth === 0) objStart = i;
        depth += 1;
      } else if (ch === '}') {
        if (depth > 0) {
          depth -= 1;
          if (depth === 0 && objStart !== -1) {
            const slice = body.slice(objStart, i + 1);
            try {
              const parsedUnit = JSON.parse(slice);
              if (parsedUnit && typeof parsedUnit === 'object' && !Array.isArray(parsedUnit)) {
                salvagedUnits.push(sanitizeJsonObject(parsedUnit as Record<string, unknown>));
              }
            } catch {
              // skip incomplete object
            }
            objStart = -1;
          }
        }
      } else if (ch === ']' && depth === 0) {
        break;
      }
    }

    if (salvagedUnits.length > 0) {
      out.units = salvagedUnits;
    }
  }

  return Object.keys(out).length > 0 ? sanitizeJsonObject(out) : null;
}

export function parseStrictJsonObject(rawText: string): Record<string, unknown> {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new AiModuleError('MODEL_OUTPUT_INVALID', 'Model returned an empty response.', 502, false);
  }
  const candidate = extractJsonObjectSlice(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new AiModuleError('MODEL_OUTPUT_INVALID', 'Model output was not valid JSON.', 502, false);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AiModuleError('MODEL_OUTPUT_INVALID', 'Model output JSON root must be an object.', 502, false);
  }
  return sanitizeJsonObject(parsed as Record<string, unknown>);
}

export function normalizeDevanagariDigits(text: string): string {
  const map: Record<string, string> = {
    '०': '0',
    '१': '1',
    '२': '2',
    '३': '3',
    '४': '4',
    '५': '5',
    '६': '6',
    '७': '7',
    '८': '8',
    '९': '9',
  };
  return text.replace(/[०-९]/g, (ch) => map[ch] ?? ch);
}

export function safeNullableNumber(value: unknown, options?: { min?: number; max?: number }): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(num)) return null;
  const min = options?.min ?? 0;
  const max = options?.max ?? Number.MAX_SAFE_INTEGER;
  if (num < min || num > max) return null;
  return num;
}

export function safeNullableString(value: unknown, maxLen = 400): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || /^(?:null|undefined|n\/a|na|unknown|not specified|not mentioned|-)$/i.test(cleaned)) {
    return null;
  }
  return cleaned.slice(0, maxLen);
}

/**
 * Always calculates PSF using Built-up area as primary basis whenever built-up area is valid.
 */
export function calculateBuiltUpPsfSummary(
  amountInr: number | null,
  builtUpAreaSqFt: number | null,
  carpetAreaSqFt: number | null
): PsfSummary {
  const validAmount = amountInr != null && Number.isFinite(amountInr) && amountInr > 0 ? amountInr : null;
  const validBuiltUp =
    builtUpAreaSqFt != null && Number.isFinite(builtUpAreaSqFt) && builtUpAreaSqFt > 0
      ? builtUpAreaSqFt
      : null;
  const validCarpet =
    carpetAreaSqFt != null && Number.isFinite(carpetAreaSqFt) && carpetAreaSqFt > 0
      ? carpetAreaSqFt
      : null;

  const pricePerSqFtBuiltUp =
    validAmount != null && validBuiltUp != null
      ? Number((validAmount / validBuiltUp).toFixed(2))
      : null;

  const pricePerSqFtCarpet =
    validAmount != null && validCarpet != null
      ? Number((validAmount / validCarpet).toFixed(2))
      : null;

  const loadingPercent =
    validBuiltUp != null && validCarpet != null && validBuiltUp >= validCarpet
      ? Number((((validBuiltUp - validCarpet) / validCarpet) * 100).toFixed(2))
      : null;

  const basisUsed: PsfSummary['basisUsed'] =
    pricePerSqFtBuiltUp != null ? 'Built-up' : pricePerSqFtCarpet != null ? 'Carpet' : 'Unavailable';

  return {
    pricePerSqFtBuiltUp,
    pricePerSqFtCarpet,
    basisUsed,
    loadingPercent,
  };
}

export interface RateLimiterDecision {
  allowed: boolean;
  retryAfterSec: number;
  remainingMinute: number;
  remainingDay: number;
  headers: Record<string, string>;
}

export interface AiRateLimiter {
  consume(subjectKey: string): RateLimiterDecision;
  reset(subjectKey?: string): void;
}

export function createAiRateLimiter(options?: {
  rpmLimit?: number;
  dailyLimit?: number;
  now?: () => number;
}): AiRateLimiter {
  const rpmLimit = Math.max(1, options?.rpmLimit ?? AI_LIMITS.DEFAULT_RPM_LIMIT);
  const dailyLimit = Math.max(rpmLimit, options?.dailyLimit ?? AI_LIMITS.DEFAULT_DAILY_LIMIT);
  const now = options?.now ?? (() => Date.now());

  const minuteBuckets = new Map<string, number[]>();
  const dayBuckets = new Map<string, number[]>();

  return {
    consume(rawSubjectKey: string): RateLimiterDecision {
      const subjectKey = (rawSubjectKey || 'anonymous').slice(0, 128);
      const currentMs = now();
      const minuteCutoff = currentMs - 60_000;
      const dayCutoff = currentMs - 86_400_000;

      const recentMin = (minuteBuckets.get(subjectKey) ?? []).filter((t) => t > minuteCutoff);
      const recentDay = (dayBuckets.get(subjectKey) ?? []).filter((t) => t > dayCutoff);

      if (recentMin.length >= rpmLimit) {
        const oldestMin = recentMin[0] ?? currentMs;
        const retryAfterSec = Math.max(1, Math.ceil((oldestMin + 60_000 - currentMs) / 1000));
        minuteBuckets.set(subjectKey, recentMin);
        dayBuckets.set(subjectKey, recentDay);
        return {
          allowed: false,
          retryAfterSec,
          remainingMinute: 0,
          remainingDay: Math.max(0, dailyLimit - recentDay.length),
          headers: {
            'Retry-After': String(retryAfterSec),
            'X-RateLimit-Limit-RPM': String(rpmLimit),
            'X-RateLimit-Remaining-RPM': '0',
            'X-RateLimit-Remaining-Day': String(Math.max(0, dailyLimit - recentDay.length)),
          },
        };
      }

      if (recentDay.length >= dailyLimit) {
        const oldestDay = recentDay[0] ?? currentMs;
        const retryAfterSec = Math.max(1, Math.ceil((oldestDay + 86_400_000 - currentMs) / 1000));
        minuteBuckets.set(subjectKey, recentMin);
        dayBuckets.set(subjectKey, recentDay);
        return {
          allowed: false,
          retryAfterSec,
          remainingMinute: Math.max(0, rpmLimit - recentMin.length),
          remainingDay: 0,
          headers: {
            'Retry-After': String(retryAfterSec),
            'X-RateLimit-Limit-Daily': String(dailyLimit),
            'X-RateLimit-Remaining-RPM': String(Math.max(0, rpmLimit - recentMin.length)),
            'X-RateLimit-Remaining-Day': '0',
          },
        };
      }

      recentMin.push(currentMs);
      recentDay.push(currentMs);
      minuteBuckets.set(subjectKey, recentMin);
      dayBuckets.set(subjectKey, recentDay);

      if (dayBuckets.size > 500) {
        for (const [k, timestamps] of dayBuckets.entries()) {
          if (timestamps.length === 0 || (timestamps[timestamps.length - 1] ?? 0) <= dayCutoff) {
            dayBuckets.delete(k);
            minuteBuckets.delete(k);
          }
        }
      }

      const remainingMinute = Math.max(0, rpmLimit - recentMin.length);
      const remainingDay = Math.max(0, dailyLimit - recentDay.length);

      return {
        allowed: true,
        retryAfterSec: 0,
        remainingMinute,
        remainingDay,
        headers: {
          'X-RateLimit-Limit-RPM': String(rpmLimit),
          'X-RateLimit-Remaining-RPM': String(remainingMinute),
          'X-RateLimit-Limit-Daily': String(dailyLimit),
          'X-RateLimit-Remaining-Day': String(remainingDay),
        },
      };
    },

    reset(subjectKey?: string): void {
      if (subjectKey) {
        minuteBuckets.delete(subjectKey);
        dayBuckets.delete(subjectKey);
      } else {
        minuteBuckets.clear();
        dayBuckets.clear();
      }
    },
  };
}

export function createAiRateLimitMiddleware(
  limiter: AiRateLimiter,
  getSubjectKey?: (req: Request) => string
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = getSubjectKey ? getSubjectKey(req) : req.ip || 'unknown';
    const decision = limiter.consume(key);
    for (const [header, value] of Object.entries(decision.headers)) {
      res.setHeader(header, value);
    }
    if (!decision.allowed) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        message: `AI request quota exceeded. Please retry after ${decision.retryAfterSec} seconds.`,
        retryAfterSec: decision.retryAfterSec,
      });
      return;
    }
    next();
  };
}

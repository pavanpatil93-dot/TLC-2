import {
  assertUsableGeminiConfig,
  type GeminiRuntimeConfig,
  loadGeminiConfig,
} from './config.js';
import { parseStrictJsonObject, salvageTruncatedJsonObject } from './security.js';
import { AiModuleError } from './types.js';

export type GeminiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mime_type: string }
  | { type: 'document'; data: string; mime_type: string };

export interface GeminiJsonSchemaResponseFormat {
  type: 'text';
  mime_type: 'application/json';
  schema: Record<string, unknown>;
}

export interface GeminiInteractionRequest {
  model: string;
  input: string | GeminiContentPart[];
  system_instruction?: string;
  response_format?: GeminiJsonSchemaResponseFormat;
  generation_config?: {
    thinking_level?: 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
    max_output_tokens?: number;
  };
  store?: boolean;
}

export interface GeminiInteractionResponse {
  id?: string;
  output_text?: string;
  finish_reason?: string;
  finishReason?: string;
}

export interface GeminiInteractionsClient {
  interactions: {
    create(
      params: GeminiInteractionRequest,
      options?: { signal?: AbortSignal }
    ): Promise<GeminiInteractionResponse>;
  };
}

interface GoogleGenAiModuleShape {
  GoogleGenAI?: new (opts: {
    apiKey: string;
    httpOptions?: { headers?: Record<string, string> };
  }) => GeminiInteractionsClient;
}

async function loadDefaultGoogleGenAiClient(apiKey: string): Promise<GeminiInteractionsClient> {
  // Dynamic module specifier prevents strict tsc failure before `@google/genai` is installed into node_modules.
  const packageName = '@google/genai';
  let loaded: GoogleGenAiModuleShape;
  try {
    loaded = (await import(/* @vite-ignore */ packageName)) as GoogleGenAiModuleShape;
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Package not found';
    throw new AiModuleError(
      'SDK_NOT_INSTALLED',
      `@google/genai (>=2.4.0) is not installed yet (${detail}). Using deterministic fallback until installed.`,
      503,
      false
    );
  }

  if (typeof loaded.GoogleGenAI !== 'function') {
    throw new AiModuleError(
      'SDK_NOT_INSTALLED',
      'Loaded @google/genai module does not export GoogleGenAI.',
      503,
      false
    );
  }

  const client = new loaded.GoogleGenAI({
    apiKey,
  });

  if (!client?.interactions || typeof client.interactions.create !== 'function') {
    throw new AiModuleError(
      'SDK_NOT_INSTALLED',
      'Installed @google/genai version lacks interactions.create API. Upgrade to @google/genai >= 2.4.0.',
      503,
      false
    );
  }

  return client;
}

function classifyUpstreamError(err: unknown): AiModuleError {
  if (err instanceof AiModuleError) return err;

  const message = err instanceof Error ? err.message : String(err ?? 'Unknown Gemini error');
  const errObj = typeof err === 'object' && err !== null ? (err as { status?: unknown; statusCode?: unknown; error?: { code?: unknown } }) : null;
  const rawStatus = errObj?.statusCode ?? errObj?.status;
  const status = rawStatus !== undefined ? Number(rawStatus) : undefined;
  const providerCode = typeof errObj?.error?.code === 'string' ? errObj.error.code : '';

  if (
    (err instanceof Error && err.name === 'AbortError') ||
    /timed?\s*out|aborted/i.test(message)
  ) {
    return new AiModuleError('TIMEOUT', `Gemini request timed out: ${message}`, 504, true);
  }

  if (status === 402 || providerCode === 'payment_required' || /prepayment credits are depleted/i.test(message)) {
    return new AiModuleError(
      'BILLING_OR_CREDITS_DEPLETED',
      `Gemini API rejected the request (HTTP 402 payment_required): ${message}`,
      402,
      false
    );
  }

  if (status === 429 || /rate\s*limit|quota|resource_exhausted|429/i.test(message)) {
    return new AiModuleError('RATE_LIMITED', `Gemini free-tier quota or rate limit reached: ${message}`, 429, true);
  }

  if (status && status >= 500) {
    return new AiModuleError('UPSTREAM_ERROR', `Gemini upstream temporary failure (${status}): ${message}`, 503, true);
  }

  return new AiModuleError('UPSTREAM_ERROR', `Gemini call failed: ${message}`, 502, false);
}

export interface InvokeGeminiJsonOptions {
  systemInstruction: string;
  input: string | GeminiContentPart[];
  schema: Record<string, unknown>;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  maxOutputTokens?: number;
  config?: GeminiRuntimeConfig;
  clientOverride?: GeminiInteractionsClient;
  timeoutMs?: number;
  allowTruncatedRecovery?: boolean;
}

export interface InvokeGeminiJsonResult<T extends Record<string, unknown> = Record<string, unknown>> {
  data: T;
  model: string;
  interactionId?: string;
  finishReason?: string;
  truncated?: boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function invokeGeminiStructuredJson<
  T extends Record<string, unknown> = Record<string, unknown>,
>(options: InvokeGeminiJsonOptions): Promise<InvokeGeminiJsonResult<T>> {
  const config = options.config ?? loadGeminiConfig();
  if (!options.clientOverride) {
    assertUsableGeminiConfig(config);
  } else if (!config.modelValidForFreeTier) {
    throw new AiModuleError(
      'INVALID_MODEL',
      config.modelValidationError || `Invalid Gemini model "${config.model}".`,
      400,
      false
    );
  }

  const client = options.clientOverride ?? (await loadDefaultGoogleGenAiClient(config.apiKey));
  const timeoutMs = options.timeoutMs ?? config.timeoutMs;
  const maxAttempts = 1 + Math.max(0, config.maxRetries);

  let lastError: AiModuleError | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const thinkingLevel =
        options.thinkingLevel ??
        (config.model === 'gemini-4-hydrogen' ? 'low' : undefined);

      const requestPayload: GeminiInteractionRequest = {
        model: config.model,
        input: options.input,
        system_instruction: options.systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: options.schema,
        },
        ...(thinkingLevel || options.maxOutputTokens
          ? {
              generation_config: {
                ...(thinkingLevel ? { thinking_level: thinkingLevel } : {}),
                ...(options.maxOutputTokens ? { max_output_tokens: options.maxOutputTokens } : {}),
              },
            }
          : {}),
        store: false,
      };

      const callPromise = client.interactions.create(requestPayload, {
        signal: controller.signal,
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new AiModuleError('TIMEOUT', `Gemini request exceeded ${timeoutMs}ms timeout.`, 504, true));
        }, timeoutMs);
      });

      const response = await Promise.race([callPromise, timeoutPromise]);
      const rawText = response?.output_text ?? '';
      const finishReason = response?.finish_reason ?? response?.finishReason;
      const hitMaxTokens = finishReason === 'MAX_TOKENS';

      if (!hitMaxTokens) {
        try {
          const parsed = parseStrictJsonObject(rawText);
          return {
            data: parsed as T,
            model: config.model,
            interactionId: response?.id,
            finishReason,
            truncated: false,
          };
        } catch (parseErr) {
          if (options.allowTruncatedRecovery) {
            const salvaged = salvageTruncatedJsonObject(rawText);
            if (salvaged) {
              return {
                data: salvaged as T,
                model: config.model,
                interactionId: response?.id,
                finishReason,
                truncated: true,
              };
            }
          }
          throw parseErr;
        }
      }

      // Response hit MAX_TOKENS: attempt clean salvage if recovery is enabled
      if (options.allowTruncatedRecovery) {
        const salvaged = salvageTruncatedJsonObject(rawText);
        if (salvaged) {
          return {
            data: salvaged as T,
            model: config.model,
            interactionId: response?.id,
            finishReason,
            truncated: true,
          };
        }
      }
      throw new AiModuleError(
        'MODEL_OUTPUT_INVALID',
        'Model output was truncated at MAX_TOKENS before JSON completed.',
        502,
        false
      );
    } catch (err) {
      const classified = classifyUpstreamError(err);
      lastError = classified;
      if (classified.retryable && attempt < maxAttempts && classified.code !== 'TIMEOUT') {
        await sleep(250 * attempt);
        continue;
      }
      throw classified;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  throw lastError ?? new AiModuleError('UPSTREAM_ERROR', 'Gemini invocation failed.', 502, false);
}

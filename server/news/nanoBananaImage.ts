import { GoogleGenAI } from '@google/genai';

export interface NanoBananaImageOptions {
  slug: string;
  title: string;
  category: 'Infrastructure' | 'Commercial' | 'Policy & RERA' | 'Market Pulse';
  microMarkets: string[];
}

export interface NanoBananaUploadResult {
  publicUrl: string;
  storagePath: string;
  contentType: string;
  generated: boolean;
}

const DEFAULT_MODEL = 'gemini-2.5-flash-image';

/**
 * Generates a clean architectural editorial prompt tailored to the Pune news topic
 * with The Leasing Company (TLC) deep charcoal (#0F1115) and metallic gold (#D4AF37) aesthetic.
 */
export function buildNanoBananaPrompt(input: NanoBananaImageOptions): string {
  const hubText =
    input.microMarkets.length > 0 ? input.microMarkets.slice(0, 2).join(' & ') : 'Pune';
  const subjectByCategory: Record<NanoBananaImageOptions['category'], string> = {
    Infrastructure: `modern elevated metro rail viaduct and sweeping expressway interchange overlooking ${hubText}, Pune skyline at twilight`,
    Commercial: `sleek Grade-A glass corporate tower and modern commercial business district facade in ${hubText}, Pune at dusk`,
    'Policy & RERA': `refined contemporary architectural blueprint table beside glass-walled urban skyline model in ${hubText}, Pune`,
    'Market Pulse': `aerial golden-hour architectural skyline of modern high-rise business towers in ${hubText}, Pune`,
  };

  return [
    `Ultra-clean luxury architectural editorial photograph of ${subjectByCategory[input.category]}.`,
    'Visual mood: deep charcoal (#0F1115) shadows with subtle warm metallic gold (#D4AF37) architectural rim lighting and reflections.',
    'Wide 16:9 composition, crisp geometric lines, minimalist institutional real estate magazine cover aesthetic.',
    'Place a very small, clean, subtle gold badge watermark in the bottom-right corner reading "THE LEASING COMPANY • PUNE".',
    'No messy text, no cluttered labels, no distorted letters, no people close-ups.',
  ].join(' ');
}

function getSupabaseStorageConfig(): { url: string; serviceKey: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;
  return { url, serviceKey };
}

/**
 * Uploads raw image bytes to Supabase Storage `news-media/<slug>.<ext>` with 1-year immutable caching.
 */
export async function uploadNewsImageToSupabase(params: {
  slug: string;
  buffer: Buffer;
  contentType: string;
  fetchImpl?: typeof fetch;
}): Promise<{ publicUrl: string; storagePath: string } | null> {
  const cfg = getSupabaseStorageConfig();
  if (!cfg) return null;

  const ext = params.contentType.includes('webp')
    ? 'webp'
    : params.contentType.includes('jpeg') || params.contentType.includes('jpg')
      ? 'jpg'
      : 'png';
  const safeSlug = params.slug.replace(/[^a-z0-9-]+/gi, '-').toLowerCase().slice(0, 80);
  const storagePath = `news-media/${safeSlug}.${ext}`;
  const bucket = 'news-media';
  const objectPath = `${safeSlug}.${ext}`;
  const uploadUrl = `${cfg.url}/storage/v1/object/${bucket}/${objectPath}`;
  const doFetch = params.fetchImpl ?? fetch;

  const res = await doFetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.serviceKey}`,
      apikey: cfg.serviceKey,
      'Content-Type': params.contentType,
      'x-upsert': 'true',
      'cache-control': '31536000',
    },
    body: new Uint8Array(params.buffer),
  });

  if (!res.ok) {
    console.warn(`[news:image] Supabase upload failed (${res.status}) for ${storagePath}`);
    return null;
  }

  return {
    publicUrl: `${cfg.url}/storage/v1/object/public/${bucket}/${objectPath}`,
    storagePath,
  };
}

/**
 * Generates 1 branded editorial image using Gemini's Nano Banana model (`gemini-2.5-flash-image`
 * or `NANO_BANANA_MODEL` env var) and uploads it to Supabase Storage.
 * Gracefully falls back to `null` if the API key is missing, rate-limited, or fails.
 */
export async function generateAndUploadNanoBananaImage(
  options: NanoBananaImageOptions,
  deps?: {
    apiKey?: string;
    model?: string;
    generateFn?: (prompt: string, model: string) => Promise<{ buffer: Buffer; mimeType: string } | null>;
    uploadFn?: (params: {
      slug: string;
      buffer: Buffer;
      contentType: string;
    }) => Promise<{ publicUrl: string; storagePath: string } | null>;
  }
): Promise<NanoBananaUploadResult | null> {
  const apiKey = (deps?.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
  const model = (deps?.model ?? process.env.NANO_BANANA_MODEL ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const prompt = buildNanoBananaPrompt(options);

  if (!deps?.generateFn && !apiKey) {
    console.warn('[news:image] GEMINI_API_KEY not set — skipping Nano Banana generation.');
    return null;
  }

  try {
    let generated: { buffer: Buffer; mimeType: string } | null = null;

    if (deps?.generateFn) {
      generated = await deps.generateFn(prompt, model);
    } else {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseModalities: ['IMAGE'],
        },
      });

      const candidates = (response as { candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }> }).candidates ?? [];
      for (const candidate of candidates) {
        const parts = candidate.content?.parts ?? [];
        for (const part of parts) {
          const data = part.inlineData?.data;
          if (data) {
            generated = {
              buffer: Buffer.from(data, 'base64'),
              mimeType: part.inlineData?.mimeType || 'image/png',
            };
            break;
          }
        }
        if (generated) break;
      }
    }

    if (!generated || generated.buffer.length === 0) {
      return null;
    }

    const uploadFn = deps?.uploadFn ?? uploadNewsImageToSupabase;
    const uploaded = await uploadFn({
      slug: options.slug,
      buffer: generated.buffer,
      contentType: generated.mimeType,
    });

    if (!uploaded) {
      return null;
    }

    return {
      publicUrl: uploaded.publicUrl,
      storagePath: uploaded.storagePath,
      contentType: generated.mimeType,
      generated: true,
    };
  } catch (err) {
    console.warn('[news:image] Nano Banana generation failed gracefully:', (err as Error)?.message || err);
    return null;
  }
}

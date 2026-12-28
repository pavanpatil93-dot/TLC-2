import { GoogleGenAI } from '@google/genai';
import pg from 'pg';
import { PUNE_MICRO_MARKETS, PUNE_NEWS_SOURCES, type NewsFeedSource } from './newsSources.js';
import { generateAndUploadNanoBananaImage } from './nanoBananaImage.js';

let newsPool: pg.Pool | null = null;
function getNewsPool(): pg.Pool | null {
  const connectionString = (
    process.env.TLC_DATABASE_URL ||
    process.env.TLC_DATABASE_POOLER_URL ||
    process.env.DATABASE_URL ||
    ''
  ).trim();
  if (!connectionString) return null;
  if (!newsPool) {
    newsPool = new pg.Pool({
      connectionString,
      max: 2,
      ssl: connectionString.includes('localhost') ? undefined : { rejectUnauthorized: false },
    });
  }
  return newsPool;
}

async function dbQuery<T extends pg.QueryResultRow = Record<string, unknown>>(
  text: string,
  values?: unknown[]
): Promise<{ rows: T[] }> {
  const pool = getNewsPool();
  if (!pool) return { rows: [] };
  return pool.query<T>(text, values);
}

export type NewsCategory = 'Infrastructure' | 'Commercial' | 'Policy & RERA' | 'Market Pulse';

export interface RawRssItem {
  title: string;
  link: string;
  description: string;
  pubDate: string;
  sourceName: string;
  defaultCategory: NewsCategory;
}

export interface PointwiseNewsBrief {
  title: string;
  summaryHook: string;
  keyPoints: string[];
  realEstateImpact: string[];
  microMarkets: string[];
  category: NewsCategory;
}

export interface TlcNewsArticle extends PointwiseNewsBrief {
  id?: string;
  slug: string;
  coverImageUrl: string | null;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  status: 'draft' | 'published' | 'archived';
  createdAt?: string;
}

const VALID_CATEGORIES = new Set<NewsCategory>([
  'Infrastructure',
  'Commercial',
  'Policy & RERA',
  'Market Pulse',
]);

const PUNE_GEO_REGEX =
  /\b(pune|pcmc|pimpri|chinchwad|maharashtra|hinjewadi|kharadi|baner|balewadi|wakad|wagholi|hadapsar|magarpatta|purandar|chakan|talegaon|viman nagar|yerawada|shivajinagar|aundh|pmrda|msrdc|mahametro|maha[-\s]?metro|maharera)\b/i;

const REAL_ESTATE_INFRA_REGEX =
  /\b(real estate|commercial|office|leasing|lease|it park|gcc|co[-\s]?working|metro|ring road|outer ring|airport|expressway|highway|flyover|pmrda|msrdc|maharera|rera|ready reckoner|stamp duty|fsi|development plan|town planning|property|housing|residential|township|warehous|logistics|retail|mall|land acquisition|infrastructure|corridor|grade[-\s]?a)\b/i;

const NOISE_EXCLUDE_REGEX =
  /\b(murder|crime|arrested|police|robbery|rape|suicide|accident|killed|cricket|ipl|bollywood|movie|celebrity|horoscope|election rally|mla defect|bjp vs|congress vs)\b/i;

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(re);
  return match ? decodeXmlEntities(match[1]) : '';
}

export function parseRssXml(xml: string, source: Pick<NewsFeedSource, 'name' | 'defaultCategory'>): RawRssItem[] {
  const items: RawRssItem[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];

  for (const rawItem of itemMatches) {
    const rawTitle = extractTag(rawItem, 'title');
    const link = extractTag(rawItem, 'link');
    const description = extractTag(rawItem, 'description');
    const pubDate = extractTag(rawItem, 'pubDate') || new Date().toISOString();
    const inlineSource = extractTag(rawItem, 'source');

    if (!rawTitle || !link) continue;

    // Strip trailing " - Publisher Name" common in Google News RSS titles
    const dashParts = rawTitle.split(' - ');
    const title = dashParts.length > 1 ? dashParts.slice(0, -1).join(' - ').trim() : rawTitle;
    const publisher = inlineSource || (dashParts.length > 1 ? dashParts[dashParts.length - 1].trim() : source.name);

    items.push({
      title,
      link: link.trim(),
      description,
      pubDate,
      sourceName: publisher || source.name,
      defaultCategory: source.defaultCategory,
    });
  }

  return items;
}

export function isRelevantPuneRealEstateItem(item: Pick<RawRssItem, 'title' | 'description'>): boolean {
  const combined = `${item.title} ${item.description}`;
  if (NOISE_EXCLUDE_REGEX.test(combined)) return false;
  return PUNE_GEO_REGEX.test(combined) && REAL_ESTATE_INFRA_REGEX.test(combined);
}

export function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(the|a|an|in|on|at|to|for|of|and|or|with|from|by|as|is|are|was|were|pune|maharashtra)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugifyNewsTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return base || `pune-news-${Date.now()}`;
}

export function detectMicroMarkets(text: string): string[] {
  const found: string[] = [];
  for (const hub of PUNE_MICRO_MARKETS) {
    const re = new RegExp(`\\b${hub.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (re.test(text)) {
      found.push(hub);
    }
  }
  return found.length > 0 ? found.slice(0, 5) : ['Pune'];
}

export function scoreArticleImpact(item: RawRssItem): number {
  const text = `${item.title} ${item.description}`.toLowerCase();
  let score = 0;
  if (/metro|ring road|purandar|airport|pmrda|msrdc/.test(text)) score += 5;
  if (/commercial|office|gcc|it park|leasing|grade[-\s]?a/.test(text)) score += 4;
  if (/maharera|ready reckoner|stamp duty|fsi/.test(text)) score += 4;
  if (/\b\d+\s*(cr|crore|lakh|km|sqft|sq\.?\s*ft|msf|acre|hectare)/i.test(text)) score += 3;
  score += Math.min(3, detectMicroMarkets(text).filter((m) => m !== 'Pune').length);
  return score;
}

export function deduplicateAndRankItems(
  items: RawRssItem[],
  existingUrls: ReadonlySet<string>,
  existingTitleKeys: ReadonlySet<string>,
  maxItems = 3
): RawRssItem[] {
  const seenUrls = new Set(existingUrls);
  const seenTitles = new Set(existingTitleKeys);
  const filtered: RawRssItem[] = [];

  for (const item of items) {
    if (!isRelevantPuneRealEstateItem(item)) continue;
    const urlKey = item.link.trim();
    const titleKey = normalizeTitleKey(item.title);
    if (!urlKey || !titleKey) continue;
    if (seenUrls.has(urlKey) || seenTitles.has(titleKey)) continue;
    seenUrls.add(urlKey);
    seenTitles.add(titleKey);
    filtered.push(item);
  }

  return filtered
    .sort((a, b) => scoreArticleImpact(b) - scoreArticleImpact(a))
    .slice(0, Math.max(1, maxItems));
}

function trimWords(text: string, maxWords: number): string {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length <= maxWords) return words.join(' ');
  return words.slice(0, maxWords).join(' ').replace(/[.,;:]+$/, '');
}

/**
 * Validates and normalizes AI JSON output into a strict pointwise brief:
 * - No long essays
 * - Exactly 4 concise keyPoints (max 18 words each)
 * - 2–3 concise realEstateImpact bullets
 */
export function validatePointwiseBrief(
  candidate: Partial<PointwiseNewsBrief>,
  fallback: RawRssItem
): PointwiseNewsBrief {
  const rawCategory = candidate.category as NewsCategory | undefined;
  const category: NewsCategory =
    rawCategory && VALID_CATEGORIES.has(rawCategory) ? rawCategory : fallback.defaultCategory;

  const title = trimWords(
    typeof candidate.title === 'string' && candidate.title.trim().length > 8
      ? candidate.title.trim()
      : fallback.title,
    14
  );

  const summaryHook = trimWords(
    typeof candidate.summaryHook === 'string' && candidate.summaryHook.trim().length > 10
      ? candidate.summaryHook.trim()
      : fallback.description || fallback.title,
    22
  );

  const cleanList = (arr: unknown, maxWords: number): string[] =>
    Array.isArray(arr)
      ? arr
          .map((x) => (typeof x === 'string' ? trimWords(x.replace(/^[-•*]\s*/, ''), maxWords) : ''))
          .filter((x) => x.length > 4)
      : [];

  let keyPoints = cleanList(candidate.keyPoints, 18).slice(0, 4);
  const fallbackKeyPoints = [
    trimWords(`Reported by ${fallback.sourceName} covering Pune ${category.toLowerCase()} developments.`, 18),
    trimWords(`Primary headline: ${fallback.title}`, 18),
    'Relevant for occupiers, developers, and investors tracking Pune corridors.',
    'Monitor official notifications and execution timelines for leasing impact.',
  ];
  while (keyPoints.length < 4) {
    keyPoints.push(fallbackKeyPoints[keyPoints.length]);
  }

  let realEstateImpact = cleanList(candidate.realEstateImpact, 20).slice(0, 3);
  const fallbackImpact = [
    'Potential shift in commercial/residential absorption across connected Pune micro-markets.',
    'Supports medium-term rental resilience and infrastructure-led capital appreciation.',
  ];
  while (realEstateImpact.length < 2) {
    realEstateImpact.push(fallbackImpact[realEstateImpact.length]);
  }

  const detectedHubs = detectMicroMarkets(`${title} ${summaryHook} ${fallback.description}`);
  const microMarkets =
    Array.isArray(candidate.microMarkets) && candidate.microMarkets.length > 0
      ? Array.from(
          new Set(
            candidate.microMarkets
              .map((m) => (typeof m === 'string' ? m.trim() : ''))
              .filter(Boolean)
          )
        ).slice(0, 5)
      : detectedHubs;

  return {
    title,
    summaryHook,
    keyPoints,
    realEstateImpact,
    microMarkets,
    category,
  };
}

export async function summarizeArticlePointwise(
  item: RawRssItem,
  deps?: { apiKey?: string; model?: string }
): Promise<PointwiseNewsBrief> {
  const apiKey = (deps?.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    return validatePointwiseBrief({}, item);
  }

  const model = (deps?.model ?? process.env.GEMINI_NEWS_MODEL ?? 'gemini-2.5-flash').trim();
  const prompt = [
    'You are a senior Pune commercial real estate analyst for The Leasing Company (TLC).',
    'Convert the following news item into a STRICT JSON object for an executive pointwise brief.',
    'Rules: NO essays, NO paragraphs, NO markdown fences.',
    'Schema:',
    '{',
    '  "title": "crisp 8-12 word headline",',
    '  "summaryHook": "1-sentence takeaway, max 22 words",',
    '  "keyPoints": ["4 concise bullet points, max 18 words each, concrete facts/locations/numbers"],',
    '  "realEstateImpact": ["2 or 3 concise bullets on Pune commercial/residential values, rentals, or connectivity"],',
    '  "microMarkets": ["affected Pune hubs like Kharadi, Hinjewadi, Baner, Wagholi"],',
    '  "category": "Infrastructure" | "Commercial" | "Policy & RERA" | "Market Pulse"',
    '}',
    '',
    `Source: ${item.sourceName}`,
    `Title: ${item.title}`,
    `Snippet: ${item.description}`,
  ].join('\n');

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });
    const rawText = (response as { text?: string }).text?.trim() || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as Partial<PointwiseNewsBrief>;
    return validatePointwiseBrief(parsed, item);
  } catch (err) {
    console.warn('[news:summarize] Gemini summary failed, using deterministic fallback:', (err as Error)?.message || err);
    return validatePointwiseBrief({}, item);
  }
}

export async function fetchAllPuneRssItems(
  sources: readonly NewsFeedSource[] = PUNE_NEWS_SOURCES,
  fetchImpl: typeof fetch = fetch
): Promise<RawRssItem[]> {
  const results = await Promise.allSettled(
    sources.map(async (source) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetchImpl(source.url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'TLC-Pune-News-Bot/1.0 (+https://www.theleasingcompany.in)' },
        });
        if (!res.ok) return [];
        const xml = await res.text();
        return parseRssXml(xml, source);
      } finally {
        clearTimeout(timeout);
      }
    })
  );

  const items: RawRssItem[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled') {
      items.push(...r.value);
    }
  }
  return items;
}

function mapRowToArticle(row: Record<string, unknown>): TlcNewsArticle {
  return {
    id: row.id ? String(row.id) : undefined,
    slug: String(row.slug || ''),
    title: String(row.title || ''),
    summaryHook: String(row.summary_hook || ''),
    keyPoints: Array.isArray(row.key_points) ? row.key_points.map(String) : [],
    realEstateImpact: Array.isArray(row.real_estate_impact) ? row.real_estate_impact.map(String) : [],
    microMarkets: Array.isArray(row.micro_markets) ? row.micro_markets.map(String) : [],
    category: (VALID_CATEGORIES.has(row.category as NewsCategory)
      ? row.category
      : 'Market Pulse') as NewsCategory,
    coverImageUrl: row.cover_image_url ? String(row.cover_image_url) : null,
    sourceName: String(row.source_name || ''),
    sourceUrl: String(row.source_url || ''),
    publishedAt: row.published_at ? new Date(String(row.published_at)).toISOString() : new Date().toISOString(),
    status: (row.status === 'draft' || row.status === 'archived' ? row.status : 'published'),
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : undefined,
  };
}

export async function listPublishedNewsArticles(limit = 30): Promise<TlcNewsArticle[]> {
  try {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 30));
    const result = await dbQuery<Record<string, unknown>>(
      `SELECT id, slug, title, summary_hook, key_points, real_estate_impact,
              micro_markets, category, cover_image_url, source_name, source_url,
              published_at, status, created_at
       FROM public.tlc_news_articles
       WHERE status = 'published'
       ORDER BY published_at DESC
       LIMIT $1`,
      [safeLimit]
    );
    return (result.rows ?? []).map(mapRowToArticle);
  } catch (err) {
    console.warn('[news:db] listPublishedNewsArticles failed gracefully:', (err as Error)?.message || err);
    return [];
  }
}

export async function getPublishedNewsArticleBySlug(slug: string): Promise<TlcNewsArticle | null> {
  try {
    const result = await dbQuery<Record<string, unknown>>(
      `SELECT id, slug, title, summary_hook, key_points, real_estate_impact,
              micro_markets, category, cover_image_url, source_name, source_url,
              published_at, status, created_at
       FROM public.tlc_news_articles
       WHERE slug = $1 AND status = 'published'
       LIMIT 1`,
      [slug]
    );
    const row = result.rows?.[0];
    return row ? mapRowToArticle(row) : null;
  } catch (err) {
    console.warn('[news:db] getPublishedNewsArticleBySlug failed gracefully:', (err as Error)?.message || err);
    return null;
  }
}

export async function loadExistingNewsDedupKeys(): Promise<{
  urls: Set<string>;
  titleKeys: Set<string>;
}> {
  try {
    const result = await dbQuery<{ source_url: string; title: string }>(
      `SELECT source_url, title FROM public.tlc_news_articles ORDER BY created_at DESC LIMIT 500`
    );
    const urls = new Set<string>();
    const titleKeys = new Set<string>();
    for (const row of result.rows ?? []) {
      if (row.source_url) urls.add(String(row.source_url).trim());
      if (row.title) titleKeys.add(normalizeTitleKey(String(row.title)));
    }
    return { urls, titleKeys };
  } catch {
    return { urls: new Set(), titleKeys: new Set() };
  }
}

export async function insertNewsArticle(article: TlcNewsArticle): Promise<TlcNewsArticle | null> {
  const result = await dbQuery<Record<string, unknown>>(
    `INSERT INTO public.tlc_news_articles (
       slug, title, summary_hook, key_points, real_estate_impact,
       micro_markets, category, cover_image_url, source_name, source_url,
       published_at, status
     ) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6::text[],$7,$8,$9,$10,$11,$12)
     ON CONFLICT (source_url) DO NOTHING
     RETURNING id, slug, title, summary_hook, key_points, real_estate_impact,
               micro_markets, category, cover_image_url, source_name, source_url,
               published_at, status, created_at`,
    [
      article.slug,
      article.title,
      article.summaryHook,
      JSON.stringify(article.keyPoints),
      JSON.stringify(article.realEstateImpact),
      article.microMarkets,
      article.category,
      article.coverImageUrl,
      article.sourceName,
      article.sourceUrl,
      article.publishedAt,
      article.status,
    ]
  );
  const row = result.rows?.[0];
  return row ? mapRowToArticle(row) : null;
}

export async function runPuneNewsSync(options?: {
  maxArticles?: number;
  dryRun?: boolean;
}): Promise<{
  fetched: number;
  selected: number;
  published: TlcNewsArticle[];
  errors: string[];
}> {
  const maxArticles = Math.min(3, Math.max(1, options?.maxArticles ?? 3));
  const errors: string[] = [];
  const rawItems = await fetchAllPuneRssItems();
  const dedup = await loadExistingNewsDedupKeys();
  const ranked = deduplicateAndRankItems(rawItems, dedup.urls, dedup.titleKeys, maxArticles);
  const published: TlcNewsArticle[] = [];

  for (const item of ranked) {
    try {
      const brief = await summarizeArticlePointwise(item);
      const slug = `${slugifyNewsTitle(brief.title)}-${Math.random().toString(36).slice(2, 6)}`;
      let coverImageUrl: string | null = null;

      if (!options?.dryRun) {
        const imageRes = await generateAndUploadNanoBananaImage({
          slug,
          title: brief.title,
          category: brief.category,
          microMarkets: brief.microMarkets,
        });
        coverImageUrl = imageRes?.publicUrl ?? null;
      }

      const parsedDate = Date.parse(item.pubDate);
      const article: TlcNewsArticle = {
        ...brief,
        slug,
        coverImageUrl,
        sourceName: item.sourceName,
        sourceUrl: item.link,
        publishedAt: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : new Date().toISOString(),
        status: 'published',
      };

      if (options?.dryRun) {
        published.push(article);
      } else {
        const saved = await insertNewsArticle(article);
        if (saved) published.push(saved);
      }
    } catch (err) {
      errors.push((err as Error)?.message || String(err));
    }
  }

  return {
    fetched: rawItems.length,
    selected: ranked.length,
    published,
    errors,
  };
}

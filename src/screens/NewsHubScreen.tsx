import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  MapPin,
  Newspaper,
  Share2,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { applyPageSeoMeta } from '../utils/seoMeta';

export type NewsCategory = 'Infrastructure' | 'Commercial' | 'Policy & RERA' | 'Market Pulse';

export interface PublicNewsArticle {
  id?: string;
  slug: string;
  title: string;
  summaryHook: string;
  keyPoints: string[];
  realEstateImpact: string[];
  microMarkets: string[];
  category: NewsCategory;
  coverImageUrl: string | null;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
}

const CATEGORIES: Array<'All' | NewsCategory> = [
  'All',
  'Infrastructure',
  'Commercial',
  'Policy & RERA',
  'Market Pulse',
];

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function buildNewsArticleJsonLd(article: PublicNewsArticle): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: article.title,
    description: article.summaryHook,
    datePublished: article.publishedAt,
    dateModified: article.publishedAt,
    image: article.coverImageUrl ? [article.coverImageUrl] : undefined,
    articleSection: article.category,
    author: {
      '@type': 'Organization',
      name: 'The Leasing Company (TLC) Pune',
      url: 'https://www.theleasingcompany.in',
    },
    publisher: {
      '@type': 'Organization',
      name: 'The Leasing Company',
      url: 'https://www.theleasingcompany.in',
    },
    mainEntityOfPage: `https://www.theleasingcompany.in/news/${encodeURIComponent(article.slug)}`,
  };
}

export function buildWhatsAppShareUrl(article: PublicNewsArticle): string {
  const bullets = article.keyPoints.slice(0, 3).map((b) => `• ${b}`).join('\n');
  const url = `https://www.theleasingcompany.in/news/${encodeURIComponent(article.slug)}`;
  const text = [
    `*${article.title}*`,
    article.summaryHook,
    '',
    bullets,
    '',
    `Read brief: ${url}`,
    '— The Leasing Company • Pune',
  ].join('\n');
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

interface NewsHubScreenProps {
  slug?: string | null;
  initialArticles?: PublicNewsArticle[];
  onNavigate?: (path: string) => void;
}

export const NewsHubScreen: React.FC<NewsHubScreenProps> = ({
  slug = null,
  initialArticles = [],
  onNavigate,
}) => {
  const [articles, setArticles] = useState<PublicNewsArticle[]>(initialArticles);
  const [selectedArticle, setSelectedArticle] = useState<PublicNewsArticle | null>(
    slug ? initialArticles.find((a) => a.slug === slug) ?? null : null
  );
  const [activeCategory, setActiveCategory] = useState<'All' | NewsCategory>('All');
  const [loading, setLoading] = useState<boolean>(initialArticles.length === 0);

  const navigate = (path: string) => {
    if (onNavigate) {
      onNavigate(path);
      return;
    }
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;
    const load = async () => {
      try {
        setLoading(true);
        if (slug) {
          const res = await fetch(`/api/news/${encodeURIComponent(slug)}`);
          if (res.ok) {
            const data = (await res.json()) as { article?: PublicNewsArticle };
            if (active && data.article) {
              setSelectedArticle(data.article);
            }
          }
        } else {
          const res = await fetch('/api/news');
          if (res.ok) {
            const data = (await res.json()) as { articles?: PublicNewsArticle[] };
            if (active && Array.isArray(data.articles)) {
              setArticles(data.articles);
            }
          }
        }
      } catch {
        // Keep graceful empty state
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (slug && selectedArticle) {
      return applyPageSeoMeta({
        title: `${selectedArticle.title} | TLC Pune News`,
        description: selectedArticle.summaryHook,
        jsonLd: buildNewsArticleJsonLd(selectedArticle),
      });
    }
    return applyPageSeoMeta({
      title: 'Pune Real Estate & Infrastructure News | The Leasing Company',
      description:
        'Daily pointwise briefs on Pune Metro, Outer Ring Road, Purandar Airport, commercial leasing, and MahaRERA.',
    });
  }, [slug, selectedArticle]);

  const filtered =
    activeCategory === 'All'
      ? articles
      : articles.filter((a) => a.category === activeCategory);

  if (slug && selectedArticle) {
    return (
      <div className="min-h-screen bg-[#0F1115] text-white px-4 py-8 md:px-8">
        <div className="mx-auto max-w-4xl">
          <button
            type="button"
            onClick={() => navigate('/news')}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white/80 hover:border-[#D4AF37]/60 hover:text-white transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Pune News Pulse
          </button>

          <article className="overflow-hidden rounded-2xl border border-white/10 bg-[#151820] shadow-2xl">
            {selectedArticle.coverImageUrl ? (
              <div className="relative aspect-video w-full overflow-hidden bg-black/40">
                <img
                  src={selectedArticle.coverImageUrl}
                  alt={selectedArticle.title}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <div className="flex aspect-video w-full items-center justify-center bg-gradient-to-br from-[#0F1115] via-[#1B1F29] to-[#262112]">
                <span className="text-xs tracking-[0.25em] text-[#D4AF37] uppercase font-semibold">
                  The Leasing Company • Pune
                </span>
              </div>
            )}

            <div className="p-6 md:p-8 space-y-6">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-[#D4AF37]/15 px-3 py-1 font-semibold text-[#D4AF37] border border-[#D4AF37]/30">
                  {selectedArticle.category}
                </span>
                <span className="inline-flex items-center gap-1 text-white/55">
                  <Calendar className="h-3.5 w-3.5" />
                  {formatDate(selectedArticle.publishedAt)}
                </span>
                <span className="text-white/40">•</span>
                <span className="text-white/60">{selectedArticle.sourceName}</span>
              </div>

              <div>
                <h1 className="text-2xl md:text-3xl font-bold leading-tight text-white">
                  {selectedArticle.title}
                </h1>
                <p className="mt-3 text-base text-white/75">{selectedArticle.summaryHook}</p>
              </div>

              {selectedArticle.microMarkets.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedArticle.microMarkets.map((hub) => (
                    <span
                      key={hub}
                      className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2.5 py-1 text-xs text-white/80 border border-white/10"
                    >
                      <MapPin className="h-3 w-3 text-[#D4AF37]" />
                      {hub}
                    </span>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-white/10 bg-[#0F1115]/70 p-5">
                <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  <Sparkles className="h-3.5 w-3.5" /> Key Facts
                </h2>
                <ul className="space-y-2.5 text-sm text-white/85">
                  {selectedArticle.keyPoints.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D4AF37]" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/5 p-5">
                <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  <TrendingUp className="h-3.5 w-3.5" /> Real Estate Impact
                </h2>
                <ul className="space-y-2 text-sm text-white/90">
                  {selectedArticle.realEstateImpact.map((impact, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D4AF37]" />
                      <span>{impact}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/10">
                <a
                  href={buildWhatsAppShareUrl(selectedArticle)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#25D366] px-4 py-2 text-xs font-semibold text-[#0F1115] hover:opacity-90 transition"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share on WhatsApp
                </a>
                <a
                  href={selectedArticle.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white/80 hover:text-white transition"
                >
                  Source: {selectedArticle.sourceName} <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </article>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0F1115] text-white px-4 py-8 md:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between border-b border-white/10 pb-5">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
              <Newspaper className="h-3.5 w-3.5" /> TLC Intelligence
            </div>
            <h1 className="mt-1 text-2xl md:text-3xl font-bold text-white">
              Pune Real Estate &amp; Infrastructure Pulse
            </h1>
            <p className="mt-1 text-sm text-white/65">
              Concise daily pointwise briefs covering Metro, Ring Road, Purandar Airport, GCC leasing &amp; MahaRERA.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  activeCategory === cat
                    ? 'bg-[#D4AF37] text-[#0F1115]'
                    : 'border border-white/15 bg-white/5 text-white/75 hover:border-[#D4AF37]/50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </header>

        {loading && filtered.length === 0 ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-96 animate-pulse rounded-2xl border border-white/10 bg-white/5" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#151820] p-10 text-center text-white/65">
            No published Pune news briefs yet for this category. Check back after the daily 8:00 AM IST sync.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((article) => (
              <article
                key={article.slug}
                className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#151820] hover:border-[#D4AF37]/50 transition"
              >
                <button
                  type="button"
                  onClick={() => navigate(`/news/${article.slug}`)}
                  className="block w-full text-left"
                >
                  {article.coverImageUrl ? (
                    <img
                      src={article.coverImageUrl}
                      alt={article.title}
                      className="aspect-video w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex aspect-video w-full items-center justify-center bg-gradient-to-br from-[#0F1115] via-[#1B1F29] to-[#262112]">
                      <span className="text-[10px] tracking-[0.22em] text-[#D4AF37] uppercase font-semibold">
                        TLC • Pune
                      </span>
                    </div>
                  )}
                </button>

                <div className="flex flex-1 flex-col p-5 space-y-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="rounded-full bg-[#D4AF37]/15 px-2.5 py-0.5 font-semibold text-[#D4AF37]">
                      {article.category}
                    </span>
                    <span className="text-white/50">{formatDate(article.publishedAt)}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/news/${article.slug}`)}
                    className="text-left text-base font-bold leading-snug text-white hover:text-[#D4AF37] transition"
                  >
                    {article.title}
                  </button>

                  <p className="text-xs text-white/70">{article.summaryHook}</p>

                  {article.microMarkets.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {article.microMarkets.slice(0, 3).map((hub) => (
                        <span
                          key={hub}
                          className="rounded bg-white/5 px-2 py-0.5 text-[10px] text-white/75"
                        >
                          {hub}
                        </span>
                      ))}
                    </div>
                  )}

                  <ul className="space-y-1.5 text-xs text-white/80 pt-1">
                    {article.keyPoints.slice(0, 4).map((pt, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#D4AF37]" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-auto pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                    <a
                      href={buildWhatsAppShareUrl(article)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#25D366]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#25D366] hover:bg-[#25D366]/25 transition"
                    >
                      <Share2 className="h-3 w-3" /> WhatsApp
                    </a>
                    <a
                      href={article.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-white/55 hover:text-white transition truncate max-w-[140px]"
                    >
                      {article.sourceName} <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

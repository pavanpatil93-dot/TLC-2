import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Clock,
  FileText,
  Hammer,
  MessageCircle,
  Scale,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { applyPageSeoMeta } from '../utils/seoMeta';
import {
  COMMERCIAL_TOOLS_CATALOG,
  COMMERCIAL_TOOL_CATEGORIES,
  buildToolsHubJsonLd,
  type CommercialToolCategory,
  type CommercialToolIconName,
} from '../utils/commercialToolsRegistry';

function renderToolIcon(name: CommercialToolIconName) {
  switch (name) {
    case 'users':
      return <Users className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />;
    case 'file-text':
      return <FileText className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />;
    case 'trending-up':
      return <TrendingUp className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />;
    case 'hammer':
      return <Hammer className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />;
    case 'scale':
      return <Scale className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />;
    case 'bar-chart':
    default:
      return <BarChart3 className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />;
  }
}

export const ToolsHubScreen: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<'All Tools' | CommercialToolCategory>(
    'All Tools'
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    applyPageSeoMeta({
      title:
        'Pune Commercial Real Estate Calculators & Tools | Rent, ROI, Stamp Duty & Space Planner — The Leasing Company',
      description:
        'Plan your Pune commercial office, retail, or investment decision with 6 free interactive tools: Space Sizing, Maharashtra Stamp Duty, Pre-Leased 9-Year ROI, Fit-Out Break-Even, Lease vs. Buy, and Micro-Market PSF Comparison.',
      canonicalUrl: 'https://www.theleasingcompany.in/tools',
      jsonLd: buildToolsHubJsonLd('https://www.theleasingcompany.in'),
    });
  }, []);

  const visibleTools = useMemo(() => {
    if (selectedCategory === 'All Tools') return COMMERCIAL_TOOLS_CATALOG;
    return COMMERCIAL_TOOLS_CATALOG.filter((tool) => tool.category === selectedCategory);
  }, [selectedCategory]);

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-12 space-y-8">
      {/* Hero */}
      <div className="text-center space-y-3 max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Commercial Decision Suite • 100% Free</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
          Pune Commercial Calculators &amp; Insights Hub
        </h1>
        <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">
          Make smarter leasing, fit-out, and commercial investment decisions with instant, zero-login calculators built specifically for Pune &amp; Maharashtra.
        </p>
      </div>

      {/* Category Filter Chips */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {COMMERCIAL_TOOL_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            aria-pressed={selectedCategory === cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-4 py-2 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
              selectedCategory === cat
                ? 'bg-[#0F1115] border-[#D4AF37] text-[#D4AF37]'
                : 'bg-white dark:bg-[#171C20] border-[#E6E3DD] dark:border-[#272E34] text-[#525A5F] dark:text-[#B4BDC2] hover:border-[#D4AF37]/60'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Tools Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleTools.map((tool) => (
          <article
            key={tool.id}
            className="group rounded-2xl bg-[#0F1115] border border-[#272E34] hover:border-[#D4AF37]/60 text-[#F5F5F2] p-5 flex flex-col justify-between gap-5 transition-all duration-200 hover:-translate-y-0.5 shadow-lg"
          >
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-[#171C20] border border-[#D4AF37]/30 flex items-center justify-center shrink-0">
                  {renderToolIcon(tool.iconName)}
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                    tool.badge === 'Live Data'
                      ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
                      : tool.badge === 'Popular'
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#D4AF37]'
                        : 'bg-[#1C2127] border-[#343D44] text-[#D5DCE0]'
                  }`}
                >
                  {tool.badge}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[11px] text-[#9AA3A8]">
                  <span className="font-semibold text-[#D4AF37]">{tool.category}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    <span>{tool.estimatedTime}</span>
                  </span>
                </div>
                <h2 className="text-base font-bold text-white leading-snug">{tool.title}</h2>
                <p className="text-xs text-[#B4BDC2] leading-relaxed">{tool.subtitle}</p>
              </div>
            </div>

            {tool.available ? (
              <a
                href={tool.route}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-11 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold transition-colors"
              >
                <span>Open Tool</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            ) : (
              <span className="w-full inline-flex items-center justify-center min-h-11 rounded-xl border border-[#343D44] bg-[#171C20] text-[#9AA3A8] text-xs font-semibold">
                Coming Soon
              </span>
            )}
          </article>
        ))}
      </div>

      {/* Bottom Executive Banner */}
      <section className="rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-xl">
          <h2 className="text-lg sm:text-xl font-bold text-white">
            Need a Custom Commercial Analysis for Your Pune Expansion?
          </h2>
          <p className="text-xs text-[#B4BDC2]">
            Share your team size, budget, or investment target — our Pune commercial advisory desk will prepare a tailored shortlist and financial comparison sheet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <a
            href="/properties"
            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-5 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold"
          >
            <span>Find My Space (30s Match)</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
          <a
            href="https://wa.me/919766080099?text=Hi%20TLC%20Team%2C%20I%20would%20like%20a%20custom%20commercial%20analysis%20for%20our%20Pune%20requirement."
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-5 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-bold"
          >
            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>WhatsApp Advisory</span>
          </a>
        </div>
      </section>
    </div>
  );
};

export default ToolsHubScreen;

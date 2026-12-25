import React, { useMemo, useState } from 'react';
import { Building2, ChevronDown, MapPin, MessageSquare } from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import {
  LOCALITY_SEGMENT_META,
  parseLocalityCommercialPath,
  resolveDynamicLocalitySeoPage,
  type LocalitySegmentKey,
} from '../utils/localitySeoPages';
import { LeadCaptureModal } from '../components/LeadCaptureModal';

export const LocalitySeoLandingScreen: React.FC = () => {
  const { projects, properties, setRoute } = useTlcStore();
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [leadModalOpen, setLeadModalOpen] = useState(false);

  const pathname =
    typeof window !== 'undefined' ? window.location.pathname : '/commercial/kharadi-office-lease';

  const pageData = useMemo(
    () => resolveDynamicLocalitySeoPage(pathname, projects, properties),
    [pathname, projects, properties]
  );

  const parsed = useMemo(() => parseLocalityCommercialPath(pathname), [pathname]);

  if (!pageData || !pageData.found) {
    return (
      <section className="max-w-3xl mx-auto px-4 py-10 space-y-4">
        <h1 className="text-2xl font-bold text-[#202629] dark:text-[#F5F5F2]">
          Commercial Locality Not Found
        </h1>
        <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
          The requested commercial locality page could not be found. Browse active Pune micro-markets below.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRoute('projects')}
            className="min-h-11 px-4 rounded-xl bg-[#E96932] text-[#121619] font-semibold text-sm"
          >
            Explore Pune Projects
          </button>
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="min-h-11 px-4 rounded-xl border border-[#E6E3DD] font-semibold text-sm"
          >
            Browse Inventory
          </button>
        </div>
      </section>
    );
  }

  const segments: LocalitySegmentKey[] = [
    'office-lease',
    'retail-lease',
    'office-sale',
    'warehouse-lease',
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 pb-24 space-y-6">
      {/* Breadcrumb + Segment Switcher */}
      <nav aria-label="Breadcrumb" className="text-xs text-[#646D72] dark:text-[#9AA3A8] flex flex-wrap items-center gap-1.5">
        <a href="/" className="hover:underline">Home</a>
        <span>/</span>
        <a href="/properties" className="hover:underline">Commercial</a>
        <span>/</span>
        <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
          {pageData.localityName} {LOCALITY_SEGMENT_META[pageData.segment].shortLabel}
        </span>
      </nav>

      {/* Hero / Market Snapshot */}
      <header className="rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] p-5 space-y-4">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FFF1EB] text-[#C84E1D]">
          <MapPin className="w-3.5 h-3.5" />
          {pageData.localityName}, Pune
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#202629] dark:text-[#F5F5F2]">
          {pageData.h1}
        </h1>
        <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
          {pageData.description}
        </p>

        {/* Verified Snapshot Metrics (omits unverified/zero metrics) */}
        {(pageData.activeProjectCount > 0 ||
          pageData.activePropertyCount > 0 ||
          pageData.verifiedPsfRangeText) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            {pageData.activeProjectCount > 0 && (
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] p-3">
                <p className="text-[11px] font-semibold text-[#646D72]">Verified Projects</p>
                <p className="text-lg font-bold">{pageData.activeProjectCount}</p>
              </div>
            )}
            {pageData.activePropertyCount > 0 && (
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] p-3">
                <p className="text-[11px] font-semibold text-[#646D72]">Active Listings</p>
                <p className="text-lg font-bold">{pageData.activePropertyCount}</p>
              </div>
            )}
            {pageData.verifiedPsfRangeText && (
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] p-3">
                <p className="text-[11px] font-semibold text-[#646D72]">Verified Rate Range</p>
                <p className="text-lg font-bold">{pageData.verifiedPsfRangeText}</p>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => setLeadModalOpen(true)}
            className="min-h-11 px-4 rounded-xl bg-[#E96932] text-[#121619] font-semibold text-sm inline-flex items-center gap-2"
          >
            <MessageSquare className="w-4 h-4" />
            Get Verified Options in {pageData.localityName}
          </button>
          {segments.map((seg) => (
            <a
              key={seg}
              href={`/commercial/${pageData.localitySlug}-${seg}`}
              className={`min-h-11 px-3 rounded-xl text-xs font-semibold border inline-flex items-center ${
                parsed?.segment === seg
                  ? 'bg-[#202629] text-white border-[#202629]'
                  : 'border-[#E6E3DD] text-[#646D72] dark:border-[#272E34]'
              }`}
            >
              {LOCALITY_SEGMENT_META[seg].shortLabel}
            </a>
          ))}
        </div>
      </header>

      {/* Active Projects in Locality */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
          Commercial Projects in {pageData.localityName} ({pageData.projects.length})
        </h2>
        {pageData.projects.length === 0 ? (
          <div className="rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] p-5 text-sm text-[#646D72]">
            No active commercial projects matched this segment in {pageData.localityName}. Submit your requirement above to get off-market availability.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pageData.projects.map((prj) => (
              <a
                key={prj.id}
                href={prj.href}
                className="rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] p-4 space-y-2 hover:border-[#E96932] transition-colors block"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                    {prj.officialName}
                  </h3>
                  <Building2 className="w-4 h-4 text-[#E96932] shrink-0" />
                </div>
                {prj.developerName ? (
                  <p className="text-xs text-[#646D72]">{prj.developerName}</p>
                ) : null}
                <div className="text-xs text-[#646D72] space-y-0.5">
                  {prj.constructionStatus ? <p>Status: {prj.constructionStatus}</p> : null}
                  {prj.areaRange ? <p>Area: {prj.areaRange}</p> : null}
                  {prj.priceRange ? <p>Pricing: {prj.priceRange}</p> : null}
                </div>
              </a>
            ))}
          </div>
        )}
      </section>

      {/* FAQ Accordion */}
      {pageData.faqs.length > 0 && (
        <section className="rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] p-5 space-y-3">
          <h2 className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
            Frequently Asked Questions
          </h2>
          <div className="divide-y divide-[#E6E3DD] dark:divide-[#272E34]">
            {pageData.faqs.map((faq, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={faq.question} className="py-3">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full min-h-11 flex items-center justify-between gap-3 text-left text-sm font-semibold"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen ? (
                    <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] mt-1.5">
                      {faq.answer}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Nearby Localities Cross-Links */}
      {pageData.nearbyLocalities.length > 0 && (
        <section className="rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Explore Nearby Pune Commercial Localities
          </h2>
          <div className="flex flex-wrap gap-2">
            {pageData.nearbyLocalities.map((loc) => (
              <a
                key={loc.slug}
                href={loc.href}
                className="min-h-10 px-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] text-xs font-semibold inline-flex items-center hover:border-[#E96932]"
              >
                {loc.name}
              </a>
            ))}
          </div>
        </section>
      )}

      <LeadCaptureModal
        open={leadModalOpen}
        onClose={() => setLeadModalOpen(false)}
        intent="whatsapp_enquiry"
        projectName={`${pageData.localityName} Commercial`}
        microMarket={pageData.localityName}
      />
    </div>
  );
};

export default LocalitySeoLandingScreen;

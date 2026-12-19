import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  LogIn,
  Search,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { TLC_ENQUIRY_CONTACT_CONSENT_TEXT } from '../types/tlc';
import { canStartEnquiry, createEnquiryAttempt } from '../utils/enquiryAttempt';
import { isPublicDiscoveryRow } from '../utils/publicPropertySearch';
import {
  buildServiceEnquiryPayload,
  buildServiceWhatsAppUrl,
  normalizeIndianMobileDigits,
} from '../utils/flexServiceEnquiry';
import { WhatsAppIcon } from '../components/WhatsAppIcon';

type ServiceCategory =
  | 'Fit-Out & Interiors'
  | 'Legal & Due Diligence'
  | 'Facility Management'
  | 'IT & Networking'
  | 'MEP & HVAC'
  | 'Relocation & Movers'
  | 'Furniture & Office Equipment'
  | 'Commercial Property Maintenance';

interface ServiceTrack {
  id: string;
  category: ServiceCategory;
  title: string;
  description: string;
  deliverables: string[];
}

const SERVICE_TRACKS: ServiceTrack[] = [
  {
    id: 'track-fitout',
    category: 'Fit-Out & Interiors',
    title: 'Turnkey Commercial Fit-Out & Interiors',
    description: 'Warm-shell to plug-and-play office interiors, acoustic cabins, and ergonomic workstations.',
    deliverables: ['3D Space Planning', 'Modular Workstations', 'Acoustic Pods', 'Fire & Safety NOC'],
  },
  {
    id: 'track-legal',
    category: 'Legal & Due Diligence',
    title: 'Commercial Lease Legal & Due Diligence',
    description: 'Leave & License drafting, title due diligence, RERA checks, and stamp duty registration.',
    deliverables: ['Title Search Report', 'Lease Redlining', 'Stamp Duty & Registration', 'Lock-in Audit'],
  },
  {
    id: 'track-fm',
    category: 'Facility Management',
    title: 'Integrated Facility Management',
    description: 'Daily housekeeping, security staffing, pantry management, and preventive building maintenance.',
    deliverables: ['Trained Housekeeping', '24/7 Security', 'Pantry & Consumables', 'Vendor AMC Tracking'],
  },
  {
    id: 'track-it',
    category: 'IT & Networking',
    title: 'Enterprise IT, Fiber & Access Control',
    description: 'Structured Cat6A cabling, dual-ISP failover, enterprise Wi-Fi, biometric access, and CCTV.',
    deliverables: ['Server Rack Setup', 'Dual-ISP Failover', 'Biometric Access', 'CCTV & NVR'],
  },
  {
    id: 'track-mep',
    category: 'MEP & HVAC',
    title: 'MEP, HVAC & Electrical Load Enhancement',
    description: 'VRV/VRF air conditioning, electrical paneling, DG backup integration, and energy audits.',
    deliverables: ['VRV/VRF Installation', 'Electrical Paneling', 'UPS & DG Sync', 'IAQ Filtration'],
  },
  {
    id: 'track-move',
    category: 'Relocation & Movers',
    title: 'Zero-Downtime Corporate Relocation',
    description: 'Weekend office shifting with IT asset crating, insured transit, and desk re-assembly.',
    deliverables: ['IT Asset Crating', 'Transit Insurance', 'Weekend Execution', 'Furniture Re-assembly'],
  },
  {
    id: 'track-furniture',
    category: 'Furniture & Office Equipment',
    title: 'Commercial Furniture & Office Equipment',
    description: 'Request proposals for office furniture, storage, and workplace equipment.',
    deliverables: ['Workstation Requirements', 'Seating Options', 'Storage Planning', 'Equipment Quotation'],
  },
  {
    id: 'track-maintenance',
    category: 'Commercial Property Maintenance',
    title: 'Commercial Property Maintenance',
    description: 'Request scoped proposals for preventive and corrective maintenance of commercial premises.',
    deliverables: ['Site Assessment', 'Preventive Maintenance', 'Repair Scope', 'AMC Quotation'],
  },
];

const CATEGORIES: Array<'All' | ServiceCategory> = [
  'All',
  'Fit-Out & Interiors',
  'Legal & Due Diligence',
  'Facility Management',
  'IT & Networking',
  'MEP & HVAC',
  'Relocation & Movers',
  'Furniture & Office Equipment',
  'Commercial Property Maintenance',
];

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]';

export const CommercialServicesScreen: React.FC = () => {
  const { addEnquiry, activeAccount, isAuthenticated, openAuthModal, enquiries, properties, shortlistIds } =
    useTlcStore();
  const serviceRequests = useMemo(
    () =>
      enquiries
        .filter(
          (e) =>
            e.requesterId === activeAccount.id &&
            (e.propertyCode === 'TLC-SERVICE' || e.projectName.startsWith('Service Quote:'))
        )
        .slice(0, 5),
    [enquiries, activeAccount.id]
  );

  const linkableProperties = useMemo(() => {
    const verified = properties.filter(isPublicDiscoveryRow);
    const shortlisted = verified.filter((p) => shortlistIds.includes(p.id));
    const others = verified.filter((p) => !shortlistIds.includes(p.id));
    return [...shortlisted, ...others].slice(0, 25);
  }, [properties, shortlistIds]);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [category, setCategory] = useState<'All' | ServiceCategory>('All');
  const [city, setCity] = useState<'All' | 'Mumbai' | 'Pune'>('All');
  const [query, setQuery] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<ServiceTrack | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [areaSqft, setAreaSqft] = useState('3500');
  const [associatedPropertyId, setAssociatedPropertyId] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const attempt = useRef(createEnquiryAttempt());

  const mayEnquire = canStartEnquiry(isAuthenticated, activeAccount.status, activeAccount.role);

  useEffect(() => {
    if (isAuthenticated) {
      setCompanyName((prev) => prev || activeAccount.company || activeAccount.name || '');
      setContactPhone((prev) => prev || activeAccount.phone || '');
    }
  }, [isAuthenticated, activeAccount.company, activeAccount.name, activeAccount.phone]);

  const tracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SERVICE_TRACKS.filter((t) => {
      if (category !== 'All' && t.category !== category) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.deliverables.some((d) => d.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  const associatedProperty = useMemo(
    () => linkableProperties.find((p) => p.id === associatedPropertyId) ?? null,
    [linkableProperties, associatedPropertyId]
  );

  const openQuoteModal = (track: ServiceTrack) => {
    setSelectedTrack(track);
    setModalError(null);
    setContactConsent(false);
  };

  const closeQuoteModal = () => {
    setSelectedTrack(null);
    setModalError(null);
    setContactConsent(false);
  };

  const serviceWhatsAppUrl = selectedTrack
    ? buildServiceWhatsAppUrl({
        trackTitle: selectedTrack.title,
        trackCategory: selectedTrack.category,
        city,
        areaSqft,
        associatedProperty,
        companyName,
        contactPhone,
      })
    : 'https://wa.me/919766880099';

  const handleQuoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!selectedTrack) return;
    if (!mayEnquire) {
      if (!isAuthenticated) openAuthModal('signin');
      else setModalError('An active TLC account is required to submit quote requests to CRM.');
      return;
    }
    const phoneDigits = normalizeIndianMobileDigits(contactPhone);
    if (companyName.trim().length < 2 || !phoneDigits) {
      setModalError('Please enter your company name and a valid 10-digit mobile number.');
      return;
    }
    if (!contactConsent) {
      setModalError('Please confirm contact consent before submitting your request.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = buildServiceEnquiryPayload({
        trackId: selectedTrack.id,
        trackTitle: selectedTrack.title,
        trackCategory: selectedTrack.category,
        city,
        areaSqft,
        associatedProperty,
        accountId: activeAccount.id,
        accountRole: activeAccount.role,
        companyName,
        contactPhone: phoneDigits,
        contactConsent: true,
      });
      const retryKey = attempt.current.key(`service:${activeAccount.id}`, payload);
      const res = await addEnquiry(payload, retryKey);
      if (res.ok) {
        attempt.current.clear();
        setStatusMessage(
          `Service request logged in TLC CRM${res.enquiryId ? ` (#${res.enquiryId.slice(0, 8)})` : ''}. Our partner desk will share vetted proposals.`
        );
        closeQuoteModal();
      } else {
        setModalError(
          associatedProperty
            ? 'Could not confirm this request in CRM right now. Retry or share directly on TLC WhatsApp Desk.'
            : 'Select a commercial property above to log directly in CRM, or send your requirement via TLC WhatsApp Desk.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <section className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-7 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2 max-w-2xl min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]">
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span>TLC Commercial Services Marketplace</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              Post-Lease Fit-Out, Legal, IT &amp; Facility Desk
            </h1>
            <p className="text-xs sm:text-sm text-[#525A5F] dark:text-[#A5AEB4]">
              Request scoped proposals from TLC&apos;s vetted partner network. Every request is
              tracked in TLC CRM with transparent deliverables.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#525A5F] dark:text-[#A5AEB4] bg-[#F8F7F4] dark:bg-[#121619] px-4 py-2.5 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] self-start lg:self-auto">
            <ShieldCheck className="w-4 h-4 text-[#E96932] shrink-0" />
            <span>TLC Vetted Partner Desk</span>
          </div>
        </div>

        {statusMessage && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-[#E96932]/40 bg-[#FFF1EB] dark:bg-[#2B201B] px-4 py-3 text-xs font-medium text-[#202629] dark:text-[#F5F5F2] flex items-center justify-between gap-3"
          >
            <span>{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="Dismiss message"
              className={`min-h-9 min-w-9 grid place-items-center rounded-lg ${FOCUS_RING}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-8 relative">
            <Search className="w-4 h-4 text-[#646D72] dark:text-[#9AA3A8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search fit-out, lease legal review, IT networking, HVAC, or movers..."
              aria-label="Search commercial services"
              className={`w-full min-h-11 pl-10 pr-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2] placeholder:text-[#646D72] dark:placeholder:text-[#9AA3A8] ${FOCUS_RING}`}
            />
          </div>
          <div className="md:col-span-4 flex items-center gap-1.5 bg-[#F8F7F4] dark:bg-[#121619] p-1 rounded-xl border border-[#E6E3DD] dark:border-[#272E34]">
            {(['All', 'Mumbai', 'Pune'] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={city === c}
                onClick={() => setCity(c)}
                className={`flex-1 min-h-11 rounded-lg text-xs font-semibold transition-colors ${FOCUS_RING} ${
                  city === c
                    ? 'bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619]'
                    : 'text-[#525A5F] dark:text-[#A5AEB4] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
              className={`min-h-11 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${FOCUS_RING} ${
                category === cat
                  ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                  : 'bg-white dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4] hover:border-[#202629] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
        {tracks.map((track) => (
          <article
            key={track.id}
            className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow min-w-0"
          >
            <div className="space-y-3 min-w-0">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1EB] dark:bg-[#2B201B] px-2.5 py-1 text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D]">
                {track.category}
              </span>
              <div>
                <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2] break-words">
                  {track.title}
                </h2>
                <p className="mt-1 text-xs text-[#525A5F] dark:text-[#A5AEB4] leading-relaxed">
                  {track.description}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {track.deliverables.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1 rounded-md bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-2 py-0.5 text-[11px] font-medium text-[#202629] dark:text-[#F5F5F2]"
                  >
                    <CheckCircle2 className="w-3 h-3 text-[#E96932] shrink-0" />
                    <span>{d}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-[#E6E3DD] dark:border-[#272E34] flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#646D72] dark:text-[#9AA3A8]">
                Custom SLA Quote
              </span>
              <button
                type="button"
                onClick={() => openQuoteModal(track)}
                className={`min-h-11 px-4 py-2 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING}`}
              >
                Request Quote
              </button>
            </div>
          </article>
        ))}
      </div>

      {serviceRequests.length > 0 && (
        <section className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Your Recent CRM Service Requests
          </h2>
          <div className="divide-y divide-[#E6E3DD] dark:divide-[#272E34]">
            {serviceRequests.map((req) => (
              <div key={req.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] break-words">
                    {req.projectName}
                  </div>
                  <div className="text-[#525A5F] dark:text-[#A5AEB4] break-words">{req.message}</div>
                </div>
                <span className="rounded-full bg-[#FFF1EB] dark:bg-[#2B201B] px-2.5 py-1 font-semibold text-[#B84514] dark:text-[#F48A5D] shrink-0">
                  {req.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {selectedTrack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-quote-title"
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] p-4 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 id="service-quote-title" className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
                  Request Service Quote
                </h3>
                <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4] mt-0.5 break-words">
                  {selectedTrack.title}
                </p>
              </div>
              <button
                type="button"
                onClick={closeQuoteModal}
                aria-label="Close modal"
                className={`min-h-11 min-w-11 shrink-0 flex items-center justify-center rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!mayEnquire && (
              <div className="rounded-xl border border-[#E96932]/40 bg-[#FFF5EF] dark:bg-[#2B201B] p-3 text-xs space-y-2">
                <p className="font-medium text-[#202629] dark:text-[#F5F5F2]">
                  {isAuthenticated
                    ? 'Active TLC account verification is required to log requests in CRM.'
                    : 'Sign in with your TLC account to log this request in CRM, or send your scope to our partner desk on WhatsApp.'}
                </p>
                {!isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => {
                      closeQuoteModal();
                      openAuthModal('signin');
                    }}
                    className={`min-h-11 w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold px-3 ${FOCUS_RING}`}
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Sign In to Submit to CRM</span>
                  </button>
                )}
              </div>
            )}

            {modalError && (
              <div
                role="alert"
                className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] p-3 text-xs text-[#92400E] dark:text-[#FCD34D] space-y-2"
              >
                <p>{modalError}</p>
                <a
                  href={serviceWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#166534] px-3 text-white font-semibold ${FOCUS_RING}`}
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  <span>Send via TLC WhatsApp Desk</span>
                </a>
              </div>
            )}

            <form onSubmit={handleQuoteSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Your company name"
                  className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                  Phone / WhatsApp
                </label>
                <input
                  type="tel"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+91 98200 00000"
                  className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                  Office Area (sq.ft.)
                </label>
                <input
                  type="number"
                  min={200}
                  value={areaSqft}
                  onChange={(e) => setAreaSqft(e.target.value)}
                  className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                />
              </div>
              {linkableProperties.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                    Linked Commercial Property (optional)
                  </label>
                  <select
                    value={associatedPropertyId}
                    onChange={(e) => setAssociatedPropertyId(e.target.value)}
                    className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                  >
                    <option value="">General commercial premises ({city === 'All' ? 'Pune / Mumbai' : city})</option>
                    {linkableProperties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.propertyCode} · {p.projectName || p.propertyType} ({p.location})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <label className="flex items-start gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-xs text-[#525A5F] dark:text-[#A5AEB4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={contactConsent}
                  onChange={(e) => setContactConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#E96932] shrink-0"
                />
                <span>{TLC_ENQUIRY_CONTACT_CONSENT_TEXT}</span>
              </label>
              <div className="flex flex-col gap-2">
                {mayEnquire && (
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`w-full min-h-11 rounded-xl bg-[#E96932] hover:bg-[#D85A24] disabled:opacity-60 text-[#121619] text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${FOCUS_RING}`}
                  >
                    <Briefcase className="w-4 h-4" />
                    <span>{submitting ? 'Submitting...' : 'Submit Quote Request'}</span>
                  </button>
                )}
                <a
                  href={serviceWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`w-full min-h-11 rounded-xl border border-[#166534] dark:border-[#86EFAC] text-[#166534] dark:text-[#86EFAC] text-xs font-semibold flex items-center justify-center gap-2 ${FOCUS_RING}`}
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  <span>Send via TLC WhatsApp (+91 9766880099)</span>
                </a>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Search,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';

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

export const CommercialServicesScreen: React.FC = () => {
  const { addEnquiry, activeAccount, enquiries } = useTlcStore();
  const serviceRequests = useMemo(
    () =>
      enquiries
        .filter((e) => e.propertyCode === 'TLC-SERVICE' && e.requesterId === activeAccount.id)
        .slice(0, 5),
    [enquiries, activeAccount.id]
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [category, setCategory] = useState<'All' | ServiceCategory>('All');
  const [city, setCity] = useState<'All' | 'Mumbai' | 'Pune'>('All');
  const [query, setQuery] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<ServiceTrack | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [areaSqft, setAreaSqft] = useState('3500');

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

  const handleQuoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrack || !companyName.trim() || !contactPhone.trim()) {
      setStatusMessage('Please enter your company name and phone number.');
      return;
    }
    setSubmitting(true);
    try {
      const retryKey = `service:${selectedTrack.id}:${activeAccount.id}:${companyName.trim().toLowerCase()}`;
      const res = await addEnquiry(
        {
          kind: 'Property Enquiry',
          propertyId: selectedTrack.id,
          propertyCode: 'TLC-SERVICE',
          projectName: `Service Quote: ${selectedTrack.title}`,
          location: city === 'All' ? 'Pune / Mumbai' : city,
          requesterId: activeAccount.id,
          requesterName: companyName.trim(),
          requesterPhone: contactPhone.trim(),
          requesterRole: activeAccount.role,
          message: `${selectedTrack.category} · ${areaSqft} sq.ft. · City: ${city}`,
          contactConsent: true,
        },
        retryKey
      );
      if (res.ok) {
        setStatusMessage(
          `Service request logged in TLC CRM${res.enquiryId ? ` (#${res.enquiryId.slice(0, 8)})` : ''}. Our partner desk will share vetted proposals.`
        );
        setSelectedTrack(null);
        setCompanyName('');
        setContactPhone('');
      } else {
        setStatusMessage('Could not submit request right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#E6E3DD] bg-white p-5 sm:p-7 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1EB] px-3 py-1 text-xs font-semibold text-[#B84514]">
              <Wrench className="w-3.5 h-3.5" />
              TLC Commercial Services Marketplace
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#202629]">
              Post-Lease Fit-Out, Legal, IT &amp; Facility Desk
            </h1>
            <p className="text-sm text-[#525A5F]">
              Request scoped proposals from TLC&apos;s vetted partner network. Every request is
              tracked in TLC CRM with transparent deliverables.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#525A5F] bg-[#F8F7F4] px-4 py-2.5 rounded-xl border border-[#E6E3DD]">
            <ShieldCheck className="w-4 h-4 text-[#E96932]" />
            <span>TLC Vetted Partner Desk</span>
          </div>
        </div>

        {statusMessage && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-[#E96932]/40 bg-[#FFF1EB] px-4 py-3 text-xs font-medium text-[#202629] flex items-center justify-between gap-3"
          >
            <span>{statusMessage}</span>
            <button type="button" onClick={() => setStatusMessage(null)} aria-label="Dismiss message">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-8 relative">
            <Search className="w-4 h-4 text-[#646D72] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search fit-out, lease legal review, IT networking, HVAC, or movers..."
              aria-label="Search commercial services"
              className="w-full min-h-11 pl-10 pr-3 rounded-xl border border-[#DCD8D0] bg-[#F8F7F4] text-sm text-[#202629] placeholder:text-[#646D72] focus:outline-none focus:ring-2 focus:ring-[#E96932]"
            />
          </div>
          <div className="md:col-span-4 flex items-center gap-1.5 bg-[#F8F7F4] p-1 rounded-xl border border-[#E6E3DD]">
            {(['All', 'Mumbai', 'Pune'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCity(c)}
                className={`flex-1 min-h-9 rounded-lg text-xs font-semibold transition-colors ${
                  city === c ? 'bg-[#202629] text-white' : 'text-[#525A5F] hover:text-[#202629]'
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
              onClick={() => setCategory(cat)}
              className={`min-h-9 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                category === cat
                  ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                  : 'bg-white border-[#DCD8D0] text-[#525A5F] hover:border-[#202629] hover:text-[#202629]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {tracks.map((track) => (
          <article
            key={track.id}
            className="rounded-2xl border border-[#E6E3DD] bg-white p-5 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow"
          >
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1EB] px-2.5 py-1 text-[11px] font-semibold text-[#B84514]">
                {track.category}
              </span>
              <div>
                <h2 className="text-base font-bold text-[#202629]">{track.title}</h2>
                <p className="mt-1 text-xs text-[#525A5F] leading-relaxed">{track.description}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {track.deliverables.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1 rounded-md bg-[#F8F7F4] border border-[#E6E3DD] px-2 py-0.5 text-[11px] font-medium text-[#202629]"
                  >
                    <CheckCircle2 className="w-3 h-3 text-[#E96932]" />
                    {d}
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-[#E6E3DD] flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#646D72]">Custom SLA Quote</span>
              <button
                type="button"
                onClick={() => setSelectedTrack(track)}
                className="min-h-11 px-4 py-2 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Request Quote
              </button>
            </div>
          </article>
        ))}
      </div>

      {serviceRequests.length > 0 && (
        <section className="rounded-2xl border border-[#E6E3DD] bg-white p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#202629]">Your Recent CRM Service Requests</h2>
          <div className="divide-y divide-[#E6E3DD]">
            {serviceRequests.map((req) => (
              <div key={req.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-[#202629]">{req.projectName}</div>
                  <div className="text-[#525A5F]">{req.message}</div>
                </div>
                <span className="rounded-full bg-[#FFF1EB] px-2.5 py-1 font-semibold text-[#B84514] shrink-0">
                  {req.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {selectedTrack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-quote-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#E6E3DD] p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="service-quote-title" className="text-lg font-bold text-[#202629]">
                  Request Service Quote
                </h3>
                <p className="text-xs text-[#525A5F] mt-0.5">{selectedTrack.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTrack(null)}
                aria-label="Close modal"
                className="min-h-9 min-w-9 flex items-center justify-center rounded-lg bg-[#F4F2EE] text-[#202629]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleQuoteSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#202629] mb-1">Company Name</label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Your company name"
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] text-sm text-[#202629]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202629] mb-1">Phone / WhatsApp</label>
                <input
                  type="tel"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+91 98200 00000"
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] text-sm text-[#202629]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202629] mb-1">Office Area (sq.ft.)</label>
                <input
                  type="number"
                  min={200}
                  value={areaSqft}
                  onChange={(e) => setAreaSqft(e.target.value)}
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] text-sm text-[#202629]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-11 rounded-xl bg-[#E96932] hover:bg-[#D85A24] disabled:opacity-60 text-[#121619] text-sm font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <Briefcase className="w-4 h-4" />
                {submitting ? 'Submitting...' : 'Submit Quote Request'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

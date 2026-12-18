import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import type { PropertyItem } from '../types/tlc';

const WORKSPACE_TYPES = [
  'All',
  'Dedicated Desk',
  'Private Cabin',
  'Managed Office',
  'Meeting Room',
  'Day Pass',
] as const;

type FlexWorkspaceType = (typeof WORKSPACE_TYPES)[number];

export const FlexCoworkingScreen: React.FC = () => {
  const { properties, addEnquiry, activeAccount, setRoute } = useTlcStore();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [typeFilter, setTypeFilter] = useState<FlexWorkspaceType>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [seatsNeeded, setSeatsNeeded] = useState<number>(1);
  const [bookingSpace, setBookingSpace] = useState<PropertyItem | null>(null);
  const [customRequestOpen, setCustomRequestOpen] = useState(false);
  const [bookingName, setBookingName] = useState('');
  const [bookingPhone, setBookingPhone] = useState('');
  const [bookingSeats, setBookingSeats] = useState('10');
  const [bookingDate, setBookingDate] = useState('');
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  };

  // Derive flex/coworking spaces strictly from verified live inventory (no fictional seed data)
  const liveFlexSpaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return properties.filter((p: PropertyItem) => {
      if (p.verificationStatus !== 'Verified' || p.availabilityStatus === 'Leased' || p.availabilityStatus === 'Sold') {
        return false;
      }
      const haystack = `${p.propertyType} ${p.subType || ''} ${p.projectName || ''} ${p.location || ''}`.toLowerCase();
      const isFlex =
        haystack.includes('cowork') ||
        haystack.includes('co-work') ||
        haystack.includes('managed') ||
        haystack.includes('flex');
      if (!isFlex) return false;
      if (typeFilter !== 'All' && !haystack.includes(typeFilter.toLowerCase())) return false;
      if (!q) return true;
      return (
        haystack.includes(q) ||
        (p.location || '').toLowerCase().includes(q)
      );
    });
  }, [properties, typeFilter, searchQuery]);

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingName.trim() || !bookingPhone.trim()) {
      setStatusMessage('Please enter your name and phone number.');
      return;
    }
    setSubmitting(true);
    try {
      const targetName = bookingSpace
        ? `${bookingSpace.projectName || bookingSpace.propertyCode} (${bookingSpace.location})`
        : 'Custom Flex / Managed Office Shortlist';
      const res = await addEnquiry({
        kind: 'Site Visit',
        propertyId: bookingSpace?.id || 'flex-desk-request',
        propertyCode: bookingSpace?.propertyCode || 'TLC-FLEX',
        projectName: `Flex Tour: ${targetName}`,
        location: bookingSpace?.location || 'Pune / Mumbai',
        requesterId: activeAccount.id,
        requesterName: bookingName.trim(),
        requesterPhone: bookingPhone.trim(),
        requesterRole: activeAccount.role,
        preferredDate: bookingDate || undefined,
        message: `Flex Coworking (${typeFilter}, ${bookingSeats} seats)`,
        contactConsent: true,
      });
      if (res.ok) {
        setStatusMessage(
          `Request logged in TLC CRM${res.enquiryId ? ` (#${res.enquiryId.slice(0, 8)})` : ''}. Our Flex Desk team will reach out shortly.`
        );
        setBookingSpace(null);
        setCustomRequestOpen(false);
        setBookingName('');
        setBookingPhone('');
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
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1EB] px-3 py-1 text-xs font-semibold text-[#B84514]">
              <Sparkles className="w-3.5 h-3.5" />
              TLC Flex Coworking &amp; Managed Offices
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#202629]">
              Plug-and-Play Workspaces Across Pune &amp; Mumbai
            </h1>
            <p className="text-sm text-[#525A5F]">
              Verified dedicated desks, private cabins, and enterprise managed suites sourced from
              live TLC inventory. Zero brokerage · Direct CRM desk.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setRoute('explore')}
              className="min-h-11 px-4 py-2 rounded-xl border border-[#DCD8D0] bg-white hover:bg-[#F8F7F4] text-xs font-semibold text-[#202629] transition-colors"
            >
              Browse Traditional Leases
            </button>
            <button
              type="button"
              onClick={() => setCustomRequestOpen(true)}
              className="min-h-11 px-4 py-2 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold transition-colors"
            >
              Request Flex Shortlist
            </button>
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
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search micro-market, building, or amenity..."
              aria-label="Search flex coworking spaces"
              className="w-full min-h-11 pl-10 pr-3 rounded-xl border border-[#DCD8D0] bg-[#F8F7F4] text-sm text-[#202629] placeholder:text-[#646D72] focus:outline-none focus:ring-2 focus:ring-[#E96932]"
            />
          </div>
          <div className="md:col-span-4 flex items-center gap-3 px-3.5 py-2 rounded-xl border border-[#DCD8D0] bg-[#F8F7F4]">
            <Users className="w-4 h-4 text-[#E96932] shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between text-xs font-medium text-[#202629]">
                <span>Team Size</span>
                <span className="font-bold">{seatsNeeded}+ seats</span>
              </div>
              <input
                type="range"
                min={1}
                max={150}
                step={5}
                value={seatsNeeded}
                onChange={(e) => setSeatsNeeded(Number(e.target.value))}
                aria-label="Minimum seats needed"
                className="w-full accent-[#E96932] cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {WORKSPACE_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setTypeFilter(type)}
              className={`min-h-9 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                typeFilter === type
                  ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                  : 'bg-white border-[#DCD8D0] text-[#525A5F] hover:border-[#202629] hover:text-[#202629]'
              }`}
            >
              {type}
            </button>
          ))}
        </div>
      </section>

      {liveFlexSpaces.length === 0 ? (
        <div className="rounded-2xl border border-[#E6E3DD] bg-white p-8 sm:p-10 text-center space-y-3">
          <Building2 className="w-8 h-8 text-[#E96932] mx-auto" />
          <h2 className="text-base font-bold text-[#202629]">
            Verified Flex &amp; Managed Office Desk
          </h2>
          <p className="text-xs text-[#525A5F] max-w-md mx-auto">
            No live verified coworking listings match this filter right now. Submit your seat
            requirement to receive a curated, verified shortlist directly from TLC&apos;s Flex Desk.
          </p>
          <button
            type="button"
            onClick={() => {
              setBookingSeats(String(seatsNeeded));
              setCustomRequestOpen(true);
            }}
            className="min-h-11 px-5 py-2.5 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
          >
            Request Verified Flex Shortlist
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {liveFlexSpaces.map((space: PropertyItem) => (
            <article
              key={space.id}
              className="rounded-2xl border border-[#E6E3DD] bg-white p-5 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#646D72]">
                  <span className="font-semibold text-[#B84514]">
                    {space.location}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#202629]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#E96932]" />
                    Verified
                  </span>
                </div>
                <h2 className="text-base font-bold text-[#202629]">
                  {space.projectName || space.propertyCode}
                </h2>
                <p className="flex items-center gap-1 text-xs text-[#525A5F]">
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-[#646D72]" />
                  <span>{space.location}</span>
                </p>
              </div>
              <div className="pt-3 border-t border-[#E6E3DD] flex items-center justify-between gap-3">
                <div className="text-sm font-bold text-[#202629]">
                  {space.priceOrRent && space.priceMode !== 'on-request'
                    ? `₹${space.priceOrRent.toLocaleString('en-IN')}/mo`
                    : 'Quote on request'}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleCompare(space.id)}
                    className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                      compareIds.includes(space.id)
                        ? 'bg-[#202629] border-[#202629] text-white'
                        : 'bg-white border-[#DCD8D0] text-[#202629] hover:border-[#202629]'
                    }`}
                  >
                    {compareIds.includes(space.id) ? 'Selected' : 'Compare'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBookingSpace(space);
                      setBookingSeats(String(seatsNeeded));
                    }}
                    className="min-h-11 px-4 py-2 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
                  >
                    Book Tour
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {compareIds.length >= 2 && (
        <section
          aria-label="Workspace comparison"
          className="rounded-2xl border border-[#E6E3DD] bg-white p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#202629]">
                Side-by-Side Workspace Comparison ({compareIds.length}/3)
              </h2>
              <p className="text-xs text-[#525A5F]">
                Compare pricing, area, location, availability, and request a tour directly.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="min-h-9 px-3 rounded-lg border border-[#DCD8D0] text-xs font-semibold text-[#202629] hover:bg-[#F8F7F4]"
            >
              Clear Comparison
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E6E3DD] text-[#646D72]">
                  <th className="py-2 pr-4 font-semibold">Metric</th>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <th key={s.id} className="py-2 px-3 font-bold text-[#202629]">
                        {s.projectName || s.propertyCode}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E3DD]">
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F]">Location</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3 text-[#202629]">
                        {s.location}
                      </td>
                    ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F]">Pricing</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3 font-bold text-[#202629]">
                        {s.priceOrRent && s.priceMode !== 'on-request'
                          ? `₹${s.priceOrRent.toLocaleString('en-IN')}/mo`
                          : 'Quote on request'}
                      </td>
                    ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F]">Carpet Area</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3 text-[#202629]">
                        {s.carpetAreaSqFt ? `${s.carpetAreaSqFt.toLocaleString('en-IN')} sq.ft.` : 'Flexible'}
                      </td>
                    ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F]">Availability</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3 text-[#202629]">
                        {s.availabilityStatus} · {s.verificationStatus}
                      </td>
                    ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F]">Action</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => {
                            setBookingSpace(s);
                            setBookingSeats(String(seatsNeeded));
                          }}
                          className="min-h-9 px-3 py-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
                        >
                          Book Tour
                        </button>
                      </td>
                    ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(bookingSpace || customRequestOpen) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="flex-booking-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#E6E3DD] p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="flex-booking-title" className="text-lg font-bold text-[#202629]">
                  {bookingSpace ? 'Book a Tour & Seat Quote' : 'Request Flex Shortlist'}
                </h3>
                <p className="text-xs text-[#525A5F] mt-0.5">
                  {bookingSpace ? bookingSpace.projectName || bookingSpace.propertyCode : 'TLC Flex & Managed Office Desk'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBookingSpace(null);
                  setCustomRequestOpen(false);
                }}
                aria-label="Close modal"
                className="min-h-9 min-w-9 flex items-center justify-center rounded-lg bg-[#F4F2EE] text-[#202629]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBookSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#202629] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={bookingName}
                  onChange={(e) => setBookingName(e.target.value)}
                  placeholder="Your name"
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] text-sm text-[#202629]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202629] mb-1">Phone / WhatsApp</label>
                <input
                  type="tel"
                  required
                  value={bookingPhone}
                  onChange={(e) => setBookingPhone(e.target.value)}
                  placeholder="+91 98200 00000"
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] text-sm text-[#202629]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#202629] mb-1">Seats Needed</label>
                  <input
                    type="number"
                    min={1}
                    value={bookingSeats}
                    onChange={(e) => setBookingSeats(e.target.value)}
                    className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] text-sm text-[#202629]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#202629] mb-1">Preferred Date</label>
                  <input
                    type="date"
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] text-sm text-[#202629]"
                  />
                </div>
              </div>
              <div className="rounded-xl bg-[#F8F7F4] p-3 text-xs text-[#525A5F] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#E96932] shrink-0" />
                <span>Logged directly to TLC CRM · Zero brokerage</span>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-11 rounded-xl bg-[#E96932] hover:bg-[#D85A24] disabled:opacity-60 text-[#121619] text-sm font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <Calendar className="w-4 h-4" />
                {submitting ? 'Submitting...' : 'Confirm Request'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

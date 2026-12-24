import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  LogIn,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { TLC_ENQUIRY_CONTACT_CONSENT_TEXT, type PropertyItem } from '../types/tlc';
import { canStartEnquiry, createEnquiryAttempt } from '../utils/enquiryAttempt';
import { isPublicDiscoveryRow } from '../utils/publicPropertySearch';
import {
  buildFlexEnquiryPayload,
  buildFlexWhatsAppUrl,
  normalizeIndianMobileDigits,
} from '../utils/flexServiceEnquiry';
import { accessibleField } from '../utils/formAccessibility';
import { WhatsAppIcon } from '../components/WhatsAppIcon';

const WORKSPACE_TYPES = [
  'All',
  'Dedicated Desk',
  'Private Cabin',
  'Managed Office',
  'Meeting Room',
  'Day Pass',
] as const;

type FlexWorkspaceType = (typeof WORKSPACE_TYPES)[number];

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]';

export const FlexCoworkingScreen: React.FC = () => {
  const {
    properties,
    enquiries,
    addEnquiry,
    activeAccount,
    isAuthenticated,
    isStaffSession,
    portalView,
    openAuthModal,
    openPropertyPage,
    setRoute,
  } = useTlcStore();
  const isStaff = isStaffSession && portalView === 'admin';
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [typeFilter, setTypeFilter] = useState<FlexWorkspaceType>('All');
  const [locationFilter, setLocationFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [seatsNeeded, setSeatsNeeded] = useState<number>(1);
  const [bookingSpace, setBookingSpace] = useState<PropertyItem | null>(null);
  const [customRequestOpen, setCustomRequestOpen] = useState(false);
  const [bookingName, setBookingName] = useState('');
  const [bookingPhone, setBookingPhone] = useState('');
  const [bookingSeats, setBookingSeats] = useState('10');
  const [bookingDate, setBookingDate] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const attempt = useRef(createEnquiryAttempt());
  const modalScope = useId();
  const nameField = accessibleField(modalScope, 'flex-name', { required: true });
  const phoneField = accessibleField(modalScope, 'flex-phone', { required: true });
  const seatsField = accessibleField(modalScope, 'flex-seats');
  const dateField = accessibleField(modalScope, 'flex-date');

  const mayEnquire = canStartEnquiry(isAuthenticated, activeAccount.status, activeAccount.role);

  useEffect(() => {
    if (isAuthenticated) {
      setBookingName((prev) => prev || activeAccount.name || '');
      setBookingPhone((prev) => prev || activeAccount.phone || '');
    }
  }, [isAuthenticated, activeAccount.name, activeAccount.phone]);

  const flexRequests = useMemo(
    () =>
      enquiries
        .filter(
          (e) =>
            e.requesterId === activeAccount.id &&
            (e.propertyCode === 'TLC-FLEX' || e.projectName.startsWith('Flex Tour:'))
        )
        .slice(0, 5),
    [enquiries, activeAccount.id]
  );

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  };

  // Derive flex/coworking spaces strictly from verified live inventory (no fictional seed data)
  const allLiveFlexSpaces = useMemo(() => {
    return properties.filter((p: PropertyItem) => {
      if (!isStaff && !isPublicDiscoveryRow(p)) return false;
      if (p.verificationStatus !== 'Verified' || p.availabilityStatus === 'Leased' || p.availabilityStatus === 'Sold') {
        return false;
      }
      const haystack = `${p.propertyType} ${p.subType || ''} ${p.furnishing || ''} ${p.projectName || ''} ${p.location || ''}`.toLowerCase();
      return (
        haystack.includes('cowork') ||
        haystack.includes('co-work') ||
        haystack.includes('managed') ||
        haystack.includes('flex')
      );
    });
  }, [properties, isStaff]);

  const flexLocationOptions = useMemo(() => {
    const locs = new Set<string>();
    for (const space of allLiveFlexSpaces) {
      const loc = space.location?.trim();
      if (loc) locs.add(loc);
    }
    return Array.from(locs).sort((a, b) => a.localeCompare(b));
  }, [allLiveFlexSpaces]);

  const liveFlexSpaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allLiveFlexSpaces.filter((p: PropertyItem) => {
      const haystack = `${p.propertyType} ${p.subType || ''} ${p.furnishing || ''} ${p.projectName || ''} ${p.location || ''}`.toLowerCase();
      if (locationFilter !== 'All' && (p.location || '').trim() !== locationFilter) {
        return false;
      }
      if (typeFilter !== 'All') {
        const matchesCabin = typeFilter === 'Private Cabin' && p.cabins != null && p.cabins > 0;
        const matchesDesk = typeFilter === 'Dedicated Desk' && p.workstations != null && p.workstations > 0;
        const matchesMeetingRoom = typeFilter === 'Meeting Room' && p.conferenceRooms != null && p.conferenceRooms > 0;
        const matchesManagedOffice =
          typeFilter === 'Managed Office' &&
          (/managed\s*(?:office|workspace)|plug\s*(?:&|and)\s*play|fully\s*furnished/.test(haystack) ||
            (p.furnishing || '').toLowerCase() === 'furnished');
        if (
          !haystack.includes(typeFilter.toLowerCase()) &&
          !matchesCabin &&
          !matchesDesk &&
          !matchesMeetingRoom &&
          !matchesManagedOffice
        ) {
          return false;
        }
      }
      if (seatsNeeded > 1 && p.workstations != null && p.workstations > 0 && p.workstations < seatsNeeded) {
        return false;
      }
      if (!q) return true;
      return (
        haystack.includes(q) ||
        (p.location || '').toLowerCase().includes(q)
      );
    });
  }, [allLiveFlexSpaces, typeFilter, locationFilter, searchQuery, seatsNeeded]);

  const openBookingModal = (space: PropertyItem | null) => {
    setModalError(null);
    setContactConsent(false);
    setBookingSeats(String(seatsNeeded));
    if (space) {
      setBookingSpace(space);
      setCustomRequestOpen(false);
    } else {
      setBookingSpace(null);
      setCustomRequestOpen(true);
    }
  };

  const closeModal = () => {
    setBookingSpace(null);
    setCustomRequestOpen(false);
    setModalError(null);
    setContactConsent(false);
  };

  useEffect(() => {
    if (!bookingSpace && !customRequestOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bookingSpace, customRequestOpen]);

  const flexWhatsAppUrl = buildFlexWhatsAppUrl({
    space: bookingSpace,
    typeFilter,
    seatsNeeded: bookingSeats,
    preferredDate: bookingDate,
    requesterName: bookingName,
    requesterPhone: bookingPhone,
  });

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!mayEnquire) {
      if (!isAuthenticated) openAuthModal('signin');
      else setModalError('An active TLC account is required to log requests in CRM.');
      return;
    }
    const phoneDigits = normalizeIndianMobileDigits(bookingPhone);
    if (bookingName.trim().length < 2 || !phoneDigits) {
      setModalError('Please enter your full name and a valid 10-digit mobile number.');
      return;
    }
    if (!contactConsent) {
      setModalError('Please confirm contact consent before submitting your request.');
      return;
    }
    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    if (bookingDate && bookingDate < todayIst) {
      setModalError('Please choose today or a future preferred date.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = buildFlexEnquiryPayload({
        space: bookingSpace,
        typeFilter,
        seatsNeeded: bookingSeats,
        preferredDate: bookingDate || undefined,
        accountId: activeAccount.id,
        accountRole: activeAccount.role,
        requesterName: bookingName,
        requesterPhone: phoneDigits,
        contactConsent: true,
      });
      const retryKey = attempt.current.key(`flex:${activeAccount.id}`, payload);
      const res = await addEnquiry(payload, retryKey);
      if (res.ok) {
        attempt.current.clear();
        setStatusMessage(
          `Request logged in TLC CRM${res.enquiryId ? ` (#${res.enquiryId.slice(0, 8)})` : ''}. Our Flex Desk team will reach out shortly.`
        );
        closeModal();
      } else {
        setModalError(
          'Could not confirm this request in CRM right now. Retry or share directly on TLC WhatsApp Desk.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <section className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-7 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 sm:gap-5">
          <div className="space-y-2 max-w-2xl min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>TLC Flex Coworking &amp; Managed Offices</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              Plug-and-Play Workspaces Across Pune &amp; Mumbai
            </h1>
            <p className="text-xs sm:text-sm text-[#525A5F] dark:text-[#A5AEB4]">
              Verified dedicated desks, private cabins, and enterprise managed suites sourced from
              live TLC inventory. Zero brokerage · Direct CRM desk.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setRoute('explore')}
              className={`min-h-11 px-4 py-2 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] hover:bg-[#F8F7F4] dark:hover:bg-[#20272C] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] transition-colors ${FOCUS_RING}`}
            >
              Browse Traditional Leases
            </button>
            <button
              type="button"
              onClick={() => openBookingModal(null)}
              className={`min-h-11 px-4 py-2 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold transition-colors ${FOCUS_RING}`}
            >
              Request Flex Shortlist
            </button>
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
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-[#646D72] dark:text-[#9AA3A8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search micro-market, building, or amenity..."
              aria-label="Search flex coworking spaces"
              className={`w-full min-h-11 pl-10 pr-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2] placeholder:text-[#646D72] dark:placeholder:text-[#9AA3A8] ${FOCUS_RING}`}
            />
          </div>
          <div className="md:col-span-3">
            <select
              aria-label="Filter coworking by micro-market"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
            >
              <option value="All">All Pune Micro-Markets</option>
              {flexLocationOptions.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4 flex items-center gap-3 px-3.5 py-2 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]">
            <Users className="w-4 h-4 text-[#E96932] shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between text-xs font-medium text-[#202629] dark:text-[#F5F5F2]">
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
              aria-pressed={typeFilter === type}
              onClick={() => setTypeFilter(type)}
              className={`min-h-11 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${FOCUS_RING} ${
                typeFilter === type
                  ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                  : 'bg-white dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4] hover:border-[#202629] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              {type}
            </button>
          ))}
        </div>
        <div className="mt-3 pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span role="status" aria-live="polite" className="text-[#525A5F] dark:text-[#A5AEB4]">
            Showing <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">{liveFlexSpaces.length}</strong> verified flex workspace{liveFlexSpaces.length === 1 ? '' : 's'}
          </span>
          {(typeFilter !== 'All' || locationFilter !== 'All' || searchQuery.trim() !== '' || seatsNeeded > 1) && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter('All');
                setLocationFilter('All');
                setSearchQuery('');
                setSeatsNeeded(1);
              }}
              className={`min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[#B84514] dark:text-[#F48A5D] hover:border-[#E96932] ${FOCUS_RING}`}
            >
              Reset Flex Filters
            </button>
          )}
        </div>
      </section>

      {liveFlexSpaces.length === 0 ? (
        <div className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 sm:p-10 text-center space-y-3">
          <Building2 className="w-8 h-8 text-[#E96932] mx-auto" />
          <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
            Verified Flex &amp; Managed Office Desk
          </h2>
          <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4] max-w-md mx-auto">
            No live verified coworking listings match this filter right now. Submit your seat
            requirement to receive a curated, verified shortlist directly from TLC&apos;s Flex Desk.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {(typeFilter !== 'All' || locationFilter !== 'All' || searchQuery.trim() !== '' || seatsNeeded > 1) && (
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('All');
                  setLocationFilter('All');
                  setSearchQuery('');
                  setSeatsNeeded(1);
                }}
                className={`min-h-11 px-4 py-2.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={() => openBookingModal(null)}
              className={`min-h-11 px-5 py-2.5 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold ${FOCUS_RING}`}
            >
              Request Verified Flex Shortlist
            </button>
            <a
              href={buildFlexWhatsAppUrl({
                space: null,
                typeFilter,
                seatsNeeded: String(seatsNeeded),
              })}
              target="_blank"
              rel="noopener noreferrer"
              className={`min-h-11 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold ${FOCUS_RING}`}
            >
              <WhatsAppIcon className="w-4 h-4" />
              <span>WhatsApp Flex Desk</span>
            </a>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {liveFlexSpaces.map((space: PropertyItem) => (
            <article
              key={space.id}
              className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow min-w-0"
            >
              <div className="space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  <span className="font-semibold text-[#B84514] dark:text-[#F48A5D] truncate">
                    {space.propertyType || 'Flex Workspace'}
                    {space.furnishing ? ` · ${space.furnishing}` : ''}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#202629] dark:text-[#F5F5F2] shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#E96932]" />
                    Verified
                  </span>
                </div>
                <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2] break-words">
                  {space.projectName || space.propertyCode}
                </h2>
                <p className="flex items-center gap-1 text-xs text-[#525A5F] dark:text-[#A5AEB4]">
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-[#E96932]" />
                  <span className="truncate">{space.location}</span>
                </p>
                <div className="flex flex-wrap gap-1.5 text-[11px] text-[#525A5F] dark:text-[#A5AEB4]">
                  {space.workstations != null && space.workstations > 0 && (
                    <span className="rounded-md bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-2 py-0.5 font-medium">
                      {space.workstations} seats
                    </span>
                  )}
                  {space.cabins != null && space.cabins > 0 && (
                    <span className="rounded-md bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-2 py-0.5 font-medium">
                      {space.cabins} {space.cabins === 1 ? 'cabin' : 'cabins'}
                    </span>
                  )}
                  {space.conferenceRooms != null && space.conferenceRooms > 0 && (
                    <span className="rounded-md bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-2 py-0.5 font-medium">
                      {space.conferenceRooms} meeting {space.conferenceRooms === 1 ? 'room' : 'rooms'}
                    </span>
                  )}
                  {(space.builtUpAreaSqFt || space.carpetAreaSqFt > 0) && (
                    <span className="rounded-md bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-2 py-0.5 font-medium">
                      {(space.builtUpAreaSqFt || space.carpetAreaSqFt).toLocaleString('en-IN')} sq.ft.
                    </span>
                  )}
                </div>
              </div>
              <div className="pt-3 border-t border-[#E6E3DD] dark:border-[#272E34] flex flex-wrap items-center justify-between gap-2.5">
                <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                  {space.priceOrRent && space.priceMode !== 'on-request'
                    ? `₹${space.priceOrRent.toLocaleString('en-IN')}/mo`
                    : 'Quote on request'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openPropertyPage(space)}
                    className={`min-h-11 px-3 py-2 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932] ${FOCUS_RING}`}
                  >
                    View Details
                  </button>
                  <button
                    type="button"
                    aria-pressed={compareIds.includes(space.id)}
                    disabled={compareIds.length >= 3 && !compareIds.includes(space.id)}
                    onClick={() => toggleCompare(space.id)}
                    className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-50 ${FOCUS_RING} ${
                      compareIds.includes(space.id)
                        ? 'bg-[#202629] dark:bg-[#F5F5F2] border-[#202629] dark:border-[#F5F5F2] text-white dark:text-[#121619]'
                        : 'bg-white dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#202629] dark:text-[#F5F5F2] hover:border-[#202629]'
                    }`}
                  >
                    {compareIds.includes(space.id) ? 'Selected' : 'Compare'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openBookingModal(space)}
                    className={`min-h-11 px-4 py-2 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold ${FOCUS_RING}`}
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
          className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                Side-by-Side Workspace Comparison ({compareIds.length}/3)
              </h2>
              <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4]">
                Compare pricing, area, location, availability, and request a tour directly.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className={`min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F8F7F4] dark:hover:bg-[#20272C] ${FOCUS_RING}`}
            >
              Clear Comparison
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E6E3DD] dark:border-[#272E34] text-[#646D72] dark:text-[#9AA3A8]">
                  <th className="py-2 pr-4 font-semibold">Metric</th>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <th key={s.id} className="py-2 px-3 font-bold text-[#202629] dark:text-[#F5F5F2] min-w-[140px]">
                        {s.projectName || s.propertyCode}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E3DD] dark:divide-[#272E34]">
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Location</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3 text-[#202629] dark:text-[#F5F5F2]">
                        {s.location}
                      </td>
                    ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Pricing</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3 font-bold text-[#202629] dark:text-[#F5F5F2]">
                        {s.priceOrRent && s.priceMode !== 'on-request'
                          ? `₹${s.priceOrRent.toLocaleString('en-IN')}/mo`
                          : 'Quote on request'}
                      </td>
                    ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Seating &amp; Rooms</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3 text-[#202629] dark:text-[#F5F5F2]">
                        {[
                          s.workstations ? `${s.workstations} seats` : null,
                          s.cabins ? `${s.cabins} cabins` : null,
                          s.conferenceRooms ? `${s.conferenceRooms} meeting` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Flexible'}
                      </td>
                    ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Carpet Area</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3 text-[#202629] dark:text-[#F5F5F2]">
                        {s.carpetAreaSqFt ? `${s.carpetAreaSqFt.toLocaleString('en-IN')} sq.ft.` : 'Flexible'}
                      </td>
                    ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Availability</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3 text-[#202629] dark:text-[#F5F5F2]">
                        {s.availabilityStatus} · {s.verificationStatus}
                      </td>
                    ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Action</td>
                  {compareIds
                    .map((id) => liveFlexSpaces.find((s: PropertyItem) => s.id === id))
                    .filter((s): s is PropertyItem => Boolean(s))
                    .map((s) => (
                      <td key={s.id} className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => openBookingModal(s)}
                          className={`min-h-11 px-3 py-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold ${FOCUS_RING}`}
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

      {flexRequests.length > 0 && (
        <section className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Your Recent Flex CRM Requests
          </h2>
          <div className="divide-y divide-[#E6E3DD] dark:divide-[#272E34]">
            {flexRequests.map((req) => (
              <div key={req.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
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

      {(bookingSpace || customRequestOpen) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="flex-booking-title"
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] p-4 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 id="flex-booking-title" className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
                  {bookingSpace ? 'Book a Tour & Seat Quote' : 'Request Flex Shortlist'}
                </h3>
                <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4] mt-0.5 break-words">
                  {bookingSpace ? bookingSpace.projectName || bookingSpace.propertyCode : 'TLC Flex & Managed Office Desk'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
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
                    : 'Sign in with your TLC account to log this tour directly into TLC CRM, or send it to our Flex Desk on WhatsApp.'}
                </p>
                {!isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => {
                      closeModal();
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
                  href={flexWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#166534] px-3 text-white font-semibold ${FOCUS_RING}`}
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  <span>Send via TLC WhatsApp Desk</span>
                </a>
              </div>
            )}

            <form onSubmit={handleBookSubmit} className="space-y-3">
              <div>
                <label {...nameField.labelProps} className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                  Full Name
                </label>
                <input
                  {...nameField.controlProps}
                  type="text"
                  required
                  value={bookingName}
                  onChange={(e) => setBookingName(e.target.value)}
                  placeholder="Your name"
                  className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                />
              </div>
              <div>
                <label {...phoneField.labelProps} className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                  Phone / WhatsApp
                </label>
                <input
                  {...phoneField.controlProps}
                  type="tel"
                  required
                  value={bookingPhone}
                  onChange={(e) => setBookingPhone(e.target.value)}
                  placeholder="+91 98200 00000"
                  className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label {...seatsField.labelProps} className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                    Seats Needed
                  </label>
                  <input
                    {...seatsField.controlProps}
                    type="number"
                    min={1}
                    value={bookingSeats}
                    onChange={(e) => setBookingSeats(e.target.value)}
                    className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                  />
                </div>
                <div>
                  <label {...dateField.labelProps} className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                    Preferred Date
                  </label>
                  <input
                    {...dateField.controlProps}
                    type="date"
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                  />
                </div>
              </div>
              <label className="flex items-start gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-xs text-[#525A5F] dark:text-[#A5AEB4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={contactConsent}
                  onChange={(e) => setContactConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#E96932] shrink-0"
                />
                <span>{TLC_ENQUIRY_CONTACT_CONSENT_TEXT}</span>
              </label>
              <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#121619] p-3 text-xs text-[#525A5F] dark:text-[#A5AEB4] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#E96932] shrink-0" />
                <span>Routed directly to TLC CRM (/api/enquiries) · Zero brokerage</span>
              </div>
              <div className="flex flex-col gap-2">
                {mayEnquire && (
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`w-full min-h-11 rounded-xl bg-[#E96932] hover:bg-[#D85A24] disabled:opacity-60 text-[#121619] text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${FOCUS_RING}`}
                  >
                    <Calendar className="w-4 h-4" />
                    <span>{submitting ? 'Submitting...' : 'Confirm Request'}</span>
                  </button>
                )}
                <a
                  href={flexWhatsAppUrl}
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

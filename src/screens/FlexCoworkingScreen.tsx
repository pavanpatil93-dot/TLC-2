import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Bookmark,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Layers,
  LogIn,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import {
  TLC_ENQUIRY_CONTACT_CONSENT_TEXT,
  UserRole,
  type PropertyItem,
} from '../types/tlc';
import {
  FLEX_WORKSPACE_OFFERING_TYPES,
  type FlexAvailabilityStatus,
  type FlexOperator,
  type FlexPricingUnit,
  type FlexWorkspace,
  type FlexWorkspaceOfferingType,
} from '../types/dev05';
import { canStartEnquiry, createEnquiryAttempt } from '../utils/enquiryAttempt';
import { isPublicDiscoveryRow } from '../utils/publicPropertySearch';
import {
  buildFlexEnquiryPayload,
  buildFlexWhatsAppUrl,
  normalizeIndianMobileDigits,
} from '../utils/flexServiceEnquiry';
import {
  deriveFlexWorkspaceFromProperty,
  filterFlexWorkspaces,
  formatFlexWorkspacePrice,
  PRICING_UNIT_LABELS,
} from '../utils/flexWorkspaceUtils';
import {
  archiveAdminFlexWorkspace,
  createAdminFlexOperator,
  createAdminFlexWorkspace,
  fetchAdminFlexOperators,
  fetchAdminFlexWorkspaces,
  fetchPublicFlexWorkspaces,
  restoreAdminFlexWorkspace,
  submitFlexWorkspaceEnquiry,
  updateAdminFlexWorkspace,
} from '../lib/dev05Api';
import { accessibleField } from '../utils/formAccessibility';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { Dev05OperationalDeskPanel } from '../components/Dev05OperationalDeskPanel';

const WORKSPACE_TYPES = [
  'All',
  'Dedicated Desk',
  'Hot Desk',
  'Private Cabin',
  'Managed Office',
  'Meeting Room',
  'Enterprise Office',
  'Day Pass',
] as const;

type FlexWorkspaceType = (typeof WORKSPACE_TYPES)[number];

const BUDGET_PRESETS: ReadonlyArray<{ label: string; value: number | null }> = [
  { label: 'Any Budget', value: null },
  { label: 'Up to ₹10,000', value: 10000 },
  { label: 'Up to ₹20,000', value: 20000 },
  { label: 'Up to ₹50,000', value: 50000 },
  { label: 'Up to ₹1.5 Lakh', value: 150000 },
  { label: 'Up to ₹5 Lakh', value: 500000 },
];

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]';

export const FlexCoworkingScreen: React.FC = () => {
  const {
    properties,
    projects,
    enquiries,
    addEnquiry,
    activeAccount,
    isAuthenticated,
    isStaffSession,
    portalView,
    shortlistIds,
    toggleShortlist,
    openAuthModal,
    openPropertyPage,
    openProjectPage,
    setRoute,
  } = useTlcStore();

  const isStaff =
    isStaffSession &&
    portalView === 'admin' &&
    activeAccount.status === 'Active' &&
    [
      UserRole.SUPER_ADMIN,
      UserRole.ADMIN,
      UserRole.COMMERCIAL_MANAGER,
      UserRole.INVENTORY_MANAGER,
      UserRole.SALES_EXECUTIVE,
    ].includes(activeAccount.role);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [opsRefreshToken, setOpsRefreshToken] = useState(0);

  // Filters
  const [typeFilter, setTypeFilter] = useState<FlexWorkspaceType>('All');
  const [locationFilter, setLocationFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [seatsNeeded, setSeatsNeeded] = useState<number>(1);
  const [maxBudget, setMaxBudget] = useState<number | null>(null);
  const [pricingCadence, setPricingCadence] = useState<'all' | 'monthly' | 'short_term' | 'quote'>('all');
  const [shortlistedOnly, setShortlistedOnly] = useState(false);

  // Dedicated backend workspaces & operators
  const [serverWorkspaces, setServerWorkspaces] = useState<FlexWorkspace[]>([]);
  const [adminWorkspaces, setAdminWorkspaces] = useState<FlexWorkspace[]>([]);
  const [operators, setOperators] = useState<FlexOperator[]>([]);

  // Shortlist & Comparison & Detail view
  const [flexShortlist, setFlexShortlist] = useState<string[]>([]);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [detailWorkspace, setDetailWorkspace] = useState<FlexWorkspace | null>(null);

  // Enquiry / Tour Booking Modal
  const [bookingSpace, setBookingSpace] = useState<PropertyItem | null>(null);
  const [bookingWorkspace, setBookingWorkspace] = useState<FlexWorkspace | null>(null);
  const [customRequestOpen, setCustomRequestOpen] = useState(false);
  const [bookingName, setBookingName] = useState('');
  const [bookingPhone, setBookingPhone] = useState('');
  const [bookingSeats, setBookingSeats] = useState('10');
  const [bookingDate, setBookingDate] = useState('');
  const [contactConsent, setContactConsent] = useState(false);

  // Staff Workspace & Operator Management Form
  const [showWorkspaceForm, setShowWorkspaceForm] = useState(false);
  const [editingWorkspaceId, setEditingWorkspaceId] = useState<string | null>(null);
  const [wsName, setWsName] = useState('');
  const [wsOperatorId, setWsOperatorId] = useState('');
  const [wsOperatorName, setWsOperatorName] = useState('');
  const [wsBrandName, setWsBrandName] = useState('');
  const [wsProjectId, setWsProjectId] = useState('');
  const [wsCity, setWsCity] = useState<'Pune' | 'Mumbai'>('Pune');
  const [wsLocality, setWsLocality] = useState('Kharadi');
  const [wsTypes, setWsTypes] = useState<FlexWorkspaceOfferingType[]>(['Dedicated Desk', 'Private Cabin', 'Managed Office']);
  const [wsTotalSeats, setWsTotalSeats] = useState('120');
  const [wsAvailSeats, setWsAvailSeats] = useState('45');
  const [wsCabins, setWsCabins] = useState('6');
  const [wsMeetingRooms, setWsMeetingRooms] = useState('3');
  const [wsAreaSqFt, setWsAreaSqFt] = useState('8500');
  const [wsMinPrice, setWsMinPrice] = useState('9500');
  const [wsMaxPrice, setWsMaxPrice] = useState('16500');
  const [wsPricingUnit, setWsPricingUnit] = useState<FlexPricingUnit>('per_seat_month');
  const [wsAvailability, setWsAvailability] = useState<FlexAvailabilityStatus>('Available');
  const [wsOperatingHours, setWsOperatingHours] = useState('24x7 Biometric Access · Mon–Sat Desk Support');
  const [wsAmenitiesText, setWsAmenitiesText] = useState('High-Speed Dual ISP, Meeting Pods, Ergonomic Seating, Pantry & Cafe, DG Power Backup');
  const [wsImageUrlsText, setWsImageUrlsText] = useState('');
  const [wsFloorPlanUrlsText, setWsFloorPlanUrlsText] = useState('');
  const [wsVerification, setWsVerification] = useState<'Verified' | 'Pending' | 'Needs Review'>('Verified');

  const [showOperatorForm, setShowOperatorForm] = useState(false);
  const [opName, setOpName] = useState('');
  const [opBrand, setOpBrand] = useState('');
  const [opLocalities, setOpLocalities] = useState('Kharadi, Baner, Viman Nagar');

  const attempt = useRef(createEnquiryAttempt());
  const modalScope = useId();
  const nameField = accessibleField(modalScope, 'flex-name', { required: true });
  const phoneField = accessibleField(modalScope, 'flex-phone', { required: true });
  const seatsField = accessibleField(modalScope, 'flex-seats');
  const dateField = accessibleField(modalScope, 'flex-date');

  const mayEnquire = canStartEnquiry(isAuthenticated, activeAccount.status, activeAccount.role);

  const loadWorkspaces = useCallback(async () => {
    try {
      const pubRes = await fetchPublicFlexWorkspaces();
      if (pubRes.ok && Array.isArray(pubRes.data?.items)) {
        setServerWorkspaces(pubRes.data.items.filter((w) => w.sourceKind === 'flex_workspace'));
      }
      if (isStaff) {
        const [admWs, admOps] = await Promise.all([
          fetchAdminFlexWorkspaces(),
          fetchAdminFlexOperators(),
        ]);
        if (admWs.ok && Array.isArray(admWs.data?.items)) setAdminWorkspaces(admWs.data.items);
        if (admOps.ok && Array.isArray(admOps.data?.items)) setOperators(admOps.data.items);
      }
    } catch {
      // Non-blocking fallback to live derived properties
    }
  }, [isStaff]);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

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
            (e.propertyCode === 'TLC-FLEX' ||
              (e.propertyCode || '').startsWith('FLX-') ||
              e.projectName.startsWith('Flex Tour:'))
        )
        .slice(0, 5),
    [enquiries, activeAccount.id]
  );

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
        const matchesHotDesk = typeFilter === 'Hot Desk' && haystack.includes('hot desk');
        const matchesMeetingRoom = typeFilter === 'Meeting Room' && p.conferenceRooms != null && p.conferenceRooms > 0;
        const matchesEnterprise =
          typeFilter === 'Enterprise Office' && ((p.workstations ?? 0) >= 50 || (p.builtUpAreaSqFt ?? 0) >= 5000);
        const matchesManagedOffice =
          typeFilter === 'Managed Office' &&
          (/managed\s*(?:office|workspace)|plug\s*(?:&|and)\s*play|fully\s*furnished/.test(haystack) ||
            (p.furnishing || '').toLowerCase() === 'furnished');
        if (
          !haystack.includes(typeFilter.toLowerCase()) &&
          !matchesCabin &&
          !matchesDesk &&
          !matchesHotDesk &&
          !matchesMeetingRoom &&
          !matchesEnterprise &&
          !matchesManagedOffice
        ) {
          return false;
        }
      }
      if (seatsNeeded > 1 && p.workstations != null && p.workstations > 0 && p.workstations < seatsNeeded) {
        return false;
      }
      if (maxBudget !== null && maxBudget > 0) {
        if (!p.priceOrRent || p.priceMode === 'on-request' || p.priceOrRent > maxBudget) return false;
      }
      if (!q) return true;
      return haystack.includes(q) || (p.location || '').toLowerCase().includes(q);
    });
  }, [allLiveFlexSpaces, typeFilter, locationFilter, searchQuery, seatsNeeded, maxBudget]);

  // Unified workspace list combining managed FlexWorkspace records + derived PropertyItem spaces
  const combinedDirectoryWorkspaces = useMemo(() => {
    const derivedFromLive = liveFlexSpaces
      .map((p) => deriveFlexWorkspaceFromProperty(p, isStaff))
      .filter((w): w is FlexWorkspace => Boolean(w));
    const filteredDedicated = filterFlexWorkspaces(serverWorkspaces, {
      typeFilter,
      locationFilter,
      searchQuery,
      seatsNeeded,
      maxBudget,
    });
    const map = new Map<string, FlexWorkspace>();
    for (const w of filteredDedicated) map.set(w.id, w);
    for (const d of derivedFromLive) {
      if (!filteredDedicated.some((w) => w.linkedPropertyId && w.linkedPropertyId === d.linkedPropertyId)) {
        map.set(d.id, d);
      }
    }
    const list = Array.from(map.values()).filter((w) => {
      if (pricingCadence === 'monthly') {
        return ['per_seat_month', 'per_cabin_month', 'per_workspace_month'].includes(w.pricingUnit);
      }
      if (pricingCadence === 'short_term') {
        return w.pricingUnit === 'per_day' || w.pricingUnit === 'per_hour';
      }
      if (pricingCadence === 'quote') {
        return w.pricingUnit === 'on_request' || (w.minPrice == null && w.maxPrice == null);
      }
      return true;
    });
    if (!shortlistedOnly) return list;
    return list.filter(
      (w) =>
        flexShortlist.includes(w.id) ||
        (w.linkedPropertyId ? shortlistIds.includes(w.linkedPropertyId) : false)
    );
  }, [
    liveFlexSpaces,
    serverWorkspaces,
    isStaff,
    typeFilter,
    locationFilter,
    searchQuery,
    seatsNeeded,
    maxBudget,
    pricingCadence,
    shortlistedOnly,
    flexShortlist,
    shortlistIds,
  ]);

  const flexLocationOptions = useMemo(() => {
    const locs = new Set<string>();
    for (const space of allLiveFlexSpaces) {
      const loc = space.location?.trim();
      if (loc) locs.add(loc);
    }
    for (const ws of serverWorkspaces) {
      const loc = ws.locality?.trim();
      if (loc) locs.add(loc);
    }
    return Array.from(locs).sort((a, b) => a.localeCompare(b));
  }, [allLiveFlexSpaces, serverWorkspaces]);

  const isShortlisted = (ws: FlexWorkspace) =>
    flexShortlist.includes(ws.id) ||
    (ws.linkedPropertyId ? shortlistIds.includes(ws.linkedPropertyId) : false);

  const shortlistedWorkspaceCount = useMemo(() => {
    const derivedAll = allLiveFlexSpaces
      .map((p) => deriveFlexWorkspaceFromProperty(p, isStaff))
      .filter((w): w is FlexWorkspace => Boolean(w));
    const map = new Map<string, FlexWorkspace>();
    for (const w of serverWorkspaces) map.set(w.id, w);
    for (const d of derivedAll) {
      if (!serverWorkspaces.some((w) => w.linkedPropertyId && w.linkedPropertyId === d.linkedPropertyId)) {
        map.set(d.id, d);
      }
    }
    return Array.from(map.values()).filter(
      (w) =>
        flexShortlist.includes(w.id) ||
        (w.linkedPropertyId ? shortlistIds.includes(w.linkedPropertyId) : false)
    ).length;
  }, [allLiveFlexSpaces, serverWorkspaces, isStaff, flexShortlist, shortlistIds]);

  const handleToggleShortlist = (ws: FlexWorkspace) => {
    if (ws.linkedPropertyId) {
      toggleShortlist(ws.linkedPropertyId);
    }
    setFlexShortlist((prev) =>
      prev.includes(ws.id) ? prev.filter((x) => x !== ws.id) : [...prev, ws.id]
    );
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  };

  const findLinkedProperty = (ws: FlexWorkspace): PropertyItem | null => {
    if (!ws.linkedPropertyId) return null;
    return properties.find((p) => p.id === ws.linkedPropertyId) ?? null;
  };

  const openBookingForWorkspace = (ws: FlexWorkspace | null) => {
    setModalError(null);
    setContactConsent(false);
    setBookingSeats(String(seatsNeeded));
    if (!ws) {
      setBookingSpace(null);
      setBookingWorkspace(null);
      setCustomRequestOpen(true);
      return;
    }
    const linked = findLinkedProperty(ws);
    if (linked && ws.sourceKind === 'derived_property') {
      setBookingSpace(linked);
      setBookingWorkspace(ws);
      setCustomRequestOpen(false);
    } else {
      setBookingSpace(null);
      setBookingWorkspace(ws);
      setCustomRequestOpen(false);
    }
  };

  const closeModal = () => {
    setBookingSpace(null);
    setBookingWorkspace(null);
    setCustomRequestOpen(false);
    setModalError(null);
    setContactConsent(false);
  };

  useEffect(() => {
    if (!bookingSpace && !bookingWorkspace && !customRequestOpen && !detailWorkspace) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (bookingSpace || bookingWorkspace || customRequestOpen) closeModal();
        else if (detailWorkspace) setDetailWorkspace(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bookingSpace, bookingWorkspace, customRequestOpen, detailWorkspace]);

  const flexWhatsAppUrl = buildFlexWhatsAppUrl({
    space:
      bookingSpace ||
      (bookingWorkspace
        ? ({
            projectName: `${bookingWorkspace.name}${bookingWorkspace.brandName ? ` (${bookingWorkspace.brandName})` : ''}`,
            propertyCode: bookingWorkspace.workspaceCode,
            location: bookingWorkspace.locality,
          } as PropertyItem)
        : null),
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
      if (bookingWorkspace && bookingWorkspace.sourceKind === 'flex_workspace') {
        const res = await submitFlexWorkspaceEnquiry(bookingWorkspace.id, {
          requesterName: bookingName.trim(),
          requesterPhone: phoneDigits,
          seatsNeeded: Number(bookingSeats) || 10,
          workspaceType: typeFilter === 'All' ? bookingWorkspace.workspaceTypes[0] || 'Managed Office' : typeFilter,
          preferredDate: bookingDate || undefined,
          kind: bookingDate ? 'Site Visit' : 'Property Enquiry',
          contactConsent: true,
        });
        if (res.ok) {
          setStatusMessage(
            `Tour & quote request logged in TLC CRM${res.data?.item?.id ? ` (#${res.data.item.id.slice(0, 10)})` : ''}.`
          );
          setOpsRefreshToken((t) => t + 1);
          closeModal();
          return;
        }
      }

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

  const resetAdminForm = () => {
    setEditingWorkspaceId(null);
    setWsName('');
    setWsOperatorId('');
    setWsOperatorName('');
    setWsBrandName('');
    setWsProjectId('');
    setWsCity('Pune');
    setWsLocality('Kharadi');
    setWsTypes(['Dedicated Desk', 'Private Cabin', 'Managed Office']);
    setWsTotalSeats('120');
    setWsAvailSeats('45');
    setWsCabins('6');
    setWsMeetingRooms('3');
    setWsAreaSqFt('8500');
    setWsMinPrice('9500');
    setWsMaxPrice('16500');
    setWsPricingUnit('per_seat_month');
    setWsAvailability('Available');
    setWsOperatingHours('24x7 Biometric Access · Mon–Sat Desk Support');
    setWsAmenitiesText('High-Speed Dual ISP, Meeting Pods, Ergonomic Seating, Pantry & Cafe, DG Power Backup');
    setWsImageUrlsText('');
    setWsFloorPlanUrlsText('');
    setWsVerification('Verified');
  };

  const startEditWorkspace = (ws: FlexWorkspace) => {
    setEditingWorkspaceId(ws.id);
    setWsName(ws.name);
    setWsOperatorId(ws.operatorId || '');
    setWsOperatorName(ws.operatorName || '');
    setWsBrandName(ws.brandName || '');
    setWsProjectId(ws.projectId || '');
    setWsCity(ws.city);
    setWsLocality(ws.locality);
    setWsTypes(ws.workspaceTypes);
    setWsTotalSeats(String(ws.totalSeatCapacity));
    setWsAvailSeats(String(ws.availableSeats));
    setWsCabins(ws.cabinsCount != null ? String(ws.cabinsCount) : '');
    setWsMeetingRooms(ws.meetingRoomsCount != null ? String(ws.meetingRoomsCount) : '');
    setWsAreaSqFt(ws.areaSqFt != null ? String(ws.areaSqFt) : '');
    setWsMinPrice(ws.minPrice != null ? String(ws.minPrice) : '');
    setWsMaxPrice(ws.maxPrice != null ? String(ws.maxPrice) : '');
    setWsPricingUnit(ws.pricingUnit);
    setWsAvailability(ws.availabilityStatus);
    setWsOperatingHours(ws.operatingHours);
    setWsAmenitiesText(ws.amenities.join(', '));
    setWsImageUrlsText(ws.images.map((m) => m.url).join('\n'));
    setWsFloorPlanUrlsText(ws.floorPlans.map((m) => m.url).join('\n'));
    setWsVerification(ws.verificationStatus);
    setShowWorkspaceForm(true);
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaff || !wsName.trim() || !wsLocality.trim()) return;
    const selectedOp = operators.find((o) => o.id === wsOperatorId);
    const selectedProj = projects.find((p) => p.id === wsProjectId);
    const payload = {
      name: wsName.trim(),
      operatorId: wsOperatorId || null,
      operatorName: selectedOp?.name || wsOperatorName.trim(),
      brandName: selectedOp?.brandName || wsBrandName.trim() || wsOperatorName.trim(),
      projectId: wsProjectId || null,
      projectName: selectedProj?.officialName || wsName.trim(),
      city: wsCity,
      locality: selectedProj?.locality || wsLocality.trim(),
      workspaceTypes: wsTypes,
      totalSeatCapacity: Number(wsTotalSeats) || 0,
      availableSeats: Number(wsAvailSeats) || 0,
      cabinsCount: wsCabins ? Number(wsCabins) : null,
      meetingRoomsCount: wsMeetingRooms ? Number(wsMeetingRooms) : null,
      areaSqFt: wsAreaSqFt ? Number(wsAreaSqFt) : null,
      minPrice: wsMinPrice ? Number(wsMinPrice) : null,
      maxPrice: wsMaxPrice ? Number(wsMaxPrice) : null,
      pricingUnit: wsPricingUnit,
      availabilityStatus: wsAvailability,
      verificationStatus: wsVerification,
      operatingHours: wsOperatingHours.trim(),
      amenities: wsAmenitiesText
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      images: wsImageUrlsText
        .split('\n')
        .map((u) => u.trim())
        .filter(Boolean),
      floorPlans: wsFloorPlanUrlsText
        .split('\n')
        .map((u) => u.trim())
        .filter(Boolean),
    };
    const res = editingWorkspaceId
      ? await updateAdminFlexWorkspace(editingWorkspaceId, payload)
      : await createAdminFlexWorkspace(payload);
    if (res.ok) {
      setStatusMessage(
        editingWorkspaceId
          ? `Updated workspace "${res.data?.item?.name}" (${res.data?.item?.workspaceCode}).`
          : `Added workspace "${res.data?.item?.name}" (${res.data?.item?.workspaceCode}).`
      );
      resetAdminForm();
      setShowWorkspaceForm(false);
      setOpsRefreshToken((t) => t + 1);
      await loadWorkspaces();
    } else {
      setStatusMessage(res.message || 'Unable to save workspace.');
    }
  };

  const handleSaveOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaff || !opName.trim()) return;
    const res = await createAdminFlexOperator({
      name: opName.trim(),
      brandName: opBrand.trim() || opName.trim(),
      hqCity: 'Pune',
      operatingLocalities: opLocalities
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      verificationStatus: 'Verified',
    });
    if (res.ok) {
      setStatusMessage(`Operator "${res.data?.item?.brandName}" registered.`);
      setOpName('');
      setOpBrand('');
      setShowOperatorForm(false);
      setOpsRefreshToken((t) => t + 1);
      await loadWorkspaces();
    }
  };

  const handleQuickAvailabilityChange = async (
    ws: FlexWorkspace,
    nextStatus: FlexAvailabilityStatus
  ) => {
    const res = await updateAdminFlexWorkspace(ws.id, { availabilityStatus: nextStatus });
    if (res.ok) {
      setStatusMessage(`Updated ${ws.name} availability to ${nextStatus}.`);
      setOpsRefreshToken((t) => t + 1);
      await loadWorkspaces();
    }
  };

  const handleArchiveToggle = async (ws: FlexWorkspace) => {
    const res =
      ws.archiveStatus === 'Archived'
        ? await restoreAdminFlexWorkspace(ws.id)
        : await archiveAdminFlexWorkspace(ws.id, 'Archived from Flex Operational Desk');
    if (res.ok) {
      setStatusMessage(
        ws.archiveStatus === 'Archived'
          ? `Restored workspace ${ws.name}.`
          : `Archived workspace ${ws.name}.`
      );
      setOpsRefreshToken((t) => t + 1);
      await loadWorkspaces();
    }
  };

  const hasActiveFilters =
    typeFilter !== 'All' ||
    locationFilter !== 'All' ||
    searchQuery.trim() !== '' ||
    seatsNeeded > 1 ||
    maxBudget !== null ||
    pricingCadence !== 'all' ||
    shortlistedOnly;

  const comparedWorkspaces = useMemo(
    () =>
      compareIds
        .map((id) => combinedDirectoryWorkspaces.find((w) => w.id === id))
        .filter((w): w is FlexWorkspace => Boolean(w)),
    [compareIds, combinedDirectoryWorkspaces]
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      <Dev05OperationalDeskPanel moduleScope="flex" refreshToken={opsRefreshToken} />

      {isStaff && (
        <section
          aria-label="Coworking & Managed Office Staff Inventory Controls"
          className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                Coworking Operators &amp; Managed Office Inventory Management
              </h2>
              <p className="text-[#525A5F] dark:text-[#A5AEB4]">
                Add, edit, update seat availability, link canonical commercial projects, and archive or restore workspaces.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowOperatorForm((v) => !v)}
                className={`min-h-10 inline-flex items-center gap-1.5 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] font-semibold ${FOCUS_RING}`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Operator</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  resetAdminForm();
                  setShowWorkspaceForm((v) => !v);
                }}
                className={`min-h-10 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#E96932] text-[#121619] font-semibold ${FOCUS_RING}`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Workspace</span>
              </button>
            </div>
          </div>

          {showOperatorForm && (
            <form
              onSubmit={handleSaveOperator}
              className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
            >
              <label className="block font-medium">
                Operator Legal Name
                <input
                  required
                  type="text"
                  value={opName}
                  onChange={(e) => setOpName(e.target.value)}
                  placeholder="e.g. Smartworks Coworking Spaces"
                  className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                />
              </label>
              <label className="block font-medium">
                Brand Name
                <input
                  type="text"
                  value={opBrand}
                  onChange={(e) => setOpBrand(e.target.value)}
                  placeholder="e.g. Smartworks"
                  className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                />
              </label>
              <label className="block font-medium">
                Operating Localities
                <input
                  type="text"
                  value={opLocalities}
                  onChange={(e) => setOpLocalities(e.target.value)}
                  className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                />
              </label>
              <button
                type="submit"
                className={`min-h-10 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold px-4 ${FOCUS_RING}`}
              >
                Save Operator
              </button>
            </form>
          )}

          {showWorkspaceForm && (
            <form
              onSubmit={handleSaveWorkspace}
              className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-4 space-y-3"
            >
              <div className="font-bold text-sm">
                {editingWorkspaceId ? 'Edit Flex Workspace' : 'Add Flex / Coworking / Managed Workspace'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block font-medium">
                  Workspace Title *
                  <input
                    required
                    type="text"
                    value={wsName}
                    onChange={(e) => setWsName(e.target.value)}
                    placeholder="e.g. Kharadi Enterprise Flex Centre"
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Operator / Brand
                  <select
                    value={wsOperatorId}
                    onChange={(e) => setWsOperatorId(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  >
                    <option value="">Custom Operator Name below</option>
                    {operators.map((op) => (
                      <option key={op.id} value={op.id}>
                        {op.brandName} ({op.verificationStatus})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block font-medium">
                  Brand Display Name
                  <input
                    type="text"
                    value={wsBrandName}
                    onChange={(e) => {
                      setWsBrandName(e.target.value);
                      setWsOperatorName(e.target.value);
                    }}
                    placeholder="Operator or Brand Name"
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Associated Commercial Project
                  <select
                    value={wsProjectId}
                    onChange={(e) => setWsProjectId(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  >
                    <option value="">Standalone / Unlinked Building</option>
                    {projects
                      .filter((p) => p.division === 'Commercial')
                      .slice(0, 150)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.officialName} ({p.locality})
                        </option>
                      ))}
                  </select>
                </label>
                <label className="block font-medium">
                  City
                  <select
                    value={wsCity}
                    onChange={(e) => setWsCity(e.target.value as 'Pune' | 'Mumbai')}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  >
                    <option value="Pune">Pune</option>
                    <option value="Mumbai">Mumbai</option>
                  </select>
                </label>
                <label className="block font-medium">
                  Micro-Market / Locality *
                  <input
                    required
                    type="text"
                    value={wsLocality}
                    onChange={(e) => setWsLocality(e.target.value)}
                    placeholder="Kharadi"
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
              </div>

              <div>
                <span className="block font-medium mb-1.5">Supported Workspace Formats</span>
                <div className="flex flex-wrap gap-2">
                  {FLEX_WORKSPACE_OFFERING_TYPES.map((t) => {
                    const checked = wsTypes.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={checked}
                        onClick={() =>
                          setWsTypes((prev) =>
                            prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
                          )
                        }
                        className={`min-h-9 px-3 rounded-full border font-semibold ${
                          checked
                            ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                            : 'bg-white dark:bg-[#171C20] border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <label className="block font-medium">
                  Total Seat Capacity
                  <input
                    type="number"
                    min={0}
                    value={wsTotalSeats}
                    onChange={(e) => setWsTotalSeats(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Available Seats
                  <input
                    type="number"
                    min={0}
                    value={wsAvailSeats}
                    onChange={(e) => setWsAvailSeats(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Private Cabins
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={wsCabins}
                    onChange={(e) => setWsCabins(e.target.value)}
                    className={`mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Meeting Rooms
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={wsMeetingRooms}
                    onChange={(e) => setWsMeetingRooms(e.target.value)}
                    className={`mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Total Area (sq.ft.)
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={wsAreaSqFt}
                    onChange={(e) => setWsAreaSqFt(e.target.value)}
                    className={`mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <label className="block font-medium">
                  Min Price (₹)
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={wsMinPrice}
                    onChange={(e) => setWsMinPrice(e.target.value)}
                    className={`mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Max Price (₹)
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={wsMaxPrice}
                    onChange={(e) => setWsMaxPrice(e.target.value)}
                    className={`mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Pricing Unit
                  <select
                    value={wsPricingUnit}
                    onChange={(e) => setWsPricingUnit(e.target.value as FlexPricingUnit)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  >
                    {(Object.keys(PRICING_UNIT_LABELS) as FlexPricingUnit[]).map((u) => (
                      <option key={u} value={u}>
                        {PRICING_UNIT_LABELS[u]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block font-medium">
                  Availability
                  <select
                    value={wsAvailability}
                    onChange={(e) => setWsAvailability(e.target.value as FlexAvailabilityStatus)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  >
                    <option value="Available">Available</option>
                    <option value="Limited Seats">Limited Seats</option>
                    <option value="Waitlist">Waitlist</option>
                    <option value="Full / Leased">Full / Leased</option>
                  </select>
                </label>
                <label className="block font-medium">
                  Verification Status
                  <select
                    value={wsVerification}
                    onChange={(e) =>
                      setWsVerification(e.target.value as 'Verified' | 'Pending' | 'Needs Review')
                    }
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  >
                    <option value="Verified">Verified</option>
                    <option value="Pending">Pending</option>
                    <option value="Needs Review">Needs Review</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block font-medium">
                  Operating Hours
                  <input
                    type="text"
                    value={wsOperatingHours}
                    onChange={(e) => setWsOperatingHours(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Amenities (comma-separated)
                  <input
                    type="text"
                    value={wsAmenitiesText}
                    onChange={(e) => setWsAmenitiesText(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Approved Workspace Image URLs (one per line)
                  <textarea
                    rows={2}
                    value={wsImageUrlsText}
                    onChange={(e) => setWsImageUrlsText(e.target.value)}
                    placeholder="/project-media/tlc-0071.webp"
                    className={`mt-1 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] p-2 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Floor Plan URLs (one per line)
                  <textarea
                    rows={2}
                    value={wsFloorPlanUrlsText}
                    onChange={(e) => setWsFloorPlanUrlsText(e.target.value)}
                    placeholder="/project-media/tlc-0237.webp"
                    className={`mt-1 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] p-2 ${FOCUS_RING}`}
                  />
                </label>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetAdminForm();
                    setShowWorkspaceForm(false);
                  }}
                  className={`min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium ${FOCUS_RING}`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold ${FOCUS_RING}`}
                >
                  {editingWorkspaceId ? 'Update Workspace' : 'Create Workspace'}
                </button>
              </div>
            </form>
          )}

          {adminWorkspaces.length > 0 && (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {adminWorkspaces.map((ws) => (
                <div
                  key={ws.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] flex flex-wrap items-center gap-1.5">
                      <span>{ws.name}</span>
                      <span className="font-mono-num text-[11px] text-[#646D72]">
                        ({ws.workspaceCode})
                      </span>
                      <span className="rounded bg-[#FFF1EB] dark:bg-[#2B201B] px-2 py-0.5 text-[10px] text-[#B84514] dark:text-[#F48A5D]">
                        {ws.archiveStatus} · {ws.verificationStatus}
                      </span>
                    </div>
                    <div className="text-[#525A5F] dark:text-[#A5AEB4]">
                      {ws.brandName || 'Independent'} · {ws.locality}, {ws.city} ·{' '}
                      {ws.availableSeats}/{ws.totalSeatCapacity} seats available ·{' '}
                      {formatFlexWorkspacePrice(ws.minPrice, ws.maxPrice, ws.pricingUnit)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label={`Availability for ${ws.name}`}
                      value={ws.availabilityStatus}
                      onChange={(e) =>
                        void handleQuickAvailabilityChange(
                          ws,
                          e.target.value as FlexAvailabilityStatus
                        )
                      }
                      className={`min-h-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2 font-medium ${FOCUS_RING}`}
                    >
                      <option value="Available">Available</option>
                      <option value="Limited Seats">Limited Seats</option>
                      <option value="Waitlist">Waitlist</option>
                      <option value="Full / Leased">Full / Leased</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => startEditWorkspace(ws)}
                      className={`min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium ${FOCUS_RING}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleArchiveToggle(ws)}
                      className={`min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium ${FOCUS_RING}`}
                    >
                      {ws.archiveStatus === 'Archived' ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </>
                      ) : (
                        <>
                          <Archive className="w-3.5 h-3.5" />
                          <span>Archive</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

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
              Verified dedicated desks, hot desks, private cabins, meeting rooms, and enterprise
              managed suites sourced from live TLC inventory. Zero brokerage · Direct CRM desk.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              aria-pressed={shortlistedOnly}
              onClick={() => setShortlistedOnly((v) => !v)}
              className={`min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${FOCUS_RING} ${
                shortlistedOnly
                  ? 'bg-[#202629] dark:bg-[#F5F5F2] border-[#202629] dark:border-[#F5F5F2] text-white dark:text-[#121619]'
                  : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Shortlist ({shortlistedWorkspaceCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setRoute('explore')}
              className={`min-h-11 px-4 py-2 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] hover:bg-[#F8F7F4] dark:hover:bg-[#20272C] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] transition-colors ${FOCUS_RING}`}
            >
              Browse Traditional Leases
            </button>
            <button
              type="button"
              onClick={() => openBookingForWorkspace(null)}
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
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-[#646D72] dark:text-[#9AA3A8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search operator, building, or locality..."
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
          <div className="md:col-span-2">
            <select
              aria-label="Filter coworking by budget"
              value={maxBudget === null ? '' : String(maxBudget)}
              onChange={(e) => setMaxBudget(e.target.value ? Number(e.target.value) : null)}
              className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
            >
              {BUDGET_PRESETS.map((b) => (
                <option key={b.label} value={b.value === null ? '' : String(b.value)}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3 flex items-center gap-3 px-3.5 py-2 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]">
            <Users className="w-4 h-4 text-[#E96932] shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between text-xs font-medium text-[#202629] dark:text-[#F5F5F2]">
                <span>Team Size</span>
                <span className="font-bold">{seatsNeeded}+ seats</span>
              </div>
              <input
                type="range"
                min={1}
                max={200}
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
        <div role="group" aria-label="Filter coworking by pricing cadence" className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold text-[#646D72] dark:text-[#9AA3A8] mr-1">Pricing:</span>
          {(
            [
              { id: 'all', label: 'All Pricing' },
              { id: 'monthly', label: 'Monthly Plans' },
              { id: 'short_term', label: 'Hourly / Day Pass' },
              { id: 'quote', label: 'Enterprise Quote' },
            ] as const
          ).map((cadence) => (
            <button
              key={cadence.id}
              type="button"
              aria-pressed={pricingCadence === cadence.id}
              onClick={() => setPricingCadence(cadence.id)}
              className={`min-h-11 px-3 py-1 rounded-lg border text-xs font-semibold transition-colors ${FOCUS_RING} ${
                pricingCadence === cadence.id
                  ? 'bg-[#202629] dark:bg-[#F5F5F2] border-[#202629] dark:border-[#F5F5F2] text-white dark:text-[#121619]'
                  : 'bg-[#F8F7F4] dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4]'
              }`}
            >
              {cadence.label}
            </button>
          ))}
        </div>
        <div className="mt-3 pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span role="status" aria-live="polite" className="text-[#525A5F] dark:text-[#A5AEB4]">
            Showing <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">{combinedDirectoryWorkspaces.length}</strong> verified flex workspace{combinedDirectoryWorkspaces.length === 1 ? '' : 's'}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter('All');
                setLocationFilter('All');
                setSearchQuery('');
                setSeatsNeeded(1);
                setPricingCadence('all');
                setMaxBudget(null);
                setShortlistedOnly(false);
              }}
              className={`min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[#B84514] dark:text-[#F48A5D] hover:border-[#E96932] ${FOCUS_RING}`}
            >
              Reset Flex Filters
            </button>
          )}
        </div>
      </section>

      {combinedDirectoryWorkspaces.length === 0 ? (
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
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('All');
                  setLocationFilter('All');
                  setSearchQuery('');
                  setSeatsNeeded(1);
                  setPricingCadence('all');
                  setMaxBudget(null);
                  setShortlistedOnly(false);
                }}
                className={`min-h-11 px-4 py-2.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={() => openBookingForWorkspace(null)}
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
          {combinedDirectoryWorkspaces.map((ws) => {
            const space = findLinkedProperty(ws);
            const saved = isShortlisted(ws);
            const coverImg = ws.images[0]?.url;
            return (
              <article
                key={ws.id}
                className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow min-w-0"
              >
                {coverImg && (
                  <div className="aspect-[16/9] w-full bg-[#F4F2EE] dark:bg-[#121619] overflow-hidden">
                    <img
                      src={coverImg}
                      alt={`${ws.name} workspace preview`}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      <span className="font-semibold text-[#B84514] dark:text-[#F48A5D] truncate">
                        {ws.brandName ? `${ws.brandName} · ` : ''}
                        {ws.workspaceTypes.slice(0, 2).join(' · ') || 'Flex Workspace'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#202629] dark:text-[#F5F5F2] shrink-0">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#E96932]" />
                        {ws.availabilityStatus}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2] break-words">
                      {ws.name}
                    </h2>
                    <p className="flex items-center gap-1 text-xs text-[#525A5F] dark:text-[#A5AEB4]">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-[#E96932]" />
                      <span className="truncate">
                        {ws.locality}, {ws.city}
                        {ws.projectName && ws.projectName !== ws.name ? ` · ${ws.projectName}` : ''}
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-[#525A5F] dark:text-[#A5AEB4]">
                      {(ws.totalSeatCapacity > 0 || (space && space.workstations != null && space.workstations > 0)) && (
                        <span className="rounded-md bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-2 py-0.5 font-medium">
                          {ws.availableSeats > 0 && ws.availableSeats !== ws.totalSeatCapacity
                            ? `${ws.availableSeats}/${ws.totalSeatCapacity} seats open`
                            : `${ws.totalSeatCapacity || space?.workstations} seats`}
                        </span>
                      )}
                      {((ws.cabinsCount != null && ws.cabinsCount > 0) || (space && space.cabins != null && space.cabins > 0)) && (
                        <span className="rounded-md bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-2 py-0.5 font-medium">
                          {ws.cabinsCount || space?.cabins} {(ws.cabinsCount || space?.cabins) === 1 ? 'cabin' : 'cabins'}
                        </span>
                      )}
                      {((ws.meetingRoomsCount != null && ws.meetingRoomsCount > 0) || (space && space.conferenceRooms != null && space.conferenceRooms > 0)) && (
                        <span className="rounded-md bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-2 py-0.5 font-medium">
                          {ws.meetingRoomsCount || space?.conferenceRooms} meeting {(ws.meetingRoomsCount || space?.conferenceRooms) === 1 ? 'room' : 'rooms'}
                        </span>
                      )}
                      {ws.areaSqFt && ws.areaSqFt > 0 && (
                        <span className="rounded-md bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-2 py-0.5 font-medium">
                          {ws.areaSqFt.toLocaleString('en-IN')} sq.ft.
                        </span>
                      )}
                    </div>
                    {ws.amenities.length > 0 && (
                      <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                        {ws.amenities.slice(0, 4).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#E6E3DD] dark:border-[#272E34] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                        {formatFlexWorkspacePrice(ws.minPrice, ws.maxPrice, ws.pricingUnit)}
                      </div>
                      <button
                        type="button"
                        aria-label={saved ? 'Remove from shortlist' : 'Save workspace to shortlist'}
                        aria-pressed={saved}
                        onClick={() => handleToggleShortlist(ws)}
                        className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border ${FOCUS_RING} ${
                          saved
                            ? 'bg-[#FFF1EB] dark:bg-[#2B201B] border-[#E96932] text-[#B84514] dark:text-[#F48A5D]'
                            : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#646D72]'
                        }`}
                      >
                        <Bookmark className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (space && ws.sourceKind === 'derived_property') {
                            openPropertyPage(space);
                          } else {
                            setDetailWorkspace(ws);
                          }
                        }}
                        className={`min-h-11 px-3 py-2 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932] ${FOCUS_RING}`}
                      >
                        View Details
                      </button>
                      <button
                        type="button"
                        aria-pressed={compareIds.includes(ws.id)}
                        disabled={compareIds.length >= 3 && !compareIds.includes(ws.id)}
                        onClick={() => toggleCompare(ws.id)}
                        className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-50 ${FOCUS_RING} ${
                          compareIds.includes(ws.id)
                            ? 'bg-[#202629] dark:bg-[#F5F5F2] border-[#202629] dark:border-[#F5F5F2] text-white dark:text-[#121619]'
                            : 'bg-white dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#202629] dark:text-[#F5F5F2] hover:border-[#202629]'
                        }`}
                      >
                        {compareIds.includes(ws.id) ? 'Selected' : 'Compare'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openBookingForWorkspace(ws)}
                        className={`min-h-11 flex-1 px-3.5 py-2 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold ${FOCUS_RING}`}
                      >
                        Book Tour
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {comparedWorkspaces.length >= 2 && (
        <section
          aria-label="Workspace comparison"
          className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                Side-by-Side Workspace Comparison ({comparedWorkspaces.length}/3)
              </h2>
              <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4]">
                Compare operator, pricing unit, capacity, amenities, and request a tour directly.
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
                  {comparedWorkspaces.map((s) => (
                    <th key={s.id} className="py-2 px-3 font-bold text-[#202629] dark:text-[#F5F5F2] min-w-[160px]">
                      {s.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E3DD] dark:divide-[#272E34]">
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Operator &amp; Location</td>
                  {comparedWorkspaces.map((s) => (
                    <td key={s.id} className="py-2.5 px-3 text-[#202629] dark:text-[#F5F5F2]">
                      {s.brandName ? `${s.brandName} · ` : ''}
                      {s.locality}, {s.city}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Pricing &amp; Unit</td>
                  {comparedWorkspaces.map((s) => (
                    <td key={s.id} className="py-2.5 px-3 font-bold text-[#202629] dark:text-[#F5F5F2]">
                      {formatFlexWorkspacePrice(s.minPrice, s.maxPrice, s.pricingUnit)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Seating &amp; Rooms</td>
                  {comparedWorkspaces.map((s) => (
                    <td key={s.id} className="py-2.5 px-3 text-[#202629] dark:text-[#F5F5F2]">
                      {[
                        s.totalSeatCapacity ? `${s.availableSeats}/${s.totalSeatCapacity} seats` : null,
                        s.cabinsCount ? `${s.cabinsCount} cabins` : null,
                        s.meetingRoomsCount ? `${s.meetingRoomsCount} meeting` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Flexible'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Formats &amp; Hours</td>
                  {comparedWorkspaces.map((s) => (
                    <td key={s.id} className="py-2.5 px-3 text-[#202629] dark:text-[#F5F5F2]">
                      {s.workspaceTypes.join(', ')} · {s.operatingHours}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Availability</td>
                  {comparedWorkspaces.map((s) => (
                    <td key={s.id} className="py-2.5 px-3 text-[#202629] dark:text-[#F5F5F2]">
                      {s.availabilityStatus} · {s.verificationStatus}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Action</td>
                  {comparedWorkspaces.map((s) => (
                    <td key={s.id} className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => openBookingForWorkspace(s)}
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

      {/* Workspace Detail Page / Modal */}
      {detailWorkspace && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="flex-detail-title"
        >
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] p-4 sm:p-6 shadow-xl space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#FFF1EB] dark:bg-[#2B201B] px-2.5 py-0.5 font-semibold text-[#B84514] dark:text-[#F48A5D]">
                    {detailWorkspace.brandName || 'TLC Verified Flex'}
                  </span>
                  <span className="font-mono-num text-[#646D72]">{detailWorkspace.workspaceCode}</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {detailWorkspace.verificationStatus} · {detailWorkspace.availabilityStatus}
                  </span>
                </div>
                <h3 id="flex-detail-title" className="text-lg sm:text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">
                  {detailWorkspace.name}
                </h3>
                <p className="flex items-center gap-1 text-[#525A5F] dark:text-[#A5AEB4]">
                  <MapPin className="w-3.5 h-3.5 text-[#E96932]" />
                  <span>
                    {detailWorkspace.locality}, {detailWorkspace.city}
                    {detailWorkspace.projectName ? ` · ${detailWorkspace.projectName}` : ''}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailWorkspace(null)}
                aria-label="Close workspace details"
                className={`min-h-11 min-w-11 shrink-0 flex items-center justify-center rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] ${FOCUS_RING}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailWorkspace.images.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {detailWorkspace.images.slice(0, 4).map((img) => (
                  <img
                    key={img.id}
                    src={img.url}
                    alt={img.caption || detailWorkspace.name}
                    loading="lazy"
                    className="aspect-[16/10] w-full rounded-xl object-cover border border-[#E6E3DD] dark:border-[#272E34]"
                  />
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#121619] p-3">
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Pricing</div>
                <div className="font-bold text-sm text-[#202629] dark:text-[#F5F5F2] mt-0.5">
                  {formatFlexWorkspacePrice(
                    detailWorkspace.minPrice,
                    detailWorkspace.maxPrice,
                    detailWorkspace.pricingUnit
                  )}
                </div>
              </div>
              <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#121619] p-3">
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Seat Availability</div>
                <div className="font-bold text-sm text-[#202629] dark:text-[#F5F5F2] mt-0.5">
                  {detailWorkspace.totalSeatCapacity > 0
                    ? `${detailWorkspace.availableSeats} / ${detailWorkspace.totalSeatCapacity} seats`
                    : 'On request'}
                </div>
              </div>
              <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#121619] p-3">
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Cabins &amp; Rooms</div>
                <div className="font-bold text-sm text-[#202629] dark:text-[#F5F5F2] mt-0.5">
                  {detailWorkspace.cabinsCount ?? 0} cabins · {detailWorkspace.meetingRoomsCount ?? 0} meeting
                </div>
              </div>
              <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#121619] p-3">
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Workspace Area</div>
                <div className="font-bold text-sm text-[#202629] dark:text-[#F5F5F2] mt-0.5">
                  {detailWorkspace.areaSqFt
                    ? `${detailWorkspace.areaSqFt.toLocaleString('en-IN')} sq.ft.`
                    : 'Flexible'}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-bold text-[#202629] dark:text-[#F5F5F2] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#E96932]" />
                <span>Workspace Formats Available</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {detailWorkspace.workspaceTypes.map((wt) => (
                  <span
                    key={wt}
                    className="rounded-full bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 font-semibold text-[#B84514] dark:text-[#F48A5D]"
                  >
                    {wt}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 text-[#525A5F] dark:text-[#A5AEB4]">
              <Clock className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
              <span>
                <strong>Operating Hours:</strong> {detailWorkspace.operatingHours}
              </span>
            </div>

            {detailWorkspace.amenities.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">Amenities &amp; Infrastructure</div>
                <div className="flex flex-wrap gap-1.5">
                  {detailWorkspace.amenities.map((am) => (
                    <span
                      key={am}
                      className="rounded-md border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1 font-medium"
                    >
                      {am}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {detailWorkspace.floorPlans.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">Approved Floor Plans</div>
                <div className="grid grid-cols-2 gap-2">
                  {detailWorkspace.floorPlans.map((fp) => (
                    <a
                      key={fp.id}
                      href={fp.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] p-2 underline font-semibold text-[#B84514] dark:text-[#F48A5D]"
                    >
                      {fp.caption || 'View Approved Floor Plan'}
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[#E6E3DD] dark:border-[#272E34] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {detailWorkspace.projectId && (
                  <button
                    type="button"
                    onClick={() => {
                      const pid = detailWorkspace.projectId!;
                      setDetailWorkspace(null);
                      const proj = projects.find((p) => p.id === pid);
                      openProjectPage(proj ?? pid);
                    }}
                    className={`min-h-11 px-3.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] font-semibold ${FOCUS_RING}`}
                  >
                    Open Building Project
                  </button>
                )}
                <a
                  href={buildFlexWhatsAppUrl({
                    space: {
                      projectName: detailWorkspace.name,
                      propertyCode: detailWorkspace.workspaceCode,
                      location: detailWorkspace.locality,
                    } as PropertyItem,
                    typeFilter,
                    seatsNeeded: String(seatsNeeded),
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`min-h-11 inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[#166534] text-[#166534] dark:text-[#86EFAC] font-semibold ${FOCUS_RING}`}
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share on WhatsApp</span>
                </a>
              </div>
              <button
                type="button"
                onClick={() => {
                  const ws = detailWorkspace;
                  setDetailWorkspace(null);
                  openBookingForWorkspace(ws);
                }}
                className={`min-h-11 px-5 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold ${FOCUS_RING}`}
              >
                Book Tour &amp; Enquire
              </button>
            </div>
          </div>
        </div>
      )}

      {(bookingSpace || bookingWorkspace || customRequestOpen) && (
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
                  {bookingSpace || bookingWorkspace ? 'Book a Tour & Seat Quote' : 'Request Flex Shortlist'}
                </h3>
                <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4] mt-0.5 break-words">
                  {bookingWorkspace
                    ? `${bookingWorkspace.name} · ${bookingWorkspace.locality}`
                    : bookingSpace
                      ? bookingSpace.projectName || bookingSpace.propertyCode
                      : 'TLC Flex & Managed Office Desk'}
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
                <span>Routed directly to TLC CRM · Zero brokerage</span>
              </div>
              <div className="flex flex-col gap-2">
                {mayEnquire && (
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`w-full min-h-11 rounded-xl bg-[#E96932] hover:bg-[#D85A24] disabled:opacity-60 text-[#121619] text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${FOCUS_RING}`}
                  >
                    <Calendar className="w-4 h-4" />
                    <span>{submitting ? 'Submitting...' : 'Confirm Tour & Quote Request'}</span>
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

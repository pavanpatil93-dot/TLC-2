import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Briefcase,
  Building2,
  CheckCircle2,
  Edit3,
  LogIn,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { TLC_ENQUIRY_CONTACT_CONSENT_TEXT, UserRole } from '../types/tlc';
import type { CommercialServiceVendor } from '../types/dev05';
import { canStartEnquiry, createEnquiryAttempt } from '../utils/enquiryAttempt';
import { isPublicDiscoveryRow } from '../utils/publicPropertySearch';
import {
  SERVICE_CATEGORIES,
  SERVICE_TRACKS,
  type ServiceCategory,
  type ServiceTrack,
} from '../utils/deskEnquiryTargets';
import {
  buildServiceEnquiryPayload,
  buildServiceWhatsAppUrl,
  normalizeIndianMobileDigits,
} from '../utils/flexServiceEnquiry';
import {
  archiveAdminServiceVendor,
  createAdminServiceVendor,
  fetchAdminServiceVendors,
  fetchPublicServiceVendors,
  restoreAdminServiceVendor,
  submitServiceRfq,
  updateAdminServiceVendor,
} from '../lib/dev05Api';
import { accessibleField } from '../utils/formAccessibility';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { Dev05OperationalDeskPanel } from '../components/Dev05OperationalDeskPanel';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]';

export const CommercialServicesScreen: React.FC = () => {
  const {
    addEnquiry,
    activeAccount,
    isAuthenticated,
    isStaffSession,
    portalView,
    openAuthModal,
    enquiries,
    properties,
    shortlistIds,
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

  const serviceRequests = useMemo(
    () =>
      enquiries
        .filter(
          (e) =>
            e.requesterId === activeAccount.id &&
            (e.propertyCode === 'TLC-SERVICE' ||
              (e.propertyCode || '').startsWith('VND-') ||
              e.projectName.startsWith('Service Quote:') ||
              e.projectName.startsWith('Vendor RFQ:'))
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
  const [opsRefreshToken, setOpsRefreshToken] = useState(0);

  const [category, setCategory] = useState<'All' | ServiceCategory>('All');
  const [city, setCity] = useState<'All' | 'Mumbai' | 'Pune'>('All');
  const [query, setQuery] = useState('');

  // Vendors state
  const [publicVendors, setPublicVendors] = useState<CommercialServiceVendor[]>([]);
  const [adminVendors, setAdminVendors] = useState<CommercialServiceVendor[]>([]);

  // RFQ / Quote modal state (supports either a ServiceTrack or a verified CommercialServiceVendor)
  const [selectedTrack, setSelectedTrack] = useState<ServiceTrack | null>(null);
  const [selectedVendor, setSelectedVendor] = useState<CommercialServiceVendor | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [areaSqft, setAreaSqft] = useState('3500');
  const [scopeNotes, setScopeNotes] = useState('');
  const [associatedPropertyId, setAssociatedPropertyId] = useState('');
  const [contactConsent, setContactConsent] = useState(false);

  // Admin Vendor CRUD Form
  const [showVendorForm, setShowVendorForm] = useState(false);
  const [editingVendorId, setEditingVendorId] = useState<string | null>(null);
  const [vCompany, setVCompany] = useState('');
  const [vBrand, setVBrand] = useState('');
  const [vCats, setVCats] = useState<ServiceCategory[]>(['Fit-Out & Interiors']);
  const [vCities, setVCities] = useState<Array<'Pune' | 'Mumbai'>>(['Pune']);
  const [vAreas, setVAreas] = useState('Kharadi, Viman Nagar, Baner, Hinjawadi');
  const [vDesc, setVDesc] = useState('');
  const [vDeliverables, setVDeliverables] = useState('3D Space Planning, Turnkey BOQ, Acoustic Cabins, MEP Execution');
  const [vMinSqFt, setVMinSqFt] = useState('1500');
  const [vRateLabel, setVRateLabel] = useState('');
  const [vSla, setVSla] = useState('45-day turnkey SLA');
  const [vContactName, setVContactName] = useState('');
  const [vContactPhone, setVContactPhone] = useState('');
  const [vVerification, setVVerification] = useState<'Verified' | 'Pending' | 'Needs Review'>('Verified');

  const attempt = useRef(createEnquiryAttempt());
  const modalScope = useId();
  const companyField = accessibleField(modalScope, 'service-company', { required: true });
  const phoneField = accessibleField(modalScope, 'service-phone', { required: true });
  const areaField = accessibleField(modalScope, 'service-area');
  const scopeField = accessibleField(modalScope, 'service-scope');
  const propertyField = accessibleField(modalScope, 'service-property');

  const mayEnquire = canStartEnquiry(isAuthenticated, activeAccount.status, activeAccount.role);

  const loadVendors = useCallback(async () => {
    try {
      const pubRes = await fetchPublicServiceVendors();
      if (pubRes.ok && Array.isArray(pubRes.data?.items)) {
        setPublicVendors(pubRes.data.items);
      }
      if (isStaff) {
        const admRes = await fetchAdminServiceVendors();
        if (admRes.ok && Array.isArray(admRes.data?.items)) {
          setAdminVendors(admRes.data.items);
        }
      }
    } catch {
      // Non-blocking
    }
  }, [isStaff]);

  useEffect(() => {
    void loadVendors();
  }, [loadVendors]);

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

  const filteredVendors = useMemo(() => {
    const q = query.trim().toLowerCase();
    return publicVendors.filter((v) => {
      if (v.archiveStatus !== 'Active' || v.verificationStatus !== 'Verified') return false;
      if (category !== 'All' && !v.categories.includes(category)) return false;
      if (city !== 'All' && !v.cities.includes(city)) return false;
      if (!q) return true;
      const hay = [
        v.companyName,
        v.brandName,
        v.description,
        ...v.categories,
        ...v.serviceAreas,
        ...v.deliverables,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [publicVendors, category, city, query]);

  const associatedProperty = useMemo(
    () => linkableProperties.find((p) => p.id === associatedPropertyId) ?? null,
    [linkableProperties, associatedPropertyId]
  );

  const openQuoteModal = (track: ServiceTrack) => {
    setSelectedVendor(null);
    setSelectedTrack(track);
    setModalError(null);
    setContactConsent(false);
  };

  const openVendorRfqModal = (vendor: CommercialServiceVendor) => {
    setSelectedTrack(null);
    setSelectedVendor(vendor);
    setModalError(null);
    setContactConsent(false);
  };

  const closeQuoteModal = () => {
    setSelectedTrack(null);
    setSelectedVendor(null);
    setScopeNotes('');
    setModalError(null);
    setContactConsent(false);
  };

  useEffect(() => {
    if (!selectedTrack && !selectedVendor) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeQuoteModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedTrack, selectedVendor]);

  const activeQuoteTitle = selectedVendor
    ? `${selectedVendor.brandName || selectedVendor.companyName} (${selectedVendor.categories[0] || 'Commercial Partner'})`
    : selectedTrack?.title || 'Commercial Services Desk';

  const activeQuoteCategory = selectedVendor
    ? selectedVendor.categories[0] || 'Fit-Out & Interiors'
    : selectedTrack?.category || 'Fit-Out & Interiors';

  const serviceWhatsAppUrl =
    selectedTrack || selectedVendor
      ? buildServiceWhatsAppUrl({
          trackTitle: activeQuoteTitle,
          trackCategory: activeQuoteCategory,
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
    if (!selectedTrack && !selectedVendor) return;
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
      if (selectedVendor) {
        const rfqRes = await submitServiceRfq({
          vendorId: selectedVendor.id,
          category: activeQuoteCategory,
          companyName: companyName.trim(),
          contactPhone: phoneDigits,
          city,
          areaSqft: Number(areaSqft) || 3500,
          associatedPropertyId: associatedProperty?.id || undefined,
          scopeNotes: scopeNotes.trim() || undefined,
          contactConsent: true,
        });
        if (rfqRes.ok) {
          setStatusMessage(
            `RFQ routed to TLC CRM for ${selectedVendor.brandName || selectedVendor.companyName}${
              rfqRes.data?.item?.id ? ` (#${rfqRes.data.item.id.slice(0, 10)})` : ''
            }.`
          );
          setOpsRefreshToken((t) => t + 1);
          closeQuoteModal();
          return;
        }
      }

      if (selectedTrack) {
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
          setOpsRefreshToken((t) => t + 1);
          closeQuoteModal();
          return;
        }
      }
      setModalError(
        'Could not confirm this request in CRM right now. Retry or share directly on TLC WhatsApp Desk.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetVendorForm = () => {
    setEditingVendorId(null);
    setVCompany('');
    setVBrand('');
    setVCats(['Fit-Out & Interiors']);
    setVCities(['Pune']);
    setVAreas('Kharadi, Viman Nagar, Baner, Hinjawadi');
    setVDesc('');
    setVDeliverables('3D Space Planning, Turnkey BOQ, Acoustic Cabins, MEP Execution');
    setVMinSqFt('1500');
    setVRateLabel('');
    setVSla('45-day turnkey SLA');
    setVContactName('');
    setVContactPhone('');
    setVVerification('Verified');
  };

  const startEditVendor = (v: CommercialServiceVendor) => {
    setEditingVendorId(v.id);
    setVCompany(v.companyName);
    setVBrand(v.brandName);
    setVCats(v.categories);
    setVCities(v.cities);
    setVAreas(v.serviceAreas.join(', '));
    setVDesc(v.description);
    setVDeliverables(v.deliverables.join(', '));
    setVMinSqFt(v.minProjectSqFt != null ? String(v.minProjectSqFt) : '');
    setVRateLabel(v.indicativeRateLabel || '');
    setVSla(v.slaSummary || '');
    setVContactName(v.contactName || '');
    setVContactPhone(v.contactPhone || '');
    setVVerification(v.verificationStatus);
    setShowVendorForm(true);
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaff || !vCompany.trim() || vCats.length === 0) return;
    const payload = {
      companyName: vCompany.trim(),
      brandName: vBrand.trim() || vCompany.trim(),
      categories: vCats,
      cities: vCities.length > 0 ? vCities : ['Pune'],
      serviceAreas: vAreas
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      description: vDesc.trim(),
      deliverables: vDeliverables
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean),
      minProjectSqFt: vMinSqFt ? Number(vMinSqFt) : null,
      indicativeRateLabel: vRateLabel.trim() || undefined,
      slaSummary: vSla.trim() || undefined,
      contactName: vContactName.trim() || undefined,
      contactPhone: vContactPhone.trim() || undefined,
      verificationStatus: vVerification,
    };
    const res = editingVendorId
      ? await updateAdminServiceVendor(editingVendorId, payload)
      : await createAdminServiceVendor(payload);
    if (res.ok) {
      setStatusMessage(
        editingVendorId
          ? `Updated vendor "${res.data?.item?.companyName}" (${res.data?.item?.vendorCode}).`
          : `Registered vendor "${res.data?.item?.companyName}" (${res.data?.item?.vendorCode}).`
      );
      resetVendorForm();
      setShowVendorForm(false);
      setOpsRefreshToken((t) => t + 1);
      await loadVendors();
    } else {
      setStatusMessage(res.message || 'Unable to save vendor.');
    }
  };

  const handleVendorArchiveToggle = async (v: CommercialServiceVendor) => {
    const res =
      v.archiveStatus === 'Archived'
        ? await restoreAdminServiceVendor(v.id)
        : await archiveAdminServiceVendor(v.id, 'Archived from Vendor Operational Desk');
    if (res.ok) {
      setStatusMessage(
        v.archiveStatus === 'Archived'
          ? `Restored vendor ${v.companyName}.`
          : `Archived vendor ${v.companyName}.`
      );
      setOpsRefreshToken((t) => t + 1);
      await loadVendors();
    }
  };

  const selectableCategories = useMemo(
    () => SERVICE_CATEGORIES.filter((c): c is ServiceCategory => c !== 'All'),
    []
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      <Dev05OperationalDeskPanel moduleScope="services" refreshToken={opsRefreshToken} />

      {isStaff && (
        <section
          aria-label="Commercial Service Vendors Admin Management"
          className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                Commercial Service Vendor Directory Management
              </h2>
              <p className="text-[#525A5F] dark:text-[#A5AEB4]">
                Empanel, edit, verify, and archive commercial interiors, fit-out, facility management, and relocation partners. Confidential vendor contacts remain staff-only.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetVendorForm();
                setShowVendorForm((v) => !v);
              }}
              className={`min-h-10 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#E96932] text-[#121619] font-semibold ${FOCUS_RING}`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Service Vendor</span>
            </button>
          </div>

          {showVendorForm && (
            <form
              onSubmit={handleSaveVendor}
              className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-4 space-y-3"
            >
              <div className="font-bold text-sm">
                {editingVendorId ? 'Edit Commercial Service Vendor' : 'Add Commercial Service Vendor'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block font-medium">
                  Company Legal Name *
                  <input
                    required
                    type="text"
                    value={vCompany}
                    onChange={(e) => setVCompany(e.target.value)}
                    placeholder="e.g. Studio Axis Workplace Interiors Pvt Ltd"
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Public Brand Name
                  <input
                    type="text"
                    value={vBrand}
                    onChange={(e) => setVBrand(e.target.value)}
                    placeholder="e.g. Studio Axis Workplaces"
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Verification Status
                  <select
                    value={vVerification}
                    onChange={(e) =>
                      setVVerification(e.target.value as 'Verified' | 'Pending' | 'Needs Review')
                    }
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  >
                    <option value="Verified">Verified</option>
                    <option value="Pending">Pending</option>
                    <option value="Needs Review">Needs Review</option>
                  </select>
                </label>
              </div>

              <div>
                <span className="block font-medium mb-1.5">Approved Commercial Service Categories *</span>
                <div className="flex flex-wrap gap-1.5">
                  {selectableCategories.map((cat) => {
                    const active = vCats.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setVCats((prev) =>
                            prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
                          )
                        }
                        className={`min-h-8 px-2.5 rounded-full border text-[11px] font-semibold ${
                          active
                            ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                            : 'bg-white dark:bg-[#171C20] border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <span className="block font-medium mb-1">Operating Cities</span>
                  <div className="flex gap-2">
                    {(['Pune', 'Mumbai'] as const).map((ct) => {
                      const active = vCities.includes(ct);
                      return (
                        <button
                          key={ct}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setVCities((prev) =>
                              prev.includes(ct) ? prev.filter((x) => x !== ct) : [...prev, ct]
                            )
                          }
                          className={`min-h-10 flex-1 rounded-lg border font-semibold ${
                            active
                              ? 'bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619]'
                              : 'bg-white dark:bg-[#171C20] border-[#DCD8D0]'
                          }`}
                        >
                          {ct}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <label className="block sm:col-span-2 font-medium">
                  Service Corridors / Micro-Markets
                  <input
                    type="text"
                    value={vAreas}
                    onChange={(e) => setVAreas(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Min Project Area (sq.ft.)
                  <input
                    type="number"
                    min={0}
                    value={vMinSqFt}
                    onChange={(e) => setVMinSqFt(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block font-medium">
                  Scope Summary
                  <input
                    type="text"
                    value={vDesc}
                    onChange={(e) => setVDesc(e.target.value)}
                    placeholder="Grade-A turnkey design-and-build partner"
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Key Deliverables (comma-separated)
                  <input
                    type="text"
                    value={vDeliverables}
                    onChange={(e) => setVDeliverables(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  SLA / Indicative Rate Note
                  <input
                    type="text"
                    value={vRateLabel}
                    onChange={(e) => setVRateLabel(e.target.value)}
                    placeholder="Custom BOQ / Quote on Request"
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block font-medium">
                  Confidential POC Name (Staff Vault Only)
                  <input
                    type="text"
                    value={vContactName}
                    onChange={(e) => setVContactName(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
                <label className="block font-medium">
                  Confidential POC Phone (Staff Vault Only)
                  <input
                    type="tel"
                    value={vContactPhone}
                    onChange={(e) => setVContactPhone(e.target.value)}
                    className={`mt-1 min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 ${FOCUS_RING}`}
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetVendorForm();
                    setShowVendorForm(false);
                  }}
                  className={`min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium ${FOCUS_RING}`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold ${FOCUS_RING}`}
                >
                  {editingVendorId ? 'Update Vendor' : 'Create Vendor'}
                </button>
              </div>
            </form>
          )}

          {adminVendors.length > 0 && (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {adminVendors.map((v) => (
                <div key={v.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] flex flex-wrap items-center gap-1.5">
                      <span>{v.companyName}</span>
                      <span className="font-mono-num text-[11px] text-[#646D72]">({v.vendorCode})</span>
                      <span className="rounded bg-[#FFF1EB] dark:bg-[#2B201B] px-2 py-0.5 text-[10px] text-[#B84514] dark:text-[#F48A5D]">
                        {v.archiveStatus} · {v.verificationStatus}
                      </span>
                    </div>
                    <div className="text-[#525A5F] dark:text-[#A5AEB4]">
                      {v.categories.join(' · ')} · {v.cities.join(', ')} ({v.serviceAreas.join(', ')})
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEditVendor(v)}
                      className={`min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium ${FOCUS_RING}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleVendorArchiveToggle(v)}
                      className={`min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium ${FOCUS_RING}`}
                    >
                      {v.archiveStatus === 'Archived' ? (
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
              Request scoped proposals and quotations from TLC&apos;s vetted partner network. Every
              request is tracked in TLC CRM with transparent deliverables.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#525A5F] dark:text-[#A5AEB4] bg-[#F8F7F4] dark:bg-[#121619] px-4 py-2.5 rounded-xl border border-[#E6E3DD] dark:border-[#272E34]">
              <ShieldCheck className="w-4 h-4 text-[#E96932] shrink-0" />
              <span>TLC Vetted Partner Desk · Zero online fees in beta</span>
            </div>
            <a
              href={`https://wa.me/919766880099?text=${encodeURIComponent(
                'Hi TLC Support Desk, I would like to report a service issue or request assistance regarding a Commercial Services partner.'
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] px-3.5 text-xs font-semibold text-[#525A5F] dark:text-[#A5AEB4] hover:border-[#E96932] ${FOCUS_RING}`}
            >
              <span>Report Service Issue</span>
            </a>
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
              placeholder="Search fit-out, vendor, lease legal review, IT networking, HVAC, or movers..."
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
          {SERVICE_CATEGORIES.map((cat) => (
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
        <div className="mt-3 pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span role="status" aria-live="polite" className="text-[#525A5F] dark:text-[#A5AEB4]">
            Showing <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">{tracks.length}</strong> of {SERVICE_TRACKS.length} vetted service tracks
            {filteredVendors.length > 0 ? ` · ${filteredVendors.length} verified vendor${filteredVendors.length === 1 ? '' : 's'}` : ''}
          </span>
          {(category !== 'All' || city !== 'All' || query.trim() !== '') && (
            <button
              type="button"
              onClick={() => {
                setCategory('All');
                setCity('All');
                setQuery('');
              }}
              className={`min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[#B84514] dark:text-[#F48A5D] hover:border-[#E96932] ${FOCUS_RING}`}
            >
              Clear Filters
            </button>
          )}
        </div>
      </section>

      {/* Verified Empaneled Vendor Profiles */}
      {filteredVendors.length > 0 && (
        <section
          aria-label="Verified Commercial Service Vendors"
          className="space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#E96932]" />
              <span>Verified Partner Vendors ({filteredVendors.length})</span>
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredVendors.map((vendor) => (
              <article
                key={vendor.id}
                className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow"
              >
                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="rounded-full bg-[#FFF1EB] dark:bg-[#2B201B] px-2.5 py-0.5 font-semibold text-[#B84514] dark:text-[#F48A5D] truncate">
                      {vendor.categories[0]}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {vendor.verificationStatus}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                      {vendor.brandName || vendor.companyName}
                    </h3>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-[#525A5F] dark:text-[#A5AEB4]">
                      <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
                      <span className="truncate">
                        {vendor.cities.join(' & ')} · {vendor.serviceAreas.join(', ')}
                      </span>
                    </p>
                  </div>
                  {vendor.description && (
                    <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4] leading-relaxed">
                      {vendor.description}
                    </p>
                  )}
                  {vendor.deliverables.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {vendor.deliverables.slice(0, 4).map((d) => (
                        <span
                          key={d}
                          className="inline-flex items-center gap-1 rounded-md bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-2 py-0.5 text-[11px] font-medium"
                        >
                          <CheckCircle2 className="w-3 h-3 text-[#E96932] shrink-0" />
                          <span>{d}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#E6E3DD] dark:border-[#272E34] flex items-center justify-between gap-2">
                  <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                    {vendor.indicativeRateLabel ||
                      (vendor.minProjectSqFt
                        ? `Min ${vendor.minProjectSqFt.toLocaleString('en-IN')} sq.ft.`
                        : 'Custom BOQ Quote')}
                  </div>
                  <button
                    type="button"
                    onClick={() => openVendorRfqModal(vendor)}
                    className={`min-h-11 px-4 py-2 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold ${FOCUS_RING}`}
                  >
                    Request Quotation
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* 15 Approved Commercial Service Tracks */}
      {tracks.length === 0 && filteredVendors.length === 0 ? (
        <div className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 sm:p-10 text-center space-y-3">
          <Wrench className="w-8 h-8 text-[#E96932] mx-auto" />
          <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
            No commercial service tracks match this filter
          </h2>
          <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4] max-w-md mx-auto">
            Clear your search or category filter to view all 15 vetted partner service tracks, or reach out directly on TLC WhatsApp Desk.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory('All');
              setCity('All');
              setQuery('');
            }}
            className={`min-h-11 px-4 py-2 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold ${FOCUS_RING}`}
          >
            Clear Search &amp; Filters
          </button>
        </div>
      ) : (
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
      )}

      {serviceRequests.length > 0 && (
        <section className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Your Recent CRM Service Requests &amp; RFQs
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

      {(selectedTrack || selectedVendor) && (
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
                  {selectedVendor ? 'Request for Quotation (RFQ)' : 'Request Service Quote'}
                </h3>
                <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4] mt-0.5 break-words">
                  {activeQuoteTitle}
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
                <label {...companyField.labelProps} className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                  Company Name
                </label>
                <input
                  {...companyField.controlProps}
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Your company name"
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
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+91 98200 00000"
                  className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                />
              </div>
              <div>
                <label {...areaField.labelProps} className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                  Office Area (sq.ft.)
                </label>
                <input
                  {...areaField.controlProps}
                  type="number"
                  min={200}
                  value={areaSqft}
                  onChange={(e) => setAreaSqft(e.target.value)}
                  className={`w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent text-sm text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                />
              </div>
              <div>
                <label {...scopeField.labelProps} className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                  Project Scope / Timeline Notes (optional)
                </label>
                <textarea
                  {...scopeField.controlProps}
                  rows={2}
                  value={scopeNotes}
                  onChange={(e) => setScopeNotes(e.target.value)}
                  placeholder="e.g. 60 workstations, 4 cabins, 12-seater boardroom, handover in 45 days"
                  className={`w-full p-2.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent text-xs text-[#202629] dark:text-[#F5F5F2] ${FOCUS_RING}`}
                />
              </div>
              {linkableProperties.length > 0 && (
                <div>
                  <label {...propertyField.labelProps} className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1">
                    Linked Commercial Property (optional)
                  </label>
                  <select
                    {...propertyField.controlProps}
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

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { getSessionGeneration, tlcApi } from '../lib/apiClient';
import { canStartEnquiry, createEnquiryAttempt, partnerConsentFor, type PartnerOffer } from '../utils/enquiryAttempt';
import { accessibleField } from '../utils/formAccessibility';
import { Calendar, CheckCircle2, ExternalLink, MessageSquare } from 'lucide-react';
import { CrmLead, DirectoryProject, InventoryTab, PropertyItem, TLC_ENQUIRY_CONTACT_CONSENT_TEXT } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { formatIndianCurrency, formatNumber, isRentalTab, primaryAmountForProperty } from '../utils/calculations';
import { buildWhatsAppUrl, getCanonicalPropertyUrl } from '../utils/whatsapp';
import { buildPartnerOpportunityMessage, matchPropertyPartners } from '../utils/brokerPartnerMatch';
import { canAccessRoute, canManageBrokerNetwork } from '../utils/permissions';
import { WhatsAppIcon } from './WhatsAppIcon';
import { LeadCaptureModal } from './LeadCaptureModal';

const TLC_DESK_WHATSAPP = '919766880099';

interface StickyEnquiryBookingRailProps {
  mode: 'property' | 'project';
  property?: PropertyItem;
  project?: DirectoryProject | null;
  sticky?: boolean;
  hideMobileStickyBar?: boolean;
  onShareWhatsApp?: () => void;
  mapsUrl: string | null;
  mapsLabel?: string;
  eligibleProjectUnits?: PropertyItem[];
  canonicalUrl: string;
  onBeforePostProperty?: () => void;
}

export const StickyEnquiryBookingRail: React.FC<StickyEnquiryBookingRailProps> = (props) => {
  const { activeAccount, isAuthenticated, portalView, route } = useTlcStore();
  const generation = getSessionGeneration();
  const scope = JSON.stringify([generation, isAuthenticated, activeAccount.id, activeAccount.role,
    activeAccount.status, portalView, route, props.mode, props.property?.id, props.project?.id]);
  return <ScopedEnquiryRail key={scope} {...props} sessionGeneration={generation} />;
};

const ScopedEnquiryRail: React.FC<StickyEnquiryBookingRailProps & { sessionGeneration: number }> = ({
  mode,
  property,
  project,
  sticky = true,
  hideMobileStickyBar = false,
  onShareWhatsApp,
  mapsUrl,
  mapsLabel,
  eligibleProjectUnits,
  canonicalUrl,
  onBeforePostProperty,
  sessionGeneration,
}) => {
  const {
    activeAccount,
    isAuthenticated,
    isStaffSession,
    portalView,
    brokerProfiles,
    startUploadProperty,
    setRoute,
    activeReferral,
    openAuthModal,
    addEnquiry,
    submitPublicEnquiry,
    notify,
  } = useTlcStore();

  const fieldScope = useId();
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; phone?: string }>({});
  const nameField = accessibleField(fieldScope, 'name', { required: true, error: fieldErrors.name });
  const phoneField = accessibleField(fieldScope, 'phone', { required: true, error: fieldErrors.phone });
  const emailField = accessibleField(fieldScope, 'email');
  const dateField = accessibleField(fieldScope, 'date');
  const timeField = accessibleField(fieldScope, 'time');
  const messageField = accessibleField(fieldScope, 'message');
  // The server revalidates every selected unit against the requested project.
  const eligibleUnits = React.useMemo(() => {
    if (mode !== 'project' || !project?.id) return [];
    const units = (eligibleProjectUnits ?? []).filter(unit =>
      unit.projectId === project.id && typeof unit.id === 'string' &&
      unit.id.trim() === unit.id && unit.id.length > 0 && unit.id.length <= 128);
    const counts = new Map<string, number>();
    for (const unit of units) counts.set(unit.id, (counts.get(unit.id) ?? 0) + 1);
    return units.filter(unit => counts.get(unit.id) === 1);
  }, [mode, project?.id, eligibleProjectUnits]);
  const eligibleUnitIds = React.useMemo(() => new Set(eligibleUnits.map(unit => unit.id)), [eligibleUnits]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const eligibleIds = selectedIds.filter(id => eligibleUnitIds.has(id)).slice(0, 20);
  useEffect(() => {
    setSelectedIds(previous => {
      const next = previous.filter(id => eligibleUnitIds.has(id)).slice(0, 20);
      return next.length === previous.length ? previous : next;
    });
  }, [eligibleUnitIds]);
  const [enquiryMode, setEnquiryMode] = useState<'Site Visit' | 'Property Enquiry'>('Site Visit');
  const [requesterName, setRequesterName] = useState(() => isAuthenticated ? activeAccount.name || '' : '');
  const [requesterPhone, setRequesterPhone] = useState(() => isAuthenticated ? activeAccount.phone || '' : '');
  const [requesterEmail, setRequesterEmail] = useState(() => isAuthenticated ? activeAccount.email || '' : '');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('11:30 AM');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [contactConsent, setContactConsent] = useState(false);
  const [partnerOffer, setPartnerOffer] = useState<PartnerOffer | null>(null);
  const [partnerAccepted, setPartnerAccepted] = useState(false);
  const [offerRevision, setOfferRevision] = useState(0);
  const attempt = useRef(createEnquiryAttempt());
  const mayEnquire = canStartEnquiry(isAuthenticated, activeAccount.status, activeAccount.role);
  useEffect(() => {
    let live = true;
    setPartnerOffer(null);
    setPartnerAccepted(false);
    if (mayEnquire && property?.id) void tlcApi.getEnquiryRecipient(property.id).then(r => {
      if (live && sessionGeneration === getSessionGeneration() && r.ok) setPartnerOffer(r.data?.offer ?? null);
    }).catch(() => {});
    return () => { live = false; };
  }, [mayEnquire, property?.id, sessionGeneration, offerRevision]);
  const [confirmedId, setConfirmedId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [showPartners, setShowPartners] = useState(false);
  const [leadModalIntent, setLeadModalIntent] = useState<'whatsapp_enquiry' | 'site_visit' | null>(null);

  const pendingRequest = useRef<symbol | null>(null);
  const receivedRequest = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const receiptRef = useRef<HTMLDivElement>(null);
  const focusNewRequest = useRef(false);
  useLayoutEffect(() => {
    if (confirmedId) receiptRef.current?.focus({ preventScroll: true });
    else if (focusNewRequest.current) {
      focusNewRequest.current = false;
      nameInputRef.current?.focus({ preventScroll: true });
    }
  }, [confirmedId]);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; pendingRequest.current = null; };
  }, []);
  const entityKey = mode === 'property' ? property?.id : project?.id;

  useEffect(() => {
    setConfirmedId(null);
    setShowPartners(false);
    setContactConsent(false);
    setSubmitError('');
    setPreferredDate('');
    setMessage('');
  }, [entityKey]);

  useEffect(() => {
    if (isAuthenticated) {
      setRequesterName((prev) => prev || activeAccount.name || '');
      setRequesterPhone((prev) => prev || activeAccount.phone || '');
      setRequesterEmail((prev) => prev || activeAccount.email || '');
    }
  }, [isAuthenticated, activeAccount.name, activeAccount.phone, activeAccount.email]);

  const title =
    mode === 'property'
      ? property?.projectName || property?.propertyType || 'Property'
      : project?.officialName || 'Project';
  const location = mode === 'property' ? property?.location || 'Pune' : project?.locality || 'Pune';
  const isRental = property ? isRentalTab(property.tab) : false;
  const amount = property ? primaryAmountForProperty(property) : 0;

  const directDeskWaText =
    mode === 'property' && property
      ? [
          `Hi The Leasing Company, I would like to enquire about:`,
          `*Ref Code:* ${property.propertyCode}`,
          `*Project:* ${property.projectName || property.propertyType} (${property.location})`,
          property.carpetAreaSqFt > 0
            ? `*Carpet Area:* ${formatNumber(property.carpetAreaSqFt)} sq.ft.`
            : '',
          amount > 0 ? `*Listed ${isRental ? 'Rent' : 'Price'}:* ${formatIndianCurrency(amount, isRental)}` : '',
          activeReferral ? `*Referred Partner:* ${activeReferral.name} (${activeReferral.company})` : '',
          `Link: ${canonicalUrl}`,
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `Hi The Leasing Company, I am interested in properties at *${title}* (${location}, Pune).`,
          activeReferral ? `*Referred Partner:* ${activeReferral.name} (${activeReferral.company})` : '',
          `Link: ${canonicalUrl}`,
        ]
          .filter(Boolean)
          .join('\n');

  const directDeskWhatsAppUrl = buildWhatsAppUrl(directDeskWaText, TLC_DESK_WHATSAPP);
  const canMatchPartners = isAuthenticated && activeAccount.status === 'Active' &&
    isStaffSession && portalView === 'admin' && canManageBrokerNetwork(activeAccount.role);
  const matchedPartners = canMatchPartners && showPartners && property
    ? matchPropertyPartners(property, brokerProfiles) : [];



  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mounted.current || sessionGeneration !== getSessionGeneration() || pendingRequest.current || receivedRequest.current || submitting) return;
    setSubmitError('');
    setFieldErrors({});
    if (!mayEnquire) { if (!isAuthenticated) openAuthModal('signin'); else setSubmitError('An active authorized account is required.'); return; }
    if (!contactConsent) { setSubmitError('Please confirm that TLC may contact you about this request.'); return; }
    const rawDigits = requesterPhone.replace(/\D/g, '');
    const digits = rawDigits.length === 12 && rawDigits.startsWith('91') ? rawDigits.slice(2) : rawDigits;
    if (!requesterName.trim() || digits.length !== 10) {
      setFieldErrors({
        name: !requesterName.trim() ? 'Enter your full name.' : undefined,
        phone: digits.length !== 10 ? 'Enter a valid 10-digit mobile number.' : undefined,
      });
      if (!requesterName.trim()) nameInputRef.current?.focus();
      else phoneInputRef.current?.focus();
      return;
    }

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    if (enquiryMode === 'Site Visit' && preferredDate && preferredDate < today) {
      setSubmitError('Please select today or a future date.');
      return;
    }
    const request = Symbol('enquiry');
    pendingRequest.current = request;
    const current = () => mounted.current && pendingRequest.current === request && sessionGeneration === getSessionGeneration();
    setSubmitting(true);
    try {

    // The server enquiry receipt is authoritative. Do not create a second local CRM record.
    const payload = {
      ...(eligibleIds.length ? { projectShortlistIds: eligibleIds } : {}),
      contactConsent,
      partnerConsent: partnerConsentFor(partnerOffer, partnerAccepted),
      kind: enquiryMode,
      propertyId: property?.id,
      propertyCode: property?.propertyCode,
      projectId: project?.id || property?.projectId,
      projectName: title,
      location,
      requesterName: activeAccount.name,
      requesterPhone: digits,
      requesterEmail: activeAccount.email || undefined,
      preferredDate: preferredDate || undefined,
      preferredTime: preferredDate ? preferredTime : undefined,
      message: message.trim() || `${enquiryMode} requested for ${mode === 'property' ? property?.propertyCode : title}`,
    };
    const key = attempt.current.key(JSON.stringify([sessionGeneration, activeAccount.id, entityKey, activeReferral?.refToken]), payload);
    const res = activeReferral
      ? await submitPublicEnquiry(payload, key)
      : await addEnquiry({...payload, requesterId:activeAccount.id, requesterRole:activeAccount.role, requesterCompany:activeAccount.company}, key);
    if (!current()) return;
    if (!res.ok || !res.enquiryId) { setSubmitError('Your request could not be confirmed. Retry the same details, or refresh the partner option if it changed.'); return; }
    receivedRequest.current = true;
    setConfirmedId(res.enquiryId);
    } catch {
      if (current()) setSubmitError('Unable to submit your request. Please retry or contact TLC on WhatsApp.');
    } finally {
      if (current()) { pendingRequest.current = null; setSubmitting(false); }
    }
  };

  return (
    <aside className={sticky ? 'space-y-4 lg:sticky lg:top-20' : 'space-y-4'}>
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4">
        <div className="pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            {mode === 'property' ? 'Arrange Inspection or Enquiry' : 'Enquire or Schedule Project Visit'}
          </h2>
          <p className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            {mode === 'property' && property
              ? `${property.propertyCode} · ${property.projectName || property.propertyType}`
              : `${title} · ${location}, Pune`}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] text-xs">
          {(
            [
              { value: 'Site Visit', label: 'Schedule Site Visit' },
              { value: 'Property Enquiry', label: 'Commercial Enquiry' },
            ] as const
          ).map((item) => (
            <button
              key={item.value}
              type="button"
              disabled={submitting || Boolean(confirmedId)}
              aria-pressed={enquiryMode === item.value}
              onClick={() => { setEnquiryMode(item.value); setSubmitError(''); }}
              className={`min-h-11 py-1.5 px-2 rounded-md font-semibold transition-colors ${
                enquiryMode === item.value
                  ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {confirmedId ? (
          <div className="rounded-xl border border-[#16A34A]/40 bg-[#F0FDF4] dark:bg-[#13261A] p-4 space-y-2.5 text-xs">
            <div ref={receiptRef} tabIndex={-1} role="status" className="flex items-center gap-2 font-bold text-[#15803D] dark:text-[#4ADE80]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{enquiryMode} request received ({confirmedId})</span>
            </div>
            <p className="text-[#444D52] dark:text-[#C5CDD2] leading-relaxed">
              Our TLC coordination desk has logged your request for{' '}
              <strong>{property?.propertyCode || title}</strong> and will contact you to confirm availability and timing. A visit is not booked until TLC confirms it.
              {/* Referral attribution is server-owned; a generic enquiry receipt does not confirm it. */}
            </p>
            <button
              type="button"
              onClick={() => {
                receivedRequest.current = false;
                focusNewRequest.current = true;
                setContactConsent(false);
                setPartnerAccepted(false);
                attempt.current.clear();
                setSelectedIds([]);
                setPreferredDate('');
                setPreferredTime('11:30 AM');
                setMessage('');
                setSubmitError('');
                setFieldErrors({});
                setConfirmedId(null);
              }}
              className="text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80] hover:underline"
            >
              Submit another request
            </button>
          </div>
        ) : !mayEnquire ? (
          <div className="space-y-2 text-xs">
            <p>{isAuthenticated ? 'An active authorized account is required to enquire.' : 'Sign in to submit an enquiry or arrange a site visit.'}</p>
            {!isAuthenticated && <button type="button" onClick={() => openAuthModal('signin')} className="min-h-11 w-full rounded-lg bg-[#E96932] font-semibold">Sign in to continue</button>}
          </div>
        ) : (
          <form onSubmit={handleSubmit} aria-busy={submitting} className="space-y-2.5 text-xs">
            {eligibleUnits.length > 0 && (
              <fieldset className="space-y-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3">
                <legend className="font-semibold">Shortlist properties for one visit</legend>
                <p role="status">{eligibleIds.length} selected (maximum 20)</p>
                <div className="max-h-52 overflow-y-auto space-y-2">
                  {eligibleUnits.map(unit => (
                    <label key={unit.id} className="flex items-center gap-2 min-h-11">
                      <input type="checkbox" checked={eligibleIds.includes(unit.id)}
                        disabled={submitting || (!eligibleIds.includes(unit.id) && eligibleIds.length >= 20)}
                        onChange={event => {
                          const checked = event.target.checked;
                          setSelectedIds(previous => {
                            const current = previous.filter(id => eligibleUnitIds.has(id));
                            return checked ? (current.includes(unit.id) || current.length >= 20 ? current : [...current, unit.id]) : current.filter(id => id !== unit.id);
                          });
                        }}/>
                      <span>{unit.propertyCode} · {unit.propertyType} · {unit.tab}{typeof unit.builtUpAreaSqFt === 'number' && Number.isFinite(unit.builtUpAreaSqFt) && unit.builtUpAreaSqFt > 0 ? ` · ${formatNumber(unit.builtUpAreaSqFt)} sq.ft. built-up` : ''}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <div>
              <label {...nameField.labelProps} className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                Full Name *
              </label>
              <input
                {...nameField.controlProps}
                ref={nameInputRef}
                disabled={submitting}
                type="text"
                required
                placeholder="Your full name"
                value={requesterName}
                onChange={(e) => {
                  setRequesterName(e.target.value);
                  setFieldErrors(prev => ({ ...prev, name: undefined }));
                }}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-[#202629] dark:text-[#F5F5F2]"
              />
              {nameField.error && <p id={nameField.error.id} role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">{nameField.error.text}</p>}
            </div>

            <div>
              <label {...phoneField.labelProps} className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                10-Digit Mobile / WhatsApp *
              </label>
              <input
                {...phoneField.controlProps}
                ref={phoneInputRef}
                disabled={submitting}
                type="tel"
                required
                placeholder="e.g. 9822012345"
                value={requesterPhone}
                onChange={(e) => {
                  setRequesterPhone(e.target.value);
                  setFieldErrors(prev => ({ ...prev, phone: undefined }));
                }}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num text-[#202629] dark:text-[#F5F5F2]"
              />
              {phoneField.error && <p id={phoneField.error.id} role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">{phoneField.error.text}</p>}
            </div>

            <div>
              <label {...emailField.labelProps} className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                Work Email (optional)
              </label>
              <input
                {...emailField.controlProps}
                disabled={submitting}
                type="email"
                placeholder="name@company.com"
                value={requesterEmail}
                onChange={(e) => setRequesterEmail(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-[#202629] dark:text-[#F5F5F2]"
              />
            </div>

            {enquiryMode === 'Site Visit' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label {...dateField.labelProps} className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                    Preferred Date
                  </label>
                  <input
                    {...dateField.controlProps}
                    disabled={submitting}
                    type="date"
                    min={new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())}
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2 text-[#202629] dark:text-[#F5F5F2]"
                  />
                </div>
                <div>
                  <label {...timeField.labelProps} className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                    Time Slot
                  </label>
                  <select
                    {...timeField.controlProps}
                    disabled={submitting}
                    value={preferredTime}
                    onChange={(e) => setPreferredTime(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-2 text-[#202629] dark:text-[#F5F5F2]"
                  >
                    <option value="10:30 AM">10:30 AM</option>
                    <option value="11:30 AM">11:30 AM</option>
                    <option value="02:30 PM">02:30 PM</option>
                    <option value="04:00 PM">04:00 PM</option>
                    <option value="05:30 PM">05:30 PM</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <label {...messageField.labelProps} className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                Requirement / Area Needed
              </label>
              <textarea
                {...messageField.controlProps}
                disabled={submitting}
                rows={2}
                placeholder={
                  mode === 'property'
                    ? 'Seating needs, move-in timeline, or questions...'
                    : 'e.g. Looking for 2,500–4,000 sq.ft furnished office'
                }
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-[#202629] dark:text-[#F5F5F2]"
              />
            </div>

            <label className="flex items-start gap-2 leading-relaxed text-[#444D52] dark:text-[#C5CDD2]">
              <input type="checkbox" required disabled={submitting} checked={contactConsent} onChange={e => setContactConsent(e.target.checked)} className="mt-0.5 shrink-0" />
              <span>{TLC_ENQUIRY_CONTACT_CONSENT_TEXT}</span>
            </label>
            {partnerOffer && <label className="flex items-start gap-2 text-xs">
              <input type="checkbox" disabled={submitting} checked={partnerAccepted} onChange={e => setPartnerAccepted(e.target.checked)} className="mt-0.5 shrink-0" />
              <span>Optional: I also agree that TLC may share my contact details with the {partnerOffer.role.toLowerCase()} responsible for property {property?.propertyCode || property?.id}, only for this enquiry. Without this consent, TLC will coordinate directly.</span>
            </label>}
            {partnerOffer && <button type="button" disabled={submitting} className="text-xs underline" onClick={() => setOfferRevision(v=>v+1)}>Refresh listing partner option</button>}
            {submitError && <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">{submitError}</p>}
            <button
              type="submit"
              disabled={submitting || !contactConsent}
              className="min-h-11 w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold transition-colors disabled:opacity-60"
            >
              {enquiryMode === 'Site Visit' ? (
                <Calendar className="w-4 h-4" />
              ) : (
                <MessageSquare className="w-4 h-4" />
              )}
              <span>
                {submitting
                  ? 'Submitting...'
                  : enquiryMode === 'Site Visit'
                    ? 'Request Guided Site Visit'
                    : 'Submit Commercial Enquiry'}
              </span>
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] space-y-2">
          {mayEnquire && confirmedId ? <a
            href={directDeskWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-11 w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-semibold transition-colors"
          >
            <WhatsAppIcon className="w-4 h-4" />
            <span>Continue on WhatsApp with TLC Desk</span>
          </a> : <button type="button" className="min-h-11 w-full rounded-lg border text-xs font-semibold" onClick={() => {
            if (!isAuthenticated) openAuthModal('signin'); else notify('Submit and confirm the enquiry before continuing on WhatsApp.', 'info');
          }}> {isAuthenticated ? 'Submit enquiry before WhatsApp' : 'Sign in to enquire on WhatsApp'}</button>}

          <div className="grid grid-cols-2 gap-2">
            {onShareWhatsApp && (
              <button
                type="button"
                onClick={onShareWhatsApp}
                className="min-h-11 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366]" />
                <span>Share on WhatsApp</span>
              </button>
            )}
            {mapsUrl && <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`min-h-11 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] ${
                onShareWhatsApp ? '' : 'col-span-2'
              }`}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{mapsLabel || 'Google Maps'}</span>
            </a>}
          </div>
        </div>
      </section>
      {mode === 'property' && property?.portfolio === 'Commercial' && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2">
          <h2 className="text-sm font-bold">Have a commercial property to offer?</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Join the TLC network and submit your property for free. Listings are reviewed before publication.</p>
          <button type="button" onClick={() => {
              if (isAuthenticated && activeAccount.status !== 'Active') {
                notify('Your account must be active to submit properties. Contact TLC Desk.', 'warning');
                return;
              }
              onBeforePostProperty?.();
              startUploadProperty();
              if (canAccessRoute(activeAccount.role, 'upload')) setRoute('upload');
            }}
            className="w-full min-h-11 rounded-lg bg-[#E96932] text-[#121619] font-semibold text-xs">Post Your Property for Free</button>
        </section>
      )}
      {mode === 'property' && property?.portfolio === 'Commercial' && canMatchPartners && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2">
          <h2 className="text-sm font-bold">Broker Partner Opportunities</h2>
          <button type="button" aria-expanded={showPartners} onClick={() => setShowPartners(v => !v)}
            className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-xs">{showPartners ? 'Hide Matching Brokers' : 'Find Matching Brokers'}</button>
          {showPartners && <div className="space-y-2 text-xs">
            <p>{matchedPartners.length} exact matches by saved location and specialisation. Verified profiles first.</p>
            {!matchedPartners.length && <p>No eligible matches in the loaded directory. Confirm listing approval and broker tags.</p>}
            {matchedPartners.slice(0, 30).map(broker => {
              const message = buildPartnerOpportunityMessage(property, broker, getCanonicalPropertyUrl(property));
              return <div key={broker.id} className="border-t border-[#E6E3DD] dark:border-[#272E34] pt-2">
              <div className="font-semibold">{broker.name}{broker.company ? ' · ' + broker.company : ''}</div>
              <p>{broker.verificationStatus} · {broker.claimStatus === 'Approved' ? 'Claim approved' : 'Claim not approved'}</p>
              {message && <a href={buildWhatsAppUrl(message)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center min-h-11 underline">Prepare WhatsApp invitation</a>}
            </div>;
            })}
            {matchedPartners.length > 30 && <p>Showing the first 30 matches.</p>}
            <p>Choose the recipient manually and share only with permission. No contact or unit details are included in the message.</p>
          </div>}
        </section>
      )}

      {/* Quick 15-second corporate lead intake triggers (desktop & tablet) */}
      <div className="hidden md:grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setLeadModalIntent('whatsapp_enquiry')}
          className="h-11 px-3 rounded-xl bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
        >
          <WhatsAppIcon className="w-4 h-4 shrink-0" />
          <span>WhatsApp Enquiry</span>
        </button>
        <button
          type="button"
          onClick={() => setLeadModalIntent('site_visit')}
          className="h-11 px-3 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-bold inline-flex items-center justify-center gap-1.5"
        >
          <Calendar className="w-4 h-4 shrink-0" />
          <span>Request Site Visit</span>
        </button>
      </div>

      {/* Sticky mobile bottom bar (360px–412px thumb-friendly) */}
      {!hideMobileStickyBar && (
        <div
          data-sticky-mobile-lead-bar="true"
          className="md:hidden fixed bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] inset-x-0 z-30 border-t border-[#E6E3DD] dark:border-[#272E34] bg-white/95 dark:bg-[#14191D]/95 backdrop-blur px-3 py-2 shadow-[0_-6px_20px_rgba(0,0,0,0.08)]"
        >
          <div className="grid grid-cols-2 gap-2 max-w-lg mx-auto">
            <button
              type="button"
              onClick={() => setLeadModalIntent('whatsapp_enquiry')}
              className="h-11 px-3 rounded-xl bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <WhatsAppIcon className="w-4 h-4 shrink-0" />
              <span>WhatsApp Enquiry</span>
            </button>
            <button
              type="button"
              onClick={() => setLeadModalIntent('site_visit')}
              className="h-11 px-3 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>Request Site Visit</span>
            </button>
          </div>
        </div>
      )}

      <LeadCaptureModal
        open={leadModalIntent !== null}
        onClose={() => setLeadModalIntent(null)}
        intent={leadModalIntent || 'whatsapp_enquiry'}
        projectId={project?.id ?? property?.projectId ?? null}
        projectName={project?.officialName || property?.projectName || ''}
        microMarket={project?.locality || property?.location || ''}
        pageUrl={canonicalUrl}
      />
    </aside>
  );
};

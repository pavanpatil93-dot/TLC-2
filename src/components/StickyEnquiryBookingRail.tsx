import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, ExternalLink, MessageSquare } from 'lucide-react';
import { CrmLead, DirectoryProject, InventoryTab, PropertyItem, TLC_ENQUIRY_CONTACT_CONSENT_TEXT } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { formatIndianCurrency, formatNumber, isRentalTab, primaryAmountForProperty } from '../utils/calculations';
import { buildWhatsAppUrl, getCanonicalPropertyUrl } from '../utils/whatsapp';
import { matchPropertyPartners } from '../utils/brokerPartnerMatch';
import { canAccessRoute, canManageBrokerNetwork } from '../utils/permissions';
import { WhatsAppIcon } from './WhatsAppIcon';

const TLC_DESK_WHATSAPP = '919766880099';

interface StickyEnquiryBookingRailProps {
  mode: 'property' | 'project';
  property?: PropertyItem;
  project?: DirectoryProject | null;
  sticky?: boolean;
  onShareWhatsApp?: () => void;
  mapsUrl: string;
  canonicalUrl: string;
  onBeforePostProperty?: () => void;
}

export const StickyEnquiryBookingRail: React.FC<StickyEnquiryBookingRailProps> = ({
  mode,
  property,
  project,
  sticky = true,
  onShareWhatsApp,
  mapsUrl,
  canonicalUrl,
  onBeforePostProperty,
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
    upsertLead,
    addEnquiry,
    submitPublicEnquiry,
    notify,
  } = useTlcStore();

  const [enquiryMode, setEnquiryMode] = useState<'Site Visit' | 'Property Enquiry'>('Site Visit');
  const [requesterName, setRequesterName] = useState('');
  const [requesterPhone, setRequesterPhone] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('11:30 AM');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [contactConsent, setContactConsent] = useState(false);
  const [confirmedId, setConfirmedId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [showPartners, setShowPartners] = useState(false);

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
  const partnerShareUrl = canMatchPartners && property
    ? buildWhatsAppUrl(['TLC CONNECT — Commercial opportunity matching your business focus.', getCanonicalPropertyUrl(property), 'View the listing, connect with TLC and list your own commercial properties for free.'].join('\n')) : '';


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError('');
    if (!contactConsent) { setSubmitError('Please confirm that TLC may contact you about this request.'); return; }
    const rawDigits = requesterPhone.replace(/\D/g, '');
    const digits = rawDigits.length === 12 && rawDigits.startsWith('91') ? rawDigits.slice(2) : rawDigits;
    if (!requesterName.trim() || digits.length !== 10) {
      notify('Enter your full name and a valid 10-digit mobile number.', 'warning');
      return;
    }

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    if (enquiryMode === 'Site Visit' && preferredDate && preferredDate < today) {
      setSubmitError('Please select today or a future date.');
      return;
    }
    setSubmitting(true);
    try {

    // Sync local CRM lead state cleanly for immediate desk responsiveness
    const lead: CrmLead = {
      id: `CRM-WEB-${Date.now().toString().slice(-5)}`,
      name: requesterName.trim(),
      phone: digits,
      clientType: 'Direct Client',
      segment: mode === 'property' ? property?.portfolio || 'Commercial' : project?.division || 'Commercial',
      requirement:
        mode === 'property' && property
          ? `${enquiryMode} for ${property.propertyCode} (${property.projectName})`
          : `${enquiryMode} for ${title} (${location})`,
      propertyType:
        mode === 'property'
          ? property?.propertyType || property?.tab || 'Commercial'
          : project?.subcategory || project?.category || 'Commercial',
      transaction:
        mode === 'property' && property
          ? property.tab === InventoryTab.PRE_LEASED
            ? 'Pre-Leased'
            : isRental
              ? 'Lease'
              : 'Sale'
          : 'Lease',
      location,
      budget: amount > 0 ? String(amount) : project?.priceRange || '',
      budgetNumeric: amount > 0 ? amount : undefined,
      carpetSqFt: property && property.carpetAreaSqFt > 0 ? property.carpetAreaSqFt : undefined,
      status: enquiryMode === 'Site Visit' ? 'Site Visit Pending' : 'New',
      nextFollowUp: preferredDate || today,
      notes: [
        `${enquiryMode} submitted for ${mode === 'property' ? property?.propertyCode : title}.`,
        preferredDate ? `Preferred visit date: ${preferredDate} (${preferredTime}).` : '',
        message.trim() ? `Client note: ${message.trim()}` : '',
      ]
        .filter(Boolean)
        .join(' '),
      assignedTo: 'TLC Advisory Desk',
      source: mode === 'property' ? 'Website Property Enquiry' : 'Website Project Page',
      priority: 'High',
      createdAt: today,
      shortlistedPropertyIds: property ? [property.id] : [],
      activities: [
        {
          id: `act-${Date.now()}`,
          timestamp: today,
          type: enquiryMode === 'Site Visit' ? 'Site Visit' : 'Note',
          summary: `${enquiryMode} received for ${mode === 'property' ? property?.propertyCode : title} (${location}).`,
          actor: requesterName.trim(),
        },
      ],
    };
    let savedEnquiryId: string | undefined;
    if (isAuthenticated) {
      const res = await addEnquiry({
        contactConsent,
        kind: enquiryMode,
        propertyId: property?.id,
        propertyCode: property?.propertyCode,
        projectId: project?.id || property?.projectId,
        projectName: title,
        location,
        requesterId: activeAccount.id,
        requesterName: requesterName.trim(),
        requesterPhone: digits,
        requesterEmail: requesterEmail.trim() || undefined,
        requesterRole: activeAccount.role,
        requesterCompany: activeAccount.company,
        ownerAccountId: property?.submittedById,
        preferredDate: preferredDate || undefined,
        preferredTime: preferredDate ? preferredTime : undefined,
        message:
          message.trim() ||
          `${enquiryMode} requested for ${mode === 'property' ? property?.propertyCode : title}`,
      });
      if (!res.ok) { setSubmitError('Your request could not be saved. Please retry or contact TLC on WhatsApp.'); return; }
      savedEnquiryId = res.enquiryId;
      setConfirmedId(res.enquiryId || 'RECEIVED');
    } else {
      const res = await submitPublicEnquiry({
        contactConsent,
        kind: enquiryMode,
        propertyId: property?.id,
        propertyCode: property?.propertyCode,
        projectId: project?.id || property?.projectId,
        projectName: title,
        location,
        requesterName: requesterName.trim(),
        requesterPhone: digits,
        requesterEmail: requesterEmail.trim() || undefined,
        preferredDate: preferredDate || undefined,
        preferredTime: preferredDate ? preferredTime : undefined,
        message:
          message.trim() ||
          `${enquiryMode} requested for ${mode === 'property' ? property?.propertyCode : title}`,
      });
      if (!res.ok) { setSubmitError('Your request could not be saved. Please retry or contact TLC on WhatsApp.'); return; }
      savedEnquiryId = res.enquiryId;
      setConfirmedId(res.enquiryId || 'RECEIVED');
    }
    if (savedEnquiryId) {
      upsertLead({ ...lead, id: `CRM-WEB-${savedEnquiryId}`, notes: `${lead.notes} Enquiry reference: ${savedEnquiryId}.` });
    }
    } catch {
      setSubmitError('Unable to submit your request. Please retry or contact TLC on WhatsApp.');
    } finally {
      setSubmitting(false);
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
              onClick={() => { setEnquiryMode(item.value); setSubmitError(''); }}
              className={`py-1.5 px-2 rounded-md font-semibold transition-colors ${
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
            <div className="flex items-center gap-2 font-bold text-[#15803D] dark:text-[#4ADE80]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{enquiryMode} request received ({confirmedId})</span>
            </div>
            <p className="text-[#444D52] dark:text-[#C5CDD2] leading-relaxed">
              Our TLC coordination desk has logged your request for{' '}
              <strong>{property?.propertyCode || title}</strong> and will contact you to confirm availability and timing. A visit is not booked until TLC confirms it.
              {activeReferral
                ? ` Attributed to Partner ${activeReferral.name}${
                    activeReferral.company ? ` (${activeReferral.company})` : ''
                  }.`
                : ''}
            </p>
            <button
              type="button"
              onClick={() => { setConfirmedId(null); setContactConsent(false); }}
              className="text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80] hover:underline"
            >
              Submit another request
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2.5 text-xs">
            <div>
              <label className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                Full Name *
              </label>
              <input
                type="text"
                required
                placeholder="Your full name"
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-[#202629] dark:text-[#F5F5F2]"
              />
            </div>

            <div>
              <label className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                10-Digit Mobile / WhatsApp *
              </label>
              <input
                type="tel"
                required
                placeholder="e.g. 9822012345"
                value={requesterPhone}
                onChange={(e) => setRequesterPhone(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num text-[#202629] dark:text-[#F5F5F2]"
              />
            </div>

            <div>
              <label className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                Work Email (optional)
              </label>
              <input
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
                  <label className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                    Preferred Date
                  </label>
                  <input
                    type="date"
                    min={new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())}
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2 text-[#202629] dark:text-[#F5F5F2]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                    Time Slot
                  </label>
                  <select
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
              <label className="block font-medium mb-1 text-[#444D52] dark:text-[#C5CDD2]">
                Requirement / Area Needed
              </label>
              <textarea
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
              <input type="checkbox" required checked={contactConsent} onChange={e => setContactConsent(e.target.checked)} className="mt-0.5 shrink-0" />
              <span>{TLC_ENQUIRY_CONTACT_CONSENT_TEXT}</span>
            </label>
            {submitError && <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">{submitError}</p>}
            <button
              type="submit"
              disabled={submitting || !contactConsent}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold transition-colors disabled:opacity-60"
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
          <a
            href={directDeskWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-semibold transition-colors"
          >
            <WhatsAppIcon className="w-4 h-4" />
            <span>WhatsApp TLC Desk (+91 9766880099)</span>
          </a>

          <div className="grid grid-cols-2 gap-2">
            {onShareWhatsApp && (
              <button
                type="button"
                onClick={onShareWhatsApp}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366]" />
                <span>Share Pitch</span>
              </button>
            )}
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] ${
                onShareWhatsApp ? '' : 'col-span-2'
              }`}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Google Maps</span>
            </a>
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
            {matchedPartners.slice(0, 30).map(broker => <div key={broker.id} className="border-t border-[#E6E3DD] dark:border-[#272E34] pt-2">
              <div className="font-semibold">{broker.name}{broker.company ? ' · ' + broker.company : ''}</div>
              <p>{broker.verificationStatus} · {broker.claimStatus === 'Approved' ? 'Claim approved' : 'Claim not approved'}</p>
              <a href={partnerShareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center min-h-11 underline">Prepare WhatsApp message</a>
            </div>)}
            {matchedPartners.length > 30 && <p>Showing the first 30 matches.</p>}
            <p>Choose the recipient manually and share only with permission. No contact or unit details are included in the message.</p>
          </div>}
        </section>
      )}
    </aside>
  );
};

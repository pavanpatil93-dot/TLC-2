import { TLC_ENQUIRY_CONTACT_CONSENT_TEXT } from '../types/tlc';
import React, { useMemo, useState } from 'react';
import {
  Award,
  Building2,
  Calendar,
  ExternalLink,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  ArchiveStatus,
  EnquiryKind,
  EnquiryStatus,
  PropertyItem,
  UserRole,
} from '../types/tlc';
import { EnquiryCoordinationPayload, tlcApi } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import { getPrimaryRoleCategory } from '../utils/permissions';
import { getListingsForAccount } from './RoleDashboardScreen';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { EnquiryFollowUpPanel, canAccessEnquiryFollowUps } from '../components/EnquiryFollowUpPanel';

interface RoleEnquiriesScreenProps {
  onOpenProperty: (property: PropertyItem) => void;
}

const STATUS_OPTIONS: ('All' | EnquiryStatus)[] = [
  'All',
  'New',
  'Site Visit Scheduled',
  'In Progress',
  'Closed',
];

export const RoleEnquiriesScreen: React.FC<RoleEnquiriesScreenProps> = ({
  onOpenProperty,
}) => {
  const {
    activeAccount,
    isStaffSession,
    properties,
    ownListingSummaries = [],
    enquiries,
    addEnquiry,
    updateEnquiryStatus,
    notify,
  } = useTlcStore();

  const roleCategory = getPrimaryRoleCategory(activeAccount.role);
  const canOpenCoordination = roleCategory === 'admin' && isStaffSession;
  const [statusFilter, setStatusFilter] = useState<'All' | EnquiryStatus>('All');
  const [query, setQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('All');
  const [kindFilter, setKindFilter] = useState<'All' | EnquiryKind>('All');
  const [sourceFilter, setSourceFilter] = useState<'All' | 'Public Share Link' | 'Authenticated Portal' | 'Unknown' | 'Broker attributed'>('All');
  const [composerOpen, setComposerOpen] = useState(false);

  const [kind, setKind] = useState<EnquiryKind>(
    roleCategory === 'broker' ? 'Co-Brokerage' : 'Site Visit'
  );
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const [propertyQuery, setPropertyQuery] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('11:30 AM');
  const [message, setMessage] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [coordinationLoadingId, setCoordinationLoadingId] = useState<string | null>(null);
  const [coordinationData, setCoordinationData] = useState<EnquiryCoordinationPayload | null>(
    null
  );

  const handleOpenCoordination = async (enquiryId: string) => {
    setCoordinationLoadingId(enquiryId);
    const res = await tlcApi.getEnquiryCoordination(enquiryId);
    setCoordinationLoadingId(null);
    if (!res.ok || !res.data?.coordination) {
      notify(res.message || 'Unable to load coordination workspace.', 'warning');
      return;
    }
    setCoordinationData(res.data.coordination);
  };

  const activeProperties = useMemo(
    () => properties.filter((p) => p.archiveStatus === ArchiveStatus.ACTIVE),
    [properties]
  );

  const ownerListingIds = useMemo(() => {
    if (roleCategory !== 'owner') return new Set<string>();
    return new Set(
      getListingsForAccount(ownListingSummaries, activeAccount.id, activeAccount.name).map(
        (p) => p.id
      )
    );
  }, [ownListingSummaries, activeAccount.id, activeAccount.name, roleCategory]);

  const accountEnquiries = useMemo(() => {
    return roleCategory === 'admin' || roleCategory === 'broker'
        ? enquiries
        : roleCategory === 'owner'
          ? enquiries.filter(
              (e) =>
                e.ownerAccountId === activeAccount.id ||
                (e.propertyId && ownerListingIds.has(e.propertyId))
            )
          : enquiries.filter((e) => e.requesterId === activeAccount.id);

  }, [enquiries, roleCategory, activeAccount.id, ownerListingIds]);
  const projectKey = (e: { projectId?: string; projectName: string; location: string }) => e.projectId?.trim() ? 'id:' + e.projectId.trim() : 'label:' + JSON.stringify([e.projectName.trim().toLowerCase(), e.location.trim().toLowerCase()]);
  const projectOptions = Array.from(new Map(accountEnquiries.map(e => [projectKey(e), { key: projectKey(e), label: `${e.projectName || 'Project not recorded'}${e.location ? ' · ' + e.location : ''}` }])).values()).sort((a, b) => a.label.localeCompare(b.label));
  const statusCounts = Object.fromEntries(STATUS_OPTIONS.map(status => [status, status === 'All' ? accountEnquiries.length : accountEnquiries.filter(e => e.status === status).length]));
  const scopedEnquiries = useMemo(() => {
    return accountEnquiries.filter((e) => {
      if (statusFilter !== 'All' && e.status !== statusFilter) return false;
      if (projectFilter !== 'All' && projectKey(e) !== projectFilter) return false;
      if (kindFilter !== 'All' && e.kind !== kindFilter) return false;
      if (sourceFilter === 'Broker attributed' && !e.referringBrokerId) return false;
      if (sourceFilter === 'Unknown' && (e.submissionChannel === 'Public Share Link' || e.submissionChannel === 'Authenticated Portal')) return false;
      if ((sourceFilter === 'Public Share Link' || sourceFilter === 'Authenticated Portal') && e.submissionChannel !== sourceFilter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${e.projectName} ${e.location} ${e.propertyCode ?? ''} ${e.requesterName} ${e.message}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accountEnquiries, statusFilter, query, projectFilter, kindFilter, sourceFilter]);
  const propertyMatches = useMemo(() => {
    const q = propertyQuery.trim().toLowerCase();
    return activeProperties.filter(p => p.id === selectedPropertyId || !q || [p.propertyCode, p.projectName, p.location].join(' ').toLowerCase().includes(q));
  }, [activeProperties, propertyQuery, selectedPropertyId]);
  const propertyOptions = propertyMatches.slice(0, 60);
  const selectedProperty = activeProperties.find(p => p.id === selectedPropertyId);
  if (selectedProperty && !propertyOptions.some(p => p.id === selectedProperty.id)) propertyOptions.unshift(selectedProperty);

  const canCreateEnquiry = roleCategory !== 'owner';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = activeProperties.find((p) => p.id === selectedPropertyId);
    if (!chosen || !message.trim() || !contactConsent || submitting) return;
    setSubmitting(true);
    try {
    const result = await addEnquiry({
      contactConsent,
      kind,
      propertyId: chosen.id,
      propertyCode: chosen.propertyCode,
      projectName: chosen.projectName,
      location: chosen.location,
      requesterId: activeAccount.id,
      requesterName: activeAccount.name,
      requesterRole: activeAccount.role,
      requesterCompany: activeAccount.company,
      ownerAccountId: chosen.submittedById,
      preferredDate: preferredDate || undefined,
      preferredTime: preferredDate ? preferredTime : undefined,
      message: message.trim(),
    });

    if (!result.ok) return;
    setSelectedPropertyId('');
    setPropertyQuery('');
    setPreferredDate('');
    setMessage('');
    setContactConsent(false);
    setComposerOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const titleByRole =
    roleCategory === 'owner'
      ? activeAccount.role === UserRole.DEVELOPER ? 'Developer Project Enquiries' : 'Enquiries Received'
      : roleCategory === 'admin'
        ? 'All Platform Enquiries'
        : roleCategory === 'broker'
          ? 'Broker Enquiries & Referrals'
          : 'My Enquiries & Site Visits';

  const subtitleByRole =
    roleCategory === 'owner'
      ? 'Inspect incoming client and broker interest on your posted listings'
      : roleCategory === 'admin'
        ? 'Monitor and update enquiry and site visit status across all roles'
        : roleCategory === 'broker'
          ? 'Submit client requirements, co-brokerage requests, and track site visits'
          : 'Send property enquiries, schedule site visits, and follow progress';

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
            {titleByRole}
          </h2>
          <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
            {subtitleByRole}
          </p>
        </div>

        {canCreateEnquiry && (
          <button
            type="button"
            onClick={() => { if (composerOpen) setContactConsent(false); setComposerOpen(v => !v); }}
            aria-expanded={composerOpen}
            className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {roleCategory === 'client' ? 'Send Enquiry / Schedule Visit' : 'New Enquiry'}
            </span>
          </button>
        )}
      </div>

      {/* Inline Composer */}
      {canCreateEnquiry && composerOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 space-y-4 text-sm"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Submit Property Enquiry or Site Visit</h3>
            <button
              type="button"
              onClick={() => { setComposerOpen(false); setContactConsent(false); }}
              className="text-xs text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1" htmlFor="enquiry-kind">Request type</label>
              <select id="enquiry-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as EnquiryKind)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
              >
                <option value="Site Visit">Site Visit</option>
                <option value="Property Enquiry">Property Enquiry</option>
                {roleCategory !== 'client' && (
                  <option value="Co-Brokerage">Co-Brokerage</option>
                )}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block font-medium mb-1" htmlFor="enquiry-property">Select property *</label>
              <input type="search" aria-label="Find property for enquiry" value={propertyQuery} onChange={e => setPropertyQuery(e.target.value)} placeholder="Search project, code or locality" className="w-full min-h-11 mb-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-base sm:text-sm" />
              <p className="mb-1 text-xs text-[#646D72] dark:text-[#9AA3A8]" role="status">{propertyMatches.length} matching properties{propertyMatches.length > 60 ? ' · Refine search to see more' : ''}</p>
              <select id="enquiry-property"
                required
                value={selectedPropertyId}
                onChange={(e) => setSelectedPropertyId(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
              >
                <option value="">Choose a property...</option>
                {propertyOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.propertyCode} — {p.projectName} ({p.location}, {p.carpetAreaSqFt} sq.ft)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1" htmlFor="enquiry-date">Preferred visit date</label>
              <input
                type="date" id="enquiry-date"
                value={preferredDate}
                onChange={(e) => setPreferredDate(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
              />
            </div>
            <div>
              <label className="block font-medium mb-1" htmlFor="enquiry-time">Preferred time (optional)</label>
              <select id="enquiry-time"
                disabled={!preferredDate}
                value={preferredTime}
                onChange={(e) => setPreferredTime(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
              >
                <option value="10:30 AM">10:30 AM</option>
                <option value="11:30 AM">11:30 AM</option>
                <option value="02:30 PM">02:30 PM</option>
                <option value="04:00 PM">04:00 PM</option>
                <option value="05:30 PM">05:30 PM</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium mb-1" htmlFor="enquiry-notes">Requirement / Notes *</label>
            <textarea id="enquiry-notes"
              required
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share seating requirement, move-in timeline, or questions for TLC desk..."
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
            />
          </div>

          <label className="flex items-start gap-3 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 text-xs leading-relaxed">
            <input className="mt-0.5 h-5 w-5 shrink-0 accent-[#E96932]" type="checkbox" required checked={contactConsent} onChange={(e) => setContactConsent(e.target.checked)} />
            <span>{TLC_ENQUIRY_CONTACT_CONSENT_TEXT}</span>
          </label>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!selectedPropertyId || !message.trim() || !contactConsent || submitting}
              className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{submitting ? 'Submitting…' : 'Submit request'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE6] dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34]">
          {STATUS_OPTIONS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              aria-pressed={statusFilter === st}
              className={`min-h-11 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === st
                  ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              {st} ({statusCounts[st]})
            </button>
          ))}
        </div>

        <div className="relative min-w-0 w-full sm:w-72">
          <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search" aria-label="Search enquiries"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search project, locality..."
            className="w-full min-h-11 pl-9 pr-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <label className="space-y-1"><span>Project</span><select value={projectFilter} onChange={e => setProjectFilter(e.target.value)} className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2"><option value="All">All projects</option>{projectOptions.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>
        <label className="space-y-1"><span>Request type</span><select value={kindFilter} onChange={e => setKindFilter(e.target.value as typeof kindFilter)} className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2"><option>All</option><option>Property Enquiry</option><option>Site Visit</option><option>Co-Brokerage</option></select></label>
        <label className="space-y-1"><span>Recorded source</span><select value={sourceFilter} onChange={e => setSourceFilter(e.target.value as typeof sourceFilter)} className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2"><option>All</option><option>Public Share Link</option><option>Authenticated Portal</option><option value="Unknown">Channel not recorded</option><option>Broker attributed</option></select></label>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">{[['Matching records', scopedEnquiries.length], ['Visit requests', scopedEnquiries.filter(e => e.kind === 'Site Visit').length], ['Scheduled status', scopedEnquiries.filter(e => e.status === 'Site Visit Scheduled').length], ['Broker attributed', scopedEnquiries.filter(e => Boolean(e.referringBrokerId)).length]].map(([label, count]) => <div key={label} className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3"><p className="text-[#646D72] dark:text-[#9AA3A8]">{label}</p><p className="mt-1 text-base font-semibold tabular-nums">{count}</p></div>)}</div>
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Counts reflect loaded, role-scoped records and selected filters. Scheduled status does not confirm a completed visit. Recorded attribution is read-only here; no billing or commission is calculated.</p>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span role="status" aria-live="polite">{scopedEnquiries.length} of {accountEnquiries.length} enquiries</span>{(query || statusFilter !== 'All' || projectFilter !== 'All' || kindFilter !== 'All' || sourceFilter !== 'All') && <button type="button" onClick={() => { setQuery(''); setStatusFilter('All'); setProjectFilter('All'); setKindFilter('All'); setSourceFilter('All'); }} className="min-h-11 px-3 font-semibold text-[#B84514] dark:text-[#F48A5D]">Clear filters</button>}</div>
      {/* Enquiries List */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
        {scopedEnquiries.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <MessageSquare className="w-6 h-6 text-[#737C82] mx-auto" />
            <p className="text-sm font-medium text-[#202629] dark:text-[#F5F5F2]">
              {accountEnquiries.length > 0 ? 'No matching enquiries' : 'No enquiries recorded yet'}
            </p>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              {accountEnquiries.length > 0 ? 'Try a different search or status filter.' : canCreateEnquiry
                ? 'Create a new property enquiry or request a site visit to get started.'
                : 'Incoming enquiries on your listings will appear here automatically.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {scopedEnquiries.map((enq) => {
              const linkedProp = enq.propertyId
                ? properties.find((p) => p.id === enq.propertyId)
                : undefined;

              return (
                <div
                  key={enq.id}
                  className="p-3 sm:p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      <span>{enq.projectName}</span>
                      {enq.propertyCode && (
                        <span className="font-mono-num text-xs text-[#646D72] dark:text-[#9AA3A8]">
                          · {enq.propertyCode}
                        </span>
                      )}
                      {(
                        <span className="px-2 py-0.5 rounded bg-[#F4F2EE] dark:bg-[#20272C] text-[10px] font-semibold text-[#525A5F] dark:text-[#C5CDD2]">
                          {enq.submissionChannel || 'Channel not recorded'}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {enq.kind} · {enq.location}
                      {roleCategory === 'admin'
                        ? ` · ${enq.requesterName} (${enq.requesterRole})${enq.requesterPhone ? ` · ${enq.requesterPhone}` : ''}`
                        : roleCategory === 'owner'
                          ? ` · ${enq.requesterRole}`
                          : ''}
                      {enq.preferredDate ? ` · Visit ${enq.preferredDate}` : ''}
                      {enq.preferredTime ? ` at ${enq.preferredTime}` : ''}
                    </div>

                    {(enq.referringBrokerName || enq.referringBrokerId) && (
                      <div className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#B84514] dark:text-[#F48A5D]">
                        <Award className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Recorded partner attribution{enq.referringBrokerName ? ': ' + enq.referringBrokerName : ''}
                          {enq.referringBrokerCompany ? ` (${enq.referringBrokerCompany})` : ''}
                          {enq.referringBrokerRera ? ` · RERA ${enq.referringBrokerRera}` : ''}
                        </span>
                      </div>
                    )}

                    <p className="text-xs text-[#444D52] dark:text-[#C5CDD2] pt-0.5">
                      {enq.message}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {canOpenCoordination && (
                      <button
                        type="button"
                        disabled={coordinationLoadingId === enq.id}
                        onClick={() => void handleOpenCoordination(enq.id)}
                        className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          {coordinationLoadingId === enq.id
                            ? 'Loading...'
                            : 'Visit Coordination'}
                        </span>
                      </button>
                    )}

                    {linkedProp && (
                      <button
                        type="button"
                        onClick={() => onOpenProperty(linkedProp)}
                        className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                      >
                        View Property
                      </button>
                    )}

                    {roleCategory === 'admin' || (roleCategory === 'owner' && enq.ownerAccountId === activeAccount.id) ? (
                      <select
                        aria-label={`Status for enquiry ${enq.id}`}
                        value={enq.status}
                        onChange={(e) =>
                          updateEnquiryStatus(enq.id, e.target.value as EnquiryStatus)
                        }
                        className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 text-sm font-medium"
                      >
                        <option value="New">New</option>
                        <option value="Site Visit Scheduled">Site Visit Scheduled</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Closed">Closed</option>
                      </select>
                    ) : (
                      <span className="text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap">
                        {enq.status}
                      </span>
                    )}
                  </div>
                  <EnquiryFollowUpPanel
                    enquiryId={enq.id}
                    enabled={canAccessEnquiryFollowUps(activeAccount.role, isStaffSession)}
                    accountKey={`${activeAccount.id}:${activeAccount.role}`}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Admin Visit Coordination Desk Modal */}
      {canOpenCoordination && coordinationData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setCoordinationData(null)}
            aria-hidden="true"
          />
          <div role="dialog" aria-modal="true" aria-label="Admin visit coordination desk" className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#14191D] shadow-2xl">
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 px-5 py-4 border-b border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#E96932]">
                  Admin Site Visit &amp; Deal Coordination Desk
                </div>
                <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2] mt-0.5">
                  {coordinationData.propertySummary}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  <span className="font-mono-num">
                    Unit: <strong>{coordinationData.unitNumber || '—'}</strong>
                  </span>
                  <span className="font-mono-num">
                    Source: {coordinationData.sourceRef || 'Master Sheet'}
                  </span>
                  <span>Status: {coordinationData.status}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCoordinationData(null)}
                aria-label="Close coordination desk"
                className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#232A30]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {/* Owner Contact */}
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-sm text-[#202629] dark:text-[#F5F5F2]">
                    <Building2 className="w-4 h-4 text-[#E96932]" />
                    <span>Property Owner Contact</span>
                  </div>
                  {coordinationData.ownerContact?.whatsappUrl && (
                    <a
                      href={coordinationData.ownerContact.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-[#25D366] text-[#111B21] font-semibold hover:opacity-95"
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5" />
                      <span>WhatsApp Owner</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {coordinationData.ownerContact ? (
                  <>
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {coordinationData.ownerContact.name}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                        <Phone className="w-3 h-3" />
                        {coordinationData.ownerContact.phone || 'Not on file'}
                      </span>
                    </div>
                    <pre className="whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed p-3 rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#ECE9E3] dark:border-[#252C32] text-[#444D52] dark:text-[#C5CDD2]">
                      {coordinationData.ownerContact.messagePreview}
                    </pre>
                  </>
                ) : (
                  <div className="text-[#646D72] dark:text-[#9AA3A8]">
                    No direct owner phone available on this property record.
                  </div>
                )}
              </div>

              {/* Source Broker Contact */}
              {coordinationData.sourceBrokerContact && (
                <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-sm text-[#202629] dark:text-[#F5F5F2]">
                      <Users className="w-4 h-4 text-[#E96932]" />
                      <span>Source Listing Broker</span>
                    </div>
                    {coordinationData.sourceBrokerContact.whatsappUrl && (
                      <a
                        href={coordinationData.sourceBrokerContact.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-[#25D366] text-[#111B21] font-semibold hover:opacity-95"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                        <span>WhatsApp Source Broker</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-semibold">
                      {coordinationData.sourceBrokerContact.name}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                      <Phone className="w-3 h-3" />
                      {coordinationData.sourceBrokerContact.phone || 'Not on file'}
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed p-3 rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#ECE9E3] dark:border-[#252C32] text-[#444D52] dark:text-[#C5CDD2]">
                    {coordinationData.sourceBrokerContact.messagePreview}
                  </pre>
                </div>
              )}

              {/* Referring Partner Attribution */}
              {coordinationData.referringBroker && (
                <div className="rounded-xl border border-[#E96932]/35 bg-[#FFF8F5] dark:bg-[#1F1815] p-4 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-sm text-[#202629] dark:text-[#F5F5F2]">
                    <Award className="w-4 h-4 text-[#E96932]" />
                    <span>HMAC-Verified Referring Channel Partner</span>
                  </div>
                  <div className="text-xs text-[#444D52] dark:text-[#C5CDD2]">
                    <strong>{coordinationData.referringBroker.name}</strong>
                    {coordinationData.referringBroker.company
                      ? ` · ${coordinationData.referringBroker.company}`
                      : ''}
                    {coordinationData.referringBroker.reraNumber
                      ? ` · RERA ${coordinationData.referringBroker.reraNumber}`
                      : ''}
                  </div>
                </div>
              )}

              {/* Client Contact */}
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-sm text-[#202629] dark:text-[#F5F5F2]">
                    <Calendar className="w-4 h-4 text-[#E96932]" />
                    <span>Enquiring Client</span>
                  </div>
                  {coordinationData.clientContact.whatsappUrl && (
                    <a
                      href={coordinationData.clientContact.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-[#25D366] text-[#111B21] font-semibold hover:opacity-95"
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5" />
                      <span>WhatsApp Client</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <span className="font-semibold">{coordinationData.clientContact.name}</span>
                  {coordinationData.clientContact.phone && (
                    <span className="inline-flex items-center gap-1 font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                      <Phone className="w-3 h-3" />
                      {coordinationData.clientContact.phone}
                    </span>
                  )}
                  {coordinationData.clientContact.email && (
                    <span className="text-[#646D72] dark:text-[#9AA3A8]">
                      {coordinationData.clientContact.email}
                    </span>
                  )}
                  {(coordinationData.clientContact.preferredDate ||
                    coordinationData.clientContact.preferredTime) && (
                    <span className="text-[#B84514] dark:text-[#F48A5D] font-medium">
                      Visit: {coordinationData.clientContact.preferredDate || 'Flexible'}{' '}
                      {coordinationData.clientContact.preferredTime || ''}
                    </span>
                  )}
                </div>
                <pre className="whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed p-3 rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#ECE9E3] dark:border-[#252C32] text-[#444D52] dark:text-[#C5CDD2]">
                  {coordinationData.clientContact.messagePreview}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

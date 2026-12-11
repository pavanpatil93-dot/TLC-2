import React, { useMemo, useState } from 'react';
import { Calendar, MessageSquare, Plus, Search } from 'lucide-react';
import {
  ArchiveStatus,
  EnquiryKind,
  EnquiryStatus,
  PropertyItem,
} from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { getPrimaryRoleCategory } from '../utils/permissions';
import { getListingsForAccount } from './RoleDashboardScreen';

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
    properties,
    enquiries,
    addEnquiry,
    updateEnquiryStatus,
  } = useTlcStore();

  const roleCategory = getPrimaryRoleCategory(activeAccount.role);
  const [statusFilter, setStatusFilter] = useState<'All' | EnquiryStatus>('All');
  const [query, setQuery] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);

  const [kind, setKind] = useState<EnquiryKind>(
    roleCategory === 'broker' ? 'Co-Brokerage' : 'Site Visit'
  );
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('11:00 AM');
  const [message, setMessage] = useState('');

  const activeProperties = useMemo(
    () => properties.filter((p) => p.archiveStatus === ArchiveStatus.ACTIVE),
    [properties]
  );

  const ownerListingIds = useMemo(() => {
    if (roleCategory !== 'owner') return new Set<string>();
    return new Set(
      getListingsForAccount(activeProperties, activeAccount.id, activeAccount.name).map(
        (p) => p.id
      )
    );
  }, [activeProperties, activeAccount.id, activeAccount.name, roleCategory]);

  const scopedEnquiries = useMemo(() => {
    const base =
      roleCategory === 'admin'
        ? enquiries
        : roleCategory === 'owner'
          ? enquiries.filter(
              (e) =>
                e.ownerAccountId === activeAccount.id ||
                (e.propertyId && ownerListingIds.has(e.propertyId))
            )
          : enquiries.filter((e) => e.requesterId === activeAccount.id);

    return base.filter((e) => {
      if (statusFilter !== 'All' && e.status !== statusFilter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${e.projectName} ${e.location} ${e.propertyCode ?? ''} ${e.requesterName} ${e.message}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enquiries, roleCategory, activeAccount.id, ownerListingIds, statusFilter, query]);

  const canCreateEnquiry = roleCategory !== 'owner';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = activeProperties.find((p) => p.id === selectedPropertyId);
    if (!chosen || !message.trim()) return;

    addEnquiry({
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

    setSelectedPropertyId('');
    setPreferredDate('');
    setMessage('');
    setComposerOpen(false);
  };

  const titleByRole =
    roleCategory === 'owner'
      ? 'Enquiries Received'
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
    <div className="space-y-5">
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
            onClick={() => setComposerOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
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
          className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Submit Property Enquiry or Site Visit</h3>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="text-xs text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Request Type</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as EnquiryKind)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              >
                <option value="Site Visit">Site Visit</option>
                <option value="Property Enquiry">Property Enquiry</option>
                {roleCategory !== 'client' && (
                  <option value="Co-Brokerage">Co-Brokerage</option>
                )}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block font-medium mb-1">Select Property *</label>
              <select
                required
                value={selectedPropertyId}
                onChange={(e) => setSelectedPropertyId(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              >
                <option value="">Choose a property...</option>
                {activeProperties.slice(0, 60).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.propertyCode} — {p.projectName} ({p.location}, {p.carpetAreaSqFt} sq.ft)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Preferred Visit Date</label>
              <input
                type="date"
                value={preferredDate}
                onChange={(e) => setPreferredDate(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Preferred Time Slot</label>
              <select
                value={preferredTime}
                onChange={(e) => setPreferredTime(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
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
            <label className="block font-medium mb-1">Requirement / Notes *</label>
            <textarea
              required
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share seating requirement, move-in timeline, or questions for TLC desk..."
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Submit Request</span>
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
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === st
                  ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="relative min-w-[220px] flex-1 sm:flex-initial">
          <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search project, locality..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs"
          />
        </div>
      </div>

      {/* Enquiries List */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
        {scopedEnquiries.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <MessageSquare className="w-6 h-6 text-[#737C82] mx-auto" />
            <p className="text-sm font-medium text-[#202629] dark:text-[#F5F5F2]">
              No matching enquiries found
            </p>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              {canCreateEnquiry
                ? 'Create a new property enquiry or schedule a site visit to get started.'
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
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      <span>{enq.projectName}</span>
                      {enq.propertyCode && (
                        <span className="font-mono-num text-xs text-[#646D72] dark:text-[#9AA3A8]">
                          · {enq.propertyCode}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {enq.kind} · {enq.location}
                      {roleCategory === 'admin'
                        ? ` · ${enq.requesterName} (${enq.requesterRole})`
                        : roleCategory === 'owner'
                          ? ` · Verified ${enq.requesterRole}`
                          : ''}
                      {enq.preferredDate ? ` · Visit ${enq.preferredDate}` : ''}
                      {enq.preferredTime ? ` at ${enq.preferredTime}` : ''}
                    </div>

                    <p className="text-xs text-[#444D52] dark:text-[#C5CDD2] pt-0.5">
                      {enq.message}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {linkedProp && (
                      <button
                        type="button"
                        onClick={() => onOpenProperty(linkedProp)}
                        className="px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                      >
                        View Property
                      </button>
                    )}

                    {roleCategory === 'admin' || roleCategory === 'owner' ? (
                      <select
                        aria-label={`Status for enquiry ${enq.id}`}
                        value={enq.status}
                        onChange={(e) =>
                          updateEnquiryStatus(enq.id, e.target.value as EnquiryStatus)
                        }
                        className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-xs font-medium"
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
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

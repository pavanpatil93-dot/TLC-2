import React, { useMemo, useState } from 'react';
import { PhoneCall, PhoneIncoming, PhoneMissed, PhoneOutgoing, Plus, Search, X } from 'lucide-react';
import { AvailabilityStatus, CrmCallRecord } from '../types/tlc';
import { maskPhoneNumber } from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';

export const CallIntelligenceScreen: React.FC = () => {
  const {
    calls,
    leads,
    properties,
    triageCall,
    addCallRecord,
    upsertLead,
    updatePropertyAvailability,
    canRevealPhones,
    currentEmployee,
  } = useTlcStore();

  const [tab, setTab] = useState<'Unlogged' | 'Logged' | 'Ignored'>('Unlogged');
  const [search, setSearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'All' | CrmCallRecord['direction']>('All');
  const [triagingCall, setTriagingCall] = useState<CrmCallRecord | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Triage form state
  const [linkedType, setLinkedType] =
    useState<NonNullable<CrmCallRecord['linkedType']>>('Client Lead');
  const [linkedId, setLinkedId] = useState('');
  const [notes, setNotes] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [updatePropStatus, setUpdatePropStatus] = useState<AvailabilityStatus | ''>('');

  // Add manual call state
  const [callerName, setCallerName] = useState('');
  const [callerPhone, setCallerPhone] = useState('');
  const [direction, setDirection] = useState<CrmCallRecord['direction']>('Incoming');
  const [callNotes, setCallNotes] = useState('');
  const [durationSeconds, setDurationSeconds] = useState('');

  const filteredCalls = useMemo(() => {
    const q = search.trim().toLowerCase();
    return calls.filter((c) => {
      if (c.status !== tab || (directionFilter !== 'All' && c.direction !== directionFilter)) return false;
      if (q) {
        const hay = `${c.callerName} ${canRevealPhones ? c.phone : ''} ${c.notes} ${c.linkedLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [calls, tab, search, directionFilter, canRevealPhones]);

  const openTriage = (call: CrmCallRecord) => {
    setTriagingCall(call);
    setLinkedType(call.linkedType ?? 'Client Lead');
    setLinkedId(call.linkedId ?? '');
    setNotes(call.notes);
    setFollowUpDate(call.followUpDate ?? '');
    setUpdatePropStatus('');
  };

  const handleSaveTriage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!triagingCall) return;

    let linkedLabel = linkedId && linkedType === triagingCall.linkedType && linkedId === triagingCall.linkedId ? triagingCall.linkedLabel : undefined;
    if (linkedType === 'Client Lead' && linkedId) {
      const lead = leads.find((l) => l.id === linkedId);
      if (lead) linkedLabel = `${lead.id} · ${lead.name}`;
    } else if (linkedType === 'Property Owner' && linkedId) {
      const prop = properties.find((p) => p.id === linkedId);
      if (prop) {
        linkedLabel = `${prop.propertyCode} · ${prop.projectName}`;
        if (updatePropStatus) {
          updatePropertyAvailability(prop.id, updatePropStatus);
        }
      }
    }

    triageCall(triagingCall.id, {
      status: 'Logged',
      linkedType,
      linkedId: linkedId || undefined,
      linkedLabel,
      notes,
      followUpDate: followUpDate || undefined,
    });
    setTriagingCall(null);
  };

  const handleConvertUnknownToLead = (call: CrmCallRecord) => {
    const today = new Date().toISOString().slice(0, 10);
    const id = `CRM-${Date.now().toString().slice(-5)}`;
    upsertLead({
      id,
      name: call.callerName || `Inbound Caller (${call.phone.slice(-4)})`,
      phone: call.phone,
      clientType: 'Direct Client',
      segment: 'Commercial',
      requirement: 'Inbound Call Enquiry',
      propertyType: 'Office',
      transaction: 'Lease',
      location: 'Kharadi',
      budget: '',
      status: 'New',
      nextFollowUp: today,
      notes: call.notes,
      assignedTo: currentEmployee.name,
      source: 'Call Intelligence Queue',
      priority: 'Medium',
      createdAt: today,
      shortlistedPropertyIds: [],
      activities: [
        {
          id: `act-${Date.now()}`,
          timestamp: call.timestamp,
          type: 'Call',
          summary: call.notes || 'Converted from missed/inbound call.',
          actor: currentEmployee.name,
        },
      ],
    });
    triageCall(call.id, {
      status: 'Logged',
      linkedType: 'Client Lead',
      linkedId: id,
      linkedLabel: `${id} · Converted Lead`,
    });
  };

  const handleAddManualCall = (e: React.FormEvent) => {
    e.preventDefault();
    if (!callerName.trim() || !callerPhone.trim()) return;
    const duration = direction === 'Missed' ? 0 : Number(durationSeconds);
    if (direction !== 'Missed' && (!/^\d+$/.test(durationSeconds.trim()) || !Number.isSafeInteger(duration) || duration < 0)) return;
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    addCallRecord({
      callerName: callerName.trim(),
      phone: callerPhone.trim(),
      direction,
      timestamp: stamp,
      durationSec: duration,
      status: 'Unlogged',
      notes: callNotes.trim(),
    });
    setCallerName('');
    setCallerPhone('');
    setCallNotes('');
    setDurationSeconds('');
    setAddOpen(false);
    setTab('Unlogged');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] w-fit">
          {(['Unlogged', 'Logged', 'Ignored'] as const).map((t) => {
            const count = calls.filter((c) => c.status === t).length;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                aria-pressed={tab === t}
                className={`min-h-11 px-3 rounded-md text-xs font-medium ${
                  tab === t
                    ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                    : 'text-[#646D72] dark:text-[#9AA3A8]'
                }`}
              >
                {t} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search call records"
              placeholder={canRevealPhones ? "Search caller, phone, notes..." : "Search caller, notes..."}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1 min-h-11 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log Call</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2"><div role="group" aria-label="Call direction" className="flex flex-wrap gap-2">{(['All', 'Incoming', 'Outgoing', 'Missed'] as const).map((filter) => <button key={filter} type="button" aria-pressed={directionFilter === filter} onClick={() => setDirectionFilter(filter)} className={`min-h-11 px-3 rounded-lg border text-xs font-medium ${directionFilter === filter ? 'border-[#E96932] text-[#B84514] dark:text-[#F48A5D]' : 'border-[#DCD8D0] dark:border-[#2F373D]'}`}>{filter}</button>)}</div><span role="status" className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{filteredCalls.length} records</span></div>
      {/* Call List */}
      {filteredCalls.length === 0 ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-12 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
          No {tab.toLowerCase()} calls in this queue.
        </div>
      ) : (
        <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30] rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
          {filteredCalls.map((c) => {
            const DirIcon =
              c.direction === 'Incoming'
                ? PhoneIncoming
                : c.direction === 'Outgoing'
                  ? PhoneOutgoing
                  : PhoneMissed;
            return (
              <div
                key={c.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] shrink-0">
                    <DirIcon
                      className={`w-4 h-4 ${
                        c.direction === 'Missed' ? 'text-[#DC2626]' : 'text-[#E96932]'
                      }`}
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{c.callerName}</span>
                      <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                        {maskPhoneNumber(c.phone, canRevealPhones)}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
                      {c.timestamp} · {c.direction} ·{' '}
                      {c.direction === 'Missed' ? 'Missed' : c.durationSec > 0 ? `${Math.floor(c.durationSec / 60)}m ${c.durationSec % 60}s` : '0s / not recorded'}
                    </div>
                    {c.linkedLabel && (
                      <div className="mt-1 font-medium text-[#16A34A]">
                        Linked: {c.linkedType} — {c.linkedLabel}
                      </div>
                    )}
                    {c.followUpDate && <p className="mt-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">Follow-up: {c.followUpDate}</p>}
                    {c.notes && (
                      <p className="mt-1 text-[#444D52] dark:text-[#B4BDC2]">{c.notes}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  {c.status === 'Unlogged' && (
                    <>
                      <button
                        type="button"
                        onClick={() => openTriage(c)}
                        className="min-h-11 px-3 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
                      >
                        Smart Triage
                      </button>
                      {!c.linkedId && (
                        <button
                          type="button"
                          onClick={() => handleConvertUnknownToLead(c)}
                          className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
                        >
                          Create Lead
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triageCall(c.id, { status: 'Ignored' })}
                        className="px-2.5 py-1.5 rounded-lg text-[#646D72] hover:text-[#DC2626]"
                      >
                        Ignore
                      </button>
                    </>
                  )}
                  {c.status !== 'Unlogged' && (
                    <button
                      type="button"
                      onClick={() => openTriage(c)}
                      className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
                    >
                      Edit Link
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Post-Call Triage Modal */}
      {triagingCall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="fixed inset-0 bg-black/45" onClick={() => setTriagingCall(null)} />
          <form
            onSubmit={handleSaveTriage}
            className="relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h3 className="text-base font-bold flex items-center gap-1.5">
                <PhoneCall className="w-4 h-4 text-[#E96932]" />
                <span>Post-Call Triage</span>
              </h3>
              <button type="button" onClick={() => setTriagingCall(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <div className="font-semibold">{triagingCall.callerName}</div>
              <div className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                {maskPhoneNumber(triagingCall.phone, canRevealPhones)} · {triagingCall.timestamp}
              </div>
            </div>

            <div>
              <label className="block font-medium mb-1">Link Call To</label>
              <select
                value={linkedType}
                onChange={(e) => {
                  setLinkedType(e.target.value as NonNullable<CrmCallRecord['linkedType']>);
                  setLinkedId('');
                  setUpdatePropStatus('');
                }}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              >
                <option value="Client Lead">Client Lead</option>
                <option value="Property Owner">Property Owner</option>
                <option value="Broker">Broker / CP</option>
                <option value="Tenant">Active Tenant</option>
                <option value="Developer POC">Developer POC</option>
                <option value="Ops / Vendor">Ops / Vendor</option>
              </select>
            </div>

            {linkedType === 'Client Lead' && (
              <div>
                <label className="block font-medium mb-1">Select CRM Lead</label>
                <select
                  value={linkedId}
                  onChange={(e) => setLinkedId(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="">-- Choose Lead --</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.id} · {l.name} ({l.location})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {linkedType === 'Property Owner' && (
              <>
                <div>
                  <label className="block font-medium mb-1">Select Property Unit</label>
                  <select
                    value={linkedId}
                    onChange={(e) => { setLinkedId(e.target.value); setUpdatePropStatus(''); }}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  >
                    <option value="">-- Choose Unit --</option>
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.propertyCode} · {p.projectName} ({p.unitNumber || '-'})
                      </option>
                    ))}
                  </select>
                </div>
                {linkedId && (
                  <div>
                    <label className="block font-medium mb-1">
                      Update Owner Availability (optional)
                    </label>
                    <select
                      value={updatePropStatus}
                      onChange={(e) =>
                        setUpdatePropStatus(e.target.value as AvailabilityStatus | '')
                      }
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                    >
                      <option value="">Keep current status</option>
                      <option value={AvailabilityStatus.AVAILABLE}>Available</option>
                      <option value={AvailabilityStatus.LEASED}>Leased</option>
                      <option value={AvailabilityStatus.SOLD}>Sold</option>
                      <option value={AvailabilityStatus.UNDER_NEGOTIATION}>
                        Under Negotiation
                      </option>
                    </select>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block font-medium mb-1">Call Outcome Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2.5"
              />
            </div>

            <div>
              <label className="block font-medium mb-1">Follow-Up Date</label>
              <input
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTriagingCall(null)}
                className="px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
              >
                Save Call Log
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Manual Call Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="fixed inset-0 bg-black/45" onClick={() => setAddOpen(false)} />
          <form
            onSubmit={handleAddManualCall}
            className="relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h3 className="text-base font-bold">Record Call</h3>
              <button type="button" onClick={() => setAddOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-medium mb-1">Caller Name *</label>
              <input
                type="text"
                required
                value={callerName}
                onChange={(e) => setCallerName(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Phone *</label>
                <input
                  type="tel"
                  required
                  value={callerPhone}
                  onChange={(e) => setCallerPhone(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Direction</label>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as CrmCallRecord['direction'])}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="Incoming">Incoming</option>
                  <option value="Outgoing">Outgoing</option>
                  <option value="Missed">Missed</option>
                </select>
              </div>
            </div>
            {direction !== 'Missed' && <div><label htmlFor="call-duration" className="block font-medium mb-1">Actual duration (seconds) *</label><input id="call-duration" type="number" min="0" step="1" required value={durationSeconds} onChange={(e) => setDurationSeconds(e.target.value)} className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3" /></div>}
            <div>
              <label className="block font-medium mb-1">Notes</label>
              <textarea
                rows={2}
                value={callNotes}
                onChange={(e) => setCallNotes(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2.5"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
              >
                Add to Triage
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

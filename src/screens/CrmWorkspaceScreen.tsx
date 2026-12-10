import React, { useMemo, useState } from 'react';
import { Calendar, Plus, Search, Share2, Sparkles, X } from 'lucide-react';
import {
  CrmActivity,
  CrmClientType,
  CrmLead,
  CrmStage,
  PropertyItem,
} from '../types/tlc';
import {
  formatIndianCurrency,
  isRentalTab,
  maskPhoneNumber,
  parseCurrencyInput,
  primaryAmountForProperty,
} from '../utils/calculations';
import { matchPropertiesForLead } from '../utils/matching';
import { useTlcStore } from '../store/useTlcStore';

interface CrmWorkspaceScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

const CRM_STAGES: CrmStage[] = [
  'New',
  'Contacted',
  'Exploring Market',
  'Details Shared',
  'Site Visit Pending',
  'Site Visit Done',
  'Negotiation',
  'Closed Won',
  'Closed Lost',
];

export const CrmWorkspaceScreen: React.FC<CrmWorkspaceScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    leads,
    properties,
    upsertLead,
    updateLeadStage,
    addLeadActivity,
    upsertDeal,
    currentEmployee,
    canRevealPhones,
    setRoute,
  } = useTlcStore();

  const [segmentFilter, setSegmentFilter] = useState<'All' | 'Commercial' | 'Residential'>('All');
  const [stageFilter, setStageFilter] = useState<CrmStage | 'All'>('All');
  const [search, setSearch] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Activity form
  const [actType, setActType] = useState<CrmActivity['type']>('Call');
  const [actSummary, setActSummary] = useState('');

  // New lead form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [clientType, setClientType] = useState<CrmClientType>('Direct Client');
  const [segment, setSegment] = useState<'Commercial' | 'Residential'>('Commercial');
  const [transaction, setTransaction] = useState<'Lease' | 'Sale' | 'Pre-Leased'>('Lease');
  const [requirement, setRequirement] = useState('');
  const [location, setLocation] = useState('Kharadi');
  const [budget, setBudget] = useState('');
  const [carpetSqFt, setCarpetSqFt] = useState('');
  const [priority, setPriority] = useState<'High' | 'Medium' | 'Low'>('High');
  const [notes, setNotes] = useState('');

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (segmentFilter !== 'All' && l.segment !== segmentFilter) return false;
      if (stageFilter !== 'All' && l.status !== stageFilter) return false;
      if (q) {
        const hay = `${l.name} ${l.requirement} ${l.location} ${l.notes} ${l.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, segmentFilter, stageFilter, search]);

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) ?? null,
    [leads, selectedLeadId]
  );

  const matchedForSelected = useMemo(() => {
    if (!selectedLead) return [];
    return matchPropertiesForLead(properties, selectedLead).slice(0, 6);
  }, [selectedLead, properties]);

  const handleAddLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !requirement.trim()) return;
    const today = new Date().toISOString().slice(0, 10);
    const parsedBudget = parseCurrencyInput(budget) ?? undefined;
    const newLead: CrmLead = {
      id: `CRM-${Date.now().toString().slice(-5)}`,
      name: name.trim(),
      phone: phone.trim(),
      clientType,
      segment,
      requirement: requirement.trim(),
      propertyType: segment === 'Commercial' ? 'Office' : 'Apartment',
      transaction,
      location: location.trim(),
      budget: budget.trim(),
      budgetNumeric: parsedBudget,
      carpetSqFt: carpetSqFt ? Number(carpetSqFt) : undefined,
      status: 'New',
      nextFollowUp: today,
      notes: notes.trim(),
      assignedTo: currentEmployee.name,
      source: 'Manual Entry',
      priority,
      createdAt: today,
      shortlistedPropertyIds: [],
      activities: [
        {
          id: `act-${Date.now()}`,
          timestamp: `${today} 10:00`,
          type: 'Note',
          summary: 'Lead created in CRM Workspace.',
          actor: currentEmployee.name,
        },
      ],
    };
    upsertLead(newLead);
    setName('');
    setPhone('');
    setRequirement('');
    setBudget('');
    setCarpetSqFt('');
    setNotes('');
    setAddOpen(false);
    setSelectedLeadId(newLead.id);
  };

  const handlePushToPipeline = (lead: CrmLead) => {
    const matchedProp = matchedForSelected[0]?.property;
    const dealValue =
      (matchedProp ? primaryAmountForProperty(matchedProp) : lead.budgetNumeric) || 100_000;
    const isLease = lead.transaction === 'Lease';
    const brokerage = isLease ? dealValue : dealValue * 0.02;

    upsertDeal({
      id: `DEAL-${Date.now().toString().slice(-4)}`,
      leadId: lead.id,
      clientName: lead.name,
      propertyId: matchedProp?.id,
      propertyCode: matchedProp?.propertyCode || 'TBD',
      projectName: matchedProp?.projectName || `${lead.location} Mandate`,
      location: matchedProp?.location || lead.location,
      transaction: isLease ? 'Lease' : 'Sale',
      dealValue,
      brokerageAmount: Math.round(brokerage),
      gstIncluded: true,
      stage: 'LOI / Token',
      expectedCloseDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      ownerName: matchedProp?.ownerName || 'Owner TBD',
      assignedTo: lead.assignedTo || currentEmployee.name,
      notes: `Promoted from CRM lead ${lead.id}: ${lead.requirement}`,
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    setSelectedLeadId(null);
    setRoute('pipeline');
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
            {(['All', 'Commercial', 'Residential'] as const).map((seg) => (
              <button
                key={seg}
                type="button"
                onClick={() => setSegmentFilter(seg)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                  segmentFilter === seg
                    ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                    : 'text-[#646D72] dark:text-[#9AA3A8]'
                }`}
              >
                {seg}
              </button>
            ))}
          </div>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as CrmStage | 'All')}
            className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-xs"
          >
            <option value="All">All Stages ({leads.length})</option>
            {CRM_STAGES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search client, requirement, location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Lead</span>
          </button>
        </div>
      </div>

      {/* Leads Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredLeads.map((lead) => (
          <article
            key={lead.id}
            onClick={() => setSelectedLeadId(lead.id)}
            className="cursor-pointer rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#C8C2B8] dark:hover:border-[#3A444C] flex flex-col justify-between space-y-3"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-[#646D72] dark:text-[#9AA3A8]">
                <span className="font-mono-num">
                  {lead.id} · {lead.segment}
                </span>
                <span
                  className={`font-semibold ${
                    lead.priority === 'High'
                      ? 'text-[#DC2626]'
                      : lead.priority === 'Medium'
                        ? 'text-[#D97706]'
                        : 'text-[#646D72]'
                  }`}
                >
                  {lead.priority} Priority
                </span>
              </div>
              <h3 className="mt-1 text-[15px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                {lead.name}
              </h3>
              <p className="mt-0.5 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                {lead.requirement} · {lead.location}
              </p>
              <p className="mt-2 text-xs text-[#525A5F] dark:text-[#A5AEB4] line-clamp-2">
                {lead.notes || 'No extra notes logged.'}
              </p>
            </div>

            <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] flex items-center justify-between text-xs">
              <span className="font-mono-num font-semibold">
                {lead.budgetNumeric
                  ? formatIndianCurrency(lead.budgetNumeric, lead.transaction === 'Lease')
                  : lead.budget || 'Budget Flexible'}
              </span>
              <span className="text-[#525A5F] dark:text-[#A5AEB4]">{lead.status}</span>
            </div>
          </article>
        ))}
      </div>

      {/* Lead Profile Drawer */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex justify-end no-print">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setSelectedLeadId(null)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-full max-w-2xl h-full overflow-y-auto bg-white dark:bg-[#171C20] border-l border-[#E6E3DD] dark:border-[#272E34] p-6 space-y-6">
            <div className="flex items-start justify-between pb-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <div className="text-xs font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                  {selectedLead.id} · {selectedLead.clientType} · {selectedLead.segment}
                </div>
                <h2 className="mt-1 text-xl font-bold">{selectedLead.name}</h2>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
                  Phone: <span className="font-mono-num">{maskPhoneNumber(selectedLead.phone, canRevealPhones)}</span> · Assigned to {selectedLead.assignedTo || 'Unassigned'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLeadId(null)}
                className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Stage Selector & Push to Deal Pipeline */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8]">
                  CRM Stage
                </span>
                <button
                  type="button"
                  onClick={() => handlePushToPipeline(selectedLead)}
                  className="px-3 py-1.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                >
                  Promote to Deal Pipeline
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CRM_STAGES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => updateLeadStage(selectedLead.id, st)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                      selectedLead.status === st
                        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                        : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Requirement Brief */}
            <div className="p-4 rounded-xl bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] text-xs space-y-1.5">
              <div className="font-semibold text-sm">{selectedLead.requirement}</div>
              <div>
                Target Locations: <strong>{selectedLead.location}</strong> · Budget:{' '}
                <strong className="font-mono-num">
                  {selectedLead.budgetNumeric
                    ? formatIndianCurrency(
                        selectedLead.budgetNumeric,
                        selectedLead.transaction === 'Lease'
                      )
                    : selectedLead.budget || 'Flexible'}
                </strong>
              </div>
              <div className="text-[#525A5F] dark:text-[#A5AEB4]">{selectedLead.notes}</div>
              {selectedLead.nextFollowUp && (
                <div className="inline-flex items-center gap-1 text-[#D97706] font-medium pt-1">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Next Follow-up: {selectedLead.nextFollowUp}</span>
                </div>
              )}
            </div>

            {/* Auto-Matched Inventory */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#E96932]" />
                  <span>Auto-Matched Inventory ({matchedForSelected.length})</span>
                </h3>
                {matchedForSelected.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onShareProperties(matchedForSelected.slice(0, 3).map((m) => m.property))
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share Top 3</span>
                  </button>
                )}
              </div>

              <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30] border border-[#E6E3DD] dark:border-[#272E34] rounded-xl">
                {matchedForSelected.map(({ property: p, score }) => {
                  const amt = primaryAmountForProperty(p);
                  return (
                    <div
                      key={p.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLeadId(null);
                          onOpenProperty(p);
                        }}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="font-semibold truncate">
                          {p.propertyCode} · {p.projectName} ({p.location})
                        </div>
                        <div className="text-[#646D72] dark:text-[#9AA3A8]">
                          {p.carpetAreaSqFt} sq.ft · {p.furnishing}
                        </div>
                      </button>
                      <div className="text-right shrink-0">
                        <div className="font-mono-num font-semibold">
                          {formatIndianCurrency(amt, isRentalTab(p.tab))}
                        </div>
                        <div className="font-mono-num text-[11px] text-[#16A34A]">
                          {score}% match
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Activity Timeline */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold">Activity Timeline</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!actSummary.trim()) return;
                  addLeadActivity(selectedLead.id, {
                    type: actType,
                    summary: actSummary.trim(),
                    actor: currentEmployee.name,
                  });
                  setActSummary('');
                }}
                className="flex flex-col sm:flex-row gap-2 text-xs"
              >
                <select
                  value={actType}
                  onChange={(e) => setActType(e.target.value as CrmActivity['type'])}
                  className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2"
                >
                  <option value="Call">Call</option>
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Site Visit">Site Visit</option>
                  <option value="Note">Note</option>
                </select>
                <input
                  type="text"
                  placeholder="Log follow-up note or site visit feedback..."
                  value={actSummary}
                  onChange={(e) => setActSummary(e.target.value)}
                  className="flex-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] font-semibold"
                >
                  Log
                </button>
              </form>

              <div className="space-y-2">
                {selectedLead.activities.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] text-xs"
                  >
                    <div className="flex items-center justify-between text-[#646D72] dark:text-[#9AA3A8]">
                      <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {a.type}
                      </span>
                      <span className="font-mono-num">
                        {a.timestamp} · {a.actor}
                      </span>
                    </div>
                    <p className="mt-1 text-[#444D52] dark:text-[#B4BDC2]">{a.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* New Lead Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="fixed inset-0 bg-black/45" onClick={() => setAddOpen(false)} />
          <form
            onSubmit={handleAddLead}
            className="relative z-10 w-full max-w-lg rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h3 className="text-base font-bold">Add CRM Lead</h3>
              <button type="button" onClick={() => setAddOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium mb-1">Client Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Client Type</label>
                <select
                  value={clientType}
                  onChange={(e) => setClientType(e.target.value as CrmClientType)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="Direct Client">Direct Client</option>
                  <option value="Broker / CP">Broker / CP</option>
                  <option value="Owner">Owner</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Segment &amp; Transaction</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={segment}
                    onChange={(e) => setSegment(e.target.value as 'Commercial' | 'Residential')}
                    className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-2"
                  >
                    <option value="Commercial">Commercial</option>
                    <option value="Residential">Residential</option>
                  </select>
                  <select
                    value={transaction}
                    onChange={(e) =>
                      setTransaction(e.target.value as 'Lease' | 'Sale' | 'Pre-Leased')
                    }
                    className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-2"
                  >
                    <option value="Lease">Lease</option>
                    <option value="Sale">Sale</option>
                    <option value="Pre-Leased">Pre-Leased</option>
                  </select>
                </div>
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Requirement Summary *</label>
              <input
                type="text"
                required
                placeholder="e.g. Lease Furnished Office 20 seats"
                value={requirement}
                onChange={(e) => setRequirement(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-medium mb-1">Locations</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Budget (e.g. 1.5 Lac)</label>
                <input
                  type="text"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Area (Sq.Ft)</label>
                <input
                  type="number"
                  value={carpetSqFt}
                  onChange={(e) => setCarpetSqFt(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 items-center">
              <div className="col-span-2">
                <label className="block font-medium mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as 'High' | 'Medium' | 'Low')}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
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
                Create Lead
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

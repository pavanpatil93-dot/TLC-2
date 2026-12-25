import React, { useEffect, useMemo, useState } from 'react';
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
import { tlcApi } from '../lib/apiClient';
import { buildWhatsAppUrl, formatShortlistForWhatsApp } from '../utils/whatsapp';
import { redactWhatsAppShareText } from '../components/WhatsAppShareModal';
import { getProjectWorkspaceCapabilities } from '../utils/projectManagementWorkspace';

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

type FollowUpFilter = 'All' | 'Due' | 'Upcoming' | 'Unscheduled';

function followUpState(lead: CrmLead, today: string): Exclude<FollowUpFilter, 'All'> | 'Closed' {
  if (lead.status === 'Closed Won' || lead.status === 'Closed Lost') return 'Closed';
  const date = (lead.nextFollowUp || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Unscheduled';
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return 'Unscheduled';
  return date <= today ? 'Due' : 'Upcoming';
}

export const CrmWorkspaceScreen: React.FC<CrmWorkspaceScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    leads,
    projects,
    properties,
    upsertLead,
    updateLeadStage,
    addLeadActivity,
    deals,
    notify,
    currentEmployee,
    canRevealPhones,
    setRoute,
    setFilter,
    openProjectPage,
    openPropertyPage,
    activeAccount,
    portalView,
    isStaffSession,
  } = useTlcStore();

  const workspaceCapabilities = useMemo(
    () => getProjectWorkspaceCapabilities(activeAccount.role, activeAccount.status, portalView),
    [activeAccount.role, activeAccount.status, portalView]
  );

  const [segmentFilter, setSegmentFilter] = useState<'All' | 'Commercial' | 'Residential'>('All');
  const [stageFilter, setStageFilter] = useState<CrmStage | 'All'>('All');
  const [search, setSearch] = useState('');
  const [followUpFilter, setFollowUpFilter] = useState<FollowUpFilter>('All');
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Activity form
  const [actType, setActType] = useState<CrmActivity['type']>('Call');
  const [actSummary, setActSummary] = useState('');

  // Persistent site visits & scheduling form
  const [siteVisits, setSiteVisits] = useState<Array<{ id: string; leadId?: string; clientName: string; propertyOrProject: string; visitDateIst: string; visitTimeIst: string; meetingLocation: string; status: string; version?: number }>>([]);
  const [visitFormOpen, setVisitFormOpen] = useState(false);
  const [visitDateIst, setVisitDateIst] = useState(today);
  const [visitTimeIst, setVisitTimeIst] = useState('11:00 AM IST');
  const [visitLocation, setVisitLocation] = useState('');
  const [visitInstructions, setVisitInstructions] = useState('');
  const [visitBusy, setVisitBusy] = useState(false);
  const [visitFeedback, setVisitFeedback] = useState<string | null>(null);
  const [rescheduleVisitId, setRescheduleVisitId] = useState<string | null>(null);
  const [rescheduleDateIst, setRescheduleDateIst] = useState(today);
  const [rescheduleTimeIst, setRescheduleTimeIst] = useState('11:00 AM IST');
  const [leadCommLogs, setLeadCommLogs] = useState<Array<{ id: string; targetType: string; summary: string; deliveryState: string; createdAt: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    tlcApi.listSiteVisits().then((res) => {
      if (cancelled) return;
      if (res.ok && Array.isArray(res.data?.visits)) {
        setSiteVisits(res.data.visits as typeof siteVisits);
      } else if (res.status === 503) {
        setVisitFeedback(res.message || 'Site visit storage is temporarily unavailable.');
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const [capturedLeads, setCapturedLeads] = useState<
    Array<{
      id: string;
      tlcTag: string;
      projectId: string | null;
      projectName: string;
      microMarket: string;
      requirementType: 'Lease' | 'Buy' | 'Pre-Leased';
      carpetAreaBand: string;
      fitOut: 'Bare Shell' | 'Warm Shell' | 'Furnished';
      intent: 'whatsapp_enquiry' | 'site_visit';
      status: 'New' | 'Options Sent' | 'Visit Done' | 'Closed' | 'Dropped';
      createdAt: string;
      clientName?: string;
      phone?: string;
      requirementSummary: string;
    }>
  >([]);
  const [showCapturedLeads, setShowCapturedLeads] = useState(true);

  useEffect(() => {
    if (!isStaffSession) return;
    let active = true;
    void tlcApi.listCapturedLeads().then((res) => {
      if (active && res.ok && Array.isArray(res.data?.leads)) {
        setCapturedLeads(res.data.leads);
      }
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [isStaffSession]);

  useEffect(() => {
    if (!selectedLeadId) {
      setLeadCommLogs([]);
      return;
    }
    let cancelled = false;
    tlcApi.listWhatsAppCommunications(selectedLeadId).then((res) => {
      if (!cancelled && res.ok && Array.isArray(res.data?.items)) {
        setLeadCommLogs(res.data.items as typeof leadCommLogs);
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedLeadId]);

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

  const scopedLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (segmentFilter !== 'All' && l.segment !== segmentFilter) return false;
      if (stageFilter !== 'All' && l.status !== stageFilter) return false;
      if (q) {
        const hay = `${l.name} ${l.requirement} ${l.location} ${l.notes} ${canRevealPhones ? l.phone : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, segmentFilter, stageFilter, search, canRevealPhones]);

  const filteredLeads = useMemo(() => scopedLeads.filter((lead) => followUpFilter === 'All' || followUpState(lead, today) === followUpFilter), [scopedLeads, followUpFilter, today]);
  const followUpCounts = useMemo(() => ({ All: scopedLeads.length, Due: scopedLeads.filter((l) => followUpState(l, today) === 'Due').length, Upcoming: scopedLeads.filter((l) => followUpState(l, today) === 'Upcoming').length, Unscheduled: scopedLeads.filter((l) => followUpState(l, today) === 'Unscheduled').length }), [scopedLeads, today]);
  const openLead = (id: string) => { setActSummary(''); setActType('Call'); setSelectedLeadId(id); };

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
    openLead(newLead.id);
  };

  const handlePushToPipeline = (lead: CrmLead) => {
    // A lead is a requirement, not a signed deal. Never synthesize agreed prices,
    // tax settings, or brokerage fees from asking prices or client budgets.
    const related = deals.find((deal) => deal.leadId === lead.id);
    if (related) {
      setSelectedLeadId(null);
      setRoute('pipeline');
      return;
    }
    setSelectedLeadId(null);
    setRoute('pipeline');
    notify('Create the deal with confirmed commercial terms and agreed brokerage.', 'info');
  };

  const crmSectionBar = workspaceCapabilities.canViewWorkspace ? (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-4 py-2.5">
      <div className="text-xs font-bold text-[#202629] dark:text-[#F5F5F2]">
        CRM Leads &amp; Site Visits
      </div>
      <button
        type="button"
        onClick={() => setRoute('projects')}
        className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
      >
        Explore &amp; Manage Projects →
      </button>
    </div>
  ) : null;

  return (
    <div className="space-y-4">
      {crmSectionBar}
      {isStaffSession && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                Captured Leads (TLC-TAG) ({capturedLeads.length})
              </h2>
              <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                15-second public &amp; WhatsApp enquiries · Client phone visible only to Super Admin / internal desk
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCapturedLeads((v) => !v)}
              className="h-9 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"
            >
              {showCapturedLeads ? 'Hide' : 'Show'}
            </button>
          </div>
          {showCapturedLeads && (
            capturedLeads.length === 0 ? (
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                No captured TLC-TAG leads yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E6E3DD] dark:border-[#272E34] text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      <th className="py-2 pr-3">TLC-TAG</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Project</th>
                      <th className="py-2 pr-3">Requirement</th>
                      <th className="py-2 pr-3">Client &amp; Phone</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
                    {capturedLeads.map((lead) => (
                      <tr key={lead.id}>
                        <td className="py-2 pr-3 font-mono-num font-bold text-[#E96932] whitespace-nowrap">
                          {lead.tlcTag}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap text-[#646D72] dark:text-[#9AA3A8]">
                          {lead.createdAt.slice(0, 10)}
                        </td>
                        <td className="py-2 pr-3">
                          <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                            {lead.projectName || 'General Commercial'}
                          </div>
                          {lead.microMarket && (
                            <div className="text-[11px] text-[#646D72]">{lead.microMarket}</div>
                          )}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">{lead.requirementSummary}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                            {lead.clientName || 'Corporate Client'}
                          </div>
                          <div className="font-mono-num text-[11px] text-[#646D72]">
                            {lead.phone || 'Masked'}
                          </div>
                        </td>
                        <td className="py-2">
                          <select
                            aria-label={`Status for ${lead.tlcTag}`}
                            value={lead.status}
                            onChange={(e) => {
                              const nextStatus = e.target.value as
                                | 'New'
                                | 'Options Sent'
                                | 'Visit Done'
                                | 'Closed'
                                | 'Dropped';
                              setCapturedLeads((prev) =>
                                prev.map((row) =>
                                  row.id === lead.id ? { ...row, status: nextStatus } : row
                                )
                              );
                              void tlcApi.updateCapturedLeadStatus(lead.id, nextStatus);
                            }}
                            className="h-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 text-xs font-semibold"
                          >
                            {(['New', 'Options Sent', 'Visit Done', 'Closed', 'Dropped'] as const).map(
                              (st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              )
                            )}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </section>
      )}
      {/* Toolbar */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
            {(['All', 'Commercial', 'Residential'] as const).map((seg) => (
              <button
                key={seg}
                type="button"
                onClick={() => setSegmentFilter(seg)}
                aria-pressed={segmentFilter === seg}
                className={`min-h-11 px-2.5 rounded-md text-xs font-medium ${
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
            aria-label="Filter by CRM stage"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as CrmStage | 'All')}
            className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 text-xs"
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
              aria-label="Search CRM leads"
              placeholder="Search client, requirement, location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 min-h-11 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg bg-[#B84514] text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Lead</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Follow-up filter" className="flex flex-wrap gap-2">
          {(['All', 'Due', 'Upcoming', 'Unscheduled'] as const).map((filter) => (
            <button key={filter} type="button" aria-pressed={followUpFilter === filter} onClick={() => setFollowUpFilter(filter)} className={`min-h-11 rounded-lg border px-3 text-xs font-semibold ${followUpFilter === filter ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]' : 'border-[#DCD8D0] dark:border-[#2F373D]'}`}>
              {filter === 'Due' ? 'Due / overdue' : filter === 'Unscheduled' ? 'No valid date' : filter} ({followUpCounts[filter]})
            </button>
          ))}
        </div>
        <span role="status" className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{filteredLeads.length} leads · IST</span>
      </div>
      {filteredLeads.length === 0 && <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] p-6 text-center text-sm">No leads in this view. <button type="button" onClick={() => { setSearch(''); setSegmentFilter('All'); setStageFilter('All'); setFollowUpFilter('All'); }} className="min-h-11 px-2 font-semibold text-[#B84514] dark:text-[#F48A5D]">Reset filters</button></div>}

      {/* Leads Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredLeads.map((lead) => (
          <article
            key={lead.id}
            className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#C8C2B8] dark:hover:border-[#3A444C] flex flex-col justify-between space-y-3"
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
                <button type="button" onClick={() => openLead(lead.id)} className="min-h-11 text-left hover:underline">{lead.name}</button>
              </h3>
              <p className="mt-0.5 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                {lead.requirement} · {lead.location}
              </p>
              <p className="mt-2 text-xs text-[#525A5F] dark:text-[#A5AEB4] line-clamp-2">
                {lead.notes || 'No extra notes logged.'}
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Calendar className="w-4 h-4 shrink-0" />
                <span className={followUpState(lead, today) === 'Due' ? 'font-semibold text-[#B84514] dark:text-[#F48A5D]' : 'text-[#646D72] dark:text-[#9AA3A8]'}>{followUpState(lead, today) === 'Closed' ? 'Closed' : followUpState(lead, today) === 'Unscheduled' ? 'No valid follow-up date' : `${followUpState(lead, today) === 'Due' ? 'Due / overdue' : 'Next follow-up'}: ${lead.nextFollowUp}`}</span>
              </div>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Assigned to {lead.assignedTo || 'Unassigned'}</p>
            </div>
            <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono-num font-semibold">
                {lead.budgetNumeric
                  ? formatIndianCurrency(lead.budgetNumeric, lead.transaction === 'Lease')
                  : lead.budget || 'Budget Flexible'}
              </span>
              <span className="text-[#525A5F] dark:text-[#A5AEB4]">{lead.status}</span>
            </div>
            <button type="button" onClick={() => openLead(lead.id)} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-sm font-semibold text-[#B84514] dark:text-[#F48A5D]">Open lead</button>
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
          <aside className="relative z-10 w-full max-w-2xl h-full overflow-y-auto bg-white dark:bg-[#171C20] border-l border-[#E6E3DD] dark:border-[#272E34] p-4 sm:p-6 space-y-6">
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
                aria-label="Close lead profile"
                className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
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
                  Open Deal Pipeline
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CRM_STAGES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => updateLeadStage(selectedLead.id, st)}
                    aria-pressed={selectedLead.status === st}
                    className={`min-h-11 px-2.5 rounded-md text-xs font-medium border ${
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

            {/* Auto-Matched Inventory & Site Visit / WhatsApp Actions */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#E96932]" />
                  <span>Auto-Matched Inventory ({matchedForSelected.length})</span>
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {matchedForSelected.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const top = matchedForSelected.slice(0, 3).map((m) => m.property);
                        const confidential = top.flatMap((p) => [p.ownerPhone, p.brokerPhone, p.ownerName, p.brokerName, p.unitNumber, p.remarks]);
                        const msg = redactWhatsAppShareText(formatShortlistForWhatsApp(top), confidential);
                        const url = buildWhatsAppUrl(msg, canRevealPhones ? selectedLead.phone : undefined);
                        window.open(url, '_blank', 'noopener,noreferrer');
                        const summary = `Share Initiated: ${top.length} matched commercial properties (${top.map((p) => p.propertyCode).join(', ')})`;
                        addLeadActivity(selectedLead.id, {
                          type: 'WhatsApp',
                          summary,
                          actor: currentEmployee?.name || 'TLC Staff',
                        });
                        void tlcApi.logWhatsAppCommunication({
                          leadId: selectedLead.id,
                          targetType: 'Shortlist',
                          summary,
                        }).then((r) => {
                          if (r.ok && r.data?.event) {
                            setLeadCommLogs((prev) => [r.data!.event as (typeof leadCommLogs)[number], ...prev]);
                          }
                        }).catch(() => {});
                      }}
                      className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-[#E8622A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#D45520] focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>WhatsApp Shortlist ({Math.min(3, matchedForSelected.length)})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setVisitLocation(selectedLead.location || 'Site Reception');
                      setVisitFormOpen((v) => !v);
                      setVisitFeedback(null);
                    }}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 py-1.5 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F8F7F4] dark:hover:bg-[#20272C] focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  >
                    <Calendar className="w-3.5 h-3.5 text-[#E8622A]" />
                    <span>{visitFormOpen ? 'Close Visit Form' : 'Schedule Site Visit'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const activeVisit = siteVisits.find(
                        (v) =>
                          v.leadId === selectedLead.id &&
                          v.status !== 'Cancelled' &&
                          v.status !== 'No Show',
                      );
                      const visitDetail = activeVisit
                        ? ` on ${activeVisit.visitDateIst} at ${activeVisit.visitTimeIst} (${activeVisit.meetingLocation})`
                        : ` in ${selectedLead.location}`;
                      const msg = redactWhatsAppShareText(
                        `Hi ${selectedLead.name}, confirming your commercial property visit${visitDetail} via The Leasing Company (TLC). Reply if you need to reschedule.`,
                      );
                      const url = buildWhatsAppUrl(msg, canRevealPhones ? selectedLead.phone : undefined);
                      window.open(url, '_blank', 'noopener,noreferrer');
                      const summary = `Share Initiated: Site Visit confirmation template for ${selectedLead.name}${activeVisit ? ` (${activeVisit.visitDateIst} ${activeVisit.visitTimeIst})` : ''}`;
                      addLeadActivity(selectedLead.id, {
                        type: 'WhatsApp',
                        summary,
                        actor: currentEmployee?.name || 'TLC Staff',
                      });
                      void tlcApi.logWhatsAppCommunication({
                        leadId: selectedLead.id,
                        targetType: 'Site Visit',
                        targetId: activeVisit?.id,
                        templateKey: 'site_visit_confirmation',
                        summary,
                      }).then((r) => {
                        if (r.ok && r.data?.event) {
                          setLeadCommLogs((prev) => [r.data!.event as (typeof leadCommLogs)[number], ...prev]);
                        }
                      }).catch(() => {});
                    }}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 py-1.5 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F8F7F4] dark:hover:bg-[#20272C] focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#E8622A]" />
                    <span>WhatsApp Visit Template</span>
                  </button>
                  {matchedForSelected.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onShareProperties(matchedForSelected.slice(0, 3).map((m) => m.property))
                      }
                      className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share Modal</span>
                    </button>
                  )}
                </div>
              </div>

              {visitFormOpen && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!visitDateIst || !visitTimeIst.trim() || !visitLocation.trim()) return;
                    setVisitBusy(true);
                    setVisitFeedback(null);
                    let visitNote = '';
                    try {
                      const res = await tlcApi.createSiteVisit({
                        leadId: selectedLead.id,
                        clientName: selectedLead.name,
                        assignedTo: currentEmployee?.name || 'TLC Staff',
                        propertyOrProject: matchedForSelected[0]?.property.projectName || selectedLead.location || 'Commercial Site',
                        visitDateIst,
                        visitTimeIst: visitTimeIst.trim(),
                        meetingLocation: visitLocation.trim(),
                        contactPerson: selectedLead.name,
                        instructions: visitInstructions.trim() || 'Scheduled from CRM Workspace',
                      });
                      if (res.ok && res.data?.visit) {
                        setSiteVisits((prev) => [res.data!.visit as (typeof siteVisits)[number], ...prev]);
                        setVisitFormOpen(false);
                        setVisitInstructions('');
                        setVisitFeedback('Site visit scheduled and saved.');
                      } else {
                        visitNote = ` (Pending sync: ${res.message || 'server error'})`;
                        setVisitFeedback(res.message || 'Could not save site visit.');
                      }
                    } catch {
                      visitNote = ' (Pending sync: offline)';
                      setVisitFeedback('Offline: site visit pending sync.');
                    }
                    setVisitBusy(false);
                    addLeadActivity(selectedLead.id, {
                      type: 'Site Visit',
                      summary: `Site Visit Scheduled for ${selectedLead.name} on ${visitDateIst} ${visitTimeIst} (${visitLocation})${visitNote}`,
                      actor: currentEmployee?.name || 'TLC Staff',
                    });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FBF9F5] dark:bg-[#121619] p-3 text-xs"
                >
                  <input
                    type="date"
                    aria-label="Site visit date (IST)"
                    value={visitDateIst}
                    onChange={(e) => setVisitDateIst(e.target.value)}
                    className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 text-xs text-[#202629] dark:text-[#F5F5F2]"
                  />
                  <input
                    type="text"
                    aria-label="Site visit time (IST)"
                    placeholder="IST Time (e.g. 11:30 AM IST)"
                    value={visitTimeIst}
                    onChange={(e) => setVisitTimeIst(e.target.value)}
                    className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 text-xs text-[#202629] dark:text-[#F5F5F2]"
                  />
                  <input
                    type="text"
                    aria-label="Meeting location"
                    placeholder="Meeting Location *"
                    value={visitLocation}
                    onChange={(e) => setVisitLocation(e.target.value)}
                    className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 text-xs text-[#202629] dark:text-[#F5F5F2]"
                  />
                  <button
                    type="submit"
                    disabled={visitBusy}
                    className="min-h-11 rounded-lg bg-[#E8622A] px-3 font-semibold text-white hover:bg-[#D45520] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  >
                    {visitBusy ? 'Saving...' : 'Confirm Schedule'}
                  </button>
                  <input
                    type="text"
                    aria-label="Visit instructions"
                    placeholder="Instructions (optional)"
                    value={visitInstructions}
                    onChange={(e) => setVisitInstructions(e.target.value)}
                    className="sm:col-span-4 min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 text-xs text-[#202629] dark:text-[#F5F5F2]"
                  />
                </form>
              )}

              {visitFeedback && (
                <div role="status" className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs text-[#202629] dark:text-[#F5F5F2]">
                  {visitFeedback}
                </div>
              )}

              {siteVisits.filter((v) => v.leadId === selectedLead.id).length > 0 && (
                <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] divide-y divide-[#ECE9E3] dark:divide-[#252C32] text-xs">
                  {siteVisits
                    .filter((v) => v.leadId === selectedLead.id)
                    .map((v) => (
                      <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div>
                          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{v.propertyOrProject}</span>
                          <span className="text-[#646D72] dark:text-[#9AA3A8]"> · {v.visitDateIst} {v.visitTimeIst} · {v.meetingLocation} · <strong>{v.status}</strong></span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(['Confirmed', 'Completed', 'No Show', 'Cancelled'] as const).map((nextStatus) => (
                            <button
                              key={nextStatus}
                              type="button"
                              onClick={async () => {
                                try {
                                  const res = await tlcApi.updateSiteVisit(v.id, {
                                    status: nextStatus,
                                    expectedVersion: v.version ?? 1,
                                  });
                                  if (res.ok && res.data?.visit) {
                                    setSiteVisits((prev) => prev.map((item) => (item.id === v.id ? (res.data!.visit as typeof v) : item)));
                                    setVisitFeedback(`Site visit updated to ${nextStatus}.`);
                                  } else {
                                    setVisitFeedback(res.message || 'Conflict or error updating site visit.');
                                  }
                                } catch {
                                  setVisitFeedback('Network error updating site visit.');
                                }
                              }}
                              className="min-h-11 rounded border border-[#DCD8D0] dark:border-[#2F373D] px-3 py-1 text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F8F7F4] dark:hover:bg-[#20272C] focus-visible:outline-2 focus-visible:outline-[#E96932]"
                            >
                              {nextStatus}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleVisitId(rescheduleVisitId === v.id ? null : v.id);
                              setRescheduleDateIst(v.visitDateIst);
                              setRescheduleTimeIst(v.visitTimeIst);
                            }}
                            className="min-h-11 rounded border border-[#DCD8D0] dark:border-[#2F373D] px-3 py-1 text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D] hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B] focus-visible:outline-2 focus-visible:outline-[#E96932]"
                          >
                            Reschedule
                          </button>
                        </div>
                        {rescheduleVisitId === v.id && (
                          <div className="w-full flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
                            <input
                              type="date"
                              aria-label="Reschedule visit date (IST)"
                              value={rescheduleDateIst}
                              onChange={(e) => setRescheduleDateIst(e.target.value)}
                              className="min-h-10 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 text-xs"
                            />
                            <input
                              type="text"
                              aria-label="Reschedule visit time (IST)"
                              value={rescheduleTimeIst}
                              onChange={(e) => setRescheduleTimeIst(e.target.value)}
                              className="min-h-10 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 text-xs"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const res = await tlcApi.updateSiteVisit(v.id, {
                                    status: 'Rescheduled',
                                    visitDateIst: rescheduleDateIst,
                                    visitTimeIst: rescheduleTimeIst.trim(),
                                    expectedVersion: v.version ?? 1,
                                  });
                                  if (res.ok && res.data?.visit) {
                                    setSiteVisits((prev) => prev.map((item) => (item.id === v.id ? (res.data!.visit as typeof v) : item)));
                                    setRescheduleVisitId(null);
                                    setVisitFeedback(`Site visit rescheduled to ${rescheduleDateIst} ${rescheduleTimeIst.trim()}.`);
                                  } else {
                                    setVisitFeedback(res.message || 'Conflict or error rescheduling site visit.');
                                  }
                                } catch {
                                  setVisitFeedback('Network error rescheduling site visit.');
                                }
                              }}
                              className="min-h-10 rounded bg-[#E8622A] px-3 text-[11px] font-semibold text-white hover:bg-[#D45520]"
                            >
                              Save Reschedule
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}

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
                          {p.carpetAreaSqFt > 0 ? `${p.carpetAreaSqFt} sq.ft carpet` : 'Carpet on request'} · {p.furnishing}
                        </div>
                      </button>
                      <div className="text-right shrink-0">
                        <div className="font-mono-num font-semibold">
                          {amt > 0 ? formatIndianCurrency(amt, isRentalTab(p.tab)) : 'On request'}
                        </div>
                        <div className="font-mono-num text-[11px] text-[#16A34A]">
                          {score}/100 score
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
                  const cleanSummary = actSummary.trim();
                  if (!cleanSummary) return;
                  addLeadActivity(selectedLead.id, {
                    type: actType,
                    summary: cleanSummary,
                    actor: currentEmployee.name,
                  });
                  if (actType === 'WhatsApp') {
                    void tlcApi.logWhatsAppCommunication({
                      leadId: selectedLead.id,
                      targetType: 'Follow-Up',
                      summary: cleanSummary,
                    }).then((r) => {
                      if (r.ok && r.data?.event) {
                        setLeadCommLogs((prev) => [r.data!.event as (typeof leadCommLogs)[number], ...prev]);
                      }
                    }).catch(() => {});
                  }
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

              {leadCommLogs.length > 0 && (
                <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-1.5 text-xs">
                  <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Persisted WhatsApp Communication Log ({leadCommLogs.length})
                  </div>
                  <div className="space-y-1">
                    {leadCommLogs.slice(0, 5).map((log) => (
                      <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#525A5F] dark:text-[#A5AEB4]">
                        <span>{log.targetType} · {log.summary}</span>
                        <span className="font-mono-num">{log.deliveryState} · {String(log.createdAt).slice(0, 10)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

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
            className="relative z-10 w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h3 className="text-base font-bold">Add CRM Lead</h3>
              <button type="button" onClick={() => setAddOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                <label className="block font-medium mb-1">Carpet area (sq.ft)</label>
                <input
                  type="number"
                  min="0"
                  value={carpetSqFt}
                  onChange={(e) => setCarpetSqFt(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
              <div className="sm:col-span-2">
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

import React, { useState } from 'react';
import { CheckSquare, Plus, Square, X } from 'lucide-react';
import { TenantIssueRecord, TenantRecord } from '../types/tlc';
import { formatIndianCurrency, maskPhoneNumber } from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';

export const TenantsLeasesScreen: React.FC = () => {
  const {
    tenants,
    tenantIssues,
    brokersVendors,
    updateTenantChecklist,
    updateTenantIssueStatus,
    upsertTenant,
    upsertTenantIssue,
    canRevealPhones,
  } = useTlcStore();

  const [tab, setTab] = useState<'tenants' | 'issues' | 'vendors'>('tenants');
  const [checklistTenantId, setChecklistTenantId] = useState<string | null>(null);
  const [addTenantOpen, setAddTenantOpen] = useState(false);
  const [addIssueOpen, setAddIssueOpen] = useState(false);

  // Add tenant state
  const [tName, setTName] = useState('');
  const [tPhone, setTPhone] = useState('');
  const [tPropCode, setTPropCode] = useState('');
  const [tProject, setTProject] = useState('');
  const [tLocation, setTLocation] = useState('Kharadi');
  const [tRent, setTRent] = useState('');
  const [tEndDate, setTEndDate] = useState('');
  const [tStartDate, setTStartDate] = useState('');
  const [tDeposit, setTDeposit] = useState('');
  const [tEscalation, setTEscalation] = useState('');
  const [tEscalationDate, setTEscalationDate] = useState('');
  const [tLockIn, setTLockIn] = useState('');
  const [renewalFilter, setRenewalFilter] = useState<'All' | 'Expired' | 'Within90' | 'Unknown'>('All');
  const [tenantSearch, setTenantSearch] = useState('');

  // Add issue state
  const [issTenantId, setIssTenantId] = useState('');
  const [issCategory, setIssCategory] =
    useState<TenantIssueRecord['category']>('Maintenance');
  const [issPriority, setIssPriority] = useState<TenantIssueRecord['priority']>('Medium');
  const [issDesc, setIssDesc] = useState('');

  const checklistTenant = tenants.find((t) => t.id === checklistTenantId) ?? null;

  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const daysUntil = (dateStr: string): number | null => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const date = new Date(`${dateStr}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateStr) return null;
    return Math.round((date.getTime() - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  };
  const visibleTenants = tenants.filter((t) => {
    const days = daysUntil(t.leaseEndDate);
    const matchesDate = renewalFilter === 'All' || (renewalFilter === 'Expired' && days !== null && days < 0) || (renewalFilter === 'Within90' && days !== null && days >= 0 && days <= 90) || (renewalFilter === 'Unknown' && days === null);
    return matchesDate && `${t.tenantName} ${t.projectName} ${t.propertyCode} ${t.location}`.toLowerCase().includes(tenantSearch.trim().toLowerCase());
  });

  const handleAddTenant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim() || !tProject.trim()) return;
    const rent = Number(tRent);
    const deposit = Number(tDeposit);
    const escalation = Number(tEscalation);
    if (![tRent, tDeposit, tEscalation].every((v) => v.trim() !== '' && Number.isFinite(Number(v))) || rent <= 0 || deposit < 0 || escalation < 0 || !tStartDate || !tEndDate || tEndDate < tStartDate || (tEscalationDate && (tEscalationDate < tStartDate || tEscalationDate > tEndDate)) || (tLockIn && (tLockIn < tStartDate || tLockIn > tEndDate))) return;
    upsertTenant({
      id: `TEN-${Date.now().toString().slice(-4)}`,
      tenantName: tName.trim(),
      tenantPhone: tPhone.trim(),
      propertyCode: tPropCode.trim().toUpperCase() || 'TLC-TEN',
      projectName: tProject.trim(),
      unitNumber: 'Unit',
      location: tLocation.trim(),
      ownerName: 'Owner Desk',
      ownerPhone: '',
      monthlyRent: rent,
      securityDeposit: deposit,
      leaseStartDate: tStartDate,
      leaseEndDate: tEndDate,
      nextEscalationDate: tEscalationDate,
      escalationPercent: escalation,
      lockInEndDate: tLockIn,
      checklist: {
        agreementSigned: false,
        depositReceived: false,
        policeVerification: false,
        keysHandedOver: false,
        electricityMeterNoted: false,
      },
    });
    setTName('');
    setTPhone('');
    setTPropCode('');
    setTProject('');
    setTRent('');
    setTDeposit('');
    setTStartDate('');
    setTEndDate('');
    setTEscalation('');
    setTEscalationDate('');
    setTLockIn('');
    setAddTenantOpen(false);
  };

  const handleAddIssue = (e: React.FormEvent) => {
    e.preventDefault();
    const ten = tenants.find((t) => t.id === issTenantId);
    if (!ten || !issDesc.trim()) return;
    upsertTenantIssue({
      id: `ISS-${Date.now().toString().slice(-4)}`,
      tenantId: ten.id,
      tenantName: ten.tenantName,
      propertyCode: ten.propertyCode,
      projectName: ten.projectName,
      category: issCategory,
      priority: issPriority,
      status: 'Open',
      description: issDesc.trim(),
      createdAt: new Date().toISOString().slice(0, 10),
    });
    setIssDesc('');
    setAddIssueOpen(false);
  };

  const checklistItems: { key: keyof TenantRecord['checklist']; label: string }[] = [
    { key: 'agreementSigned', label: 'Registered Lease / Leave & License Signed' },
    { key: 'depositReceived', label: 'Security Deposit & 1st Month Rent Cleared' },
    { key: 'policeVerification', label: 'Police / Society Verification Completed' },
    { key: 'keysHandedOver', label: 'Keys & Access Cards Handed Over' },
    { key: 'electricityMeterNoted', label: 'Electricity Meter Reading Documented' },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
          <button
            type="button"
            onClick={() => setTab('tenants')}
            className={`px-3 py-1 rounded-md text-xs font-medium ${
              tab === 'tenants'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Lease records ({tenants.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('issues')}
            className={`px-3 py-1 rounded-md text-xs font-medium ${
              tab === 'issues'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Tenant Issues ({tenantIssues.filter((i) => i.status !== 'Resolved').length} open)
          </button>
          <button
            type="button"
            onClick={() => setTab('vendors')}
            className={`px-3 py-1 rounded-md text-xs font-medium ${
              tab === 'vendors'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Brokers &amp; Vendors ({brokersVendors.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'tenants' && (
            <button
              type="button"
              onClick={() => setAddTenantOpen(true)}
              className="inline-flex items-center gap-1 min-h-11 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Tenant</span>
            </button>
          )}
          {tab === 'issues' && (
            <button
              type="button"
              onClick={() => setAddIssueOpen(true)}
              className="inline-flex items-center gap-1 min-h-11 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Issue</span>
            </button>
          )}
        </div>
      </div>

      {tab === 'tenants' && <div className="flex flex-wrap gap-2"><input type="search" aria-label="Search lease records" placeholder="Tenant, building, property code" value={tenantSearch} onChange={(e) => setTenantSearch(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm" /><select aria-label="Lease expiry filter" value={renewalFilter} onChange={(e) => setRenewalFilter(e.target.value as typeof renewalFilter)} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2 text-xs"><option value="All">All expiry dates</option><option value="Expired">Expired</option><option value="Within90">Due within 90 days</option><option value="Unknown">Date unknown</option></select><span role="status" className="self-center text-xs">{visibleTenants.length} records</span></div>}
      {tab === 'tenants' && visibleTenants.length === 0 && <p className="p-4 text-sm">No lease records match this view.</p>}
      {tab === 'tenants' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleTenants.map((t) => {
            const renewalDays = daysUntil(t.leaseEndDate);
            const escDays = daysUntil(t.nextEscalationDate);
            const doneCount = Object.values(t.checklist).filter(Boolean).length;
            return (
              <div
                key={t.id}
                className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between text-[#646D72] dark:text-[#9AA3A8]">
                  <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {t.propertyCode} · {t.location}
                  </span>
                  {renewalDays === null ? <span>Date unknown</span> : renewalDays <= 90 && <span className="font-semibold text-[#D97706]">{renewalDays < 0 ? `Expired ${Math.abs(renewalDays)}d ago` : renewalDays === 0 ? 'Expires today' : `Expires in ${renewalDays}d`}</span>}
                </div>

                <div>
                  <h3 className="text-[15px] font-semibold">{t.tenantName}</h3>
                  <div className="text-[#646D72] dark:text-[#9AA3A8]">
                    {t.projectName} {t.unitNumber ? `· Unit ${t.unitNumber}` : ''}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 py-2.5 border-y border-[#F0EDE7] dark:border-[#232A30]">
                  <div>
                    <div className="text-[#646D72] dark:text-[#9AA3A8]">Monthly Rent</div>
                    <div className="font-mono-num font-semibold text-sm">
                      {formatIndianCurrency(t.monthlyRent, true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#646D72] dark:text-[#9AA3A8]">Escalation</div>
                    <div className="font-mono-num font-semibold">
                      +{t.escalationPercent}% ({escDays === null ? 'date not set' : escDays < 0 ? `${Math.abs(escDays)}d past` : escDays <= 30 ? `${escDays}d` : t.nextEscalationDate})
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[#525A5F] dark:text-[#A5AEB4]">
                  <span>Lease ends: {t.leaseEndDate || 'Not set'}</span>
                  <span>Move-in: {doneCount}/{checklistItems.length}</span>
                </div>

                <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Recorded deposit: {formatIndianCurrency(t.securityDeposit)} · Lock-in ends: {t.lockInEndDate || 'Not set'}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    {maskPhoneNumber(t.tenantPhone, canRevealPhones)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setChecklistTenantId(t.id)}
                    className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                  >
                    Move-In Checklist
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'issues' && (
        <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30] rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
          {tenantIssues.map((iss) => (
            <div
              key={iss.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div>
                <div className="flex items-center gap-2 text-[#646D72] dark:text-[#9AA3A8]">
                  <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {iss.propertyCode}
                  </span>
                  <span>·</span>
                  <span>{iss.category}</span>
                  <span>·</span>
                  <span>{iss.priority} Priority</span>
                  <span>·</span>
                  <span className="font-mono-num">{iss.createdAt}</span>
                </div>
                <div className="mt-1 font-semibold text-sm">
                  {iss.tenantName} ({iss.projectName})
                </div>
                <p className="mt-0.5 text-[#525A5F] dark:text-[#A5AEB4]">{iss.description}</p>
              </div>
              <select
                value={iss.status}
                onChange={(e) =>
                  updateTenantIssueStatus(iss.id, e.target.value as TenantIssueRecord['status'])
                }
                className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-1.5 font-medium shrink-0"
              >
                <option value="Open">Open</option>
                <option value="Waiting on Owner">Waiting on Owner</option>
                <option value="Resolved">Resolved</option>
              </select>
            </div>
          ))}
        </div>
      )}

      {tab === 'vendors' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {brokersVendors.map((bv) => (
            <div
              key={bv.id}
              className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between text-[#646D72] dark:text-[#9AA3A8]">
                <span>{bv.type}</span>
                <span className="font-mono-num">{bv.dealsClosed} transactions</span>
              </div>
              <div className="text-[15px] font-semibold">{bv.name}</div>
              <div className="text-[#525A5F] dark:text-[#A5AEB4]">
                {bv.company} · Focus: {bv.focusAreas.join(', ')}
              </div>
              <p className="text-[#646D72] dark:text-[#9AA3A8]">{bv.notes}</p>
              <div className="pt-1 font-mono-num font-semibold">
                {maskPhoneNumber(bv.phone, canRevealPhones)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Move-In Checklist Modal */}
      {checklistTenant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="fixed inset-0 bg-black/45" onClick={() => setChecklistTenantId(null)} />
          <div className="relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-base font-bold">Move-In Checklist</h3>
                <p className="text-[#646D72] dark:text-[#9AA3A8]">
                  {checklistTenant.tenantName} ({checklistTenant.propertyCode})
                </p>
              </div>
              <button type="button" onClick={() => setChecklistTenantId(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              {checklistItems.map((ci) => {
                const checked = checklistTenant.checklist[ci.key];
                return (
                  <button
                    key={ci.key}
                    type="button"
                    onClick={() => updateTenantChecklist(checklistTenant.id, ci.key)}
                    aria-pressed={checked}
                    className="w-full flex items-center gap-2.5 p-2.5 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-left hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429]"
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-[#16A34A] shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-[#8D969B] shrink-0" />
                    )}
                    <span className={checked ? 'line-through text-[#646D72]' : 'font-medium'}>
                      {ci.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Add Tenant Modal */}
      {addTenantOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="fixed inset-0 bg-black/45" onClick={() => setAddTenantOpen(false)} />
          <form
            onSubmit={handleAddTenant}
            className="relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h3 className="text-base font-bold">Add Active Lease</h3>
              <button type="button" onClick={() => setAddTenantOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-medium mb-1">Tenant / Company Name *</label>
              <input
                type="text"
                required
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Phone</label>
                <input
                  type="tel"
                  value={tPhone}
                  onChange={(e) => setTPhone(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Property Code</label>
                <input
                  type="text"
                  value={tPropCode}
                  onChange={(e) => setTPropCode(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Building *</label>
                <input
                  type="text"
                  required
                  value={tProject}
                  onChange={(e) => setTProject(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Location</label>
                <input
                  type="text"
                  value={tLocation}
                  onChange={(e) => setTLocation(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Monthly Rent (INR)</label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={tRent}
                  onChange={(e) => setTRent(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Lease End Date</label>
                <input
                  type="date"
                  required
                  min={tStartDate || undefined}
                  value={tEndDate}
                  onChange={(e) => setTEndDate(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block font-medium">Lease start date *<input type="date" required value={tStartDate} onChange={(e) => setTStartDate(e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2" /></label>
              <label className="block font-medium">Security deposit (INR) *<input type="number" min="0" step="0.01" required value={tDeposit} onChange={(e) => setTDeposit(e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2" /></label>
              <label className="block font-medium">Escalation (%) *<input type="number" min="0" step="0.01" required value={tEscalation} onChange={(e) => setTEscalation(e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2" /></label>
              <label className="block font-medium">Next escalation date<input type="date" min={tStartDate || undefined} max={tEndDate || undefined} value={tEscalationDate} onChange={(e) => setTEscalationDate(e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2" /></label>
              <label className="block font-medium">Lock-in end date<input type="date" min={tStartDate || undefined} max={tEndDate || undefined} value={tLockIn} onChange={(e) => setTLockIn(e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2" /></label>
            </div>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Enter actual agreed terms. Use 0 for an explicitly zero deposit or escalation. Checklist confirmations start unchecked.</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddTenantOpen(false)}
                className="px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
              >
                Save Lease
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Log Issue Modal */}
      {addIssueOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="fixed inset-0 bg-black/45" onClick={() => setAddIssueOpen(false)} />
          <form
            onSubmit={handleAddIssue}
            className="relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h3 className="text-base font-bold">Log Tenant Issue</h3>
              <button type="button" onClick={() => setAddIssueOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-medium mb-1">Tenant</label>
              <select
                required
                value={issTenantId}
                onChange={(e) => setIssTenantId(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              >
                <option value="">Choose tenant</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.tenantName} ({t.propertyCode})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Category</label>
                <select
                  value={issCategory}
                  onChange={(e) =>
                    setIssCategory(e.target.value as TenantIssueRecord['category'])
                  }
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="Maintenance">Maintenance</option>
                  <option value="Agreement">Agreement</option>
                  <option value="Parking">Parking</option>
                  <option value="Electricity">Electricity</option>
                  <option value="Owner Message">Owner Message</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Priority</label>
                <select
                  value={issPriority}
                  onChange={(e) =>
                    setIssPriority(e.target.value as TenantIssueRecord['priority'])
                  }
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Description *</label>
              <textarea
                rows={3}
                required
                value={issDesc}
                onChange={(e) => setIssDesc(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2.5"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddIssueOpen(false)}
                className="px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
              >
                Submit Issue
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

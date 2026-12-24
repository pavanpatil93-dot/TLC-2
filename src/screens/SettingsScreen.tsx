import React, { useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react';
import { AccountStatus, UserRole } from '../types/tlc';
import { AdminManagedUserRecord, apiRequest, tlcApi } from '../lib/apiClient';
import { AdminDeveloperSalesApprovalsPanel } from '../components/AdminDeveloperSalesApprovalsPanel';
import { useTlcStore } from '../store/useTlcStore';
import { canApprovePublish, canRevealConfidentialPhones, canSubmitUpload, isInternalStaffRole } from '../utils/permissions';

type AccessChange = { id: string; name: string; previous: string; role: UserRole } | { id: string; name: string; previous: string; status: AccountStatus };

function canChangeAccess(role: UserRole, status: AccountStatus, authenticated: boolean): boolean {
  return authenticated && role === UserRole.SUPER_ADMIN && status === 'Active';
}

function matchesAccount(account: AdminManagedUserRecord, query: string, status: 'All' | AccountStatus, role: 'All' | UserRole): boolean {
  return (status === 'All' || account.status === status) && (role === 'All' || account.role === role) &&
    [account.name, account.email, account.company, account.role, account.division].filter(Boolean).join(' ').toLowerCase().includes(query.trim().toLowerCase());
}

export const SettingsScreen: React.FC = () => {
  const {
    settings, updateSettings, activeAccount, isAuthenticated, isStaffSession, canRevealPhones,
    updateAccountStatus, updateAccountRole, updateOwnProfile, exportInventoryCsv, properties, leads,
    inventoryLoadError, adminSummary, refreshLiveWorkspace,
  } = useTlcStore();
  const canManage = canChangeAccess(activeAccount.role, activeAccount.status, isAuthenticated);
  const canReadDirectory = isAuthenticated && isStaffSession && activeAccount.status === 'Active' && canApprovePublish(activeAccount.role);
  const canSetPhonePreference = isAuthenticated && activeAccount.status === 'Active' && canRevealConfidentialPhones(activeAccount.role, true);
  const showStaffControls = isAuthenticated && isStaffSession && activeAccount.status === 'Active';
  const [profileName, setProfileName] = useState(activeAccount.name || '');
  const [profilePhone, setProfilePhone] = useState(activeAccount.phone || '');
  const [profileCompany, setProfileCompany] = useState(activeAccount.company || '');
  const [profileRera, setProfileRera] = useState(activeAccount.reraNumber || '');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteFeedback, setDeleteFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [directory, setDirectory] = useState<{ accountId: string; rows: AdminManagedUserRecord[] } | null>(null);
  const [directoryError, setDirectoryError] = useState<{ accountId: string; message: string } | null>(null);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | AccountStatus>('All');
  const [roleFilter, setRoleFilter] = useState<'All' | UserRole>('All');
  const [pending, setPending] = useState<AccessChange | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [verificationDays, setVerificationDays] = useState(String(settings.verificationValidityDays));
  const daysValid = /^\d+$/.test(verificationDays.trim()) && Number(verificationDays) >= 15 && Number(verificationDays) <= 180;
  const inputClass = 'w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 disabled:opacity-60';
  const actionClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-semibold disabled:opacity-50';

  useEffect(() => {
    setProfileName(activeAccount.name || '');
    setProfilePhone(activeAccount.phone || '');
    setProfileCompany(activeAccount.company || '');
    setProfileRera(activeAccount.reraNumber || '');
    setProfileFeedback(null);
    setDeleteReason('');
    setDeleteFeedback(null);
  }, [activeAccount.id, activeAccount.name, activeAccount.phone, activeAccount.company, activeAccount.reraNumber]);

  useEffect(() => {
    setPending(null);
    setQuery('');
    setRoleFilter('All');
    setStatusFilter('All');
  }, [activeAccount.id, canManage]);

  useEffect(() => {
    let active = true;
    setDirectory(null);
    setDirectoryError(null);
    if (canReadDirectory) {
      void apiRequest<{ ok: boolean; count: number; users: AdminManagedUserRecord[] }>('/api/admin/users', { cache: 'no-store' }).then(res => {
        if (!active) return;
        if (res.ok && Array.isArray(res.data?.users)) {
          setDirectory({ accountId: activeAccount.id, rows: res.data.users });
        } else {
          setDirectoryError({ accountId: activeAccount.id, message: 'Account directory unavailable. Retry before making access changes.' });
        }
      }).catch(() => {
        if (active) setDirectoryError({ accountId: activeAccount.id, message: 'Account directory unavailable. Retry before making access changes.' });
      });
    }
    return () => { active = false; };
  }, [activeAccount.id, canReadDirectory, reload]);

  const rows = canReadDirectory && directory?.accountId === activeAccount.id ? directory.rows : null;
  const error = directoryError?.accountId === activeAccount.id ? directoryError.message : null;
  const filtered = (rows || []).filter(account => matchesAccount(account, query, statusFilter, roleFilter));
  const serverSelf = rows?.find(account => account.id === activeAccount.id);
  const canEdit = canManage && serverSelf?.role === UserRole.SUPER_ADMIN && serverSelf.status === 'Active';

  const applyChange = async () => {
    if (!pending || !canEdit || pending.id === activeAccount.id || lock.current) return;
    const target = rows?.find(account => account.id === pending.id);
    if (!target || ('role' in pending ? target.role : target.status) !== pending.previous) { setPending(null); setReload(n => n + 1); return; }
    lock.current = true;
    setBusy(true);
    try {
      if ('role' in pending) await updateAccountRole(pending.id, pending.role);
      else await updateAccountStatus(pending.id, pending.status);
    } finally {
      setPending(null);
      setDirectory(null);
      setReload(n => n + 1);
      setBusy(false);
      lock.current = false;
    }
  };

  const refreshWorkspace = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try { await refreshLiveWorkspace(false); }
    finally { setReload(n => n + 1); setRefreshing(false); }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileBusy || !isAuthenticated || activeAccount.status === 'Suspended') return;
    if (profileName.trim().length < 2) {
      setProfileFeedback({ type: 'err', text: 'Full name must be at least 2 characters.' });
      return;
    }
    setProfileBusy(true);
    setProfileFeedback(null);
    const res = await updateOwnProfile({
      name: profileName.trim(),
      phone: profilePhone.trim(),
      company: profileCompany.trim(),
      reraNumber: profileRera.trim(),
    });
    setProfileBusy(false);
    setProfileFeedback({
      type: res.ok ? 'ok' : 'err',
      text: res.ok ? 'Profile saved to your TLC account.' : res.message || 'Could not save profile.',
    });
  };

  const handleRequestDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteBusy || !isAuthenticated || activeAccount.status === 'Suspended') return;
    setDeleteBusy(true);
    setDeleteFeedback(null);
    const res = await tlcApi.requestAccountDeletion(deleteReason.trim());
    setDeleteBusy(false);
    if (res.ok && res.data) {
      setDeleteReason('');
      setDeleteFeedback({
        type: 'ok',
        text: `${res.data.message} Reference: ${res.data.requestId}`,
      });
    } else {
      setDeleteFeedback({
        type: 'err',
        text: res.message || 'Unable to log account deletion request.',
      });
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h2 className="text-xl font-bold">{showStaffControls ? 'Workspace controls' : 'Profile & Account Settings'}</h2>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          {showStaffControls
            ? 'Current access, account administration and operational readiness'
            : 'Manage your TLC profile details, company/MahaRERA credentials, and account governance requests'}
        </p>
      </div>
      {isAuthenticated && (
        <section aria-label="My Profile and Account" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <UserCheck className="w-4 h-4 text-[#E96932]" /> My Profile &amp; Account
            </h3>
            <span className="text-[#646D72] dark:text-[#9AA3A8]">
              {activeAccount.email} · {activeAccount.role} · {activeAccount.status}
            </span>
          </div>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span>Full name *</span>
              <input
                type="text"
                required
                minLength={2}
                disabled={profileBusy || activeAccount.status === 'Suspended'}
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="space-y-1">
              <span>Mobile number (10-digit Indian)</span>
              <input
                type="tel"
                inputMode="numeric"
                placeholder="e.g. 9822012345"
                disabled={profileBusy || activeAccount.status === 'Suspended'}
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="space-y-1">
              <span>Company / Brokerage / Developer Name</span>
              <input
                type="text"
                disabled={profileBusy || activeAccount.status === 'Suspended'}
                value={profileCompany}
                onChange={(e) => setProfileCompany(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="space-y-1">
              <span>MahaRERA Registration (optional)</span>
              <input
                type="text"
                placeholder="e.g. A52100028491"
                disabled={profileBusy || activeAccount.status === 'Suspended'}
                value={profileRera}
                onChange={(e) => setProfileRera(e.target.value)}
                className={inputClass}
              />
            </label>
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
              <button
                type="submit"
                disabled={profileBusy || activeAccount.status === 'Suspended'}
                className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 font-semibold text-[#121619] disabled:opacity-50"
              >
                {profileBusy ? 'Saving…' : 'Save Profile'}
              </button>
              {profileFeedback && (
                <p role={profileFeedback.type === 'err' ? 'alert' : 'status'} className={profileFeedback.type === 'err' ? 'text-[#B84514] dark:text-[#F48A5D]' : 'text-[#15803D] dark:text-[#4ADE80]'}>
                  {profileFeedback.text}
                </p>
              )}
            </div>
          </form>
          {activeAccount.role !== UserRole.SUPER_ADMIN && (
            <form onSubmit={(e) => void handleRequestDeletion(e)} className="pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] space-y-2">
              <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Account Deletion Request</div>
              <p className="text-[#646D72] dark:text-[#9AA3A8]">
                Submit a formal account deletion request for TLC Admin review. Existing deal and audit records remain preserved per compliance policy.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={500}
                  placeholder="Optional reason for account deletion request"
                  disabled={deleteBusy || activeAccount.status === 'Suspended'}
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  className={inputClass}
                />
                <button
                  type="submit"
                  disabled={deleteBusy || activeAccount.status === 'Suspended'}
                  className={actionClass + ' whitespace-nowrap'}
                >
                  {deleteBusy ? 'Submitting…' : 'Request Account Deletion'}
                </button>
              </div>
              {deleteFeedback && (
                <p role={deleteFeedback.type === 'err' ? 'alert' : 'status'} className={deleteFeedback.type === 'err' ? 'text-[#B84514] dark:text-[#F48A5D]' : 'text-[#15803D] dark:text-[#4ADE80]'}>
                  {deleteFeedback.text}
                </p>
              )}
            </form>
          )}
        </section>
      )}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
        <h3 className="flex items-center gap-2 text-base font-semibold"><ShieldCheck className="w-4 h-4" /> Current session permissions</h3>
        <p>{activeAccount.name} · {activeAccount.role} · {activeAccount.status}</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {([
            ['Staff workspace', isAuthenticated && isStaffSession && activeAccount.status === 'Active'],
            ['Account access updates', Boolean(canEdit)],
            ['Listing approval controls', isAuthenticated && activeAccount.status === 'Active' && canApprovePublish(activeAccount.role)],
            ['Property submission controls', isAuthenticated && canSubmitUpload(activeAccount.role, activeAccount.status)],
            ['Confidential phone display', isAuthenticated && activeAccount.status === 'Active' && canRevealPhones],
            ['Internal staff role', isInternalStaffRole(activeAccount.role)],
          ] as const).map(([label, allowed]) => <div key={label} className="rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] p-3"><p>{label}</p><p className="mt-1 font-semibold">{allowed ? 'Available' : 'Not available'}</p></div>)}
        </div>
        <p className="text-[#646D72] dark:text-[#9AA3A8]">Interface visibility is not a server authorization audit. All privileged operations remain subject to existing API checks.</p>
      </section>
      {showStaffControls && (
      <>
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
        <h3 className="text-base font-semibold">Workspace preferences</h3>
        <p className="text-[#646D72] dark:text-[#9AA3A8]">Local workspace preferences, not production database policy.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1"><span>Commercial division name</span><input type="text" disabled={!canManage} value={settings.companyNameCommercial} onChange={e => updateSettings({ companyNameCommercial: e.target.value })} className={inputClass} /></label>
          <label className="space-y-1"><span>Verification validity window (days)</span><div className="flex gap-2"><input type="number" min="15" max="180" step="1" disabled={!canManage} value={verificationDays} onChange={e => setVerificationDays(e.target.value)} className={inputClass} /><button type="button" disabled={!canManage || !daysValid} onClick={() => updateSettings({ verificationValidityDays: Number(verificationDays) })} className={actionClass}>Apply</button></div></label>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={!canSetPhonePreference} checked={canSetPhonePreference && settings.revealConfidentialPhones} onChange={e => updateSettings({ revealConfidentialPhones: e.target.checked })} className="accent-[#E96932]" /> Show full contacts where already permitted</label>
        </div>
      </section>
      {canManage && (
        <AdminDeveloperSalesApprovalsPanel
          onApprovalsUpdated={() => {
            setDirectory(null);
            setReload((n) => n + 1);
          }}
        />
      )}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-base font-semibold">User accounts &amp; access</h3><p className="text-[#646D72] dark:text-[#9AA3A8]">Server-loaded directory. Access changes require an active Super Admin.</p></div>{canReadDirectory && <button type="button" disabled={busy} onClick={() => { setDirectory(null); setReload(n => n + 1); }} className={actionClass}><RefreshCw className="w-4 h-4" /> Refresh accounts</button>}</div>
        {!canReadDirectory ? <p>Account directory unavailable for this role or session.</p> : error ? <p role="alert" className="text-[#B84514] dark:text-[#F48A5D]">{error}</p> : !rows ? <p role="status">Loading account directory…</p> : <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{(['All', 'Active', 'Pending Approval', 'Suspended'] as const).map(status => <button type="button" key={status} aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)} className={actionClass + ' flex-col items-start py-2 ' + (statusFilter === status ? 'border-[#E96932]' : '')}><span>{status}</span><strong className="text-lg tabular-nums">{status === 'All' ? rows.length : rows.filter(a => a.status === status).length}</strong></button>)}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><input type="search" aria-label="Search accounts" placeholder="Name, email, company or role" value={query} onChange={e => setQuery(e.target.value)} className={inputClass} /><select aria-label="Filter account role" value={roleFilter} onChange={e => setRoleFilter(e.target.value as typeof roleFilter)} className={inputClass}><option value="All">All roles</option>{Object.values(UserRole).filter(role => role !== UserRole.GUEST).map(role => <option key={role}>{role}</option>)}</select></div>
          <p role="status">{filtered.length} of {rows.length} server-loaded accounts</p>
          {!canEdit && <p className="text-[#646D72] dark:text-[#9AA3A8]">Read-only account directory.</p>}
          <div className="divide-y divide-[#E6E3DD] dark:divide-[#272E34]">{filtered.length === 0 ? <p className="py-4">No accounts match the filters.</p> : filtered.map(acc => <div key={acc.id} className="py-3 flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="font-semibold text-sm break-words">{acc.name} · {acc.status}{acc.id === activeAccount.id ? ' · Current session' : ''}</p><p className="text-[#646D72] dark:text-[#9AA3A8] break-all">{acc.role} · {acc.company || acc.division} · {acc.email}</p></div>
            {canEdit && acc.id !== activeAccount.id && <div className="flex flex-wrap gap-2"><select aria-label={'Role for ' + acc.name} value={acc.role} disabled={busy || !!pending} onChange={e => setPending({ id: acc.id, name: acc.name, previous: acc.role, role: e.target.value as UserRole })} className="min-h-11 max-w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2">{Object.values(UserRole).filter(role => role !== UserRole.GUEST).map(role => <option key={role}>{role}</option>)}</select><button type="button" disabled={busy || !!pending} onClick={() => setPending({ id: acc.id, name: acc.name, previous: acc.status, status: acc.status === 'Active' ? 'Suspended' : 'Active' })} className={actionClass}>{acc.status === 'Active' ? 'Suspend' : acc.status === 'Suspended' ? 'Reactivate' : 'Approve'}</button></div>}
          </div>)}</div>
        </>}
        {pending && canEdit && <div role="dialog" aria-label="Confirm account access change" className="rounded-lg border border-[#E96932] p-3 space-y-2"><p className="font-semibold">Confirm access change for {pending.name}</p><p>{pending.previous} → {'role' in pending ? pending.role : pending.status}</p><p>Server validation applies; staff roles require an authorized company email. The account's existing access may change.</p><div className="flex gap-2"><button type="button" disabled={busy} onClick={() => void applyChange()} className={actionClass}>{busy ? 'Submitting…' : 'Confirm change'}</button><button type="button" disabled={busy} onClick={() => setPending(null)} className={actionClass}>Cancel</button></div></div>}
      </section>
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">Operational readiness</h3><button type="button" disabled={refreshing || busy} onClick={() => void refreshWorkspace()} className={actionClass}><RefreshCw className="w-4 h-4" />{refreshing ? 'Refreshing…' : 'Refresh workspace'}</button></div>
        <p>Inventory refresh: {inventoryLoadError ? 'Unavailable; displayed counts may be stale' : 'No inventory error reported'}</p>
        <p>Loaded commercial properties: {properties.length} · Loaded workspace leads: {leads.length}</p>
        <p>Server summary: {adminSummary ? 'Loaded' : 'Not available'} · Last reported sync: {adminSummary?.masterSheetSync?.lastSyncAt || 'Not recorded'} · Sync status: {adminSummary?.masterSheetSync?.lastSyncStatus || 'Not recorded'}</p>
        <p className="text-[#646D72] dark:text-[#9AA3A8]">These indicators do not certify deployment, security, database backup or production health.</p>
        {canEdit && <button type="button" disabled={!!inventoryLoadError || busy} onClick={() => { if (window.confirm('Export the loaded inventory? This file may contain confidential unit identifiers. Keep it private.')) exportInventoryCsv(); }} className={actionClass}><Download className="w-4 h-4" /> Export loaded inventory CSV</button>}
        <p className="text-[#646D72] dark:text-[#9AA3A8]">Full local-state JSON export, restore and starter-data reset are not offered in production settings. Use an authorized database backup and recovery workflow.</p>
      </section>
      </>
      )}
    </div>
  );
};

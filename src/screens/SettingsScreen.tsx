import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, Database, Download, Eye, FileQuestion, LogOut, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react';
import { AccountStatus, AvailabilityStatus, UserRole } from '../types/tlc';
import { AdminManagedUserRecord, apiRequest, tlcApi } from '../lib/apiClient';
import { AdminDeveloperSalesApprovalsPanel } from '../components/AdminDeveloperSalesApprovalsPanel';
import { SuperAdminReconciliationCard } from '../components/SuperAdminReconciliationCard';
import { useTlcStore } from '../store/useTlcStore';
import { canApprovePublish, canRevealConfidentialPhones, canSubmitUpload, isInternalStaffRole } from '../utils/permissions';

type AccessChange =
  | { id: string; name: string; previous: string; role: UserRole }
  | { id: string; name: string; previous: string; status: AccountStatus; decision?: 'Approved' | 'Rejected' | 'Documents Requested' };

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
    updateAccountStatus, updateAccountRole, exportInventoryCsv, properties, leads,
    inventoryLoadError, adminSummary, refreshLiveWorkspace, signOut, notify, setRoute, updateOwnProfile,
    dryRunPreview, runMasterSheetDryRun, syncMasterSheetFromServer,
    sourceMissingProperties, loadSourceMissingProperties, reconfirmSourceMissingProperty,
    incompleteInventory, loadIncompleteInventory, dismissIncompleteProperty,
  } = useTlcStore();

  const isStaff = isInternalStaffRole(activeAccount.role);
  const showStaffControls = isStaff && isStaffSession;
  const canManage = canChangeAccess(activeAccount.role, activeAccount.status, isAuthenticated);
  const canReadDirectory = isAuthenticated && isStaffSession && activeAccount.status === 'Active' && canApprovePublish(activeAccount.role);
  const canSetPhonePreference = isAuthenticated && activeAccount.status === 'Active' && canRevealConfidentialPhones(activeAccount.role, true);
  const [adminTab, setAdminTab] = useState<'access' | 'workspace' | 'data-sync'>(() => {
    if (typeof window === 'undefined') return 'access';
    const hint = window.sessionStorage.getItem('tlc_settings_tab');
    if (hint === 'data-sync' || hint === 'workspace' || hint === 'access') {
      window.sessionStorage.removeItem('tlc_settings_tab');
      return hint;
    }
    return 'access';
  });
  const [dryRunLoading, setDryRunLoading] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [dryRunError, setDryRunError] = useState<string | null>(null);
  const [syncBusyId, setSyncBusyId] = useState<string | null>(null);

  // Self-profile editing (Broker, Developer, Owner, Client, Staff)
  const [profileName, setProfileName] = useState(activeAccount.name || '');
  const [profileCompany, setProfileCompany] = useState(activeAccount.company || '');
  const [profilePhone, setProfilePhone] = useState(activeAccount.phone || '');
  const [profileRera, setProfileRera] = useState(activeAccount.reraNumber || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileStatusMsg, setProfileStatusMsg] = useState<string | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteFeedback, setDeleteFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Persistent user notifications
  const [notifications, setNotifications] = useState<Array<{
    id: string;
    category: string;
    title: string;
    message: string;
    status?: string;
    actionRoute?: string;
    read: boolean;
    createdAt: string;
  }>>([]);

  useEffect(() => {
    setProfileName(activeAccount.name || '');
    setProfileCompany(activeAccount.company || '');
    setProfilePhone(activeAccount.phone || '');
    setProfileRera(activeAccount.reraNumber || '');
  }, [activeAccount.id, activeAccount.name, activeAccount.company, activeAccount.phone, activeAccount.reraNumber]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    tlcApi.listNotifications().then((res) => {
      if (active && res.ok && res.data?.notifications) {
        setNotifications(res.data.notifications);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [isAuthenticated, activeAccount.id]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileSaving) return;
    setProfileSaving(true);
    setProfileStatusMsg(null);
    const res = await updateOwnProfile({
      name: profileName.trim(),
      company: profileCompany.trim(),
      phone: profilePhone.trim(),
      reraNumber: profileRera.trim(),
    });
    setProfileSaving(false);
    if (res.ok) {
      setProfileStatusMsg('Profile saved.');
      notify('Account profile updated.', 'success');
      await refreshLiveWorkspace(false);
    } else {
      setProfileStatusMsg(res.message || 'Could not save profile.');
    }
  };

  const handleRequestDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteBusy || !isAuthenticated || activeAccount.status === 'Suspended') return;
    setDeleteBusy(true);
    setDeleteFeedback(null);
    const res = await tlcApi.requestAccountDeletion(deleteReason.trim() || undefined);
    setDeleteBusy(false);
    if (res.ok) {
      setDeleteReason('');
      setDeleteFeedback({ type: 'ok', text: res.message || 'Account deletion request submitted for TLC Admin review.' });
    } else {
      setDeleteFeedback({ type: 'err', text: res.message || 'Could not submit account deletion request.' });
    }
  };

  // Admin directory state
  const [directory, setDirectory] = useState<{ accountId: string; rows: AdminManagedUserRecord[] } | null>(null);
  const [directoryError, setDirectoryError] = useState<{ accountId: string; message: string } | null>(null);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | AccountStatus>('All');
  const [roleFilter, setRoleFilter] = useState<'All' | UserRole>('All');
  const [pending, setPending] = useState<AccessChange | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [verificationDays, setVerificationDays] = useState(String(settings.verificationValidityDays));
  const daysValid = /^\d+$/.test(verificationDays.trim()) && Number(verificationDays) >= 15 && Number(verificationDays) <= 180;
  const inputClass = 'w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm disabled:opacity-60';
  const actionClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-semibold text-xs disabled:opacity-50';

  useEffect(() => {
    setPending(null);
    setDecisionNote('');
    setQuery('');
    setRoleFilter('All');
    setStatusFilter('All');
  }, [activeAccount.id, canManage]);

  useEffect(() => {
    let active = true;
    setDirectory(null);
    setDirectoryError(null);
    if (canReadDirectory && adminTab === 'access') {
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
  }, [activeAccount.id, canReadDirectory, adminTab, reload]);

  useEffect(() => {
    if (!showStaffControls || adminTab !== 'data-sync' || !canManage) return;
    void loadSourceMissingProperties();
    void loadIncompleteInventory();
  }, [showStaffControls, adminTab, canManage]);

  const rows = canReadDirectory && directory?.accountId === activeAccount.id ? directory.rows : null;
  const error = directoryError?.accountId === activeAccount.id ? directoryError.message : null;
  const filtered = (rows || []).filter(account => matchesAccount(account, query, statusFilter, roleFilter));
  const serverSelf = rows?.find(account => account.id === activeAccount.id);
  const canEdit = canManage && serverSelf?.role === UserRole.SUPER_ADMIN && serverSelf.status === 'Active';

  const applyChange = async () => {
    if (!pending || !canEdit || pending.id === activeAccount.id || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if ('role' in pending) {
        await updateAccountRole(pending.id, pending.role);
      } else if (pending.decision) {
        const res = await tlcApi.updateAdminUser(pending.id, {
          status: pending.status,
          decision: pending.decision,
          reason: decisionNote.trim() || undefined,
        });
        if (res.ok) notify(`Account ${pending.decision.toLowerCase()} for ${pending.name}.`, 'success');
        else notify(res.message || 'Could not update account status.', 'warning');
      } else {
        await updateAccountStatus(pending.id, pending.status);
      }
    } finally {
      setPending(null);
      setDecisionNote('');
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

  // External portal users (Broker, Developer, Owner, Client): Clean Account & Profile Settings
  if (!isStaff) {
    return (
      <div className="space-y-5 max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E6E3DD] dark:border-[#272E34]">
          <div>
            <h2 className="text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">Account Settings</h2>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Manage your {activeAccount.role} profile, verification details, and status notifications.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold hover:bg-[#FEE2E2] hover:text-[#DC2626]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>

        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#E96932]" />
              <h3 className="text-sm font-bold">My Profile &amp; Account</h3>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                activeAccount.status === 'Active'
                  ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#142D1E] dark:text-[#86EFAC]'
                  : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2D2412] dark:text-[#FCD34D]'
              }`}
            >
              {activeAccount.role} · {activeAccount.status}
            </span>
          </div>

          <form onSubmit={(e) => void handleSaveProfile(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold">Full Name</span>
              <input
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Email (Verified Login)</span>
              <input type="email" value={activeAccount.email || ''} disabled className={inputClass} />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">
                {activeAccount.role === UserRole.DEVELOPER ? 'Developer / Group Name' : 'Firm / Company Name'}
              </span>
              <input
                type="text"
                value={profileCompany}
                onChange={(e) => setProfileCompany(e.target.value)}
                placeholder={activeAccount.role === UserRole.DEVELOPER ? 'e.g. Gagan Developers' : 'e.g. Pune Commercial Advisory'}
                className={inputClass}
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Mobile Number</span>
              <input
                type="tel"
                inputMode="numeric"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                placeholder="10-digit mobile number"
                className={inputClass}
              />
            </label>
            {(activeAccount.role === UserRole.BROKER || activeAccount.role === UserRole.DEVELOPER) && (
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold">MahaRERA Registration Number</span>
                <input
                  type="text"
                  value={profileRera}
                  onChange={(e) => setProfileRera(e.target.value)}
                  placeholder="e.g. A521000XXXXX or P521000XXXXX"
                  className={inputClass}
                />
              </label>
            )}
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
              {profileStatusMsg ? (
                <span role="status" className="text-xs font-medium text-[#16A34A]">
                  {profileStatusMsg}
                </span>
              ) : (
                <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Changes sync directly to your TLC account profile.
                </span>
              )}
              <button
                type="submit"
                disabled={profileSaving}
                className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold disabled:opacity-60"
              >
                {profileSaving ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </form>
        </section>

        {activeAccount.role !== UserRole.SUPER_ADMIN && (
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2 text-xs">
            <h3 className="text-sm font-bold">Account Deletion Request</h3>
            <p className="text-[#646D72] dark:text-[#9AA3A8]">
              Submit a non-destructive account deletion request for TLC Admin review. Deal and audit records remain preserved per compliance policy.
            </p>
            <form onSubmit={(e) => void handleRequestDeletion(e)} className="flex flex-col sm:flex-row gap-2">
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
            </form>
            {deleteFeedback && (
              <p role={deleteFeedback.type === 'err' ? 'alert' : 'status'} className={deleteFeedback.type === 'err' ? 'text-[#B84514] dark:text-[#F48A5D]' : 'text-[#15803D] dark:text-[#4ADE80]'}>
                {deleteFeedback.text}
              </p>
            )}
          </section>
        )}

        {/* Notifications & Status Updates */}
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#E96932]" />
            <h3 className="text-sm font-bold">Notifications &amp; Approval Updates ({notifications.length})</h3>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Status updates on your verification, project claims, listings, and empanelments will appear here.
            </p>
          ) : (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {notifications.map((n) => (
                <div key={n.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] flex items-center gap-1.5">
                      <span>{n.title}</span>
                      {n.status && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FFF1EB] text-[#B84514] text-[10px]">
                          {n.status}
                        </span>
                      )}
                    </div>
                    <p className="text-[#646D72] dark:text-[#9AA3A8]">{n.message}</p>
                    <p className="text-[10px] text-[#737C82]">{new Date(n.createdAt).toLocaleString('en-IN')}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => {
                        void tlcApi.markNotificationRead(n.id);
                        setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                      }}
                      className="min-h-9 px-2.5 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-semibold shrink-0"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {activeAccount.role === UserRole.DEVELOPER && (
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>Looking for project-level reconfirmation, completeness, or POC settings?</span>
            <button
              type="button"
              onClick={() => setRoute('projects')}
              className="min-h-10 px-3 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
            >
              Open My Projects
            </button>
          </div>
        )}
      </div>
    );
  }

  // Staff / Super Admin Workspace Controls & User Verification Directory
  const lastSyncMeta = adminSummary?.masterSheetSync;
  const lastSyncSummary = (lastSyncMeta?.lastSyncSummary || null) as Record<string, unknown> | null;
  const handleRunDryRun = async () => {
    setDryRunLoading(true);
    setDryRunError(null);
    try {
      const res = await runMasterSheetDryRun();
      if (!res.ok) {
        setDryRunError(res.message || 'Master Sheet dry-run preview failed. Check Render logs for [master-sheet-sync].');
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'Master Sheet scan timed out after 45s. Please try again or check Render logs for [master-sheet-sync].'
          : err instanceof Error
            ? err.message
            : 'Unexpected error while scanning Master Sheet.';
      setDryRunError(msg);
    } finally {
      setDryRunLoading(false);
    }
  };
  const handleRunSync = async () => {
    setSyncLoading(true);
    setDryRunError(null);
    try {
      const res = await syncMasterSheetFromServer();
      if (!res.ok) {
        setDryRunError(res.message || 'Master Sheet live sync failed. Check Render logs for [master-sheet-sync].');
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'Master Sheet sync timed out after 45s. Please try again or check Render logs for [master-sheet-sync].'
          : err instanceof Error
            ? err.message
            : 'Unexpected error while syncing Master Sheet.';
      setDryRunError(msg);
    } finally {
      setSyncLoading(false);
    }
  };
  const handleReconfirm = async (id: string, action: 'publish' | 'reverification' | 'closed' | 'archive', availabilityStatus?: AvailabilityStatus) => {
    setSyncBusyId(id);
    try {
      await reconfirmSourceMissingProperty(id, { action, availabilityStatus });
    } finally {
      setSyncBusyId(null);
    }
  };

  return (
    <div className="space-y-4 max-w-5xl">
      <div>
        <h2 className="text-xl font-bold">Administration</h2>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          Access &amp; user approvals, workspace preferences, and Master Sheet data sync
        </p>
      </div>

      <nav aria-label="Administration sections" className="flex flex-wrap gap-1.5 border-b border-[#E6E3DD] dark:border-[#272E34] pb-2">
        {(
          [
            ['access', 'Access & Users'],
            ['workspace', 'Workspace'],
            ...(canManage ? ([['data-sync', 'Data Sync']] as const) : []),
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={adminTab === id}
            onClick={() => setAdminTab(id)}
            className={
              'min-h-10 rounded-lg px-3.5 text-xs font-semibold transition-colors ' +
              (adminTab === id
                ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                : 'text-[#646D72] dark:text-[#B4BDC2] hover:bg-[#F4F2EE] dark:hover:bg-[#252C32]')
            }
          >
            {label}
          </button>
        ))}
      </nav>

      {adminTab === 'workspace' && (
        <>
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
          </section>
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
            <h3 className="text-base font-semibold">Workspace preferences</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1"><span>Commercial division name</span><input type="text" disabled={!canManage} value={settings.companyNameCommercial} onChange={e => updateSettings({ companyNameCommercial: e.target.value })} className={inputClass} /></label>
              <label className="space-y-1"><span>Verification validity window (days)</span><div className="flex gap-2"><input type="number" inputMode="numeric" min="15" max="180" step="1" disabled={!canManage} value={verificationDays} onChange={e => setVerificationDays(e.target.value)} className={inputClass} /><button type="button" disabled={!canManage || !daysValid} onClick={() => updateSettings({ verificationValidityDays: Number(verificationDays) })} className={actionClass}>Apply</button></div></label>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={!canSetPhonePreference} checked={canSetPhonePreference && settings.revealConfidentialPhones} onChange={e => updateSettings({ revealConfidentialPhones: e.target.checked })} className="accent-[#E96932]" /> Show full contacts where already permitted</label>
            </div>
          </section>
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">Operational readiness</h3><button type="button" disabled={refreshing || busy} onClick={() => void refreshWorkspace()} className={actionClass}><RefreshCw className="w-4 h-4" />{refreshing ? 'Refreshing…' : 'Refresh workspace'}</button></div>
            <p>Inventory refresh: {inventoryLoadError ? 'Unavailable; displayed counts may be stale' : 'No inventory error reported'}</p>
            <p>Loaded commercial properties: {properties.length} · Loaded workspace leads: {leads.length}</p>
            <p>Server summary: {adminSummary ? 'Loaded' : 'Not available'} · Last reported sync: {adminSummary?.masterSheetSync?.lastSyncAt || 'Not recorded'} · Sync status: {adminSummary?.masterSheetSync?.lastSyncStatus || 'Not recorded'}</p>
            {canEdit && <button type="button" disabled={!!inventoryLoadError || busy} onClick={() => { if (window.confirm('Export the loaded inventory? This file may contain confidential unit identifiers. Keep it private.')) exportInventoryCsv(); }} className={actionClass}><Download className="w-4 h-4" /> Export loaded inventory CSV</button>}
          </section>
        </>
      )}

      {adminTab === 'access' && (
        <>
          {canManage && (
            <AdminDeveloperSalesApprovalsPanel
              onApprovalsUpdated={() => {
                setDirectory(null);
                setReload((n) => n + 1);
              }}
            />
          )}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-base font-semibold">User accounts &amp; verification approvals</h3><p className="text-[#646D72] dark:text-[#9AA3A8]">Approve, reject, or request documents from Broker and Developer accounts.</p></div>{canReadDirectory && <button type="button" disabled={busy} onClick={() => { setDirectory(null); setReload(n => n + 1); }} className={actionClass}><RefreshCw className="w-4 h-4" /> Refresh accounts</button>}</div>
            {!canReadDirectory ? <p>Account directory unavailable for this role or session.</p> : error ? <p role="alert" className="text-[#B84514] dark:text-[#F48A5D]">{error}</p> : !rows ? <p role="status">Loading account directory…</p> : <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{(['All', 'Active', 'Pending Approval', 'Suspended'] as const).map(status => <button type="button" key={status} aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)} className={actionClass + ' flex-col items-start py-2 ' + (statusFilter === status ? 'border-[#E96932]' : '')}><span>{status}</span><strong className="text-lg tabular-nums">{status === 'All' ? rows.length : rows.filter(a => a.status === status).length}</strong></button>)}</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter account role">
                {(['All', UserRole.BROKER, UserRole.DEVELOPER, UserRole.OWNER, UserRole.CLIENT, UserRole.SUPER_ADMIN, UserRole.ADMIN] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={roleFilter === r}
                    onClick={() => setRoleFilter(r)}
                    className={`min-h-9 px-2.5 rounded-md border text-[11px] font-semibold ${
                      roleFilter === r
                        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514]'
                        : 'border-[#DCD8D0] dark:border-[#2F373D]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <input type="search" aria-label="Search accounts" placeholder="Name, email, company or role" value={query} onChange={e => setQuery(e.target.value)} className={inputClass} />
              <p role="status">{filtered.length} of {rows.length} server-loaded accounts</p>
              <div className="divide-y divide-[#E6E3DD] dark:divide-[#272E34]">{filtered.length === 0 ? <p className="py-4">No accounts match the filters.</p> : filtered.map(acc => <div key={acc.id} className="py-3 flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="font-semibold text-sm break-words">{acc.name} · {acc.status}{acc.id === activeAccount.id ? ' · Current session' : ''}</p><p className="text-[#646D72] dark:text-[#9AA3A8] break-all">{acc.role} · {acc.company || acc.division} · {acc.email}{acc.reraNumber ? ` · RERA: ${acc.reraNumber}` : ''}</p></div>
                {canEdit && acc.id !== activeAccount.id && (
                  <div className="flex flex-wrap gap-1.5">
                    {acc.status === 'Pending Approval' ? (
                      <>
                        <button type="button" disabled={busy || !!pending} onClick={() => setPending({ id: acc.id, name: acc.name, previous: acc.status, status: 'Active', decision: 'Approved' })} className="min-h-10 inline-flex items-center gap-1 rounded-lg bg-[#16A34A] text-white px-3 text-xs font-semibold"><CheckCircle2 className="w-3.5 h-3.5" />Approve</button>
                        <button type="button" disabled={busy || !!pending} onClick={() => setPending({ id: acc.id, name: acc.name, previous: acc.status, status: 'Pending Approval', decision: 'Documents Requested' })} className="min-h-10 inline-flex items-center gap-1 rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 px-3 text-xs font-semibold"><FileQuestion className="w-3.5 h-3.5" />Request Documents</button>
                        <button type="button" disabled={busy || !!pending} onClick={() => setPending({ id: acc.id, name: acc.name, previous: acc.status, status: 'Suspended', decision: 'Rejected' })} className="min-h-10 rounded-lg border border-red-300 text-red-700 px-3 text-xs font-semibold">Reject</button>
                      </>
                    ) : (
                      <button type="button" disabled={busy || !!pending} onClick={() => setPending({ id: acc.id, name: acc.name, previous: acc.status, status: acc.status === 'Active' ? 'Suspended' : 'Active', decision: acc.status === 'Active' ? 'Rejected' : 'Approved' })} className={actionClass}>{acc.status === 'Active' ? 'Suspend' : 'Reactivate'}</button>
                    )}
                  </div>
                )}
              </div>)}</div>
            </>}
            {pending && canEdit && (
              <div role="dialog" aria-label="Confirm account access change" className="rounded-lg border border-[#E96932] bg-[#FFF8F5] dark:bg-[#211A17] p-3.5 space-y-2.5">
                <p className="font-semibold">Confirm {('decision' in pending && pending.decision) || 'access change'} for {pending.name}</p>
                <p className="text-[#646D72] dark:text-[#9AA3A8]">{pending.previous} → {'role' in pending ? pending.role : pending.status}</p>
                <input
                  type="text"
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder={'decision' in pending && pending.decision === 'Documents Requested' ? 'Specify required documents (e.g. MahaRERA, GST, Authorization letter)' : 'Optional note sent to user'}
                  className={inputClass}
                />
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => void applyChange()} className="min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold disabled:opacity-50">{busy ? 'Submitting…' : 'Confirm'}</button>
                  <button type="button" disabled={busy} onClick={() => { setPending(null); setDecisionNote(''); }} className={actionClass}>Cancel</button>
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {canManage && adminTab === 'data-sync' && (
        <div className="space-y-4">
          <section id="admin-sync" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#E96932]" />
                  <h3 className="text-sm font-semibold">Master Sheet Synchronization &amp; Dry-Run Preview</h3>
                </div>
                <p className="text-[#646D72] dark:text-[#9AA3A8]">
                  Last Sync:{' '}
                  <strong className="text-[#202629] dark:text-[#F5F5F2]">
                    {lastSyncMeta?.lastSyncAt
                      ? new Date(lastSyncMeta.lastSyncAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
                      : 'Inventory not yet committed'}
                  </strong>{' '}
                  · Status: <strong>{lastSyncMeta?.lastSyncStatus || 'Ready for Dry-Run'}</strong>
                </p>
                {lastSyncSummary && (
                  <p className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    {String(lastSyncSummary.propertiesUpserted ?? 0)} properties ·{' '}
                    {String(lastSyncSummary.verifiedProperties ?? 0)} verified ·{' '}
                    {String(lastSyncSummary.reverificationProperties ?? 0)} reverification ·{' '}
                    {String(lastSyncSummary.incompleteCount ?? 0)} incomplete ·{' '}
                    {String(lastSyncSummary.duplicateCount ?? 0)} duplicates
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={dryRunLoading || syncLoading}
                  onClick={() => void handleRunDryRun()}
                  className={actionClass}
                >
                  <Eye className="w-3.5 h-3.5 text-[#E96932]" />
                  <span>{dryRunLoading ? 'Scanning Sheet…' : 'Dry-Run Preview'}</span>
                </button>
                <button
                  type="button"
                  disabled={dryRunLoading || syncLoading}
                  onClick={() => void handleRunSync()}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 px-3 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-bold transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncLoading ? 'animate-spin' : ''}`} />
                  <span>{syncLoading ? 'Syncing Sheet…' : 'Sync Live Master Sheet'}</span>
                </button>
              </div>
            </div>
            {dryRunError && (
              <div
                role="alert"
                data-master-sheet-error="true"
                className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2.5 text-xs text-red-800 dark:text-red-200 flex items-start justify-between gap-2"
              >
                <span className="font-medium break-words">{dryRunError}</span>
                <button
                  type="button"
                  onClick={() => setDryRunError(null)}
                  className="text-[11px] font-semibold underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}
            {dryRunPreview && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
                {[
                  ['Eligible', dryRunPreview.summary.eligibleCount],
                  ['Verified', dryRunPreview.summary.verifiedEligibleCount],
                  ['Reverification', dryRunPreview.summary.reverificationRequiredCount],
                  ['Duplicates', dryRunPreview.summary.duplicateCount],
                  ['Incomplete', dryRunPreview.summary.incompleteCount],
                  ['Closed', dryRunPreview.summary.closedExcludedCount],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-lg bg-[#FAF9F6] dark:bg-[#121619] p-2.5">
                    <div className="text-[11px] text-[#646D72]">{label}</div>
                    <div className="text-base font-bold font-mono-num">{val}</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <SuperAdminReconciliationCard
            enabled={activeAccount.role === UserRole.SUPER_ADMIN}
            accountKey={`${activeAccount.id}:${activeAccount.role}`}
          />

          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
            <h3 className="text-sm font-semibold">Absent from Master Sheet — Reconciliation ({sourceMissingProperties.length})</h3>
            {sourceMissingProperties.length === 0 ? (
              <p className="text-[#15803D] dark:text-[#4ADE80]">All historical listings match the latest Master Sheet lifecycle state.</p>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {sourceMissingProperties.slice(0, 15).map((prop) => (
                  <div key={prop.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold"><span className="font-mono-num">{prop.propertyCode}</span> · {prop.projectName}</div>
                      <div className="text-[11px] text-[#646D72]">{prop.location} · {prop.availabilityStatus}</div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" disabled={syncBusyId === prop.id} onClick={() => void handleReconfirm(prop.id, 'publish', AvailabilityStatus.AVAILABLE)} className="min-h-9 px-2.5 rounded-lg bg-[#16A34A] text-white font-semibold disabled:opacity-50">Reconfirm</button>
                      <button type="button" disabled={syncBusyId === prop.id} onClick={() => void handleReconfirm(prop.id, 'reverification', AvailabilityStatus.NOT_CONFIRMED)} className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] font-medium disabled:opacity-50">Reverify</button>
                      <button type="button" disabled={syncBusyId === prop.id} onClick={() => void handleReconfirm(prop.id, 'archive')} className="min-h-9 px-2.5 rounded-lg border border-red-200 text-red-700 font-medium disabled:opacity-50">Archive</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
            <h3 className="text-sm font-semibold">Incomplete Inventory Queue ({incompleteInventory.length})</h3>
            {incompleteInventory.length === 0 ? (
              <p className="text-[#15803D] dark:text-[#4ADE80]">No incomplete Master Sheet rows pending recovery.</p>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {incompleteInventory.slice(0, 15).map((rec) => (
                  <div key={rec.tempId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold"><span className="font-mono-num">{rec.propertyCode}</span> · {rec.projectName || '— Missing Project —'}</div>
                      <div className="text-[11px] text-[#B91C1C]">Missing: {rec.missingFields.join(', ')}</div>
                    </div>
                    <button type="button" onClick={() => void dismissIncompleteProperty(rec.tempId)} className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] font-medium hover:text-[#DC2626]">Dismiss</button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

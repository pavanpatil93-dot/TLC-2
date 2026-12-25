import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, Plus, Search, ShieldCheck, UserCheck, X } from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { WhatsAppIcon } from './WhatsAppIcon';
import {
  DEVELOPER_REP_DESIGNATIONS,
  buildDeveloperRepInvitePath,
  buildDeveloperRepInviteWhatsAppMessage,
  buildDeveloperRepInviteWhatsAppUrl,
  type DeveloperRepDesignation,
} from '../utils/developerRepInvite';
import {
  isContactPickerSupported,
  pickSinglePhoneContact,
} from '../utils/contactPicker';

export interface DeveloperInviteProjectRef {
  id: string;
  officialName: string;
  locality?: string;
  developerName?: string;
}

interface DeveloperInviteModalProps {
  project: DeveloperInviteProjectRef | null;
  onClose: () => void;
  onInvited?: () => void;
}

export function buildDeveloperInviteUrl(origin: string, inviteToken: string, projectId: string): string {
  const base = origin.replace(/\/+$/, '');
  const params = new URLSearchParams({
    intakeToken: inviteToken,
    projectId,
    inviteRole: 'developer',
  });
  return `${base}/?${params.toString()}`;
}

export function buildDeveloperInviteMessage(
  project: DeveloperInviteProjectRef,
  inviteUrl: string,
  contactName?: string,
): string {
  return buildDeveloperRepInviteWhatsAppMessage({
    projectName: project.officialName,
    inviteUrl,
    repName: contactName,
    locality: project.locality,
  });
}

interface DirectoryRepCandidate {
  id: string;
  userId?: string;
  name: string;
  mobile: string;
  designation: string;
  developerName?: string;
  projectId?: string;
  projectName?: string;
  matchedProjectDeveloper: boolean;
}

export const DeveloperInviteModal: React.FC<DeveloperInviteModalProps> = ({
  project,
  onClose,
  onInvited,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryReps, setDirectoryReps] = useState<DirectoryRepCandidate[]>([]);
  const [totalDirectoryCount, setTotalDirectoryCount] = useState<number>(0);
  const [searching, setSearching] = useState(false);
  const [selectedRepId, setSelectedRepId] = useState<string | null>(null);
  const [showManualNew, setShowManualNew] = useState(false);

  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [designation, setDesignation] = useState<DeveloperRepDesignation>(DEVELOPER_REP_DESIGNATIONS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [waUrl, setWaUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  useEffect(() => {
    if (!project) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await tlcApi.searchDeveloperRepDirectory({
          q: searchQuery,
          projectId: project.id,
          developerName: project.developerName,
          limit: 25,
        });
        if (!active) return;
        if (res.ok && res.data?.items) {
          setDirectoryReps(res.data.items);
          setTotalDirectoryCount(res.data.totalDirectoryCount || res.data.items.length);
          if (res.data.items.length === 0 && !searchQuery.trim()) {
            setShowManualNew(true);
          }
        }
      } catch {
        // Fallback cleanly to manual entry if offline
      } finally {
        if (active) setSearching(false);
      }
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [project, searchQuery]);

  if (!project) return null;

  const handleSelectDirectoryRep = (rep: DirectoryRepCandidate) => {
    setSelectedRepId(rep.id);
    setContactName(rep.name);
    setPhone(rep.mobile);
    const matchedDesig = DEVELOPER_REP_DESIGNATIONS.find(
      (d) => d.toLowerCase() === (rep.designation || '').trim().toLowerCase()
    );
    if (matchedDesig) setDesignation(matchedDesig);
    setShowManualNew(false);
    setInviteUrl(null);
    setWaUrl(null);
  };

  const handleGenerate = async () => {
    if (busy) return;
    const digits = phone.replace(/\D/g, '');
    const cleanPhone = digits.length >= 10 ? digits.slice(-10) : '';
    if (showManualNew && cleanPhone.length !== 10) {
      setError('Enter a valid 10-digit WhatsApp mobile number for the representative.');
      return;
    }

    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const origin =
        typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in';
      const res = await tlcApi.createProjectDeveloperRepInvite(project.id, {
        designation,
        repName: contactName.trim() || undefined,
        repPhone: cleanPhone || undefined,
        origin,
      });

      if (res.ok && res.data?.invite) {
        setInviteUrl(res.data.invite.inviteUrl);
        setWaUrl(res.data.invite.whatsappUrl);
        onInvited?.();
        return;
      }

      // Legacy fallback if project endpoint unavailable
      const labelBase = `Developer Rep Invite (${designation}): ${project.officialName} (${project.id})`;
      const label = contactName.trim() ? `${labelBase} - ${contactName.trim()}` : labelBase;
      const fallback = await tlcApi.createIntakeInvitation({
        intakeScope: 'Commercial Project',
        label: label.slice(0, 180),
        expiresInHours: 168,
      });
      if (!fallback.ok || !fallback.data?.inviteToken) {
        setError(
          res.message ||
            fallback.message ||
            'Could not generate developer invitation link. Ensure you are signed in as TLC Admin.'
        );
        return;
      }
      const url = `${origin.replace(/\/+$/, '')}${buildDeveloperRepInvitePath(fallback.data.inviteToken)}`;
      setInviteUrl(url);
      setWaUrl(
        buildDeveloperRepInviteWhatsAppUrl({
          projectName: project.officialName,
          inviteUrl: url,
          designation,
          repName: contactName.trim() || undefined,
          locality: project.locality,
          phone: cleanPhone || undefined,
        })
      );
      onInvited?.();
    } catch {
      setError('Network error while generating invitation link. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Copy failed. Please select and copy the link manually.');
    }
  };

  const handleCopyMessage = async () => {
    if (!inviteUrl) return;
    const text = buildDeveloperRepInviteWhatsAppMessage({
      projectName: project.officialName,
      inviteUrl,
      designation,
      repName: contactName.trim() || undefined,
      locality: project.locality,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg(true);
      window.setTimeout(() => setCopiedMsg(false), 2000);
    } catch {
      setError('Copy failed. Please use Send Invite via WhatsApp.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`Invite Developer for ${project.officialName}`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] shadow-2xl p-4 sm:p-5 space-y-3.5 text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
              Invite Developer Rep
            </h3>
            <p className="mt-0.5 text-[#646D72] dark:text-[#9AA3A8] truncate">
              {project.officialName}
              {project.locality ? ` · ${project.locality}` : ''}
              {project.developerName ? ` · ${project.developerName}` : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Invite Developer dialog"
            onClick={onClose}
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Designation 1-row pills */}
        <div className="space-y-1.5">
          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Role / Designation</span>
          <div className="flex flex-wrap gap-1.5">
            {DEVELOPER_REP_DESIGNATIONS.map((roleOpt) => {
              const active = designation === roleOpt;
              return (
                <button
                  key={roleOpt}
                  type="button"
                  onClick={() => {
                    setDesignation(roleOpt);
                    setInviteUrl(null);
                  }}
                  className={`h-9 px-3 rounded-lg border font-semibold transition-colors ${
                    active
                      ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619] dark:border-[#F5F5F2]'
                      : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                  }`}
                >
                  {roleOpt}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search Existing 752+ Developer Reps First */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
              Search Existing Developer Reps
              {totalDirectoryCount > 0 ? ` (${totalDirectoryCount} verified)` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                setShowManualNew((v) => !v);
                setSelectedRepId(null);
                if (!showManualNew) {
                  setContactName('');
                  setPhone('');
                }
                setInviteUrl(null);
              }}
              className="inline-flex items-center gap-1 font-semibold text-[#E96932] hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              {showManualNew ? 'Pick from directory' : 'New Representative'}
            </button>
          </div>

          {!showManualNew ? (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#7A8287] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search rep name, 10-digit mobile, or developer…"
                  className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                />
              </div>

              <div className="max-h-44 overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] divide-y divide-[#EFECE6] dark:divide-[#232A30]">
                {searching && directoryReps.length === 0 ? (
                  <div className="p-3 text-center text-[#646D72] flex items-center justify-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Searching directory…</span>
                  </div>
                ) : directoryReps.length === 0 ? (
                  <div className="p-3 text-center text-[#646D72] space-y-1.5">
                    <p>No matching representative found.</p>
                    <button
                      type="button"
                      onClick={() => setShowManualNew(true)}
                      className="inline-flex items-center gap-1 font-semibold text-[#E96932]"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add New Representative
                    </button>
                  </div>
                ) : (
                  directoryReps.map((rep) => {
                    const isSelected = selectedRepId === rep.id;
                    return (
                      <button
                        key={rep.id}
                        type="button"
                        onClick={() => handleSelectDirectoryRep(rep)}
                        className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
                          isSelected
                            ? 'bg-[#FFF5F0] dark:bg-[#2A1D17]'
                            : 'hover:bg-[#F8F7F4] dark:hover:bg-[#1D2328]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                              {rep.name}
                            </span>
                            {rep.matchedProjectDeveloper && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-[10px] font-semibold shrink-0">
                                Project Builder
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                            +91 {rep.mobile}
                            {rep.developerName ? ` · ${rep.developerName}` : ''}
                            {rep.designation ? ` · ${rep.designation}` : ''}
                          </p>
                        </div>
                        {isSelected && <UserCheck className="w-4 h-4 text-[#E96932] shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Manual / Selected Rep Confirmation Inputs (1-row h-11) */}
        {(showManualNew || selectedRepId || contactName || phone) && (
          <div className="space-y-2.5 pt-1">
            {isContactPickerSupported() && (
              <button
                type="button"
                onClick={async () => {
                  const picked = await pickSinglePhoneContact();
                  if (!picked) return;
                  if (picked.name) setContactName(picked.name);
                  if (picked.phone) setPhone(picked.phone);
                  setSelectedRepId(null);
                  setShowManualNew(true);
                  setInviteUrl(null);
                  setWaUrl(null);
                }}
                className="h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <span aria-hidden="true">📱</span>
                <span>Pick from Contacts</span>
              </button>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Rep Name</span>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => {
                    setContactName(e.target.value);
                    setInviteUrl(null);
                  }}
                  placeholder="e.g. Rajesh Kulkarni"
                  className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">10-Digit WhatsApp</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                    setInviteUrl(null);
                  }}
                  placeholder="98XXXXXXXX"
                  className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
            </div>
          </div>
        )}

        <p className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-3 py-2 text-[11px] text-[#5C6469] dark:text-[#9AA3A8]">
          Single-use 7-day magic invite link. Grants scoped access to update{' '}
          <strong className="text-[#202629] dark:text-[#F5F5F2]">{project.officialName}</strong> specs,
          photos &amp; direct builder stock only. Zero access to private broker/owner contacts.
        </p>

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 px-3 py-2 text-red-700 dark:text-red-300"
          >
            {error}
          </p>
        )}

        {!inviteUrl ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGenerate()}
            className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-white font-semibold disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <WhatsAppIcon className="w-4 h-4" />}
            <span>{busy ? 'Generating 7-Day Link…' : 'Create 7-Day WhatsApp Invite'}</span>
          </button>
        ) : (
          <div className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={inviteUrl}
                aria-label="Developer invitation link"
                className="flex-1 h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-[11px] font-mono text-[#202629] dark:text-[#F5F5F2]"
              />
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Invite Link'}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white font-semibold px-4 whitespace-nowrap"
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  <span>Send Invite via WhatsApp</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleCopyMessage()}
                className="h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
              >
                {copiedMsg ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedMsg ? 'Pitch Copied' : 'Copy Message'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-11 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface DeveloperInviteClaimModalProps {
  token: string;
  onActivate: (
    token: string,
    name: string,
    mobile: string
  ) => Promise<{ ok: boolean; message: string; projectSlug?: string }>;
  onDismiss: () => void;
}

export const DeveloperInviteClaimModal: React.FC<DeveloperInviteClaimModalProps> = ({
  token,
  onActivate,
  onDismiss,
}) => {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectMeta, setProjectMeta] = useState<{
    projectName: string;
    locality: string;
    developerName?: string;
    designation: string;
  } | null>(null);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      const res = await tlcApi.getPublicDeveloperRepInvite(token);
      if (!active) return;
      if (!res.ok || !res.data?.invite) {
        setError(res.message || 'This Developer Representative invite link is invalid, expired, or already used.');
        setLoading(false);
        return;
      }
      const inv = res.data.invite;
      setProjectMeta({
        projectName: inv.projectName,
        locality: inv.locality,
        developerName: inv.developerName,
        designation: inv.designation,
      });
      if (inv.prefillName) setName(inv.prefillName);
      if (inv.prefillMobile) setMobile(inv.prefillMobile);

      const cleanPrefillMobile = String(inv.prefillMobile || '').replace(/\D/g, '').slice(-10);
      const cleanPrefillName = String(inv.prefillName || '').trim();
      if (cleanPrefillName.length >= 2 && /^[6-9]\d{9}$/.test(cleanPrefillMobile)) {
        setSubmitting(true);
        const autoRes = await onActivate(token, cleanPrefillName, cleanPrefillMobile);
        if (!active) return;
        setSubmitting(false);
        if (autoRes.ok) {
          setLoading(false);
          onDismiss();
          return;
        }
        setError(autoRes.message);
      }
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
    if (!name.trim() || name.trim().length < 2) {
      setError('Enter your full name to activate project access.');
      return;
    }
    if (cleanMobile.length !== 10) {
      setError('Enter your valid 10-digit WhatsApp mobile number.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await onActivate(token, name.trim(), cleanMobile);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onDismiss();
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Activate Developer Representative Access"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] shadow-2xl p-5 space-y-4 text-xs">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#FFF3ED] dark:bg-[#2A1D17] text-[#E96932] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                Developer Representative Access
              </h3>
              <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                The Leasing Company · India&apos;s First &amp; Only Commercial Property Portal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close invite activation"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-[#646D72]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Verifying invitation…</span>
          </div>
        ) : projectMeta ? (
          <form onSubmit={(e) => void handleClaim(e)} className="space-y-3.5">
            <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-1">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-[#E96932]">
                {projectMeta.designation}
              </div>
              <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                {projectMeta.projectName}
              </div>
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {[projectMeta.locality, projectMeta.developerName].filter(Boolean).join(' · ')}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Your Full Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rajesh Kulkarni"
                className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                10-Digit WhatsApp Mobile
              </span>
              <input
                type="tel"
                inputMode="numeric"
                required
                maxLength={10}
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="98XXXXXXXX"
                className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
              />
            </label>

            {error && (
              <p
                role="alert"
                className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 px-3 py-2 text-red-700 dark:text-red-300"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-white font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>{submitting ? 'Activating Access…' : 'Activate Project Access'}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <p
              role="alert"
              className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 px-3 py-2.5 text-red-700 dark:text-red-300"
            >
              {error || 'Invitation expired or already claimed.'}
            </p>
            <button
              type="button"
              onClick={onDismiss}
              className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
            >
              Browse Explore Projects
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, X } from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { WhatsAppIcon } from './WhatsAppIcon';
import {
  DEVELOPER_REP_DESIGNATIONS,
  buildDeveloperRepInvitePath,
  buildDeveloperRepInviteWhatsAppUrl,
  type DeveloperRepDesignation,
} from '../utils/developerRepInvite';

export interface DeveloperInviteProjectRef {
  id: string;
  officialName: string;
  locality?: string;
  developerName?: string;
}

interface DeveloperInviteModalProps {
  project: DeveloperInviteProjectRef | null;
  onClose: () => void;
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
  const greeting = contactName?.trim() ? `Hi ${contactName.trim()},` : 'Hello,';
  const loc = project.locality?.trim() ? ` (${project.locality.trim()})` : '';
  return [
    greeting,
    `You are invited to register on The Leasing Company (TLC) Developer Portal for *${project.officialName}*${loc}.`,
    `Please complete your developer registration and project assignment request here (subject to TLC approval):`,
    inviteUrl,
  ].join('\n\n');
}

export const DeveloperInviteModal: React.FC<DeveloperInviteModalProps> = ({ project, onClose }) => {
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [designation, setDesignation] = useState<DeveloperRepDesignation>(DEVELOPER_REP_DESIGNATIONS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [waUrl, setWaUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!project) return null;

  const handleGenerate = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const labelBase = `Developer Rep Invite (${designation}): ${project.officialName} (${project.id})`;
      const label = contactName.trim() ? `${labelBase} - ${contactName.trim()}` : labelBase;
      const res = await tlcApi.createIntakeInvitation({
        intakeScope: 'Commercial Project',
        label: label.slice(0, 180),
        expiresInHours: 168,
      });
      if (!res.ok || !res.data?.inviteToken) {
        setError(res.message || 'Could not generate developer invitation link. Ensure you are signed in with an active authorized account.');
        return;
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in';
      const url = `${origin.replace(/\/+$/, '')}${buildDeveloperRepInvitePath(res.data.inviteToken)}`;
      const digits = phone.replace(/\D/g, '');
      const cleanPhone = digits.length >= 10 ? digits.slice(-10) : undefined;
      setInviteUrl(url);
      setWaUrl(
        buildDeveloperRepInviteWhatsAppUrl({
          projectName: project.officialName,
          inviteUrl: url,
          designation,
          repName: contactName.trim() || undefined,
          phone: cleanPhone,
        }),
      );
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

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`Invite Developer for ${project.officialName}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] shadow-2xl p-5 space-y-4 text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">Invite Developer</h3>
            <p className="mt-0.5 text-[#646D72] dark:text-[#9AA3A8] truncate">
              {project.officialName}
              {project.locality ? ` · ${project.locality}` : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Invite Developer dialog"
            onClick={onClose}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="rounded-lg bg-[#FFF8F5] dark:bg-[#1E1917] border border-[#E96932]/30 px-3 py-2 text-[#7A3B1E] dark:text-[#F4B497]">
          Generates a secure 7-day, project-specific invitation link with a prefilled WhatsApp message. Developer registration and project assignment remain subject to TLC approval.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Contact Name (optional)</span>
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="e.g. Rajesh Kulkarni"
              className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">WhatsApp Number (optional)</span>
            <input
              type="tel"
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit mobile"
              className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
            />
          </label>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 px-3 py-2 text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        {!inviteUrl ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGenerate()}
            className="w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <WhatsAppIcon className="w-4 h-4" />}
            <span>{busy ? 'Generating secure link…' : 'Generate Developer Invite Link'}</span>
          </button>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Project-Specific Invite Link</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={inviteUrl}
                  aria-label="Developer invitation link"
                  className="flex-1 min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-[11px] font-mono"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white font-semibold px-4"
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  <span>Send on WhatsApp</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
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

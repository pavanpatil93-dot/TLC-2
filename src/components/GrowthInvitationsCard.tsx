import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, UserPlus } from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { WhatsAppIcon } from './WhatsAppIcon';

export function buildBrokerInviteUrl(origin: string, inviteToken: string): string {
  const base = origin.replace(/\/+$/, '');
  const params = new URLSearchParams({
    intakeToken: inviteToken,
    inviteRole: 'broker',
    redirect: 'explore',
  });
  return `${base}/?${params.toString()}`;
}

export function buildBrokerInviteMessage(inviteUrl: string): string {
  return [
    'Hello,',
    'You are invited to join *The Leasing Company (TLC) Broker Connect* — Pune\'s verified commercial real estate network.',
    'Register now to explore verified commercial properties and collaborate on deals:',
    inviteUrl,
  ].join('\n\n');
}

export function buildGeneralDeveloperInviteUrl(origin: string, inviteToken: string): string {
  const base = origin.replace(/\/+$/, '');
  const params = new URLSearchParams({
    intakeToken: inviteToken,
    inviteRole: 'developer',
  });
  return `${base}/?${params.toString()}`;
}

export function buildGeneralDeveloperInviteMessage(inviteUrl: string): string {
  return [
    'Hello,',
    'You are invited to register on *The Leasing Company (TLC) Developer Portal*.',
    'Complete your developer registration and project assignment request here (subject to TLC approval):',
    inviteUrl,
  ].join('\n\n');
}

interface InviteState {
  url: string;
  waUrl: string;
}

export const GrowthInvitationsCard: React.FC = () => {
  const [devState, setDevState] = useState<InviteState | null>(null);
  const [brokerState, setBrokerState] = useState<InviteState | null>(null);
  const [busyRole, setBusyRole] = useState<'developer' | 'broker' | null>(null);
  const [copiedRole, setCopiedRole] = useState<'developer' | 'broker' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in';

  const generateInvite = async (role: 'developer' | 'broker') => {
    if (busyRole) return;
    setBusyRole(role);
    setError(null);
    try {
      const label =
        role === 'broker'
          ? 'Broker Connect WhatsApp Invitation'
          : 'Developer Portal WhatsApp Invitation';
      const res = await tlcApi.createIntakeInvitation({
        intakeScope: role === 'broker' ? 'All' : 'Commercial Project',
        label,
        expiresInHours: 168,
      });
      if (!res.ok || !res.data?.inviteToken) {
        setError(res.message || `Could not create ${role} invitation link.`);
        return;
      }
      if (role === 'broker') {
        const url = buildBrokerInviteUrl(origin, res.data.inviteToken);
        setBrokerState({ url, waUrl: buildWhatsAppUrl(buildBrokerInviteMessage(url)) });
      } else {
        const url = buildGeneralDeveloperInviteUrl(origin, res.data.inviteToken);
        setDevState({ url, waUrl: buildWhatsAppUrl(buildGeneralDeveloperInviteMessage(url)) });
      }
    } catch {
      setError(`Network error creating ${role} invitation link.`);
    } finally {
      setBusyRole(null);
    }
  };

  const handleCopy = async (role: 'developer' | 'broker', url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedRole(role);
      window.setTimeout(() => setCopiedRole(null), 2000);
    } catch {
      setError('Copy failed. Please copy the link manually.');
    }
  };

  const renderTile = (
    role: 'developer' | 'broker',
    title: string,
    description: string,
    state: InviteState | null,
  ) => (
    <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-[#202629] dark:text-[#F5F5F2]">{title}</h4>
          <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{description}</p>
        </div>
        <UserPlus className="w-4 h-4 text-[#E96932] shrink-0" />
      </div>

      {!state ? (
        <button
          type="button"
          disabled={busyRole === role}
          onClick={() => void generateInvite(role)}
          className="w-full min-h-10 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
        >
          {busyRole === role ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <WhatsAppIcon className="w-3.5 h-3.5" />}
          <span>{busyRole === role ? 'Generating…' : `Generate ${role === 'broker' ? 'Broker' : 'Developer'} Invite`}</span>
        </button>
      ) : (
        <div className="space-y-2">
          <input
            type="text"
            readOnly
            value={state.url}
            aria-label={`${title} link`}
            className="w-full min-h-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-[11px] font-mono"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopy(role, state.url)}
              className="flex-1 min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              {copiedRole === role ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedRole === role ? 'Copied' : 'Copy Link'}</span>
            </button>
            <a
              href={state.waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-10 px-3 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <WhatsAppIcon className="w-3.5 h-3.5" />
              <span>Share on WhatsApp</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <section
      aria-label="Growth Invitations"
      className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3"
    >
      <div>
        <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
          Growth Invitations (WhatsApp &amp; Direct Link)
        </h3>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          Generate 7-day reusable registration links for Developers and Brokers using TLC&apos;s existing invitation infrastructure.
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {renderTile(
          'developer',
          'Developer Invitation',
          'Developer registration & project assignment link (subject to TLC approval).',
          devState,
        )}
        {renderTile(
          'broker',
          'Broker Invitation',
          'Broker Connect registration link — redirects registered brokers to Explore Properties.',
          brokerState,
        )}
      </div>
    </section>
  );
};

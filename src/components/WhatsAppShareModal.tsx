import React, { useEffect, useMemo, useState } from 'react';
import { Building2, Check, Copy, ShieldCheck, X } from 'lucide-react';
import { AreaRateBasis, DirectoryProject, PropertyItem, UserRole } from '../types/tlc';
import {
  buildWhatsAppUrl,
  formatProjectForWhatsApp,
  formatPropertyForWhatsApp,
  formatShortlistForWhatsApp,
} from '../utils/whatsapp';
import { isPricePrivate } from '../utils/publicPrice';
import { resolveProjectPageMedia, resolvePropertyMedia } from '../utils/projectMedia';
import { buildSingleProjectSeoSlug } from '../utils/seoUrls';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi } from '../lib/apiClient';
import { WhatsAppIcon } from './WhatsAppIcon';

interface WhatsAppShareModalProps {
  open: boolean;
  properties: PropertyItem[];
  project?: DirectoryProject | null;
  projectUnitsCount?: number;
  areaBasis?: AreaRateBasis;
  onClose: () => void;
}

export const OFFICIAL_TLC_WHATSAPP_DISPLAY = '+91 9766880099';
export const OFFICIAL_TLC_WHATSAPP_DIGITS = '919766880099';
const TLC_DESK_TOKEN = '__TLC_OFFICIAL_WHATSAPP_DESK__';

function escapeLiteralRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function redactWhatsAppShareText(
  rawText: string,
  confidentialValues: Array<string | undefined | null> = [],
): string {
  if (!rawText || !rawText.trim()) return '';
  let out = rawText
    .replace(/\+91[\s.-]?97668[\s.-]?80099/g, TLC_DESK_TOKEN)
    .replace(/\b91[\s.-]?97668[\s.-]?80099\b/g, TLC_DESK_TOKEN)
    .replace(/\b97668[\s.-]?80099\b/g, TLC_DESK_TOKEN);

  for (const raw of confidentialValues) {
    const cleaned = (raw ?? '').trim();
    if (!cleaned || cleaned === '-' || /^n\/?a$/i.test(cleaned)) continue;
    if (cleaned.replace(/\D/g, '').endsWith('9766880099')) continue;
    out = out.replace(new RegExp(escapeLiteralRegex(cleaned), 'gi'), '[redacted]');
  }

  out = out
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[contact protected]')
    .replace(
      /(?<![A-Za-z0-9])(?:\+?91[\s.-]?)?[6-9]\d{4}[\s.-]?\d{5}(?![A-Za-z0-9])/g,
      `[contact protected — enquire via ${OFFICIAL_TLC_WHATSAPP_DISPLAY}]`,
    )
    .replace(
      /(?<![A-Za-z0-9])(?:\+?91[\s.-]?)?[6-9](?:[\s.-]?\d){9}(?![A-Za-z0-9])/g,
      `[contact protected — enquire via ${OFFICIAL_TLC_WHATSAPP_DISPLAY}]`,
    );

  out = out.split(TLC_DESK_TOKEN).join(OFFICIAL_TLC_WHATSAPP_DISPLAY);
  if (!out.includes(OFFICIAL_TLC_WHATSAPP_DISPLAY)) {
    out = `${out.trimEnd()}\n\n*Enquiries & Site Visits:* TLC Desk — ${OFFICIAL_TLC_WHATSAPP_DISPLAY}`;
  }
  return out;
}

function validShareRecipient(value: string): boolean {
  const input = value.trim();
  if (!input) return true;
  if (!/^\+?[\d\s()-]+$/.test(input)) return false;
  const digits = input.replace(/\D/g, '');
  return (digits.length === 10 || (digits.length >= 11 && digits.length <= 15 && digits[0] !== '0'));
}

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  open,
  properties,
  project = null,
  projectUnitsCount = 0,
  areaBasis = AreaRateBasis.CARPET,
  onClose,
}) => {
  const {
    notify,
    activeAccount,
    isAuthenticated,
    myReferralToken,
    activeReferral,
    centralMediaLibrary,
    projects,
  } = useTlcStore();
  const [text, setText] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [copied, setCopied] = useState(false);
  const recipientValid = validShareRecipient(recipientPhone);
  const closeShare = () => { setRecipientPhone(''); setCopied(false); setText(''); onClose(); };
  useEffect(() => { setRecipientPhone(''); setCopied(false); }, [open, activeAccount.id]);
  const [freshToken, setFreshToken] = useState<{accountId: string; token: string} | null>(null);
  const brokerShare = String(activeAccount.role) === UserRole.BROKER && isAuthenticated && import.meta.env.VITE_TLC_ENABLE_PERSONALIZED_REFERRALS === 'true';
  const ownToken = freshToken?.accountId === activeAccount.id ? freshToken.token : undefined;
  const blocked = brokerShare && !ownToken;
  useEffect(() => {
    setFreshToken(null);
    if (!open || !brokerShare) return;
    let cancelled = false;
    void tlcApi.getMyReferralToken().then(r => {
      if (!cancelled && r.ok && r.data?.refToken) setFreshToken({accountId: activeAccount.id, token: r.data.refToken});
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [open, brokerShare, activeAccount.id]);

  const primaryProperty = properties[0] ?? null;
  const previewPath = project ? '/api/og/image/project/' + encodeURIComponent(buildSingleProjectSeoSlug(project)) : primaryProperty ? '/api/og/image/property/' + encodeURIComponent(primaryProperty.propertyCode.trim().toLowerCase()) : '';
  const [previewFailed, setPreviewFailed] = useState(false);
  useEffect(() => setPreviewFailed(false), [previewPath, open]);
  const resolvedThumbnail = useMemo(() => {
    if (project) {
      const projMedia = resolveProjectPageMedia(project, centralMediaLibrary, false);
      if (projMedia.coverPhoto) {
        return {
          url: projMedia.coverPhoto.url,
          category: projMedia.coverPhoto.category,
          projectName: project.officialName,
          isInherited: true,
        };
      }
      return null;
    }
    if (!primaryProperty) return null;
    return resolvePropertyMedia(primaryProperty, centralMediaLibrary, projects, false).whatsappThumbnail;
  }, [project, primaryProperty, centralMediaLibrary, projects]);

  const confidentialValues = useMemo(() => {
    const out: string[] = [];
    const safeContext = new Set(
      [
        ...(project ? [project.officialName, project.locality, project.developerName] : []),
        ...properties.flatMap((p) => [p.propertyCode, p.projectName, p.location]),
        'TLC Owner Desk',
        'TLC Desk',
        'The Leasing Company',
      ]
        .map((s) => (s ?? '').trim().toLowerCase())
        .filter(Boolean),
    );
    for (const p of properties) {
      for (const phone of [p.ownerPhone, p.brokerPhone]) {
        const cleaned = (phone ?? '').trim();
        if (cleaned.replace(/\D/g, '').length >= 6) out.push(cleaned);
      }
      const unit = (p.unitNumber ?? '').trim();
      if (unit.length >= 2 && unit !== '-' && !safeContext.has(unit.toLowerCase())) {
        out.push(unit);
      }
      for (const person of [p.ownerName, p.brokerName]) {
        const cleaned = (person ?? '').trim();
        if (cleaned.length >= 4 && !safeContext.has(cleaned.toLowerCase())) {
          out.push(cleaned);
        }
      }
      const remarks = (p.remarks ?? '').trim();
      if (remarks.length >= 5 && !safeContext.has(remarks.toLowerCase())) {
        out.push(remarks);
      }
      if (isPricePrivate(p)) {
        const hiddenAmt = p.priceOrRent || p.rent || p.priceSale;
        if (hiddenAmt && hiddenAmt > 0) {
          out.push(`₹${hiddenAmt.toLocaleString('en-IN')}`);
        }
      }
    }
    if (project) {
      const pocPhone = (project.builderPocPhone ?? '').trim();
      if (pocPhone.replace(/\D/g, '').length >= 6) out.push(pocPhone);
      const pocName = (project.builderPocName ?? '').trim();
      if (pocName.length >= 4 && !safeContext.has(pocName.toLowerCase())) out.push(pocName);
    }
    return out;
  }, [properties, project]);

  useEffect(() => {
    if (!open || (!properties.length && !project)) return;
    const verifiedToken = brokerShare ? ownToken : myReferralToken || activeReferral?.refToken || undefined;
    const sender =
      isAuthenticated && verifiedToken && (brokerShare || myReferralToken)
        ? {
            accountId: activeAccount.id,
            refToken: verifiedToken,
            name: activeAccount.name,
            phone: undefined,
            company: activeAccount.company,
            reraNumber: activeAccount.reraNumber,
            role: activeAccount.role,
          }
        : verifiedToken && activeReferral
          ? {
              refToken: verifiedToken,
              name: activeReferral.name,
              phone: activeReferral.contactSharingEnabled ? activeReferral.phone : undefined,
              company: activeReferral.company,
              reraNumber: activeReferral.reraNumber,
              role: activeReferral.roleLabel,
            }
          : undefined;

    const rawFormatted = project
      ? formatProjectForWhatsApp(project, {
          verifiedUnitsCount: projectUnitsCount,
          sender,
        })
      : properties.length === 1
        ? formatPropertyForWhatsApp(properties[0], { areaBasis, sender })
        : formatShortlistForWhatsApp(properties, areaBasis, sender);

    setText(redactWhatsAppShareText(rawFormatted, confidentialValues));
    setCopied(false);
  }, [
    open,
    properties,
    project,
    projectUnitsCount,
    areaBasis,
    isAuthenticated,
    activeAccount,
    myReferralToken,
    activeReferral,
    brokerShare,
    ownToken,
    confidentialValues,
  ]);

  if (!open || (!properties.length && !project)) return null;

  const safeText = redactWhatsAppShareText(text, confidentialValues);

  const logShareInitiated = () => {
    if (!isAuthenticated) return;
    const canLog =
      activeAccount.role === UserRole.BROKER ||
      activeAccount.role === UserRole.DEVELOPER ||
      [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.COMMERCIAL_MANAGER, UserRole.SALES_EXECUTIVE].includes(
        activeAccount.role,
      );
    if (!canLog) return;
    const targetType = project ? 'Project' : properties.length > 1 ? 'Shortlist' : 'Property';
    const targetId = project?.id ?? primaryProperty?.id;
    const summary = project
      ? `Share Initiated: Project ${project.officialName}`
      : properties.length > 1
        ? `Share Initiated: ${properties.length} properties shortlist`
        : `Share Initiated: Property ${primaryProperty?.propertyCode ?? ''}`.trim();
    void tlcApi.logWhatsAppCommunication({ targetType, targetId, summary }).catch(() => {});
  };

  const handleCopy = async () => {
    if (blocked || !safeText.trim()) return;
    try {
      await navigator.clipboard.writeText(safeText);
      setCopied(true);
      logShareInitiated();
      notify('Privacy-safe WhatsApp message copied to clipboard', 'success');
    } catch {
      notify('Copy blocked by browser — select text manually.', 'warning');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-black/45" onClick={closeShare} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-labelledby="tlc-whatsapp-share-title" className="relative z-10 w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <h2 id="tlc-whatsapp-share-title" className="text-base font-bold">
              {project ? 'Executive Project WhatsApp Share' : 'Executive WhatsApp Share'}
            </h2>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
              Owner contacts, unit numbers &amp; internal remarks stripped automatically · TLC Desk {OFFICIAL_TLC_WHATSAPP_DISPLAY}
            </p>
          </div>
          <button
            type="button"
            onClick={closeShare}
            aria-label="Close share dialog"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(primaryProperty || project) && (
          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-2.5 flex items-center gap-3">
            <div className="w-20 h-14 rounded-md overflow-hidden border border-[#DCD8D0] dark:border-[#2C343A] bg-[#ECE9E3] dark:bg-[#20272C] shrink-0 flex items-center justify-center">
              {previewPath && !previewFailed ? (
                <img
                  src={previewPath}
                  onError={() => setPreviewFailed(true)}
                  alt={project ? project.officialName : primaryProperty?.projectName || 'Property'}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Building2 className="w-5 h-5 text-[#737C82]" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                  Website link preview cover
                </span>
                {resolvedThumbnail ? (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      project
                        ? 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                        : resolvedThumbnail.isInherited
                          ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2E2310] dark:text-[#FCD34D]'
                          : 'bg-[#DCFCE7] text-[#166534] dark:bg-[#142D1E] dark:text-[#86EFAC]'
                    }`}
                  >
                    {project
                      ? 'Project Cover Candidate'
                      : resolvedThumbnail.isInherited
                        ? 'Project Photo Candidate'
                        : 'Unit Photo Candidate'}
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded bg-[#ECE9E3] dark:bg-[#252C32] text-[#525A5F] dark:text-[#A5AEB4] text-[10px] font-medium">
                    TLC Brand Cover
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
                {resolvedThumbnail
                  ? project
                    ? `Eligible local cover: ${resolvedThumbnail.category} for ${project.officialName}.`
                    : resolvedThumbnail.isInherited
                      ? `Eligible local project fallback: ${resolvedThumbnail.category} (${resolvedThumbnail.projectName}) — not unit interior.`
                      : `Eligible local unit cover: ${resolvedThumbnail.category}.`
                  : 'No approved unit or project photo found locally. The server selects the eligible cover or TLC brand fallback.'}
              </p>
              <p className="mt-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Cover is served by the public preview endpoint. WhatsApp may cache an earlier preview.</p>
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium mb-1">
            Client WhatsApp Number (optional)
          </label>
          <input
            type="tel"
            autoComplete="off"
            aria-label="Optional client WhatsApp number"
            aria-invalid={!recipientValid}
            placeholder="10 digits or international number"
            value={recipientPhone}
            onChange={(e) => setRecipientPhone(e.target.value)}
            className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-base sm:text-xs font-mono-num"
          />
          {!recipientValid && <p role="alert" className="mt-1 text-xs text-[#B84514] dark:text-[#F48A5D]">Enter a valid number or leave it blank to choose the recipient in WhatsApp.</p>}
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Preview Message</label>
          {blocked && <p role="alert" className="text-xs text-red-600">Signed broker link unavailable or loading. Close and reopen to retry before sharing.</p>}
          <textarea
            aria-label="Preview message"
            readOnly={brokerShare}
            rows={10}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-xs leading-relaxed font-mono"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 sm:flex sm:flex-wrap sm:justify-end">
          <button
            type="button"
            disabled={blocked || !safeText.trim()}
            onClick={handleCopy}
            className="inline-flex min-h-11 items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Message'}</span>
          </button>
          <a
            href={blocked || !recipientValid || !safeText.trim() ? undefined : buildWhatsAppUrl(safeText, recipientPhone)}
            aria-disabled={blocked || !recipientValid || !safeText.trim()}
            onClick={e => {
              if (blocked || !recipientValid || !safeText.trim()) {
                e.preventDefault();
              } else {
                logShareInitiated();
              }
            }}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Send via WhatsApp"
            title="Send via WhatsApp"
            className="inline-flex min-h-11 items-center gap-1.5 px-4 py-2 rounded-lg bg-[#25D366] hover:bg-[#1FB855] text-white text-xs font-semibold transition-colors"
          >
            <WhatsAppIcon className="w-4 h-4" />
            <span>Send via WhatsApp</span>
          </a>
        </div>
      </div>
    </div>
  );
};

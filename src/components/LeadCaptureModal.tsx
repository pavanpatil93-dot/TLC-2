import React, { useState } from 'react';
import { Calendar, CheckCircle2, Loader2, X } from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { WhatsAppIcon } from './WhatsAppIcon';

const TLC_DESK_WHATSAPP = '919766880099';

const REQUIREMENT_TYPES = ['Lease', 'Buy', 'Pre-Leased'] as const;
const CARPET_BANDS = ['< 500', '500–1,500', '1,500–5,000', '5,000+ sq.ft'] as const;
const FIT_OUTS = ['Bare Shell', 'Warm Shell', 'Furnished'] as const;

export interface LeadCaptureModalProps {
  open: boolean;
  onClose: () => void;
  intent: 'whatsapp_enquiry' | 'site_visit';
  projectId?: string | null;
  projectName?: string;
  microMarket?: string;
  pageUrl?: string;
}

export const LeadCaptureModal: React.FC<LeadCaptureModalProps> = ({
  open,
  onClose,
  intent,
  projectId = null,
  projectName = '',
  microMarket = '',
  pageUrl = '',
}) => {
  const [requirementType, setRequirementType] = useState<'Lease' | 'Buy' | 'Pre-Leased'>('Lease');
  const [carpetAreaBand, setCarpetAreaBand] = useState<string>('500–1,500');
  const [fitOut, setFitOut] = useState<'Bare Shell' | 'Warm Shell' | 'Furnished'>('Warm Shell');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedLead, setConfirmedLead] = useState<{
    tlcTag: string;
    requirementType: string;
    carpetAreaBand: string;
    fitOut: string;
    whatsappDigits?: string;
    recipientLabel?: string;
  } | null>(null);

  if (!open) return null;

  const cleanPhone = phone.replace(/\D/g, '').slice(-10);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (name.trim().length < 2) {
      setError('Enter your name (at least 2 characters).');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Enter a valid 10-digit Indian WhatsApp number.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const currentPageUrl =
        pageUrl || (typeof window !== 'undefined' ? window.location.href : '');
      const res = await tlcApi.capturePublicLead({
        requirementType,
        carpetAreaBand,
        fitOut,
        name: name.trim(),
        phone: cleanPhone,
        projectId,
        projectName,
        microMarket,
        pageUrl: currentPageUrl,
        intent,
      });
      if (!res.ok || !res.data?.lead?.tlcTag) {
        setError(res.message || 'Could not submit requirement. Please retry.');
        return;
      }
      setConfirmedLead({
        tlcTag: res.data.lead.tlcTag,
        requirementType: res.data.lead.requirementType,
        carpetAreaBand: res.data.lead.carpetAreaBand,
        fitOut: res.data.lead.fitOut,
        whatsappDigits: res.data.routing?.whatsappDigits || TLC_DESK_WHATSAPP,
        recipientLabel: res.data.routing?.recipientLabel || 'The Leasing Company (TLC) Desk',
      });
    } catch {
      setError('Network error while submitting requirement. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const targetWaDigits = confirmedLead?.whatsappDigits || TLC_DESK_WHATSAPP;
  const targetRecipientLabel = confirmedLead?.recipientLabel || 'The Leasing Company (TLC) Desk';
  const whatsappUrl = confirmedLead
    ? `https://wa.me/${targetWaDigits}?text=${encodeURIComponent(
        [
          `Hi ${targetRecipientLabel},`,
          `Reference: ${confirmedLead.tlcTag}`,
          projectName ? `Project: ${projectName}${microMarket ? ` (${microMarket})` : ''}` : '',
          `Requirement: ${confirmedLead.requirementType} · ${confirmedLead.carpetAreaBand} · ${confirmedLead.fitOut}`,
          `Intent: ${intent === 'site_visit' ? 'Site Visit Request' : 'Commercial Enquiry'}`,
          `Name: ${name.trim()}`,
          pageUrl || (typeof window !== 'undefined' ? window.location.href : ''),
        ]
          .filter(Boolean)
          .join('\n')
      )}`
    : '#';

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/60 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="15-Second Commercial Requirement Intake"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] shadow-2xl p-4 sm:p-5 space-y-3.5 text-xs max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#E96932]">
              {intent === 'site_visit' ? 'Request Site Visit' : 'WhatsApp Commercial Enquiry'}
            </div>
            <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
              {projectName || 'Commercial Requirement'}
            </h3>
            {microMarket && (
              <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                {microMarket}, Pune
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close requirement intake"
            className="h-9 w-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] inline-flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {confirmedLead ? (
          <div className="space-y-3.5 py-2">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Requirement Logged · {confirmedLead.tlcTag}</span>
              </div>
              <p className="text-[11px] text-emerald-900/90 dark:text-emerald-200/90">
                {confirmedLead.requirementType} · {confirmedLead.carpetAreaBand} · {confirmedLead.fitOut}
              </p>
            </div>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-11 rounded-xl bg-[#157A3D] hover:bg-[#116631] text-white font-bold inline-flex items-center justify-center gap-2"
            >
              <WhatsAppIcon className="w-4 h-4" />
              <span>Continue on WhatsApp</span>
            </a>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {/* 1. Requirement Type */}
            <div className="space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">1. Requirement Type</span>
              <div className="grid grid-cols-3 gap-1.5">
                {REQUIREMENT_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setRequirementType(t)}
                    className={`h-10 rounded-lg border font-semibold transition-colors ${
                      requirementType === t
                        ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                        : 'bg-[#F8F7F4] dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#4E565B] dark:text-[#C5CCD0]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Carpet Area Band */}
            <div className="space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">2. Carpet Area Band</span>
              <div className="grid grid-cols-2 gap-1.5">
                {CARPET_BANDS.map((band) => (
                  <button
                    key={band}
                    type="button"
                    onClick={() => setCarpetAreaBand(band)}
                    className={`h-10 rounded-lg border font-semibold transition-colors ${
                      carpetAreaBand === band
                        ? 'bg-[#202629] border-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                        : 'bg-[#F8F7F4] dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#4E565B] dark:text-[#C5CCD0]'
                    }`}
                  >
                    {band}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Fit-out */}
            <div className="space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">3. Fit-out</span>
              <div className="grid grid-cols-3 gap-1.5">
                {FIT_OUTS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFitOut(f)}
                    className={`h-10 rounded-lg border font-semibold transition-colors ${
                      fitOut === f
                        ? 'bg-[#202629] border-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                        : 'bg-[#F8F7F4] dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#4E565B] dark:text-[#C5CCD0]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Name + 10-digit WhatsApp Number */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Your Name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">WhatsApp Number</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10-digit mobile"
                  className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
            </div>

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
              className="w-full h-11 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : intent === 'site_visit' ? (
                <Calendar className="w-4 h-4" />
              ) : (
                <WhatsAppIcon className="w-4 h-4" />
              )}
              <span>
                {submitting
                  ? 'Logging Requirement…'
                  : intent === 'site_visit'
                    ? 'Confirm Site Visit Request'
                    : 'Get TLC-TAG & Continue to WhatsApp'}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

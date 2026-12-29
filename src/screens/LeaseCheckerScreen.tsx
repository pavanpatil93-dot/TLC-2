import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient.ts';
import { applyPageSeoMeta } from '../utils/seoMeta.ts';

export type LeaseRiskLevel = 'Red Flag' | 'Watch Out' | 'Looks Standard';

export interface LeaseFindingItem {
  id: string;
  category: string;
  riskLevel: LeaseRiskLevel;
  clauseFound: string;
  explanation: string;
  suggestedTweak: string;
}

export interface LeaseAnalysisPayload {
  overallRiskScore: 'Low' | 'Moderate' | 'High';
  numericScore: number;
  redFlagCount: number;
  watchOutCount: number;
  standardCount: number;
  disclaimer: string;
  findings: LeaseFindingItem[];
}

export interface LeaseCheckerScreenProps {
  initialAnalysis?: LeaseAnalysisPayload | null;
}

const MAX_BYTES = 10 * 1024 * 1024;

export const LeaseCheckerScreen: React.FC<LeaseCheckerScreenProps> = ({
  initialAnalysis = null,
}) => {
  const [text, setText] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<LeaseAnalysisPayload | null>(initialAnalysis);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Lead gate for full report (top 2 findings are free)
  const [unlocked, setUnlocked] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateTag, setGateTag] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: '1-Click Commercial Lease & CAM Red-Flag Checker | The Leasing Company',
      description:
        'Check your Indian commercial Leave & License or lease draft for lock-in asymmetry, uncapped CAM charges, deposit risks, and fit-out restoration traps.',
      canonicalUrl: 'https://www.theleasingcompany.in/lease-checker',
    });
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      setPdfFile(null);
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Please upload a PDF file only.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setErrorMsg('PDF exceeds the 10 MB maximum limit.');
      return;
    }
    setPdfFile(file);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setUnlocked(false);
    setGateTag(null);

    if (!pdfFile && text.trim().length < 30) {
      setErrorMsg('Upload a PDF draft or paste at least 30 characters of lease clauses.');
      return;
    }

    setBusy(true);
    try {
      let body: Record<string, string> = {};
      if (pdfFile) {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read PDF.'));
          reader.readAsDataURL(pdfFile);
        });
        body = {
          pdfBase64: base64,
          fileName: pdfFile.name,
          mimeType: pdfFile.type || 'application/pdf',
        };
      } else {
        body = { text: text.trim() };
      }

      const res = await fetch('/api/lease-checker/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        analysis?: LeaseAnalysisPayload;
      };
      if (!res.ok || !json.ok || !json.analysis) {
        setErrorMsg(json.message || 'Could not analyze the lease document.');
        return;
      }
      setAnalysis(json.analysis);
      setExpandedId(json.analysis.findings[0]?.id || null);
    } catch {
      setErrorMsg('Unable to analyze right now. Please try pasting the key clauses.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);
    const digits = leadPhone.replace(/\D/g, '').slice(-10);
    if (leadName.trim().length < 2 || digits.length !== 10) {
      setGateError('Please enter your name and a valid 10-digit mobile number.');
      return;
    }
    setGateBusy(true);
    try {
      const res = await tlcApi.capturePublicLead({
        requirementType: 'Lease',
        carpetAreaBand: 'Lease Red-Flag Report',
        fitOut: 'Warm Shell',
        name: leadName.trim(),
        phone: digits,
        projectName: `Lease Risk Check (${analysis?.overallRiskScore || 'Moderate'} Risk)`,
        microMarket: 'Pune',
        pageUrl: typeof window !== 'undefined' ? window.location.href : '/lease-checker',
        intent: 'lease_checker_report',
      });
      if (!res.ok) {
        setGateError(res.message || 'Could not unlock full report.');
        return;
      }
      setGateTag(res.data?.lead?.tlcTag || 'UNLOCKED');
      setUnlocked(true);
    } catch {
      setGateError('Could not unlock report right now.');
    } finally {
      setGateBusy(false);
    }
  };

  const badgeClass = (level: LeaseRiskLevel) =>
    level === 'Red Flag'
      ? 'border-red-500/50 bg-red-500/15 text-red-300'
      : level === 'Watch Out'
        ? 'border-[#D4AF37]/50 bg-[#D4AF37]/15 text-[#F0D475]'
        : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300';

  const scoreClass =
    analysis?.overallRiskScore === 'High'
      ? 'text-red-400'
      : analysis?.overallRiskScore === 'Moderate'
        ? 'text-[#F0D475]'
        : 'text-emerald-400';

  const visibleFindings = analysis
    ? unlocked
      ? analysis.findings
      : analysis.findings.slice(0, 2)
    : [];
  const lockedCount = analysis ? Math.max(0, analysis.findings.length - visibleFindings.length) : 0;

  return (
    <div className="min-h-screen bg-[#121212] px-4 py-8 text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="rounded-2xl border border-[#2D2A22] bg-black p-6 sm:p-8 shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
          <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-[#D4AF37]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            The Leasing Company · Pune Commercial Risk Tool
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-white">
            1-Click Lease Agreement &amp; CAM Red-Flag Checker
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-[#CFCFCF] leading-relaxed">
            Upload a draft Leave &amp; License / Commercial Lease PDF (max 10 MB) or paste clause
            text to instantly screen for lock-in asymmetry, uncapped CAM escalation, deposit delays,
            and hidden bare-shell restoration traps.
          </p>
          <p className="mt-3 rounded-lg border border-[#2C2C2C] bg-[#161616] px-3 py-2 text-[11px] text-[#B5B5B5]">
            <strong className="text-[#D4AF37]">Privacy Guarantee:</strong> Uploaded drafts are
            analyzed transiently in memory and are <strong>never</strong> published or stored publicly.
          </p>
        </header>

        <form
          onSubmit={handleAnalyze}
          className="rounded-2xl border border-[#2C2C2C] bg-[#181818] p-5 sm:p-6 space-y-4"
        >
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#383838] bg-[#121212] px-4 py-6 text-center transition-colors hover:border-[#D4AF37]/60">
            <Upload className="h-6 w-6 text-[#D4AF37]" aria-hidden="true" />
            <span className="mt-2 text-xs font-semibold text-white">
              {pdfFile ? pdfFile.name : 'Upload Commercial Lease / Leave & License PDF (Max 10 MB)'}
            </span>
            <span className="mt-1 text-[11px] text-[#8E8E8E]">
              {pdfFile
                ? `${(pdfFile.size / 1024 / 1024).toFixed(2)} MB ready for transient scan`
                : 'Or paste key clauses below'}
            </span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          <textarea
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste lock-in, CAM, escalation, deposit, notice, or restoration clauses here..."
            className="w-full rounded-xl border border-[#333333] bg-[#121212] p-3.5 text-xs text-white placeholder-[#777777] focus:border-[#D4AF37] focus:outline-none"
          />

          {errorMsg && <p className="text-xs font-medium text-red-400">{errorMsg}</p>}

          <button
            type="submit"
            disabled={busy}
            className="min-h-11 w-full rounded-xl bg-[#D4AF37] px-5 text-xs sm:text-sm font-bold text-[#121212] inline-flex items-center justify-center gap-2 hover:bg-[#E5C158] disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            {busy ? 'Scanning Commercial Clauses...' : 'Run 1-Click Red-Flag Check'}
          </button>
        </form>

        {analysis && (
          <section className="space-y-4 rounded-2xl border border-[#2C2C2C] bg-[#181818] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2A2A2A] pb-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
                  Executive Risk Summary
                </p>
                <h2 className="mt-0.5 text-xl font-bold text-white">
                  Lease Risk Score:{' '}
                  <span className={scoreClass}>{analysis.overallRiskScore} Risk</span>
                </h2>
              </div>
              <div className="flex gap-2 text-[11px] font-bold">
                <span className="rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-red-300">
                  {analysis.redFlagCount} Red Flags
                </span>
                <span className="rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-1 text-[#F0D475]">
                  {analysis.watchOutCount} Watch Out
                </span>
                <span className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                  {analysis.standardCount} Standard
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {visibleFindings.map((item) => {
                const open = expandedId === item.id;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#2C2C2C] bg-[#121212] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedId(open ? null : item.id)}
                      className="flex w-full items-center justify-between gap-3 p-4 text-left"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{item.category}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${badgeClass(item.riskLevel)}`}
                          >
                            {item.riskLevel}
                          </span>
                        </div>
                        <p className="text-xs text-[#B5B5B5]">{item.clauseFound}</p>
                      </div>
                      {open ? (
                        <ChevronUp className="h-4 w-4 shrink-0 text-[#D4AF37]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#8E8E8E]" />
                      )}
                    </button>
                    {open && (
                      <div className="border-t border-[#262626] bg-[#161616] px-4 py-3 text-xs space-y-2">
                        <p className="text-[#CFCFCF]">
                          <strong className="text-white">Why it matters:</strong> {item.explanation}
                        </p>
                        <p className="text-[#F0D475]">
                          <strong>Suggested negotiation tweak:</strong> {item.suggestedTweak}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {lockedCount > 0 && !unlocked && (
              <div className="rounded-xl border border-[#D4AF37]/40 bg-black p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#D4AF37]">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  <span>Unlock {lockedCount} More Clause Findings &amp; Negotiation Tweaks</span>
                </div>
                <p className="text-xs text-[#B5B5B5]">
                  Enter your name and mobile to view the complete commercial red-flag checklist free.
                </p>
                <form onSubmit={handleUnlockReport} className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <input
                    required
                    placeholder="Your Name"
                    value={leadName}
                    onChange={(e) => setLeadName(e.target.value)}
                    className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-xs text-white"
                  />
                  <input
                    required
                    inputMode="numeric"
                    placeholder="10-digit Mobile"
                    value={leadPhone}
                    onChange={(e) => setLeadPhone(e.target.value)}
                    className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={gateBusy}
                    className="min-h-10 rounded-lg bg-[#D4AF37] px-4 text-xs font-bold text-[#121212] hover:bg-[#E5C158]"
                  >
                    {gateBusy ? 'Unlocking...' : 'Unlock Full Report'}
                  </button>
                </form>
                {gateError && <p className="text-xs text-red-400">{gateError}</p>}
              </div>
            )}

            {unlocked && gateTag && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Full report unlocked (Ref: {gateTag}).
              </div>
            )}

            <p className="flex items-start gap-2 rounded-lg border border-[#2C2C2C] bg-[#121212] px-3 py-2.5 text-[11px] text-[#A5A5A5]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
              <span>{analysis.disclaimer}</span>
            </p>
          </section>
        )}
      </div>
    </div>
  );
};

export default LeaseCheckerScreen;

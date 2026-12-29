import { Router, type Request, type Response } from 'express';

export type LeaseRiskLevel = 'Red Flag' | 'Watch Out' | 'Looks Standard';

export interface LeaseFinding {
  id: string;
  category: string;
  riskLevel: LeaseRiskLevel;
  clauseFound: string;
  explanation: string;
  suggestedTweak: string;
}

export interface LeaseAnalysisResult {
  overallRiskScore: 'Low' | 'Moderate' | 'High';
  numericScore: number;
  redFlagCount: number;
  watchOutCount: number;
  standardCount: number;
  disclaimer: string;
  findings: LeaseFinding[];
}

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB strict limit
const MAX_TEXT_LENGTH = 150_000;

export const LEASE_DISCLAIMER =
  'Indicative commercial checklist — not formal legal advice. Consult a qualified property lawyer before signing.';

/**
 * Deterministic, zero-cost commercial lease & CAM red-flag analyzer tuned for
 * Indian / Pune Leave & License and commercial lease agreements.
 * Never logs or persists raw agreement text.
 */
export function analyzeCommercialLeaseText(rawText: string): LeaseAnalysisResult {
  const text = String(rawText || '').slice(0, MAX_TEXT_LENGTH);
  const lower = text.toLowerCase();
  const findings: LeaseFinding[] = [];

  // 1. Lock-in Period Asymmetry
  const hasLockIn = /\block[\s-]*in\b/.test(lower);
  const tenantLockMatch = lower.match(/(?:lessee|licensee|tenant)[^.]{0,80}lock[\s-]*in[^.]{0,40}(\d+)\s*(month|year)/i);
  const landlordLockMatch = lower.match(/(?:lessor|licensor|landlord)[^.]{0,80}lock[\s-]*in[^.]{0,40}(\d+)\s*(month|year)/i);
  const hasPenalty = /remaining\s+lock[\s-]*in|liquidated\s+damages|entire\s+balance\s+rent|forfeit/.test(lower);
  if (hasLockIn && ((tenantLockMatch && !landlordLockMatch) || hasPenalty)) {
    findings.push({
      id: 'lock-in',
      category: 'Lock-in Period Asymmetry',
      riskLevel: 'Red Flag',
      clauseFound: hasPenalty
        ? 'Lock-in period with heavy early-exit rent liability detected.'
        : 'Tenant lock-in period detected without symmetric landlord lock-in.',
      explanation:
        'Asymmetric lock-in clauses trap tenants in paying rent for the balance lock-in period even if business needs change or the landlord fails to maintain utilities.',
      suggestedTweak:
        'Make lock-in mutual for both parties, cap early-exit liability to 2–3 months’ rent (or security deposit), and waive lock-in if material services fail for >15 days.',
    });
  } else if (hasLockIn) {
    findings.push({
      id: 'lock-in',
      category: 'Lock-in Period Asymmetry',
      riskLevel: 'Watch Out',
      clauseFound: 'Lock-in clause present — confirm mutual symmetry.',
      explanation:
        'Lock-in obligations should clearly apply equally to both landlord (no eviction during lock-in) and tenant.',
      suggestedTweak:
        'Add explicit language confirming the licensor cannot terminate during the lock-in period except for uncured payment default after 30 days’ written notice.',
    });
  } else {
    findings.push({
      id: 'lock-in',
      category: 'Lock-in Period Asymmetry',
      riskLevel: 'Looks Standard',
      clauseFound: 'No punitive lock-in penalty detected in excerpt.',
      explanation: 'Verify whether a mutual lock-in period is intended to protect your fit-out investment.',
      suggestedTweak: 'If investing in interiors, request at least a 24–36 month landlord lock-in.',
    });
  }

  // 2. CAM & Maintenance Escalation
  const hasCam = /\bcam\b|common\s+area\s+maintenance|maintenance\s+charges|sinking\s+fund/.test(lower);
  const camUncapped = /at\s+actuals|as\s+decided\s+by\s+the\s+lessor|sole\s+discretion|uncapped/.test(lower);
  const camCapPct = /\bcap(?:ped)?\b|\bmaximum\b[^.]{0,30}\d+\s*%/.test(lower);
  if (hasCam && (camUncapped || !camCapPct)) {
    findings.push({
      id: 'cam',
      category: 'CAM & Maintenance Escalation',
      riskLevel: 'Red Flag',
      clauseFound: camUncapped
        ? 'Uncapped or landlord-discretion CAM/maintenance wording detected.'
        : 'CAM / maintenance clause found without a clear annual escalation cap.',
      explanation:
        'Open-ended CAM, DG/HVAC backup, or sinking fund charges can silently raise effective occupancy cost by 10–20% every year.',
      suggestedTweak:
        'Cap annual CAM escalation at 5–7%, require audited annual CAM statements, and exclude structural/capital repairs and sinking funds from tenant billing.',
    });
  } else if (hasCam) {
    findings.push({
      id: 'cam',
      category: 'CAM & Maintenance Escalation',
      riskLevel: 'Looks Standard',
      clauseFound: 'CAM clause references a defined cap or limit.',
      explanation: 'Good baseline—still verify utility rates (DG/HVAC/chiller) and operating hours.',
      suggestedTweak: 'Attach a schedule listing exact DG unit rate, standard AC hours, and after-hours charges.',
    });
  } else {
    findings.push({
      id: 'cam',
      category: 'CAM & Maintenance Escalation',
      riskLevel: 'Watch Out',
      clauseFound: 'No explicit CAM / maintenance breakdown found.',
      explanation: 'Silence on maintenance, property tax, and generator backup often causes billing disputes after move-in.',
      suggestedTweak: 'Clarify in writing whether quoted rent is gross or excludes CAM, property tax, and society charges.',
    });
  }

  // 3. Rent Escalation & Security Deposit
  const escMatch = lower.match(/(?:escalation|increase|enhancement)[^.]{0,40}(\d{1,2})\s*%/i);
  const escPct = escMatch ? Number(escMatch[1]) : null;
  const hasInterestFree = /interest[\s-]*free/.test(lower);
  const hasRefundTimeline = /refund[^.]{0,50}(?:within|upon|simultaneous|\d+\s*days)/i.test(lower);
  if ((escPct !== null && escPct >= 8) || (hasInterestFree && !hasRefundTimeline)) {
    findings.push({
      id: 'escalation-deposit',
      category: 'Rent Escalation & Security Deposit',
      riskLevel: 'Red Flag',
      clauseFound:
        escPct !== null && escPct >= 8
          ? `High rent escalation (${escPct}%) detected.`
          : 'Interest-free security deposit found without a clear refund timeline.',
      explanation:
        'Standard Pune commercial leases typically escalate 5% annually (or 15% every 3 years). Missing refund deadlines delay working capital recovery at exit.',
      suggestedTweak:
        'Negotiate escalation down to 5% p.a. (or 15% triennially) and require deposit refund simultaneously upon handover of keys, with 12–18% p.a. penal interest for delay.',
    });
  } else if (escPct !== null || hasInterestFree) {
    findings.push({
      id: 'escalation-deposit',
      category: 'Rent Escalation & Security Deposit',
      riskLevel: 'Watch Out',
      clauseFound: `Rent escalation${escPct ? ` (${escPct}%)` : ''} / deposit terms detected.`,
      explanation: 'Confirm escalation base (rent only, not CAM/parking) and exact deposit refund trigger.',
      suggestedTweak: 'Ensure escalation applies solely to base license fee and deposit refund is not blocked for minor wear and tear.',
    });
  } else {
    findings.push({
      id: 'escalation-deposit',
      category: 'Rent Escalation & Security Deposit',
      riskLevel: 'Looks Standard',
      clauseFound: 'No above-market escalation spike detected.',
      explanation: 'Verify exact deposit months (typically 4–6 months in Pune) and refund clause before signing.',
      suggestedTweak: 'Document exact deposit cheque/NEFT details and a 7-day refund SLA upon exit.',
    });
  }

  // 4. Notice Period & Exit Rights
  const noticeMatch = lower.match(/notice\s+period[^.]{0,35}(\d+)\s*(month|day)/i);
  const excessiveNotice =
    noticeMatch &&
    ((noticeMatch[2].startsWith('month') && Number(noticeMatch[1]) >= 4) ||
      (noticeMatch[2].startsWith('day') && Number(noticeMatch[1]) >= 120));
  const oneSidedExit = /sole\s+option\s+of\s+(?:the\s+)?(?:lessor|licensor)/i.test(lower);
  if (oneSidedExit || excessiveNotice) {
    findings.push({
      id: 'notice-exit',
      category: 'Notice Period & Exit Rights',
      riskLevel: 'Red Flag',
      clauseFound: oneSidedExit
        ? 'One-sided termination right favoring landlord detected.'
        : `Long notice period (${noticeMatch?.[1]} ${noticeMatch?.[2]}) detected.`,
      explanation:
        'Unbalanced notice or termination rights expose tenants to sudden relocation costs or prolonged rent liability after deciding to exit.',
      suggestedTweak:
        'Make termination notice mutual (typically 60–90 days for offices) after lock-in, with a cure period of 30 days for any alleged breach.',
    });
  } else {
    findings.push({
      id: 'notice-exit',
      category: 'Notice Period & Exit Rights',
      riskLevel: noticeMatch ? 'Looks Standard' : 'Watch Out',
      clauseFound: noticeMatch
        ? `Notice period referenced (${noticeMatch[1]} ${noticeMatch[2]}).`
        : 'No clear mutual notice period found in excerpt.',
      explanation: 'Clear exit mechanics avoid last-month rent forfeiture disputes.',
      suggestedTweak: 'Confirm 60–90 day mutual written notice post lock-in and clear handover checklist.',
    });
  }

  // 5. Fit-Out Restoration & Make-Good Clause
  const hasRestoration = /restore|bare\s*shell|original\s+condition|demolish|remove\s+all\s+fixtures|make[\s-]*good/.test(
    lower
  );
  if (hasRestoration) {
    findings.push({
      id: 'restoration',
      category: 'Fit-Out Restoration & Make-Good Clause',
      riskLevel: 'Red Flag',
      clauseFound: 'Potential interior demolition / bare-shell restoration obligation detected.',
      explanation:
        'Obligations to strip warm/furnished interiors back to bare shell can cost ₹400–₹800/sq.ft at exit—often wiping out a large portion of your security deposit.',
      suggestedTweak:
        'Replace bare-shell restoration with “normal wear and tear excepted” handover, or give the landlord an option to retain usable fit-outs at zero demolition cost.',
    });
  } else {
    findings.push({
      id: 'restoration',
      category: 'Fit-Out Restoration & Make-Good Clause',
      riskLevel: 'Looks Standard',
      clauseFound: 'No aggressive bare-shell demolition requirement flagged.',
      explanation: 'Still capture move-in photos and an itemized fixture inventory as an annexure.',
      suggestedTweak: 'Explicitly carve out normal wear and tear from exit deductions.',
    });
  }

  // 6. Sub-leasing / Assignment & Renewal Rights
  const bansSublease = /shall\s+not\s+sub[\s-]*let|no\s+sub[\s-]*leas|not\s+assign|strictly\s+prohibited/.test(lower);
  const hasRenewal = /renewal|option\s+to\s+renew|right\s+of\s+first\s+refusal|\brofr\b/.test(lower);
  if (bansSublease && !hasRenewal) {
    findings.push({
      id: 'sublease-renewal',
      category: 'Sub-leasing, Assignment & Renewal Rights',
      riskLevel: 'Watch Out',
      clauseFound: 'Sub-leasing/assignment restricted with no clear renewal option.',
      explanation:
        'Lack of affiliate/group-company flexibility or renewal cap leaves you vulnerable to steep rent renegotiation when your term ends.',
      suggestedTweak:
        'Carve out transfers to group companies/affiliates/M&A successors without landlord fee, and add a Right of First Refusal (ROFR) / renewal cap.',
    });
  } else if (hasRenewal) {
    findings.push({
      id: 'sublease-renewal',
      category: 'Sub-leasing, Assignment & Renewal Rights',
      riskLevel: 'Looks Standard',
      clauseFound: 'Renewal / extension language detected.',
      explanation: 'Ensure the renewal rent formula is capped (e.g., 5–15% cap or fair market with ceiling) instead of open-ended.',
      suggestedTweak: 'Define clear notice window (e.g., 90 days prior to expiry) to exercise renewal smoothly.',
    });
  } else {
    findings.push({
      id: 'sublease-renewal',
      category: 'Sub-leasing, Assignment & Renewal Rights',
      riskLevel: 'Watch Out',
      clauseFound: 'No explicit renewal cap or affiliate assignment clause found.',
      explanation: 'Without a renewal clause, landlords can demand arbitrary hikes after expiry.',
      suggestedTweak: 'Request a 1-term renewal option with a pre-agreed escalation ceiling.',
    });
  }

  const redFlagCount = findings.filter((f) => f.riskLevel === 'Red Flag').length;
  const watchOutCount = findings.filter((f) => f.riskLevel === 'Watch Out').length;
  const standardCount = findings.filter((f) => f.riskLevel === 'Looks Standard').length;
  const numericScore = Math.min(100, redFlagCount * 22 + watchOutCount * 8);
  const overallRiskScore: 'Low' | 'Moderate' | 'High' =
    redFlagCount >= 2 ? 'High' : redFlagCount === 1 || watchOutCount >= 2 ? 'Moderate' : 'Low';

  return {
    overallRiskScore,
    numericScore,
    redFlagCount,
    watchOutCount,
    standardCount,
    disclaimer: LEASE_DISCLAIMER,
    findings,
  };
}

async function extractTextFromPdfBuffer(buffer: Buffer): Promise<string> {
  // Use already-installed pdfjs-dist in Node legacy mode (zero paid APIs, zero new deps)
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as {
    getDocument: (params: { data: Uint8Array; useSystemFonts?: boolean; disableFontFace?: boolean }) => {
      promise: Promise<{
        numPages: number;
        getPage: (n: number) => Promise<{
          getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
        }>;
      }>;
    };
  };
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
  }).promise;
  const maxPages = Math.min(doc.numPages || 1, 25);
  const parts: string[] = [];
  for (let i = 1; i <= maxPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    parts.push(content.items.map((it) => it.str || '').join(' '));
  }
  return parts.join('\n').slice(0, MAX_TEXT_LENGTH);
}

export function createLeaseCheckerRouter(): Router {
  const router = Router();

  // Transient in-memory analysis — never persists or logs agreement text
  router.post('/api/lease-checker/analyze', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const body = (req.body ?? {}) as {
        text?: unknown;
        pdfBase64?: unknown;
        fileName?: unknown;
        mimeType?: unknown;
      };

      let extractedText = '';
      if (typeof body.pdfBase64 === 'string' && body.pdfBase64.trim()) {
        const mime = String(body.mimeType || 'application/pdf').toLowerCase();
        const fileName = String(body.fileName || '').toLowerCase();
        if (mime !== 'application/pdf' && !fileName.endsWith('.pdf')) {
          res.status(400).json({ ok: false, message: 'Only PDF files are accepted (max 10 MB).' });
          return;
        }
        const cleaned = body.pdfBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
        const buf = Buffer.from(cleaned, 'base64');
        if (buf.length === 0 || buf.length > MAX_PDF_BYTES) {
          res.status(400).json({ ok: false, message: 'PDF must be between 1 byte and 10 MB.' });
          return;
        }
        // Basic PDF magic byte check (%PDF-)
        if (buf.slice(0, 5).toString('ascii') !== '%PDF-') {
          res.status(400).json({ ok: false, message: 'Uploaded file does not appear to be a valid PDF.' });
          return;
        }
        extractedText = await extractTextFromPdfBuffer(buf);
      } else if (typeof body.text === 'string' && body.text.trim()) {
        extractedText = body.text.trim().slice(0, MAX_TEXT_LENGTH);
      }

      if (!extractedText || extractedText.length < 30) {
        res.status(400).json({
          ok: false,
          message:
            'Please paste lease clause text (at least 30 characters) or upload a searchable PDF (scanned image-only PDFs may need text paste).',
        });
        return;
      }

      const analysis = analyzeCommercialLeaseText(extractedText);
      res.json({ ok: true, analysis });
    } catch {
      // Never leak raw agreement content in error traces
      res.status(500).json({
        ok: false,
        message: 'Could not analyze the document right now. Please try pasting the key clauses directly.',
      });
    }
  });

  return router;
}

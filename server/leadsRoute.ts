import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { Pool } from 'pg';
import { UserRole } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import { resolveLeadRoutingDecision } from './leadRoutingPolicy.js';

export const LEAD_REQUIREMENT_TYPES = ['Lease', 'Buy', 'Pre-Leased'] as const;
export const LEAD_CARPET_BANDS = ['< 500', '500–1,500', '1,500–5,000', '5,000+ sq.ft'] as const;
export const LEAD_FIT_OUTS = ['Bare Shell', 'Warm Shell', 'Furnished'] as const;
export const LEAD_STATUSES = ['New', 'Options Sent', 'Visit Done', 'Closed', 'Dropped'] as const;

export type LeadRequirementType = (typeof LEAD_REQUIREMENT_TYPES)[number];
export type LeadFitOut = (typeof LEAD_FIT_OUTS)[number];
export type LeadCaptureStatus = (typeof LEAD_STATUSES)[number];

export interface CapturedLeadRecord {
  id: string;
  tlcTag: string;
  projectId: string | null;
  projectName: string;
  microMarket: string;
  pageUrl: string;
  requirementType: LeadRequirementType;
  carpetAreaBand: string;
  fitOut: LeadFitOut;
  clientName: string;
  phone: string;
  intent: 'whatsapp_enquiry' | 'site_visit' | 'requirement_match' | 'owner_listing' | 'lease_checker_report' | 'vastu_layout_review';
  status: LeadCaptureStatus;
  createdAt: string;
}

export interface MaskedCapturedLead {
  id: string;
  tlcTag: string;
  projectId: string | null;
  projectName: string;
  microMarket: string;
  requirementType: LeadRequirementType;
  carpetAreaBand: string;
  fitOut: LeadFitOut;
  intent: 'whatsapp_enquiry' | 'site_visit' | 'requirement_match' | 'owner_listing' | 'lease_checker_report' | 'vastu_layout_review';
  status: LeadCaptureStatus;
  createdAt: string;
  clientName?: string;
  phone?: string;
  requirementSummary: string;
}

export function generateTlcLeadTag(): string {
  const hex = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
  return `TLC-TAG-${hex}`;
}

export function normalizeIndianMobile(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  const ten = digits.length >= 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : '';
}

export function validateLeadCapturePayload(body: unknown):
  | {
      ok: true;
      data: {
        requirementType: LeadRequirementType;
        carpetAreaBand: string;
        fitOut: LeadFitOut;
        clientName: string;
        phone: string;
        projectId: string | null;
        projectName: string;
        microMarket: string;
        pageUrl: string;
        intent: 'whatsapp_enquiry' | 'site_visit' | 'requirement_match' | 'owner_listing' | 'lease_checker_report' | 'vastu_layout_review';
      };
    }
  | { ok: false; message: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const requirementType = String(b.requirementType || '').trim() as LeadRequirementType;
  if (!LEAD_REQUIREMENT_TYPES.includes(requirementType)) {
    return { ok: false, message: 'Select a valid commercial requirement type (Lease, Buy, or Pre-Leased).' };
  }
  const carpetAreaBand = String(b.carpetAreaBand || '').trim();
  if (!carpetAreaBand || carpetAreaBand.length > 40) {
    return { ok: false, message: 'Select a carpet area band.' };
  }
  const fitOut = String(b.fitOut || '').trim() as LeadFitOut;
  if (!LEAD_FIT_OUTS.includes(fitOut)) {
    return { ok: false, message: 'Select a valid fit-out preference.' };
  }
  const clientName = String(b.name || b.clientName || '').trim().slice(0, 80);
  if (clientName.length < 2) {
    return { ok: false, message: 'Enter your name (at least 2 characters).' };
  }
  const phone = normalizeIndianMobile(b.phone || b.mobile);
  if (!phone) {
    return { ok: false, message: 'Enter a valid 10-digit Indian WhatsApp/mobile number.' };
  }
  const intent =
    b.intent === 'site_visit'
      ? 'site_visit'
      : b.intent === 'requirement_match'
        ? 'requirement_match'
        : b.intent === 'owner_listing'
          ? 'owner_listing'
          : b.intent === 'lease_checker_report'
            ? 'lease_checker_report'
            : b.intent === 'vastu_layout_review'
              ? 'vastu_layout_review'
          : 'whatsapp_enquiry';
  return {
    ok: true,
    data: {
      requirementType,
      carpetAreaBand,
      fitOut,
      clientName,
      phone,
      projectId: typeof b.projectId === 'string' && b.projectId.trim() ? b.projectId.trim() : null,
      projectName: String(b.projectName || '').trim().slice(0, 120),
      microMarket: String(b.microMarket || '').trim().slice(0, 80),
      pageUrl: String(b.pageUrl || '').trim().slice(0, 300),
      intent,
    },
  };
}

export function isInternalLeadDeskRole(role?: UserRole | string | null): boolean {
  return (
    role === UserRole.SUPER_ADMIN ||
    role === UserRole.ADMIN ||
    role === UserRole.COMMERCIAL_MANAGER ||
    role === UserRole.INVENTORY_MANAGER ||
    role === UserRole.SALES_EXECUTIVE
  );
}

export function projectLeadForRole(
  lead: CapturedLeadRecord,
  role?: UserRole | string | null
): MaskedCapturedLead {
  const requirementSummary = `${lead.requirementType} · ${lead.carpetAreaBand} · ${lead.fitOut}`;
  const base: MaskedCapturedLead = {
    id: lead.id,
    tlcTag: lead.tlcTag,
    projectId: lead.projectId,
    projectName: lead.projectName,
    microMarket: lead.microMarket,
    requirementType: lead.requirementType,
    carpetAreaBand: lead.carpetAreaBand,
    fitOut: lead.fitOut,
    intent: lead.intent,
    status: lead.status,
    createdAt: lead.createdAt,
    requirementSummary,
  };
  if (isInternalLeadDeskRole(role)) {
    return {
      ...base,
      clientName: lead.clientName,
      phone: lead.phone,
    };
  }
  return base;
}

function isMissingRelationError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === '42P01' || code === '42703';
}

export function createLeadsRouter(deps: {
  pool?: Pool | null;
  resolvePrincipal: (req: Request) => Promise<AuthenticatedPrincipal | null>;
}): Router {
  const router = Router();
  const inMemoryLeads: CapturedLeadRecord[] = [];
  const ipBuckets = new Map<string, number[]>();

  const isRateLimited = (ip: string): boolean => {
    const now = Date.now();
    const windowMs = 10 * 60 * 1000;
    const recent = (ipBuckets.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= 25) {
      ipBuckets.set(ip, recent);
      return true;
    }
    recent.push(now);
    ipBuckets.set(ip, recent);
    return false;
  };

  router.post('/api/leads/capture', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(ip)) {
      res.status(429).json({ ok: false, message: 'Too many enquiries submitted. Please wait a moment.' });
      return;
    }

    const parsed = validateLeadCapturePayload(req.body);
    if (!parsed.ok) {
      res.status(400).json({ ok: false, message: parsed.message });
      return;
    }

    const tlcTag = generateTlcLeadTag();
    const nowIso = new Date().toISOString();
    let record: CapturedLeadRecord = {
      id: `lead-${crypto.randomUUID()}`,
      tlcTag,
      projectId: parsed.data.projectId,
      projectName: parsed.data.projectName,
      microMarket: parsed.data.microMarket,
      pageUrl: parsed.data.pageUrl,
      requirementType: parsed.data.requirementType,
      carpetAreaBand: parsed.data.carpetAreaBand,
      fitOut: parsed.data.fitOut,
      clientName: parsed.data.clientName,
      phone: parsed.data.phone,
      intent: parsed.data.intent,
      status: 'New',
      createdAt: nowIso,
    };

    if (deps.pool) {
      try {
        const ins = await deps.pool.query<{ id: string; created_at: string }>(
          `INSERT INTO public.tlc_leads (
             tlc_tag, project_id, project_name, micro_market, page_url,
             requirement_type, carpet_area_band, fit_out, client_name, phone, intent, status
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'New')
           RETURNING id::text, created_at::text`,
          [
            record.tlcTag,
            record.projectId,
            record.projectName,
            record.microMarket,
            record.pageUrl,
            record.requirementType,
            record.carpetAreaBand,
            record.fitOut,
            record.clientName,
            record.phone,
            record.intent,
          ]
        );
        if (ins.rows[0]) {
          record = {
            ...record,
            id: ins.rows[0].id,
            createdAt: ins.rows[0].created_at || nowIso,
          };
        }
      } catch (err) {
        if (!isMissingRelationError(err)) {
          // Non-fatal fallback to in-memory store (zero 500s on public capture)
        }
        inMemoryLeads.unshift(record);
      }
    } else {
      inMemoryLeads.unshift(record);
    }

    const rawBody = (req.body ?? {}) as Record<string, unknown>;
    const routing = resolveLeadRoutingDecision({
      sourceType: typeof rawBody.sourceType === 'string' ? rawBody.sourceType : null,
      listingRole: typeof rawBody.listingRole === 'string' ? rawBody.listingRole : null,
      isProjectInquiry: rawBody.isProjectInquiry === true,
      listingBrokerPhone:
        typeof rawBody.listingBrokerPhone === 'string' ? rawBody.listingBrokerPhone : null,
      listingBrokerName:
        typeof rawBody.listingBrokerName === 'string' ? rawBody.listingBrokerName : null,
    });

    res.status(201).json({
      ok: true,
      lead: {
        id: record.id,
        tlcTag: record.tlcTag,
        projectId: record.projectId,
        projectName: record.projectName,
        microMarket: record.microMarket,
        requirementType: record.requirementType,
        carpetAreaBand: record.carpetAreaBand,
        fitOut: record.fitOut,
        intent: record.intent,
        status: record.status,
        createdAt: record.createdAt,
      },
      routing,
    });
  });

  router.get('/api/leads', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!principal || principal.status !== 'Active') {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const canView =
      isInternalLeadDeskRole(principal.role) ||
      principal.role === UserRole.DEVELOPER ||
      principal.role === UserRole.BROKER;
    if (!canView) {
      res.status(403).json({ ok: false, message: 'Access restricted.' });
      return;
    }

    let rows: CapturedLeadRecord[] = [];
    if (deps.pool) {
      try {
        const result = await deps.pool.query<{
          id: string;
          tlc_tag: string;
          project_id: string | null;
          project_name: string;
          micro_market: string;
          page_url: string;
          requirement_type: LeadRequirementType;
          carpet_area_band: string;
          fit_out: LeadFitOut;
          client_name: string;
          phone: string;
          intent: 'whatsapp_enquiry' | 'site_visit';
          status: LeadCaptureStatus;
          created_at: string;
        }>(
          `SELECT id::text, tlc_tag, project_id, project_name, micro_market, page_url,
                  requirement_type, carpet_area_band, fit_out, client_name, phone, intent, status, created_at::text
           FROM public.tlc_leads
           ORDER BY created_at DESC
           LIMIT 200`
        );
        rows = result.rows.map((r) => ({
          id: r.id,
          tlcTag: r.tlc_tag,
          projectId: r.project_id,
          projectName: r.project_name,
          microMarket: r.micro_market,
          pageUrl: r.page_url,
          requirementType: r.requirement_type,
          carpetAreaBand: r.carpet_area_band,
          fitOut: r.fit_out,
          clientName: r.client_name,
          phone: r.phone,
          intent: r.intent,
          status: r.status,
          createdAt: r.created_at,
        }));
      } catch {
        rows = [...inMemoryLeads];
      }
    } else {
      rows = [...inMemoryLeads];
    }

    res.status(200).json({
      ok: true,
      leads: rows.map((lead) => projectLeadForRole(lead, principal.role)),
    });
  });

  router.patch('/api/admin/leads/:id/status', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!principal || principal.status !== 'Active' || !isInternalLeadDeskRole(principal.role)) {
      res.status(403).json({ ok: false, message: 'Internal TLC Desk access required.' });
      return;
    }
    const leadId = String(req.params.id || '').trim();
    const status = String(req.body?.status || '').trim() as LeadCaptureStatus;
    if (!LEAD_STATUSES.includes(status)) {
      res.status(400).json({ ok: false, message: 'Invalid lead status.' });
      return;
    }

    if (deps.pool) {
      try {
        const upd = await deps.pool.query(
          `UPDATE public.tlc_leads SET status = $2, updated_at = now() WHERE id::text = $1 RETURNING id::text`,
          [leadId, status]
        );
        if ((upd.rowCount || 0) > 0) {
          res.status(200).json({ ok: true, id: leadId, status });
          return;
        }
      } catch (err) {
        if (!isMissingRelationError(err)) {
          res.status(500).json({ ok: false, message: 'Failed to update lead status.' });
          return;
        }
      }
    }

    const mem = inMemoryLeads.find((l) => l.id === leadId);
    if (!mem) {
      res.status(404).json({ ok: false, message: 'Lead not found.' });
      return;
    }
    mem.status = status;
    res.status(200).json({ ok: true, id: leadId, status });
  });

  return router;
}

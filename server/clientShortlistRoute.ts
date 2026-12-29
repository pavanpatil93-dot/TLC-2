import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { Pool } from 'pg';
import type { PropertyItem } from '../src/types/tlc.js';
import { UserRole } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import {
  formatIndianCurrency,
  isRentalTab,
  primaryAmountForProperty,
} from '../src/utils/calculations.js';
import { getPropertyFallbackUrl } from '../src/lib/fallbackMedia.js';
import { isPricePrivate } from '../src/utils/publicPrice.js';
import { buildPropertySeoPath, scrubSeoText } from '../src/utils/seoUrls.js';
import { projectPublicProperty } from './projections.js';

export const CLIENT_SHORTLIST_ORIGIN = 'https://www.theleasingcompany.in';
const DEFAULT_ADVISOR_CONTACT = 'The Leasing Company, Pune';
const DEFAULT_EXPIRY_DAYS = 30;
const SHORTLIST_SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

const INTERNAL_TEAM_ROLES = new Set<string>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL_MANAGER,
  UserRole.INVENTORY_MANAGER,
  UserRole.SALES_EXECUTIVE,
  UserRole.RESIDENTIAL_MANAGER,
  'Staff',
  'Advisor',
]);

export interface ClientShortlistRow {
  id: string;
  slug: string;
  client_name: string;
  company_name: string | null;
  property_ids: string[];
  advisor_note: string | null;
  advisor_contact: string;
  selected_property_ids: string[];
  created_by: string;
  expires_at: string;
  view_count: number;
  last_viewed_at: string | null;
  created_at: string;
}

export interface SafeShortlistPropertyCard {
  id: string;
  propertyCode: string;
  projectName: string;
  microMarket: string;
  propertyType: string;
  transactionLabel: string;
  isRental: boolean;
  carpetAreaSqFt: number;
  chargeableAreaSqFt: number;
  priceLabel: string;
  psfLabel: string;
  depositLabel: string;
  furnishing: string;
  workstationsCabinsLabel: string;
  parkingLabel: string;
  possessionLabel: string;
  heroImageUrl: string;
  isFallbackImage: boolean;
  href: string;
}

export function generateShortlistSlug(length = 9): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += SHORTLIST_SLUG_ALPHABET[bytes[i] % SHORTLIST_SLUG_ALPHABET.length];
  }
  return out;
}

function generateTlcTag(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i += 1) suffix += chars[bytes[i] % chars.length];
  return `TLC-TAG-${suffix}`;
}

export function buildShortlistWhatsAppPitch(params: {
  clientName: string;
  companyName?: string | null;
  propertyCount: number;
  shareUrl: string;
  advisorNote?: string | null;
}): string {
  const recipient = params.companyName
    ? `${params.clientName} (${params.companyName})`
    : params.clientName;
  const lines = [
    `Hello ${recipient},`,
    '',
    `Here is your curated commercial property shortlist of ${params.propertyCount} options prepared by The Leasing Company, Pune:`,
    params.shareUrl,
  ];
  if (params.advisorNote && params.advisorNote.trim()) {
    lines.push('', `Advisor Note: ${params.advisorNote.trim()}`);
  }
  lines.push(
    '',
    'Compare areas, rent/price, PSF, furnishing, and parking side-by-side and request a site visit directly from the link.',
    '',
    '— The Leasing Company, Pune',
  );
  return lines.join('\n');
}

/**
 * Strictly projects a property into a vault-safe executive pitch card.
 * NEVER exposes owner/landlord phones, exact internal unit numbers, or broker contacts.
 */
export function projectSafeShortlistCard(raw: PropertyItem): SafeShortlistPropertyCard {
  const p = projectPublicProperty(raw);
  const priceHidden = isPricePrivate(p);
  const isRental = isRentalTab(p.tab);
  const amount = !priceHidden ? primaryAmountForProperty(p) : 0;
  const carpet = Number(p.carpetAreaSqFt || 0);
  const chargeable = Number(p.builtUpAreaSqFt || p.saleableAreaSqFt || carpet || 0);
  const areaForPsf = chargeable > 0 ? chargeable : carpet;

  const priceLabel =
    !priceHidden && amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request';
  const psfLabel =
    !priceHidden && amount > 0 && areaForPsf > 0
      ? `₹${Math.round(amount / areaForPsf).toLocaleString('en-IN')}/sq.ft${isRental ? '/mo' : ''}`
      : 'On Request';

  const depositText =
    scrubSeoText(String((p as { depositText?: string }).depositText || '')) ||
    (Number((p as { deposit?: number }).deposit || 0) > 0
      ? formatIndianCurrency(Number((p as { deposit?: number }).deposit), false)
      : isRental
        ? 'As per terms'
        : 'N/A (Sale)');

  const ws = Number(p.workstations || 0);
  const cabins = Number(p.cabins || 0);
  const wsParts: string[] = [];
  if (ws > 0) wsParts.push(`${ws} WS`);
  if (cabins > 0) wsParts.push(`${cabins} Cabins`);
  const workstationsCabinsLabel = wsParts.length > 0 ? wsParts.join(' / ') : 'Flexible layout';

  const carPark = Number(p.carParkingCount || 0);
  const twoW = Number(p.twoWheelerParkingCount || 0);
  const parkingParts: string[] = [];
  if (carPark > 0) parkingParts.push(`${carPark} Car`);
  if (twoW > 0) parkingParts.push(`${twoW} 2W`);
  const parkingLabel =
    parkingParts.length > 0
      ? parkingParts.join(' · ')
      : scrubSeoText(String(p.parking || '')) || 'Available on confirm';

  const rawPhotos = (p as { photos?: readonly string[] }).photos;
  const coverUrl =
    (Array.isArray(rawPhotos) && rawPhotos.find((u) => /^https?:\/\//i.test(String(u || '')))) ||
    null;

  return {
    id: p.id,
    propertyCode: p.propertyCode || p.id,
    projectName: scrubSeoText(p.projectName || p.propertyType || 'Commercial Space') || 'Commercial Space',
    microMarket: scrubSeoText(p.location || 'Pune') || 'Pune',
    propertyType: scrubSeoText(p.propertyType || 'Commercial') || 'Commercial',
    transactionLabel: isRental ? 'Lease' : p.tab === 'Pre - Leased' ? 'Pre-Leased' : 'Sale',
    isRental,
    carpetAreaSqFt: Math.round(carpet),
    chargeableAreaSqFt: Math.round(chargeable),
    priceLabel,
    psfLabel,
    depositLabel: depositText,
    furnishing: scrubSeoText(String(p.furnishing || '')) || 'Commercial',
    workstationsCabinsLabel,
    parkingLabel,
    possessionLabel: scrubSeoText(String(p.possession || p.availabilityStatus || '')) || 'Ready to Move',
    heroImageUrl:
      coverUrl ||
      getPropertyFallbackUrl({
        id: p.id,
        propertyType: p.propertyType,
        subType: p.subType,
        tab: p.tab,
      }),
    isFallbackImage: !coverUrl,
    href: buildPropertySeoPath(p),
  };
}

function isInternalTeamPrincipal(principal: AuthenticatedPrincipal | null): boolean {
  if (!principal || principal.status !== 'Active') return false;
  return INTERNAL_TEAM_ROLES.has(String(principal.role || ''));
}

export interface ClientShortlistRouterDeps {
  pool?: Pool | null;
  resolvePrincipal: (req: Request) => Promise<AuthenticatedPrincipal | null>;
  loadProperties: () => Promise<readonly PropertyItem[]>;
}

export function createClientShortlistRouter(deps: ClientShortlistRouterDeps): Router {
  const router = Router();
  const memoryStore = new Map<string, ClientShortlistRow>();

  // Admin / Team: create shareable shortlist link
  router.post('/api/client-shortlists', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!isInternalTeamPrincipal(principal)) {
      res.status(403).json({ ok: false, message: 'TLC team access required to create client shortlist links.' });
      return;
    }

    const body = (req.body ?? {}) as {
      clientName?: unknown;
      companyName?: unknown;
      propertyIds?: unknown;
      advisorNote?: unknown;
      expiryDays?: unknown;
    };

    const clientName = String(body.clientName || '').trim();
    const companyName = String(body.companyName || '').trim() || null;
    const advisorNote = String(body.advisorNote || '').trim() || null;
    const rawIds = Array.isArray(body.propertyIds) ? body.propertyIds : [];
    const propertyIds = Array.from(
      new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean))
    );

    if (clientName.length < 2) {
      res.status(400).json({ ok: false, message: 'Client name (at least 2 characters) is required.' });
      return;
    }
    if (propertyIds.length < 2 || propertyIds.length > 6) {
      res.status(400).json({ ok: false, message: 'Select between 2 and 6 commercial properties.' });
      return;
    }

    const expiryDays = Math.min(90, Math.max(1, Number(body.expiryDays || DEFAULT_EXPIRY_DAYS) || DEFAULT_EXPIRY_DAYS));
    const expiresAt = new Date(Date.now() + expiryDays * 86_400_000).toISOString();
    const slug = generateShortlistSlug(9);
    const createdBy = String(
      (principal as { email?: string; userId?: string; id?: string })?.email ||
        (principal as { userId?: string; id?: string })?.userId ||
        'tlc-team'
    );

    let saved: ClientShortlistRow = {
      id: crypto.randomUUID(),
      slug,
      client_name: clientName,
      company_name: companyName,
      property_ids: propertyIds,
      advisor_note: advisorNote,
      advisor_contact: DEFAULT_ADVISOR_CONTACT,
      selected_property_ids: [],
      created_by: createdBy,
      expires_at: expiresAt,
      view_count: 0,
      last_viewed_at: null,
      created_at: new Date().toISOString(),
    };

    if (deps.pool) {
      try {
        const result = await deps.pool.query<ClientShortlistRow>(
          `INSERT INTO public.client_shortlists
             (slug, client_name, company_name, property_ids, advisor_note, advisor_contact, created_by, expires_at)
           VALUES ($1, $2, $3, $4::text[], $5, $6, $7, $8::timestamptz)
           RETURNING *`,
          [slug, clientName, companyName, propertyIds, advisorNote, DEFAULT_ADVISOR_CONTACT, createdBy, expiresAt]
        );
        if (result.rows[0]) saved = result.rows[0];
      } catch (err) {
        res.status(500).json({
          ok: false,
          message: err instanceof Error ? err.message : 'Failed to save client shortlist.',
        });
        return;
      }
    } else {
      memoryStore.set(slug, saved);
    }

    const shareUrl = `${CLIENT_SHORTLIST_ORIGIN}/shortlist/${saved.slug}`;
    res.status(201).json({
      ok: true,
      shortlist: {
        id: saved.id,
        slug: saved.slug,
        clientName: saved.client_name,
        companyName: saved.company_name,
        propertyIds: saved.property_ids,
        advisorNote: saved.advisor_note,
        advisorContact: saved.advisor_contact,
        expiresAt: saved.expires_at,
        viewCount: saved.view_count,
        shareUrl,
        whatsappPitch: buildShortlistWhatsAppPitch({
          clientName: saved.client_name,
          companyName: saved.company_name,
          propertyCount: saved.property_ids.length,
          shareUrl,
          advisorNote: saved.advisor_note,
        }),
      },
    });
  });

  // Admin / Team: list recent shortlist links
  router.get('/api/client-shortlists', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!isInternalTeamPrincipal(principal)) {
      res.status(403).json({ ok: false, message: 'TLC team access required.' });
      return;
    }

    if (deps.pool) {
      const r = await deps.pool.query<ClientShortlistRow>(
        `SELECT * FROM public.client_shortlists ORDER BY created_at DESC LIMIT 50`
      );
      res.json({ ok: true, shortlists: r.rows });
      return;
    }
    res.json({ ok: true, shortlists: Array.from(memoryStore.values()) });
  });

  // Public client pitch view + increments view_count / last_viewed_at
  router.get('/api/client-shortlists/:slug', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const slug = String(req.params.slug || '').trim().toLowerCase();
    if (!/^[a-z0-9]{4,32}$/.test(slug)) {
      res.status(404).json({ ok: false, message: 'Shortlist link not found.' });
      return;
    }

    let row: ClientShortlistRow | null = null;
    if (deps.pool) {
      const updated = await deps.pool.query<ClientShortlistRow>(
        `UPDATE public.client_shortlists
         SET view_count = view_count + 1, last_viewed_at = NOW(), updated_at = NOW()
         WHERE slug = $1
         RETURNING *`,
        [slug]
      );
      row = updated.rows[0] || null;
    } else {
      const mem = memoryStore.get(slug) || null;
      if (mem) {
        mem.view_count += 1;
        mem.last_viewed_at = new Date().toISOString();
        row = mem;
      }
    }

    if (!row) {
      res.status(404).json({ ok: false, message: 'This shortlist link could not be found.' });
      return;
    }
    if (row.expires_at && Date.parse(row.expires_at) < Date.now()) {
      res.status(410).json({ ok: false, message: 'This shortlist link has expired. Contact The Leasing Company for an updated pitch.' });
      return;
    }

    const allProps = await deps.loadProperties().catch(() => []);
    const propById = new Map<string, PropertyItem>();
    for (const p of allProps) {
      if (p?.id) propById.set(p.id, p);
      if (p?.propertyCode) propById.set(p.propertyCode, p);
    }

    const properties = row.property_ids
      .map((id) => propById.get(id))
      .filter((p): p is PropertyItem => Boolean(p))
      .map(projectSafeShortlistCard);

    res.json({
      ok: true,
      shortlist: {
        slug: row.slug,
        clientName: row.client_name,
        companyName: row.company_name,
        advisorNote: row.advisor_note,
        advisorContact: row.advisor_contact || DEFAULT_ADVISOR_CONTACT,
        selectedPropertyIds: Array.isArray(row.selected_property_ids) ? row.selected_property_ids : [],
        expiresAt: row.expires_at,
        viewCount: row.view_count,
        lastViewedAt: row.last_viewed_at,
        properties,
      },
    });
  });

  // Public client action: toggle shortlist selection or request site visit
  router.post('/api/client-shortlists/:slug/interest', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const body = (req.body ?? {}) as {
      action?: unknown;
      propertyId?: unknown;
      propertyName?: unknown;
      microMarket?: unknown;
      phone?: unknown;
    };
    const action = String(body.action || '').trim();
    const propertyId = String(body.propertyId || '').trim();

    if (!propertyId || (action !== 'request_visit' && action !== 'toggle_selected')) {
      res.status(400).json({ ok: false, message: 'Valid action and propertyId are required.' });
      return;
    }

    let row: ClientShortlistRow | null = null;
    if (deps.pool) {
      const r = await deps.pool.query<ClientShortlistRow>(
        `SELECT * FROM public.client_shortlists WHERE slug = $1 LIMIT 1`,
        [slug]
      );
      row = r.rows[0] || null;
    } else {
      row = memoryStore.get(slug) || null;
    }

    if (!row) {
      res.status(404).json({ ok: false, message: 'Shortlist link not found.' });
      return;
    }
    if (row.expires_at && Date.parse(row.expires_at) < Date.now()) {
      res.status(410).json({ ok: false, message: 'This shortlist link has expired.' });
      return;
    }

    if (action === 'toggle_selected') {
      const current = new Set(Array.isArray(row.selected_property_ids) ? row.selected_property_ids : []);
      if (current.has(propertyId)) current.delete(propertyId);
      else current.add(propertyId);
      const next = Array.from(current);

      if (deps.pool) {
        await deps.pool.query(
          `UPDATE public.client_shortlists
           SET selected_property_ids = $1::text[], updated_at = NOW()
           WHERE slug = $2`,
          [next, slug]
        );
      } else {
        row.selected_property_ids = next;
      }
      res.json({ ok: true, selectedPropertyIds: next });
      return;
    }

    // request_visit -> record into public.tlc_leads
    const tlcTag = generateTlcTag();
    const phoneDigits = String(body.phone || '').replace(/\D/g, '').slice(-10) || 'N/A';
    const propName = String(body.propertyName || propertyId).trim();
    const microMarket = String(body.microMarket || 'Pune').trim();

    if (deps.pool) {
      try {
        await deps.pool.query(
          `INSERT INTO public.tlc_leads (
             tlc_tag, project_id, project_name, micro_market, page_url,
             requirement_type, carpet_area_band, fit_out, client_name, phone, intent, status
           )
           VALUES ($1,$2,$3,$4,$5,'Lease','Shortlist Pitch','Furnished',$6,$7,'site_visit','New')
           ON CONFLICT (tlc_tag) DO NOTHING`,
          [
            tlcTag,
            propertyId,
            `${propName} (Shortlist: ${row.client_name})`,
            microMarket,
            `/shortlist/${slug}`,
            row.company_name ? `${row.client_name} (${row.company_name})` : row.client_name,
            phoneDigits,
          ]
        );
      } catch {
        // non-fatal
      }
    }

    res.status(201).json({
      ok: true,
      tlcTag,
      message: 'Site visit request recorded. The Leasing Company will contact you shortly.',
    });
  });

  return router;
}

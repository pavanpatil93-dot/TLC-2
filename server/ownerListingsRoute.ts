import type { Express, RequestHandler } from 'express';
import type { OwnerListingsRepository } from './ownerListingsRepository.js';
import { selectOwnerListings } from './ownerListings.ts';

/** Mount after the existing verified-principal middleware; never accept identity from the request payload. */
export function registerOwnerListingsRoute(app: Pick<Express, 'get'>, db: OwnerListingsRepository): void {
  const handler: RequestHandler = async (req, res) => {
    res.set('Cache-Control', 'private, no-store, max-age=0');
    res.vary('Authorization');
    const principal = req.principal;
    if (!principal || principal.tokenVerified !== true) {
      res.status(401).json({ ok: false, code: 'UNAUTHORIZED' });
      return;
    }
    if (principal.role !== 'Property Owner' || principal.status !== 'Active' || !principal.id.trim()) {
      res.status(403).json({ ok: false, code: 'FORBIDDEN' });
      return;
    }
    try {
      const items = selectOwnerListings(principal, await db.listOwnerProperties(principal.id));
      res.json({ ok: true, count: items.length, items });
    } catch {
      res.status(503).json({ ok: false, code: 'OWNER_LISTINGS_UNAVAILABLE' });
    }
  };
  app.get('/api/owner/listings', handler);
}

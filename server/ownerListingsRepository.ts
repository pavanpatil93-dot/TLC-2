import type { PropertyItem } from '../src/types/tlc.js';

export interface OwnerListingsRepository {
  listOwnerProperties(accountId: string): Promise<PropertyItem[]>;
}

type Query = <T extends Record<string, unknown>>(sql: string, params: unknown[]) => Promise<T[]>;

/** Inject the existing server safeQuery; never construct SQL from account input. */
export function createOwnerListingsRepository(query: Query): OwnerListingsRepository {
  return {
    async listOwnerProperties(accountId) {
      if (typeof accountId !== 'string' || !accountId.trim()) throw new TypeError('Account ID required');
      const rows = await query<{ payload: PropertyItem }>(
        `SELECT payload FROM tlc_properties
         WHERE payload->>'submittedById' = $1
           AND payload->>'portfolio' = 'Commercial'
           AND payload->>'tab' = ANY($2::text[])
         ORDER BY updated_at DESC, id ASC`,
        [accountId, ['Off Lease', 'Off Out', 'Shop Lease', 'Shop Out', 'Pre - Leased']]
      );
      return rows.map(row => row.payload);
    },
  };
}

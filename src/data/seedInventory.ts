import { PropertyItem } from '../types/tlc';

/**
 * Production inventory is served exclusively from live server-side APIs
 * (/api/properties/public and authenticated /api/properties/reverification).
 * No static inventory snapshots, owner contacts, or unit numbers are bundled into client builds.
 */
export function buildSeedInventory(): PropertyItem[] {
  return [];
}

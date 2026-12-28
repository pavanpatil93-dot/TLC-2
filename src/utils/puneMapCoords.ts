export const PUNE_DEFAULT_CENTER: [number, number] = [18.559, 73.8567];
export const PUNE_DEFAULT_ZOOM = 12;

export const PUNE_BOUNDS = {
  minLat: 18.35,
  maxLat: 18.85,
  minLng: 73.6,
  maxLng: 74.15,
} as const;

export const PUNE_MICRO_MARKET_CENTROIDS: Record<string, [number, number]> = {
  kharadi: [18.5515, 73.9472],
  baner: [18.559, 73.7868],
  balewadi: [18.5761, 73.779],
  'viman nagar': [18.5679, 73.9143],
  hinjewadi: [18.5913, 73.7389],
  magarpatta: [18.5158, 73.9272],
  'kalyani nagar': [18.5463, 73.9033],
  'koregaon park': [18.5362, 73.8939],
  wakad: [18.5987, 73.768],
  mundhwa: [18.5335, 73.9348],
  yerwada: [18.5529, 73.8797],
  hadapsar: [18.5089, 73.926],
  shivajinagar: [18.5308, 73.8475],
  aundh: [18.558, 73.8075],
  pimpri: [18.6279, 73.8009],
  chinchwad: [18.6298, 73.7997],
  wagholi: [18.5793, 73.9823],
  nibm: [18.4682, 73.8919],
  undri: [18.4567, 73.9112],
  chakan: [18.7606, 73.8636],
  'bund garden': [18.5396, 73.8806],
  'sb road': [18.5315, 73.8295],
  'senapati bapat road': [18.5315, 73.8295],
  pashan: [18.5382, 73.7952],
  bavdhan: [18.5156, 73.7764],
  warje: [18.4865, 73.7968],
  kothrud: [18.5074, 73.8077],
  swargate: [18.5018, 73.8636],
  camp: [18.5158, 73.8794],
  pimple: [18.5984, 73.7924],
};

export interface MapPinSourceItem {
  id: string;
  title?: string | null;
  locality?: string | null;
  microMarket?: string | null;
  lat?: number | string | null;
  lng?: number | string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  badge?: string | null;
  priceLabel?: string | null;
  areaLabel?: string | null;
  href?: string | null;
  imageUrl?: string | null;
  // Vault fields intentionally accepted in input type only to guarantee they are stripped in output
  ownerName?: unknown;
  ownerPhone?: unknown;
  owner_name?: unknown;
  owner_phone?: unknown;
  unitNumber?: unknown;
  unit_number?: unknown;
  pocPhone?: unknown;
  pocName?: unknown;
  contactPhone?: unknown;
  contactsVault?: unknown;
}

export interface VaultSafeMapPin {
  id: string;
  title: string;
  locality: string;
  lat: number;
  lng: number;
  badge: string;
  priceLabel: string;
  areaLabel: string;
  href: string;
  imageUrl: string | null;
  isApproximate: boolean;
}

function hashStringDeterministic(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function isValidPuneCoordinate(lat: unknown, lng: unknown): lat is number {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  if (nLat === 0 && nLng === 0) return false;
  return (
    nLat >= PUNE_BOUNDS.minLat &&
    nLat <= PUNE_BOUNDS.maxLat &&
    nLng >= PUNE_BOUNDS.minLng &&
    nLng <= PUNE_BOUNDS.maxLng
  );
}

function normalizeLocalityKey(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function lookupPuneCentroid(rawLocality?: string | null): [number, number] | null {
  const key = normalizeLocalityKey(rawLocality);
  if (!key) return null;
  if (PUNE_MICRO_MARKET_CENTROIDS[key]) {
    return PUNE_MICRO_MARKET_CENTROIDS[key];
  }
  for (const [hub, coords] of Object.entries(PUNE_MICRO_MARKET_CENTROIDS)) {
    if (key.includes(hub) || hub.includes(key)) {
      return coords;
    }
  }
  return null;
}

export function resolveMapPinCoordinates(item: Pick<MapPinSourceItem, 'id' | 'locality' | 'microMarket' | 'lat' | 'lng' | 'latitude' | 'longitude'>): {
  lat: number;
  lng: number;
  isApproximate: boolean;
} {
  const rawLat = item.lat ?? item.latitude;
  const rawLng = item.lng ?? item.longitude;

  if (isValidPuneCoordinate(rawLat, rawLng)) {
    return {
      lat: Number(rawLat),
      lng: Number(rawLng),
      isApproximate: false,
    };
  }

  const centroid = lookupPuneCentroid(item.locality || item.microMarket) ?? PUNE_DEFAULT_CENTER;
  const h1 = hashStringDeterministic(`${item.id}:lat`);
  const h2 = hashStringDeterministic(`${item.id}:lng`);
  // Small deterministic jitter (~±350m max) so overlapping pins in the same IT park remain clickable
  const latJitter = (((h1 % 1000) / 1000) - 0.5) * 0.006;
  const lngJitter = (((h2 % 1000) / 1000) - 0.5) * 0.006;

  return {
    lat: Number((centroid[0] + latJitter).toFixed(6)),
    lng: Number((centroid[1] + lngJitter).toFixed(6)),
    isApproximate: true,
  };
}

/**
 * Produces strictly public, vault-safe map pin payloads.
 * Owner names, phone numbers, exact unit numbers, and vault blobs are never emitted.
 */
export function buildVaultSafeMapPins(items: MapPinSourceItem[]): VaultSafeMapPin[] {
  if (!Array.isArray(items)) return [];

  return items.map((item) => {
    const id = String(item.id || '').trim() || 'tlc-item';
    const coords = resolveMapPinCoordinates({
      id,
      locality: item.locality,
      microMarket: item.microMarket,
      lat: item.lat,
      lng: item.lng,
      latitude: item.latitude,
      longitude: item.longitude,
    });
    const safeImageUrl =
      typeof item.imageUrl === 'string' && /^https?:\/\//i.test(item.imageUrl.trim())
        ? item.imageUrl.trim()
        : typeof item.imageUrl === 'string' && item.imageUrl.trim().startsWith('/')
          ? item.imageUrl.trim()
          : null;

    return {
      id,
      title: String(item.title || 'Commercial Space').trim().slice(0, 120),
      locality: String(item.locality || item.microMarket || 'Pune').trim().slice(0, 80),
      lat: coords.lat,
      lng: coords.lng,
      badge: String(item.badge || 'Commercial').trim().slice(0, 40),
      priceLabel: String(item.priceLabel || 'Price on Request').trim().slice(0, 60),
      areaLabel: String(item.areaLabel || 'Area on Request').trim().slice(0, 60),
      href: String(item.href || '/properties').trim(),
      imageUrl: safeImageUrl,
      isApproximate: coords.isApproximate,
    };
  });
}

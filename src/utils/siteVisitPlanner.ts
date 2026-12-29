import { resolveMapPinCoordinates } from './puneMapCoords';

export interface SiteVisitStopInput {
  id: string;
  title?: string | null;
  projectName?: string | null;
  locality?: string | null;
  location?: string | null;
  lat?: number | string | null;
  lng?: number | string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  areaLabel?: string | null;
  priceLabel?: string | null;
  // Vault fields intentionally accepted only to guarantee they are never emitted
  ownerName?: unknown;
  ownerPhone?: unknown;
  unitNumber?: unknown;
  brokerPhone?: unknown;
  pocPhone?: unknown;
  tenantBrandPrivate?: unknown;
}

export interface OrderedSiteVisitStop {
  id: string;
  title: string;
  locality: string;
  areaLabel: string;
  priceLabel: string;
  lat: number;
  lng: number;
  mapsQuery: string;
}

export interface SiteVisitScheduleOptions {
  visitDate?: string;
  startTimeHHMM?: string;
  minutesPerStop?: number;
  travelBufferMinutes?: number;
}

export interface TimedSiteVisitStop extends OrderedSiteVisitStop {
  stopNumber: number;
  arrivalTime: string;
  departureTime: string;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Pure Haversine distance in kilometers between two lat/lng coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function sanitizeStopForOutput(stop: SiteVisitStopInput): OrderedSiteVisitStop {
  const id = String(stop.id || '').trim() || 'stop';
  const title = String(stop.title || stop.projectName || 'Commercial Property').trim().slice(0, 120);
  const locality = String(stop.locality || stop.location || 'Pune').trim().slice(0, 80);
  const coords = resolveMapPinCoordinates({
    id,
    locality,
    lat: stop.lat,
    lng: stop.lng,
    latitude: stop.latitude,
    longitude: stop.longitude,
  });
  const mapsQuery = `${title}, ${locality}, Pune, Maharashtra`;

  return {
    id,
    title,
    locality,
    areaLabel: String(stop.areaLabel || 'Area on Request').trim().slice(0, 60),
    priceLabel: String(stop.priceLabel || 'Price on Request').trim().slice(0, 60),
    lat: coords.lat,
    lng: coords.lng,
    mapsQuery,
  };
}

/**
 * Orders stops using nearest-neighbor Haversine distance starting from the first stop.
 * Caps output at 5 stops and strictly strips all vault PII.
 */
export function orderSiteVisitStops(
  stops: readonly SiteVisitStopInput[],
  optimize = true
): OrderedSiteVisitStop[] {
  if (!Array.isArray(stops) || stops.length === 0) return [];
  const clean = stops.slice(0, 5).map(sanitizeStopForOutput);
  if (!optimize || clean.length <= 2) return clean;

  const remaining = clean.slice(1);
  const ordered: OrderedSiteVisitStop[] = [clean[0]];

  while (remaining.length > 0) {
    const current = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const d = haversineDistanceKm(current.lat, current.lng, candidate.lat, candidate.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }

  return ordered;
}

function parseTimeToMinutes(hhmm?: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!match) return 10 * 60; // 10:00 AM default
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

function formatMinutesToHHMM(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function buildSiteVisitSchedule(
  orderedStops: readonly OrderedSiteVisitStop[],
  options: SiteVisitScheduleOptions = {}
): TimedSiteVisitStop[] {
  if (!Array.isArray(orderedStops) || orderedStops.length === 0) return [];
  const startMinutes = parseTimeToMinutes(options.startTimeHHMM);
  const minutesPerStop = Math.min(180, Math.max(15, Math.round(options.minutesPerStop ?? 45)));
  const travelBufferMinutes = Math.min(120, Math.max(0, Math.round(options.travelBufferMinutes ?? 25)));

  let cursor = startMinutes;
  return orderedStops.map((stop, idx) => {
    const arrivalTime = formatMinutesToHHMM(cursor);
    const departureTime = formatMinutesToHHMM(cursor + minutesPerStop);
    cursor += minutesPerStop + travelBufferMinutes;
    return {
      ...stop,
      stopNumber: idx + 1,
      arrivalTime,
      departureTime,
    };
  });
}

/**
 * Builds a free Google Maps multi-stop directions URL using only public
 * "<Project Name>, <Locality>, Pune, Maharashtra" queries (never unit numbers or PII).
 */
export function buildGoogleMapsMultiStopUrl(orderedStops: readonly OrderedSiteVisitStop[]): string {
  if (!Array.isArray(orderedStops) || orderedStops.length === 0) {
    return 'https://www.google.com/maps/search/?api=1&query=Pune+Maharashtra';
  }
  const segments = orderedStops.map((s) => encodeURIComponent(s.mapsQuery));
  return `https://www.google.com/maps/dir/${segments.join('/')}`;
}

export function buildSiteVisitWhatsAppItinerary(
  schedule: readonly TimedSiteVisitStop[],
  mapsUrl: string,
  visitDate?: string
): string {
  const lines: string[] = [
    `*Pune Commercial Site Visit Itinerary*${visitDate ? ` (${visitDate})` : ''}`,
    `${schedule.length} ${schedule.length === 1 ? 'stop' : 'stops'} scheduled via The Leasing Company:`,
    '',
  ];

  for (const stop of schedule) {
    lines.push(`${stop.stopNumber}. *${stop.arrivalTime}–${stop.departureTime}* · ${stop.title}`);
    lines.push(`   ${stop.locality}, Pune · ${stop.areaLabel} · ${stop.priceLabel}`);
  }

  if (mapsUrl) {
    lines.push('', `Google Maps Multi-Stop Route:`, mapsUrl);
  }
  lines.push('', 'Plan yours at https://www.theleasingcompany.in/site-visit-planner');
  return lines.join('\n');
}

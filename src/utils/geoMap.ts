import type { GeographyGroup, RecordedCoordinates } from './publicGeography';

/** Snap raw coordinates to an approximate ~500m micro-market grid until an approved enquiry. */
export const APPROXIMATE_PIN_GRID_DEGREES = 0.005;

function isValidPuneCoordinate(c: RecordedCoordinates | undefined): c is RecordedCoordinates {
  return Boolean(
    c &&
    Number.isFinite(c.latitude) &&
    Number.isFinite(c.longitude) &&
    !(c.latitude === 0 && c.longitude === 0) &&
    c.latitude >= 17.5 &&
    c.latitude <= 19.5 &&
    c.longitude >= 72.5 &&
    c.longitude <= 75.5
  );
}

export function toApproximateCoordinates(c: RecordedCoordinates): RecordedCoordinates {
  const snap = (v: number) => Number((Math.round(v / APPROXIMATE_PIN_GRID_DEGREES) * APPROXIMATE_PIN_GRID_DEGREES).toFixed(4));
  return { latitude: snap(c.latitude), longitude: snap(c.longitude) };
}

export function buildApproximateMapUrl(
  group: Pick<GeographyGroup, 'locationStatus' | 'coordinates'>
): string | null {
  if (group.locationStatus !== 'recorded' || !isValidPuneCoordinate(group.coordinates)) return null;
  const approx = toApproximateCoordinates(group.coordinates);
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${approx.latitude},${approx.longitude}`);
}

/** A local, north-up approximate coordinate plot. No external tiles, geocoding, or exact pins. */
export function buildRecordedPlot(groups: readonly GeographyGroup[]) {
  const points = groups.flatMap(group => {
    const c = group.coordinates;
    if (group.locationStatus !== 'recorded' || !isValidPuneCoordinate(c)) return [];
    const approx = toApproximateCoordinates(c);
    const x = approx.longitude * Math.PI / 180;
    const y = Math.log(Math.tan(Math.PI / 4 + approx.latitude * Math.PI / 360));
    return [{ group, approx, x, y }];
  });
  if (!points.length) return [];
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY, 0.002);
  const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
  const cells = new Map<string, {
    key: string;
    x: number;
    y: number;
    approximate: true;
    approximateCoordinates: RecordedCoordinates;
    groups: GeographyGroup[];
  }>();
  for (const p of points) {
    const x = 50 + (p.x - centerX) / span * 80, y = 50 - (p.y - centerY) / span * 80;
    // Group nearby points to keep touch targets selectable even at phone widths.
    const key = Math.round(x / 16) + ':' + Math.round(y / 16);
    const cell = cells.get(key);
    if (cell) {
      const n = cell.groups.length;
      cell.x = (cell.x * n + x) / (n + 1);
      cell.y = (cell.y * n + y) / (n + 1);
      cell.groups.push(p.group);
    } else {
      cells.set(key, {
        key,
        x,
        y,
        approximate: true,
        approximateCoordinates: p.approx,
        groups: [p.group],
      });
    }
  }
  return [...cells.values()];
}

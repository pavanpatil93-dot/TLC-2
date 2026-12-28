import React, { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import {
  PUNE_DEFAULT_CENTER,
  PUNE_DEFAULT_ZOOM,
  type VaultSafeMapPin,
} from '../utils/puneMapCoords';

export interface PuneCommercialMapViewProps {
  pins: VaultSafeMapPin[];
  heightClassName?: string;
  emptyLabel?: string;
  onSelectPin?: (pin: VaultSafeMapPin) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPopupHtml(pin: VaultSafeMapPin): string {
  const safeTitle = escapeHtml(pin.title);
  const safeLocality = escapeHtml(pin.locality);
  const safeBadge = escapeHtml(pin.badge);
  const safePrice = escapeHtml(pin.priceLabel);
  const safeArea = escapeHtml(pin.areaLabel);
  const safeHref = escapeHtml(pin.href);
  const approxNote = pin.isApproximate
    ? '<span style="font-size:10px;color:#9AA3A8;margin-left:4px;">(Approx. hub)</span>'
    : '';
  const imgBlock = pin.imageUrl
    ? `<img src="${escapeHtml(pin.imageUrl)}" alt="${safeTitle}" style="width:100%;height:110px;object-fit:cover;border-radius:8px;margin-bottom:8px;background:#1A1F24;" loading="lazy" />`
    : '';

  return `
    <div style="min-width:210px;max-width:240px;font-family:system-ui,-apple-system,sans-serif;color:#F5F5F2;background:#0F1115;padding:10px;border-radius:10px;border:1px solid rgba(212,175,55,0.4);">
      ${imgBlock}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
        <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#D4AF37;">${safeBadge}</span>
        <span style="font-size:10px;color:#9AA3A8;">${safeArea}</span>
      </div>
      <div style="font-size:13px;font-weight:700;line-height:1.3;margin-bottom:2px;color:#FFFFFF;">${safeTitle}</div>
      <div style="font-size:11px;color:#B4BDC2;margin-bottom:6px;">${safeLocality}${approxNote}</div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:6px;border-top:1px solid #272E34;">
        <span style="font-size:12px;font-weight:700;color:#D4AF37;">${safePrice}</span>
        <a href="${safeHref}" style="font-size:11px;font-weight:700;color:#0F1115;background:#D4AF37;padding:4px 8px;border-radius:6px;text-decoration:none;white-space:nowrap;">View Details →</a>
      </div>
    </div>
  `;
}

export const PuneCommercialMapView: React.FC<PuneCommercialMapViewProps> = ({
  pins,
  heightClassName = 'h-[520px]',
  emptyLabel = 'No matching commercial locations to display on map.',
  onSelectPin,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const layerGroupRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

  // Ensure Leaflet CSS is injected once on the client (never during SSR)
  useEffect(() => {
    if (!isBrowser) return;
    let cancelled = false;

    const existingCss = document.getElementById('tlc-leaflet-css');
    if (!existingCss) {
      const link = document.createElement('link');
      link.id = 'tlc-leaflet-css';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      link.crossOrigin = '';
      document.head.appendChild(link);
    }

    const init = async () => {
      try {
        const mod = await import('leaflet');
        const L = (mod as any).default ?? mod;
        if (cancelled || !containerRef.current || mapRef.current) return;

        const map = L.map(containerRef.current, {
          center: PUNE_DEFAULT_CENTER,
          zoom: PUNE_DEFAULT_ZOOM,
          scrollWheelZoom: true,
        });

        L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
          attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
          maxZoom: 19,
        }).addTo(map);

        const group = L.layerGroup().addTo(map);
        mapRef.current = { map, L };
        layerGroupRef.current = group;
        setMapReady(true);
      } catch {
        if (!cancelled) {
          setLoadError('Interactive map failed to load. Please retry or switch back to List view.');
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (mapRef.current?.map) {
        mapRef.current.map.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
  }, [isBrowser]);

  // Sync markers whenever filtered pins change
  useEffect(() => {
    if (!mapReady || !mapRef.current || !layerGroupRef.current) return;
    const { map, L } = mapRef.current;
    const group = layerGroupRef.current;
    group.clearLayers();

    if (pins.length === 0) {
      map.setView(PUNE_DEFAULT_CENTER, PUNE_DEFAULT_ZOOM);
      return;
    }

    const bounds: [number, number][] = [];
    for (const pin of pins) {
      bounds.push([pin.lat, pin.lng]);
      const shortLabel = escapeHtml(
        pin.priceLabel.length > 16 ? pin.priceLabel.slice(0, 15) + '…' : pin.priceLabel
      );
      const icon = L.divIcon({
        className: 'tlc-map-pin-icon',
        html: `<div style="display:inline-flex;align-items:center;gap:3px;padding:4px 8px;border-radius:9999px;background:#0F1115;color:#D4AF37;border:1.5px solid #D4AF37;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.35);transform:translate(-50%,-100%);cursor:pointer;">${shortLabel}</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([pin.lat, pin.lng], { icon });
      marker.bindPopup(buildPopupHtml(pin), {
        className: 'tlc-dark-leaflet-popup',
        maxWidth: 260,
        minWidth: 215,
      });
      if (onSelectPin) {
        marker.on('click', () => onSelectPin(pin));
      }
      marker.addTo(group);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    } else {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
    }
  }, [mapReady, pins, onSelectPin]);

  return (
    <div
      className={`relative w-full ${heightClassName} rounded-2xl overflow-hidden border border-[#E6E3DD] dark:border-[#272E34] bg-[#0F1115]`}
    >
      <div ref={containerRef} className="w-full h-full z-0" aria-label="Interactive Pune commercial map" />

      {!mapReady && !loadError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0F1115]/95 text-[#F5F5F2] text-xs z-10">
          <MapPin className="w-5 h-5 text-[#D4AF37] animate-pulse" aria-hidden="true" />
          <span>Loading interactive Pune commercial map…</span>
        </div>
      )}

      {loadError && (
        <div className="absolute inset-0 flex items-center justify-center p-6 bg-[#0F1115] text-center text-xs text-[#F5F5F2] z-10">
          <span>{loadError}</span>
        </div>
      )}

      {mapReady && pins.length === 0 && (
        <div className="absolute inset-x-4 bottom-4 rounded-xl bg-[#0F1115]/90 border border-[#D4AF37]/40 px-4 py-2.5 text-center text-xs text-[#F5F5F2] z-[400]">
          {emptyLabel}
        </div>
      )}

      <div className="absolute top-3 left-3 z-[400] inline-flex items-center gap-1.5 rounded-full bg-[#0F1115]/90 border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold text-[#F5F5F2] shadow-md pointer-events-none">
        <MapPin className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
        <span>
          {pins.length} {pins.length === 1 ? 'Location' : 'Locations'} · OpenStreetMap
        </span>
      </div>
    </div>
  );
};

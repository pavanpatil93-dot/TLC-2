import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Move,
  RotateCw,
  Send,
  Upload,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient.ts';
import { applyPageSeoMeta } from '../utils/seoMeta.ts';

type OfficeElementKey =
  | 'entrance'
  | 'director'
  | 'reception'
  | 'accounts'
  | 'pantry'
  | 'washroom'
  | 'conference';

interface VastuGuidance {
  key: OfficeElementKey;
  label: string;
  favorable: string;
  cautious: string;
  tip: string;
}

export const COMMERCIAL_VASTU_ZONES: readonly VastuGuidance[] = [
  {
    key: 'entrance',
    label: 'Main Entrance',
    favorable: 'North (N), North-East (NE), East (E)',
    cautious: 'South-West (SW), South-East (SE)',
    tip: 'Keep the entrance brightly lit and clutter-free; if facing SW/SE, use brass threshold strips and balanced warm lighting as non-structural remedies.',
  },
  {
    key: 'director',
    label: 'Owner / Director Cabin',
    favorable: 'South-West (SW) — desk facing North or East',
    cautious: 'North-East (NE) or sitting with back to main door',
    tip: 'Place a solid wall behind the director chair and avoid overhead beams directly above the desk for strong decision-making posture.',
  },
  {
    key: 'reception',
    label: 'Reception & Sales Team',
    favorable: 'North-East (NE), East (E), or North (N)',
    cautious: 'South-West (SW)',
    tip: 'Position the reception desk facing North or East with clean brand signage and subtle water/plant accents in the NE quadrant.',
  },
  {
    key: 'accounts',
    label: 'Accounts / Cash Zone',
    favorable: 'North (N) or South-West (SW) opening toward North',
    cautious: 'South-East (SE) heat/electrical zone',
    tip: 'Align finance lockers or workstations facing North (Kuber direction) and keep billing records organized in enclosed cabinetry.',
  },
  {
    key: 'pantry',
    label: 'Pantry / Server Room',
    favorable: 'South-East (SE — Fire Zone)',
    cautious: 'North-East (NE) water/meditation zone',
    tip: 'Cluster electrical panels, UPS, server racks, and coffee/microwave equipment in the SE corner with proper ventilation.',
  },
  {
    key: 'washroom',
    label: 'Washrooms',
    favorable: 'North-West (NW) or West (W)',
    cautious: 'North-East (NE) or Center (Brahmasthan)',
    tip: 'Ensure doors remain closed with strong exhaust ventilation and keep non-essential plumbing away from the center of the floor plate.',
  },
  {
    key: 'conference',
    label: 'Conference Room',
    favorable: 'North-West (NW) or West (W)',
    cautious: 'South-West (SW) owner zone',
    tip: 'Seat the host facing East or North; oval or rounded-edge tables encourage smoother client negotiations.',
  },
];

const COMPASS_LABELS = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
] as const;

export const VastuScannerScreen: React.FC<{ initialImageUrl?: string }> = ({
  initialImageUrl = '',
}) => {
  const [imageUrl, setImageUrl] = useState(initialImageUrl);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [opacity, setOpacity] = useState(0.75);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [selectedKey, setSelectedKey] = useState<OfficeElementKey>('entrance');

  // Lead capture CTA state
  const [showInquiry, setShowInquiry] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [submittedTag, setSubmittedTag] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: 'Commercial Floor Plan & Vastu Directional Scanner | The Leasing Company',
      description:
        'Overlay an interactive 16-zone Vastu compass on your Pune office or showroom floor plan client-side. Instant guidance for entrances, director cabins, reception, and server zones.',
      canonicalUrl: 'https://www.theleasingcompany.in/vastu-scanner',
    });
  }, []);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || typeof FileReader === 'undefined') return;
    const reader = new FileReader();
    reader.onload = () => setImageUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragging({
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setOffset({
      x: dragging.origX + (e.clientX - dragging.startX),
      y: dragging.origY + (e.clientY - dragging.startY),
    });
  };

  const handlePointerUp = () => setDragging(null);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (name.trim().length < 2 || digits.length !== 10) {
      setErrorMsg('Please enter your name and valid 10-digit mobile number.');
      return;
    }
    setBusy(true);
    try {
      const res = await tlcApi.capturePublicLead({
        requirementType: 'Lease',
        carpetAreaBand: 'Vastu Layout Review',
        fitOut: 'Warm Shell',
        name: name.trim(),
        phone: digits,
        projectName: `Vastu Layout Review (${activeZone.label})`,
        microMarket: 'Pune',
        pageUrl: typeof window !== 'undefined' ? window.location.href : '/vastu-scanner',
        intent: 'vastu_layout_review',
      });
      if (!res.ok) {
        setErrorMsg(res.message || 'Could not submit request.');
        return;
      }
      setSubmittedTag(res.data?.lead?.tlcTag || 'VASTU-REQ');
    } catch {
      setErrorMsg('Could not submit request right now.');
    } finally {
      setBusy(false);
    }
  };

  const activeZone =
    COMMERCIAL_VASTU_ZONES.find((z) => z.key === selectedKey) || COMMERCIAL_VASTU_ZONES[0];

  return (
    <div className="min-h-screen bg-[#121212] px-4 py-8 text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="rounded-2xl border border-[#2D2A22] bg-black p-6 sm:p-8 shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
          <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-[#D4AF37]">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            The Leasing Company · 100% Client-Side Tool
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Floor Plan &amp; Commercial Vastu Directional Scanner
          </h1>
          <p className="mt-2 max-w-2xl text-xs sm:text-sm text-[#CFCFCF]">
            Upload your office or showroom floor plan (PNG/JPG/WebP) and drag or rotate the
            16-zone Vastu compass overlay directly in your browser — zero server storage or paid
            APIs required.
          </p>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          {/* Interactive Canvas / Compass Overlay */}
          <div className="lg:col-span-3 space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#2C2C2C] bg-[#181818] p-3.5 text-xs">
              <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 font-bold text-[#121212] hover:bg-[#E5C158]">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Upload Floor Plan
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUpload}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                onClick={() => setRotationDeg((d) => (d + 15) % 360)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#333] bg-[#121212] px-3 font-semibold text-white hover:border-[#D4AF37]"
              >
                <RotateCw className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                Rotate North ({rotationDeg}°)
              </button>
              <label className="ml-auto flex items-center gap-2 text-[11px] text-[#B5B5B5]">
                Opacity
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                  className="accent-[#D4AF37]"
                />
              </label>
            </div>

            <div
              className="relative flex aspect-square max-h-[520px] w-full items-center justify-center overflow-hidden rounded-2xl border border-[#2C2C2C] bg-[#181818]"
              style={{ touchAction: 'none' }}
            >
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt="Uploaded commercial floor plan"
                  className="h-full w-full object-contain select-none"
                  draggable={false}
                />
              ) : (
                <div className="p-8 text-center text-xs text-[#8E8E8E] space-y-2">
                  <Move className="mx-auto h-7 w-7 text-[#D4AF37]/60" aria-hidden="true" />
                  <p>Upload a PNG/JPG/WebP floor plan to align under the 16-zone compass.</p>
                </div>
              )}

              {/* Draggable & Rotatable 16-Zone SVG Compass */}
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="pointer-events-auto absolute h-80 w-80 sm:h-96 sm:w-96 cursor-grab active:cursor-grabbing"
                style={{
                  transform: `translate(${offset.x}px, ${offset.y}px) rotate(${rotationDeg}deg)`,
                  opacity,
                }}
              >
                <svg viewBox="0 0 300 300" className="h-full w-full">
                  <circle cx="150" cy="150" r="142" fill="rgba(18,18,18,0.28)" stroke="#D4AF37" strokeWidth="2.5" />
                  <circle cx="150" cy="150" r="96" fill="none" stroke="rgba(212,175,55,0.55)" strokeWidth="1" strokeDasharray="4 4" />
                  <circle cx="150" cy="150" r="10" fill="#D4AF37" />
                  {COMPASS_LABELS.map((label, idx) => {
                    const angleDeg = idx * 22.5 - 90;
                    const rad = (angleDeg * Math.PI) / 180;
                    const x2 = 150 + Math.cos(rad) * 142;
                    const y2 = 150 + Math.sin(rad) * 142;
                    const lx = 150 + Math.cos(rad) * 120;
                    const ly = 150 + Math.sin(rad) * 120;
                    const isPrimary = label.length <= 2;
                    return (
                      <g key={label}>
                        <line
                          x1="150"
                          y1="150"
                          x2={x2}
                          y2={y2}
                          stroke={isPrimary ? 'rgba(212,175,55,0.65)' : 'rgba(255,255,255,0.2)'}
                          strokeWidth={isPrimary ? '1.2' : '0.7'}
                        />
                        <text
                          x={lx}
                          y={ly}
                          fill={label === 'N' ? '#FF6B6B' : isPrimary ? '#F0D475' : '#D4D4D4'}
                          fontSize={isPrimary ? '11' : '8'}
                          fontWeight="700"
                          textAnchor="middle"
                          dominantBaseline="central"
                        >
                          {label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>

          {/* Zone Breakdown Panel */}
          <div className="lg:col-span-2 space-y-4">
            <div className="rounded-2xl border border-[#2C2C2C] bg-[#181818] p-5 space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#D4AF37]">
                Select Office Element
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {COMMERCIAL_VASTU_ZONES.map((z) => (
                  <button
                    key={z.key}
                    type="button"
                    onClick={() => setSelectedKey(z.key)}
                    className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                      selectedKey === z.key
                        ? 'bg-[#D4AF37] text-[#121212]'
                        : 'border border-[#333] bg-[#121212] text-[#CFCFCF] hover:border-[#D4AF37]/60'
                    }`}
                  >
                    {z.label}
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-[#2D2A22] bg-black p-4 space-y-2.5 text-xs">
                <h3 className="text-base font-bold text-white">{activeZone.label}</h3>
                <p className="text-emerald-300">
                  <strong>Favorable Zones:</strong> {activeZone.favorable}
                </p>
                <p className="text-amber-300">
                  <strong>Cautious Zones:</strong> {activeZone.cautious}
                </p>
                <p className="text-[#CFCFCF] leading-relaxed">
                  <strong className="text-[#D4AF37]">Practical Tip:</strong> {activeZone.tip}
                </p>
              </div>

              <p className="text-[11px] text-[#8E8E8E]">
                Indicative commercial Vastu guide — consult a qualified architect/consultant for
                structural changes.
              </p>

              {!showInquiry ? (
                <button
                  type="button"
                  onClick={() => setShowInquiry(true)}
                  className="min-h-11 w-full rounded-xl bg-[#D4AF37] px-4 text-xs font-bold text-[#121212] inline-flex items-center justify-center gap-1.5 hover:bg-[#E5C158]"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Request Architect / Vastu Layout Review
                </button>
              ) : submittedTag ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Request logged (Ref: {submittedTag}). The Leasing Company will follow up shortly.
                </div>
              ) : (
                <form onSubmit={handleReviewSubmit} className="space-y-2.5 text-xs">
                  <input
                    required
                    placeholder="Your Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-[#333] bg-[#121212] px-3 text-white"
                  />
                  <input
                    required
                    inputMode="numeric"
                    placeholder="10-digit Mobile"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-[#333] bg-[#121212] px-3 text-white"
                  />
                  {errorMsg && <p className="text-red-400">{errorMsg}</p>}
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-10 w-full rounded-lg bg-[#D4AF37] font-bold text-[#121212]"
                  >
                    {busy ? 'Submitting...' : 'Confirm Review Request'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VastuScannerScreen;

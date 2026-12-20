export const TLC_AUTO_REEL_SPEC = {
  version: 1,
  format: '9:16',
  durationSeconds: { min: 15, max: 20 },
  sceneCount: { min: 6, max: 8 },
  label: 'Auto-generated property tour',
  requiresApprovedMedia: true,
  scenes: [
    'cover-or-building-elevation',
    'workspace-or-primary-interior',
    'cabins-or-meeting-space',
    'conference-pantry-or-amenity',
    'verified-commercial-specifications',
    'rent-or-price-and-locality',
    'property-identity-and-verification',
    'view-property-cta',
  ],
  motion: ['slow-pan', 'controlled-zoom', 'crossfade', 'animated-typography'],
  prohibitedClaims: ['real-walkthrough', 'live-video', 'ai-invented-property-features'],
} as const;

export type TlcAutoReelSpec = typeof TLC_AUTO_REEL_SPEC;

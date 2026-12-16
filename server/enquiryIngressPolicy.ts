/** Server boundary for both enquiry entry points. No client-supplied identity is trusted. */
export function canSubmitEnquiry(principal: { id?: unknown; tokenVerified?: unknown; status?: unknown; role?: unknown } | null | undefined): boolean {
  return !!principal && typeof principal.id === 'string' && !!principal.id.trim() &&
    principal.tokenVerified === true && principal.status === 'Active' &&
    typeof principal.role === 'string' && ENQUIRY_ROLES.has(principal.role);
}
const ENQUIRY_ROLES = new Set([
  'Registered Client', 'Property Owner', 'Broker', 'Developer', 'Admin', 'Super Administrator',
  'Sales Executive', 'Inventory Manager', 'Commercial Manager', 'Residential Manager',
]);
const KINDS = new Set(['Property Enquiry', 'Site Visit', 'Co-Brokerage']);
const LIMITS = { propertyId: 128, propertyCode: 128, projectId: 128, message: 4000,
  preferredDate: 64, preferredTime: 64, refToken: 4096 } as const;
export function validEnquiryInput(value: unknown, shared: boolean): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const body = value as Record<string, unknown>;
  for (const [key, limit] of Object.entries(LIMITS)) {
    const field = body[key];
    if (field !== undefined && (typeof field !== 'string' || field.length > limit)) return false;
  }
  if (body.kind !== undefined && (typeof body.kind !== 'string' || !KINDS.has(body.kind))) return false;
  if (shared && body.kind === 'Co-Brokerage') return false;
  const nonblank = (key: string) => typeof body[key] === 'string' && !!(body[key] as string).trim();
  if (!nonblank('propertyId') && !nonblank('projectId') && !(shared && nonblank('propertyCode'))) return false;
  return shared || nonblank('message');
}

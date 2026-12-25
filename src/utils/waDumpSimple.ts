const DAY_MS = 24 * 60 * 60 * 1000;
export const WA_DUMP_MAX_AGE_DAYS = 90;
export const WA_DUMP_HIGH_TICKET_LEASE_INR = 200_000; // ₹2 Lac / month
export const WA_DUMP_HIGH_TICKET_SALE_INR = 20_000_000; // ₹2 Cr

export function formatRelativeLastPosted(
  dateInput: string | number | Date | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!dateInput) return 'Recently posted';
  const parsed = dateInput instanceof Date ? dateInput.getTime() : Date.parse(String(dateInput));
  if (!Number.isFinite(parsed)) return 'Recently posted';

  const diffMs = Math.max(0, nowMs - parsed);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(diffMs / DAY_MS);
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return `${months} month${months === 1 ? '' : 's'} ago`;
}

export interface WaDumpVisibilityInput {
  isRental: boolean;
  amountInr: number;
  lastPostedAt?: string | number | Date | null;
}

/**
 * 90-Day Visibility Rule (with High-Ticket Exception):
 * - Visible if <= 90 days old
 * - Visible if > 90 days old AND (Lease >= ₹2,00,000/mo OR Sale >= ₹2,00,00,000)
 * - Otherwise hidden from public/broker views (Admin/SuperAdmin still retain direct access)
 */
export function isWaDumpVisible(
  input: WaDumpVisibilityInput,
  nowMs: number = Date.now()
): boolean {
  const amount = Number(input.amountInr) || 0;
  if (input.isRental && amount >= WA_DUMP_HIGH_TICKET_LEASE_INR) return true;
  if (!input.isRental && amount >= WA_DUMP_HIGH_TICKET_SALE_INR) return true;

  if (!input.lastPostedAt) return true;
  const parsed =
    input.lastPostedAt instanceof Date
      ? input.lastPostedAt.getTime()
      : Date.parse(String(input.lastPostedAt));
  if (!Number.isFinite(parsed)) return true;

  const ageDays = (nowMs - parsed) / DAY_MS;
  return ageDays <= WA_DUMP_MAX_AGE_DAYS;
}

export function buildWaEnquiryMessage(params: {
  canonicalUrl: string;
  propertyCode: string;
  projectName?: string;
  priceLabel?: string;
}): string {
  const parts = [
    `Hi TLC, I am interested in ${params.propertyCode}${params.projectName ? ` (${params.projectName})` : ''}.`,
    params.priceLabel ? `Price: ${params.priceLabel}.` : '',
    `Link: ${params.canonicalUrl}`,
  ].filter(Boolean);
  return parts.join(' ');
}

export function buildSourceCpConfirmUrl(params: {
  phone: string;
  propertyCode: string;
  projectName?: string;
  canonicalUrl: string;
}): string {
  const digits = params.phone.replace(/\D/g, '');
  const text = `Hi, checking availability for ${params.propertyCode}${params.projectName ? ` at ${params.projectName}` : ''}. Ref: ${params.canonicalUrl}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

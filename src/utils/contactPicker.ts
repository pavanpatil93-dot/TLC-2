export interface PickedPhoneContact {
  name: string;
  phone: string;
  email?: string;
}

interface RawBrowserContact {
  name?: string[];
  tel?: string[];
  email?: string[];
}

interface BrowserContactsManager {
  select: (
    properties: Array<'name' | 'tel' | 'email'>,
    options?: { multiple?: boolean }
  ) => Promise<RawBrowserContact[]>;
}

/**
 * Normalizes Indian phone numbers to a clean 10-digit mobile string.
 * Strips spaces, hyphens, punctuation, +91 / 91 country code, or leading 0
 * when length > 10, keeping the last 10 digits when at least 10 digits exist.
 */
export function normalizeIndianMobile(raw?: string | null): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length > 10) {
    return digits.slice(-10);
  }
  return digits;
}

/**
 * Feature-detects the native browser Contact Picker API
 * (strictly client-side HTTPS Android Chrome / Edge).
 */
export function isContactPickerSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof window !== 'undefined' &&
    'contacts' in navigator &&
    Boolean((navigator as { contacts?: Partial<BrowserContactsManager> }).contacts?.select) &&
    'ContactsManager' in window
  );
}

/**
 * Opens the native single-contact picker and returns normalized name, 10-digit
 * Indian phone number, and optional email. Returns null cleanly if unsupported,
 * empty, or cancelled by the user (never throws).
 */
export async function pickSinglePhoneContact(): Promise<PickedPhoneContact | null> {
  if (!isContactPickerSupported()) return null;

  try {
    const manager = (navigator as unknown as { contacts: BrowserContactsManager }).contacts;
    const results = await manager.select(['name', 'tel', 'email'], { multiple: false });
    if (!Array.isArray(results) || results.length === 0) return null;

    const first = results[0];
    const name = Array.isArray(first?.name) ? String(first.name[0] ?? '').trim() : '';
    const rawTel = Array.isArray(first?.tel) ? String(first.tel[0] ?? '').trim() : '';
    const rawEmail = Array.isArray(first?.email) ? String(first.email[0] ?? '').trim() : '';
    const phone = normalizeIndianMobile(rawTel);

    if (!name && !phone && !rawEmail) return null;

    return {
      name,
      phone,
      ...(rawEmail ? { email: rawEmail } : {}),
    };
  } catch {
    // User cancelled or browser rejected permission — return null cleanly without throwing
    return null;
  }
}

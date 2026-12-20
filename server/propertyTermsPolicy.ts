import type { PropertyItem } from '../src/types/tlc.js';

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;

export type CommercialTermsValidationResult =
  | { ok: true; patch: Partial<PropertyItem> }
  | { ok: false; field: 'gstApplicable' | 'gstIncluded' | 'maintenanceText' | 'parking'; message: string };

const own = (obj: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key);

function isCleanOptionalText(value: unknown, maxLen = 500): value is string {
  return typeof value === 'string' && value.length <= maxLen && !CONTROL_CHARS.test(value);
}

/**
 * Validates and normalizes GST applicability/inclusion, maintenance charges, and parking
 * across both Admin and Non-Admin POST / PATCH property workflows.
 *
 * Rules:
 * - `gstApplicable`: boolean or null (null clears on edit).
 * - `gstIncluded`: boolean or null (null clears inclusion back to unconfirmed).
 * - Consistency: `gstIncluded: true` (or explicit `gstIncluded: false`) is rejected if effective
 *   `gstApplicable === false`. If `gstApplicable` becomes `false`, any stale `gstIncluded` is cleared.
 *   If `gstIncluded` is explicitly set to boolean while `gstApplicable` is unset, `gstApplicable`
 *   is promoted to `true` so persisted state stays unambiguous.
 * - `maintenanceText` and `parking`: clean trimmed strings (max 500 chars); empty string or null
 *   clears the persisted field cleanly on edit (`undefined`).
 */
export function validateCommercialTerms(
  raw: Record<string, unknown>,
  existing?: Partial<PropertyItem>
): CommercialTermsValidationResult {
  const out: Partial<PropertyItem> = {};

  let nextGstApplicable: boolean | undefined = existing?.gstApplicable;
  let gstApplicableProvided = false;

  if (own(raw, 'gstApplicable')) {
    gstApplicableProvided = true;
    const val = raw.gstApplicable;
    if (val === undefined || val === null) {
      nextGstApplicable = undefined;
      out.gstApplicable = undefined;
    } else if (typeof val === 'boolean') {
      nextGstApplicable = val;
      out.gstApplicable = val;
    } else {
      return { ok: false, field: 'gstApplicable', message: 'GST applicability must be true or false.' };
    }
  }

  if (own(raw, 'gstIncluded')) {
    const val = raw.gstIncluded;
    if (val === undefined || val === null) {
      out.gstIncluded = undefined;
    } else if (typeof val === 'boolean') {
      if (nextGstApplicable === false) {
        return {
          ok: false,
          field: 'gstIncluded',
          message: 'GST inclusion cannot be set when GST is marked not applicable.',
        };
      }
      out.gstIncluded = val;
      if (nextGstApplicable === undefined) {
        nextGstApplicable = true;
        out.gstApplicable = true;
      }
    } else {
      return { ok: false, field: 'gstIncluded', message: 'GST inclusion must be true, false, or null.' };
    }
  } else if (gstApplicableProvided && nextGstApplicable !== true) {
    // Clearing or turning off gstApplicable must also clear stale gstIncluded
    out.gstIncluded = undefined;
  }

  for (const field of ['maintenanceText', 'parking'] as const) {
    if (!own(raw, field)) continue;
    const val = raw[field];
    if (val === undefined || val === null) {
      out[field] = undefined;
      continue;
    }
    if (!isCleanOptionalText(val, 500)) {
      return {
        ok: false,
        field,
        message:
          field === 'maintenanceText'
            ? 'Maintenance charges must be plain text under 500 characters.'
            : 'Parking details must be plain text under 500 characters.',
      };
    }
    const trimmed = val.trim();
    out[field] = trimmed.length > 0 ? trimmed : undefined;
  }

  return { ok: true, patch: out };
}

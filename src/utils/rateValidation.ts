/**
 * Flags outlier built-up PSF rates for Super Admin verification
 * without modifying or discarding underlying inventory records.
 */
export function isSuspiciousBuiltUpRate(ratePerSqFt: number | null | undefined, isRental: boolean): boolean {
  if (typeof ratePerSqFt !== 'number' || !Number.isFinite(ratePerSqFt) || ratePerSqFt <= 0) {
    return false;
  }
  return isRental ? ratePerSqFt > 1000 : ratePerSqFt > 100000;
}

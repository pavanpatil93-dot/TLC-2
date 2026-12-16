// Previously imported rows can contain carpet area or a unit in these fields.
export function publicFloor(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return /^(?:(?:[1-9]\d?|0)(?:st|nd|rd|th)?|ground|lower ground|upper ground|basement|mezzanine|mid|high|low)(?: floor)?$/i.test(value) ? value : '';
}

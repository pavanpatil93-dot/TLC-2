// Combined tower/unit headers and floor-area headers are not public location fields.
export function inventoryLocation(row: string[], headers: Map<string, number>) {
  function exact(aliases: string[]) {
    for (const key of aliases) {
      const index = headers.get(key);
      if (index === undefined) continue;
      const value = String(row[index] ?? '').trim();
      if (value) return value;
    }
    return '';
  }
  return {
    towerName: exact(['tower wing', 'tower', 'wing', 'building wing']) || undefined,
    floor: exact(['floor number', 'floor', 'level']),
  };
}

// Previously imported rows can contain carpet area or a unit in these fields.
export function publicFloor(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return /^(?:(?:[1-9]\d?|0)(?:st|nd|rd|th)?|ground|lower ground|upper ground|basement|mezzanine|mid|high|low)(?: floor)?$/i.test(value) ? value : '';
}

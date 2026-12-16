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

export { publicFloor } from '../src/utils/publicFloor.js';

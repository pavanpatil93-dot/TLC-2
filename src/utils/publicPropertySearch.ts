/** Public discovery matches only caller-supplied public fields. No private fields or external services. */
function normalizeSearch(value: string): string { return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim(); }

export function matchesPublicSearch(query: string, fields: readonly string[]): boolean { const normalized = normalizeSearch(query); if (!normalized) return !query.trim(); const haystack=normalizeSearch(fields.join(' ')); return normalized.split(/\s+/).every(token=>haystack.includes(token)); }

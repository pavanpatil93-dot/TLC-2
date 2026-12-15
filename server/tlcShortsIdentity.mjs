// TLC-SHORTS-001 P0: pure, offline identity parsing and internal snapshot audit.
// Recognition is never approval, playback, availability, ownership or rights evidence.
export function parseShortUrl(input) {
  const invalid = reason => ({ status: 'invalid', reason });
  const pending = provider => ({ status: 'unresolved', provider, reason: 'provider-resolution-required' });
  const identity = (provider, contentId, canonicalUrl, format) => ({
    status: 'recognized', provider, contentId, identityKey: `${provider}:${contentId}`,
    canonicalUrl, format, verification: 'unverified'
  });
  if (typeof input !== 'string' || input.length > 2048 || /[^\x20-\x7e]/.test(input)) return invalid('invalid-input');
  const raw = input.trim();
  if (!raw || /[\s\\]/.test(raw) || /%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(raw)) return invalid('unsafe-characters');
  // Strict ASCII grammar; reject credentials, ports, encoded hosts/paths and path normalization.
  // No URL is fetched, redirected, decoded into HTML or used as an embed.
  const match = /^https:\/\/([^/?#]+)(\/[^?#]*)?(?:\?([^#]*))?(?:#[^#]*)?$/i.exec(raw);
  if (!match) return invalid('https-required');
  const host = match[1].toLowerCase(), path = match[2] || '/', query = match[3] || '';
  if (/%/.test(path) || /\/\.{1,2}(?:\/|$)/.test(path)) return invalid('unsafe-path');
  const youtube = ['youtube.com','www.youtube.com','m.youtube.com'];
  const instagram = ['instagram.com','www.instagram.com','m.instagram.com'];
  const facebook = ['facebook.com','www.facebook.com','m.facebook.com'];
  let found;
  if (youtube.includes(host) || host === 'youtu.be') {
    let id, format = 'unknown';
    if (host === 'youtu.be') {
      found = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(path); id = found?.[1];
    } else if ((found = /^\/shorts\/([A-Za-z0-9_-]{11})\/?$/.exec(path))) {
      id = found[1]; format = 'shorts-path';
    } else if (path === '/watch') {
      const parts = query.split('&').map(part => part.split('='));
      if (parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p[0]))) return invalid('ambiguous-query');
      const values = parts.filter(p => p[0] === 'v');
      if (values.length !== 1 || values[0].length !== 2) return invalid('ambiguous-query');
      id = values[0][1];
    }
    if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return invalid('unsupported-video-path');
    return identity('youtube', id, `https://www.youtube.com/watch?v=${id}`, format);
  }
  if (instagram.includes(host)) {
    found = /^\/(?:reel|reels)\/([A-Za-z0-9_-]{5,64})\/?$/.exec(path);
    if (found) return identity('instagram', found[1], `https://www.instagram.com/reel/${found[1]}/`, 'reel-path');
    if (/^\/share\/reel\/[A-Za-z0-9_-]{1,128}\/?$/.test(path)) return pending('instagram');
    return invalid('unsupported-video-path');
  }
  if (facebook.includes(host)) {
    found = /^\/reel\/([0-9]{1,32})\/?$/.exec(path);
    if (found) return identity('facebook', found[1], `https://www.facebook.com/reel/${found[1]}/`, 'reel-path');
    if (/^\/share\/r\/[A-Za-z0-9_-]{1,128}\/?$/.test(path)) return pending('facebook');
    return invalid('unsupported-video-path');
  }
  if (host === 'fb.watch' && /^\/[A-Za-z0-9_-]{1,128}\/?$/.test(path)) return pending('facebook');
  return invalid('unsupported-host');
}

export function auditLegacyVideoUrls(rows) {
  if (!Array.isArray(rows) || rows.length > 10000) throw new TypeError('Expected a bounded snapshot array (max 10000 rows)');
  const counts = { total: rows.length, excluded: 0, commercial: 0, missing: 0, recognized: 0, unresolved: 0, invalid: 0 };
  const findings = [], groups = new Map();
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    // Explicit commercial portfolio only; the caller must authorize and verify the source snapshot.
    if (!row || typeof row !== 'object' || row.portfolio !== 'Commercial') { counts.excluded++; continue; }
    counts.commercial++;
    const ordinal = index + 1;
    if (row.videoUrl == null || (typeof row.videoUrl === 'string' && /^ *$/.test(row.videoUrl))) {
      counts.missing++; findings.push({ ordinal, status: 'missing' }); continue;
    }
    const result = parseShortUrl(row.videoUrl);
    counts[result.status]++;
    // Internal review output deliberately omits raw URLs, IDs, contacts and other record fields.
    if (result.status === 'recognized') {
      findings.push({ ordinal, status: result.status, provider: result.provider, verification: result.verification });
      if (!groups.has(result.identityKey)) groups.set(result.identityKey, { provider: result.provider, ordinals: [] });
      groups.get(result.identityKey).ordinals.push(ordinal);
    } else {
      findings.push({ ordinal, status: result.status, reason: result.reason, ...(result.provider ? { provider: result.provider } : {}) });
    }
  }
  const duplicateCandidates = [...groups.values()].filter(group => group.ordinals.length > 1);
  return { counts, findings, duplicateCandidates, snapshotScope: 'caller-supplied-commercial-only', verification: 'unverified' };
}

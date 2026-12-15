/**
 * Server-only, read-only duplicate review. Callers must authorize access and
 * resolve commercial scope and authoritative identity/source evidence before
 * constructing these inputs. Never accept trusted fields from browser payloads.
 * No grouping implies permission to merge requirements, people or activity.
 */
export interface CrmDuplicateInput {
  /** Unique, namespaced record key, e.g. enquiry:<id> or lead:<id>. */
  readonly recordKey: string;
  readonly segment: 'Commercial' | 'Residential' | 'Unknown';
  /** Verified client account linkage; not raw requesterId or referringBrokerId. */
  readonly trustedAccountId?: string;
  /** Exact canonical enquiry ID independently resolved against persisted source. */
  readonly sourceEnquiryId?: string;
  readonly phone?: string;
  readonly email?: string;
}

export type DuplicateEvidence = 'same-source' | 'same-account' | 'phone-match' | 'email-match';
export interface CrmDuplicateCandidate {
  readonly recordKeys: readonly [string, string];
  readonly evidence: readonly DuplicateEvidence[];
  readonly disposition: 'identity-conflict' | 'source-review' | 'account-link-review' | 'contact-review';
}

function trustedAccount(value: string | undefined): string | undefined {
  const id = value?.trim();
  if (!id || /^(?:PUBLIC[-_ ]WEB|PUBLIC|GUEST|ANONYMOUS|UNKNOWN|REF(?:[:_-].*)?)$/i.test(id)) return undefined;
  return id;
}

export function normalizeCrmMobile(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw || !/^\+?[0-9 ()-]+$/.test(raw)) return undefined;
  const digits = raw.replace(/\D/g, '');
  const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2)
    : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  if (raw.startsWith('+') && !(digits.length === 12 && digits.startsWith('91'))) return undefined;
  return /^[6-9]\d{9}$/.test(national) ? national : undefined;
}

export function normalizeCrmEmail(value: string | undefined): string | undefined {
  const email = value?.trim().toLowerCase();
  return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined;
}

const EVIDENCE_ORDER: readonly DuplicateEvidence[] = ['same-source', 'same-account', 'phone-match', 'email-match'];
const MAX_PAIR_COMPARISONS = 100_000;

/** Returns only record keys and evidence labels, never raw contact values. */
export function findCrmDuplicateCandidates(records: readonly CrmDuplicateInput[]): CrmDuplicateCandidate[] {
  const seen = new Set<string>();
  const items = records.filter(record => record.segment === 'Commercial').map(record => {
    if (!record.recordKey.trim() || seen.has(record.recordKey)) {
      throw new Error('CRM duplicate review requires distinct non-empty record keys.');
    }
    seen.add(record.recordKey);
    return {
      key: record.recordKey,
      account: trustedAccount(record.trustedAccountId),
      source: record.sourceEnquiryId?.trim() || undefined,
      phone: normalizeCrmMobile(record.phone),
      email: normalizeCrmEmail(record.email),
    };
  }).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

  const buckets = new Map<string, number[]>();
  items.forEach((item, index) => {
    const values = [item.source, item.account, item.phone, item.email];
    values.forEach((value, field) => {
      if (!value) return;
      const bucketKey = JSON.stringify([field, value]);
      const bucket = buckets.get(bucketKey) ?? [];
      bucket.push(index);
      buckets.set(bucketKey, bucket);
    });
  });
  const pairs = new Map<string, { left: number; right: number; evidence: Set<DuplicateEvidence> }>();
  let comparisons = 0;
  for (const [bucketKey, indices] of buckets) {
    const [field] = JSON.parse(bucketKey) as [number, string];
    for (let a = 0; a < indices.length; a++) {
      for (let b = a + 1; b < indices.length; b++) {
        if (++comparisons > MAX_PAIR_COMPARISONS) {
          throw new Error('CRM duplicate review exceeds safe comparison limit; review scoped batches.');
        }
        const left = indices[a], right = indices[b];
        const key = `${left}:${right}`;
        const pair = pairs.get(key) ?? { left, right, evidence: new Set<DuplicateEvidence>() };
        pair.evidence.add(EVIDENCE_ORDER[field]);
        pairs.set(key, pair);
      }
    }
  }
  return Array.from(pairs.values())
    .sort((a, b) => a.left - b.left || a.right - b.right)
    .map(pair => {
      const a = items[pair.left], b = items[pair.right];
      const evidence = EVIDENCE_ORDER.filter(value => pair.evidence.has(value));
      const conflict = Boolean(a.account && b.account && a.account !== b.account);
      const disposition = conflict ? 'identity-conflict'
        : evidence.includes('same-source') ? 'source-review'
        : evidence.includes('same-account') ? 'account-link-review' : 'contact-review';
      return { recordKeys: [a.key, b.key] as const, evidence, disposition };
    });
}

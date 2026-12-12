import crypto from 'node:crypto';
import { UserRole } from '../src/types/tlc.js';
import { ServerRuntimeConfig } from './config.js';
import { TlcDataRepository } from './db.js';
import { isStaffRole, normalizeAccountStatus, normalizeRole } from './roles.js';

export interface VerifiedReferralAttribution {
  valid: true;
  refToken: string;
  brokerId: string;
  name: string;
  company: string;
  reraNumber?: string;
  roleLabel: string;
  phone?: string;
  contactSharingEnabled: boolean;
}

function deriveReferralSecret(config: ServerRuntimeConfig): string {
  const custom = process.env.TLC_REFERRAL_SECRET?.trim();
  if (!custom || Buffer.byteLength(custom, 'utf8') < 32) throw new Error('Referral signing is not configured');
  return crypto.createHash('sha256').update(`tlc-ref-v2:${custom}`).digest('hex');
}

function encodeSubjectId(subjectId: string): string {
  return Buffer.from(subjectId, 'utf8')
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function decodeSubjectId(encoded: string): string | null {
  if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = Buffer.from(padded, 'base64').toString('utf8');
    return decoded.trim() || null;
  } catch {
    return null;
  }
}

export function signReferralToken(
  kind: 'a' | 'b',
  subjectId: string,
  config: ServerRuntimeConfig
): string {
  const secret = deriveReferralSecret(config);
  const encId = encodeSubjectId(subjectId);
  const payload = `${kind}.${encId}`;
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .slice(0, 20);
  return `${payload}.${sig}`;
}

export function verifyReferralTokenSignature(
  rawToken: string,
  config: ServerRuntimeConfig
): { kind: 'a' | 'b'; subjectId: string } | null {
  if (!process.env.TLC_REFERRAL_SECRET || Buffer.byteLength(process.env.TLC_REFERRAL_SECRET.trim(), 'utf8') < 32) return null;
  const token = String(rawToken || '').trim();
  if (!token || token.length > 180) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [kind, encId, providedSig] = parts;
  if ((kind !== 'a' && kind !== 'b') || !encId || !providedSig) return null;

  const expectedToken = signReferralToken(
    kind,
    decodeSubjectId(encId) || '',
    config
  );
  const expectedSig = expectedToken.split('.')[2] || '';
  if (providedSig.length !== expectedSig.length) return null;

  try {
    const ok = crypto.timingSafeEqual(
      Buffer.from(providedSig, 'utf8'),
      Buffer.from(expectedSig, 'utf8')
    );
    if (!ok) return null;
  } catch {
    return null;
  }

  const subjectId = decodeSubjectId(encId);
  if (!subjectId) return null;
  return { kind, subjectId };
}

export async function issueReferralTokenForPrincipal(
  principal: {
    id: string;
    role: UserRole;
    status: string;
    name: string;
    company?: string;
    reraNumber?: string;
    phone?: string;
  },
  config: ServerRuntimeConfig,
  db: TlcDataRepository
): Promise<VerifiedReferralAttribution | null> {
  if (!process.env.TLC_REFERRAL_SECRET || Buffer.byteLength(process.env.TLC_REFERRAL_SECRET.trim(), 'utf8') < 32) return null;
  const normalizedStatus = normalizeAccountStatus(principal.status);
  if (normalizedStatus !== 'Active') return null;

  const staff = isStaffRole(principal.role);
  const isBroker = principal.role === UserRole.BROKER;
  if (!staff && !isBroker) return null;

  const profiles = db.isConfigured()
    ? await db.listBrokerProfiles().catch(() => [])
    : [];
  const claimedProfile = profiles.find((bp) => bp.claimedByAccountId === principal.id);

  if (isBroker && claimedProfile) {
    if (claimedProfile.accessStatus === 'Suspended' || claimedProfile.verificationStatus === 'Suspended') {
      return null;
    }
    const shareEnabled = Boolean(claimedProfile.contactSharingEnabled);
    const refToken = signReferralToken('a', principal.id, config);
    return {
      valid: true,
      refToken,
      brokerId: claimedProfile.id,
      name: claimedProfile.name || principal.name,
      company: claimedProfile.company || principal.company || 'Registered Channel Partner',
      reraNumber: claimedProfile.reraNumber || principal.reraNumber,
      roleLabel: 'Verified Channel Partner',
      phone: shareEnabled ? claimedProfile.whatsappPhone || claimedProfile.phone : undefined,
      contactSharingEnabled: shareEnabled,
    };
  }

  const refToken = signReferralToken('a', principal.id, config);
  return {
    valid: true,
    refToken,
    brokerId: principal.id,
    name: principal.name,
    company: principal.company || (staff ? 'The Leasing Company (TLC)' : 'TLC Registered Broker'),
    reraNumber: principal.reraNumber,
    roleLabel: staff ? 'TLC Advisory Partner' : 'TLC Registered Broker',
    phone: staff ? principal.phone || undefined : undefined,
    contactSharingEnabled: Boolean(staff && principal.phone),
  };
}

export async function verifyAndResolveReferral(
  rawToken: string,
  config: ServerRuntimeConfig,
  db: TlcDataRepository
): Promise<VerifiedReferralAttribution | null> {
  const verified = verifyReferralTokenSignature(rawToken, config);
  if (!verified || !db.isConfigured()) return null;

  if (verified.kind === 'b') {
    const bp = await db.getBrokerProfile(verified.subjectId);
    if (!bp) return null;
    if (bp.verificationStatus !== 'Verified' || bp.accessStatus !== 'Active') {
      return null;
    }
    return {
      valid: true,
      refToken: rawToken.trim(),
      brokerId: bp.id,
      name: bp.name,
      company: bp.company || 'Registered Channel Partner',
      reraNumber: bp.reraNumber,
      roleLabel: 'Verified Channel Partner',
      phone: bp.contactSharingEnabled ? bp.whatsappPhone || bp.phone : undefined,
      contactSharingEnabled: Boolean(bp.contactSharingEnabled),
    };
  }

  const account = await db.getUserProfileById(verified.subjectId);
  if (!account) return null;
  if (normalizeAccountStatus(account.status) !== 'Active') return null;

  const role = normalizeRole(account.role);
  const staff = isStaffRole(role);
  if (role !== UserRole.BROKER && !staff) return null;

  const brokers = await db.listBrokerProfiles().catch(() => []);
  const claimed = brokers.find((bp) => bp.claimedByAccountId === account.userId);
  if (claimed && (claimed.accessStatus === 'Suspended' || claimed.verificationStatus === 'Suspended')) {
    return null;
  }

  if (claimed && claimed.verificationStatus === 'Verified' && claimed.accessStatus === 'Active') {
    return {
      valid: true,
      refToken: rawToken.trim(),
      brokerId: claimed.id,
      name: claimed.name || account.name,
      company: claimed.company || account.company || 'Registered Channel Partner',
      reraNumber: claimed.reraNumber || account.reraNumber,
      roleLabel: 'Verified Channel Partner',
      phone: claimed.contactSharingEnabled ? claimed.whatsappPhone || claimed.phone : undefined,
      contactSharingEnabled: Boolean(claimed.contactSharingEnabled),
    };
  }

  return {
    valid: true,
    refToken: rawToken.trim(),
    brokerId: account.userId,
    name: account.name,
    company: account.company || (staff ? 'The Leasing Company (TLC)' : 'TLC Registered Broker'),
    reraNumber: account.reraNumber,
    roleLabel: staff ? 'TLC Advisory Partner' : 'TLC Registered Broker',
    phone: staff ? account.phone || undefined : undefined,
    contactSharingEnabled: Boolean(staff && account.phone),
  };
}

import { AccountStatus, UserRole } from '../src/types/tlc.js';
import { STAFF_EMAIL_DOMAIN } from './config.js';

export type ServerRoleCategory = 'guest' | 'client' | 'owner' | 'broker' | 'admin';

export interface AuthenticatedPrincipal {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: UserRole;
  status: AccountStatus;
  company?: string;
  reraNumber?: string;
  division: 'All Businesses' | 'Commercial' | 'Residential' | 'External Portal';
  authProvider: 'email' | 'otp' | 'google' | 'staff';
  needsOnboarding?: boolean;
  tokenVerified: true;
}

const INTERNAL_STAFF_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL_MANAGER,
  UserRole.RESIDENTIAL_MANAGER,
  UserRole.INVENTORY_MANAGER,
  UserRole.SALES_EXECUTIVE,
  UserRole.READ_ONLY,
]);

const APPROVAL_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL_MANAGER,
  UserRole.RESIDENTIAL_MANAGER,
  UserRole.INVENTORY_MANAGER,
]);

const CONFIDENTIAL_VAULT_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL_MANAGER,
  UserRole.RESIDENTIAL_MANAGER,
  UserRole.INVENTORY_MANAGER,
  UserRole.SALES_EXECUTIVE,
]);

const PUBLIC_SELF_REGISTER_ROLES = new Set<UserRole>([
  UserRole.CLIENT,
  UserRole.OWNER,
  UserRole.BROKER,
  UserRole.DEVELOPER,
]);

const VALID_ROLES_BY_LOWER = new Map<string, UserRole>(
  Object.values(UserRole).map((role) => [role.toLowerCase(), role])
);

export function normalizeRole(raw: unknown): UserRole {
  if (typeof raw !== 'string') return UserRole.CLIENT;
  const cleaned = raw.trim().toLowerCase();
  if (
    cleaned === 'super_admin' ||
    cleaned === 'superadmin' ||
    cleaned === 'super admin' ||
    cleaned === 'super-admin'
  ) {
    return UserRole.SUPER_ADMIN;
  }
  if (cleaned === 'admin') return UserRole.ADMIN;
  if (cleaned === 'commercial_manager') return UserRole.COMMERCIAL_MANAGER;
  if (cleaned === 'residential_manager') return UserRole.RESIDENTIAL_MANAGER;
  if (cleaned === 'inventory_manager') return UserRole.INVENTORY_MANAGER;
  if (cleaned === 'sales_executive' || cleaned === 'staff') return UserRole.SALES_EXECUTIVE;
  if (cleaned === 'read_only') return UserRole.READ_ONLY;
  if (cleaned === 'broker' || cleaned === 'channel_partner') return UserRole.BROKER;
  if (cleaned === 'owner' || cleaned === 'landlord') return UserRole.OWNER;
  if (cleaned === 'developer' || cleaned === 'builder') return UserRole.DEVELOPER;
  if (cleaned === 'client' || cleaned === 'buyer' || cleaned === 'tenant') return UserRole.CLIENT;
  return VALID_ROLES_BY_LOWER.get(cleaned) ?? UserRole.CLIENT;
}

export function normalizeAccountStatus(raw: unknown): AccountStatus {
  if (raw === 'Pending Approval' || raw === 'Suspended' || raw === 'Active') {
    return raw;
  }
  return 'Active';
}

export function isStaffRole(role: UserRole): boolean {
  return INTERNAL_STAFF_ROLES.has(role);
}

export function isApprovalRole(role: UserRole): boolean {
  return APPROVAL_ROLES.has(role);
}

export function canViewConfidentialVault(role: UserRole, status: AccountStatus): boolean {
  if (status !== 'Active') return false;
  return CONFIDENTIAL_VAULT_ROLES.has(role);
}

export function canAccessBrokerNetworks(role: UserRole, status: AccountStatus): boolean {
  if (status !== 'Active') return false;
  return APPROVAL_ROLES.has(role);
}

export function canAccessReverification(role: UserRole, status: AccountStatus): boolean {
  if (status === 'Suspended') return false;
  return role === UserRole.BROKER || INTERNAL_STAFF_ROLES.has(role);
}

export function canSubmitProperty(role: UserRole, status: AccountStatus): boolean {
  if (status === 'Suspended') return false;
  // External onboarding may submit a draft for review, never self-approve.
  if (role === UserRole.OWNER || role === UserRole.BROKER || role === UserRole.DEVELOPER) {
    return status === 'Active' || status === 'Pending Approval';
  }
  // Staff writes require an active account; read-only users never mutate inventory.
  return status === 'Active' && role !== UserRole.READ_ONLY && INTERNAL_STAFF_ROLES.has(role);
}

export function isAllowedPublicRegistrationRole(role: UserRole): boolean {
  return PUBLIC_SELF_REGISTER_ROLES.has(role);
}

// Explicit server-managed exceptions; Gmail users can never self-register as staff.
function listedEmail(value: string | undefined, email: string): boolean {
  return (value ?? '').split(',').some(item => item.trim().toLowerCase() === email && email !== '');
}
export function isAuthorizedPersonalStaffEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@gmail\.com$/.test(clean) &&
    listedEmail(process.env.TLC_AUTHORIZED_PERSONAL_STAFF, clean);
}
export function isAllowedTeamEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  return clean.endsWith(STAFF_EMAIL_DOMAIN) ||
    listedEmail(process.env.TLC_AUTHORIZED_PERSONAL_ADMINS, clean) || isAuthorizedPersonalStaffEmail(clean);
}
export function resolveAuthoritativeRole(candidateRole: unknown, email: string): UserRole {
  const normalized = normalizeRole(candidateRole);
  const clean = email.trim().toLowerCase();
  if (normalized === UserRole.ADMIN && listedEmail(process.env.TLC_AUTHORIZED_PERSONAL_ADMINS, clean)) return normalized;
  if (INTERNAL_STAFF_ROLES.has(normalized) && !clean.endsWith(STAFF_EMAIL_DOMAIN)) {
    if (normalized !== UserRole.SUPER_ADMIN && normalized !== UserRole.ADMIN &&
        normalized !== UserRole.RESIDENTIAL_MANAGER && isAuthorizedPersonalStaffEmail(clean)) return normalized;
    return UserRole.CLIENT;
  }
  return normalized;
}

export function getRoleCategory(role: UserRole): ServerRoleCategory {
  if (INTERNAL_STAFF_ROLES.has(role)) return 'admin';
  if (role === UserRole.BROKER) return 'broker';
  if (role === UserRole.OWNER || role === UserRole.DEVELOPER) return 'owner';
  if (role === UserRole.CLIENT) return 'client';
  return 'guest';
}

const RESIDENTIAL_EXCHANGE_STAFF_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.RESIDENTIAL_MANAGER,
]);

export interface ResidentialProfileVerification {
  verificationStatus?: string;
  accessStatus?: string;
}

export const RESIDENTIAL_EXCHANGE_ROBOTS_HEADER = 'noindex, nofollow, noarchive';

/**
 * TLC-CONNECT-MASTER-V1.1 R-01 (Rules 35-37):
 * Private Residential Exchange is strictly restricted to active, token-verified
 * authorized staff (Super Admin, Admin, Residential Manager) or verified active
 * Brokers / Developers. Zero public, guest, client, owner, or SEO exposure.
 */
export function canAccessResidentialExchange(
  principal: Pick<AuthenticatedPrincipal, 'id' | 'role' | 'status' | 'tokenVerified'> | null | undefined,
  verifiedProfile?: ResidentialProfileVerification | null,
): boolean {
  if (!principal || principal.tokenVerified !== true) return false;
  if (principal.status !== 'Active' || !principal.id?.trim()) return false;
  if (RESIDENTIAL_EXCHANGE_STAFF_ROLES.has(principal.role)) return true;
  if (principal.role === UserRole.BROKER || principal.role === UserRole.DEVELOPER) {
    return (
      verifiedProfile?.verificationStatus === 'Verified' &&
      verifiedProfile?.accessStatus === 'Active'
    );
  }
  return false;
}

export interface ResidentialExchangeRequestLike {
  principal?: AuthenticatedPrincipal | null;
}

export interface ResidentialExchangeResponseLike {
  setHeader(name: string, value: string): unknown;
  status(code: number): { json(payload: unknown): unknown };
}

/**
 * Reusable Express-compatible RBAC guard for Private Residential Exchange endpoints.
 * Sets X-Robots-Tag: noindex, nofollow, noarchive and fails closed (401/403) before any data access.
 */
export function createResidentialExchangeMiddleware(
  resolveProfile: (
    principal: AuthenticatedPrincipal,
  ) => Promise<ResidentialProfileVerification | null>,
) {
  return async (
    req: ResidentialExchangeRequestLike,
    res: ResidentialExchangeResponseLike,
    next: () => void,
  ): Promise<void> => {
    res.setHeader('X-Robots-Tag', RESIDENTIAL_EXCHANGE_ROBOTS_HEADER);
    const principal = req.principal ?? null;
    if (!principal || principal.tokenVerified !== true) {
      res.status(401).json({
        ok: false,
        code: 'RESIDENTIAL_AUTH_REQUIRED',
        message: 'Verified authentication is required to access Private Residential Exchange.',
      });
      return;
    }
    if (RESIDENTIAL_EXCHANGE_STAFF_ROLES.has(principal.role) && principal.status === 'Active') {
      next();
      return;
    }
    const profile =
      principal.role === UserRole.BROKER || principal.role === UserRole.DEVELOPER
        ? await resolveProfile(principal)
        : null;
    if (!canAccessResidentialExchange(principal, profile)) {
      res.status(403).json({
        ok: false,
        code: 'RESIDENTIAL_EXCHANGE_FORBIDDEN',
        message:
          'Private Residential Exchange is restricted to verified active Brokers, Developers, and authorized TLC staff.',
      });
      return;
    }
    next();
  };
}

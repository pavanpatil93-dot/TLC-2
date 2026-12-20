import { AccountStatus, UserRole } from '../src/types/tlc.js';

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

const APPROVAL_ROLES = new Set([...INTERNAL_STAFF_ROLES].filter(role => role !== UserRole.READ_ONLY) as UserRole[]);
const CONFIDENTIAL_VAULT_ROLES = APPROVAL_ROLES;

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
  return 'Pending Approval';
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
  if (status !== 'Active') return false;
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

// Syntax only. Staff authorization requires a matching approved profile in auth.ts.
export function isAllowedTeamEmail(email: string): boolean {
  if (typeof email !== 'string') return false;
  const value = email.trim();
  return value.length <= 254 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(value);
}

export function resolveAuthoritativeRole(candidateRole: unknown, email: string): UserRole {
  const role = normalizeRole(candidateRole);
  return isStaffRole(role) && !isAllowedTeamEmail(email) ? UserRole.CLIENT : role;
}

export function getRoleCategory(role: UserRole): ServerRoleCategory {
  if (INTERNAL_STAFF_ROLES.has(role)) return 'admin';
  if (role === UserRole.BROKER) return 'broker';
  if (role === UserRole.OWNER || role === UserRole.DEVELOPER) return 'owner';
  if (role === UserRole.CLIENT) return 'client';
  return 'guest';
}

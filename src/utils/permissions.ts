import { AccountStatus, AppRoute, UserRole } from '../types/tlc';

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

const UPLOAD_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL_MANAGER,
  UserRole.RESIDENTIAL_MANAGER,
  UserRole.INVENTORY_MANAGER,
  UserRole.SALES_EXECUTIVE,
  UserRole.OWNER,
  UserRole.BROKER,
  UserRole.DEVELOPER,
]);

const PUBLIC_SAFE_ROUTES = new Set<AppRoute>([
  'dashboard',
  'explore',
  'projects',
  'matcher',
  'compare',
  'saved',
  'pune-intel',
  'brokerage-calc',
]);

export function isInternalStaffRole(role: UserRole): boolean {
  return INTERNAL_STAFF_ROLES.has(role);
}

export function canAccessRoute(role: UserRole, route: AppRoute): boolean {
  if (PUBLIC_SAFE_ROUTES.has(route)) return true;
  if (route === 'upload') {
    return UPLOAD_ROLES.has(role);
  }
  return INTERNAL_STAFF_ROLES.has(role);
}

export function canRevealConfidentialPhones(role: UserRole, settingEnabled: boolean): boolean {
  if (!settingEnabled) return false;
  if (!INTERNAL_STAFF_ROLES.has(role)) return false;
  if (role === UserRole.READ_ONLY) return false;
  return true;
}

export function canApprovePublish(role: UserRole): boolean {
  return APPROVAL_ROLES.has(role);
}

export function canManageAccounts(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;
}

export function canSubmitUpload(role: UserRole, status: AccountStatus): boolean {
  if (status === 'Suspended') return false;
  return UPLOAD_ROLES.has(role);
}

export function rolePermissionsList(role: UserRole): string[] {
  switch (role) {
    case UserRole.SUPER_ADMIN:
    case UserRole.ADMIN:
      return [
        'Full Inventory & CRM',
        'Approve & Publish Listings',
        'Manage User Accounts',
        'View Confidential Contacts',
      ];
    case UserRole.COMMERCIAL_MANAGER:
    case UserRole.RESIDENTIAL_MANAGER:
    case UserRole.INVENTORY_MANAGER:
      return [
        'Manage Inventory & CRM',
        'Approve & Publish Listings',
        'View Confidential Contacts',
      ];
    case UserRole.SALES_EXECUTIVE:
      return ['Upload Drafts & Leads', 'CRM & Site Visits', 'View Approved Contacts'];
    case UserRole.BROKER:
      return ['Submit Broker Listings', 'Upload Property Media', 'Public Catalog & Compare'];
    case UserRole.OWNER:
      return ['Submit Owner Property', 'Upload Photos & Price', 'Track Review Status'];
    case UserRole.DEVELOPER:
      return ['Submit Project Inventory', 'Upload Media & Units', 'Track Review Status'];
    case UserRole.CLIENT:
      return ['Save Client Shortlists', 'Compare & Match', 'Public Catalog Access'];
    case UserRole.READ_ONLY:
      return ['Read-Only Workspace', 'Contacts Masked'];
    case UserRole.GUEST:
    default:
      return ['Public Verified Catalog', 'Contacts & Remarks Hidden'];
  }
}

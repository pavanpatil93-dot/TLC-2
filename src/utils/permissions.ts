import { AccountStatus, AppRoute, PrimaryRoleCategory, UserRole } from '../types/tlc';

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
  'property-detail',
  'project-detail',
  'matcher',
  'shorts',
  'flex',
  'services',
  'compare',
  'saved',
  'pune-intel',
  'brokerage-calc',
]);

export function getPrimaryRoleCategory(role: UserRole): PrimaryRoleCategory {
  if (INTERNAL_STAFF_ROLES.has(role)) return 'admin';
  if (role === UserRole.BROKER) return 'broker';
  if (role === UserRole.OWNER || role === UserRole.DEVELOPER) return 'owner';
  if (role === UserRole.CLIENT) return 'client';
  return 'guest';
}

export function getDefaultRouteForRole(role: UserRole): AppRoute {
  return getPrimaryRoleCategory(role) === 'guest' ? 'dashboard' : 'role-dashboard';
}

export function isInternalStaffRole(role: UserRole): boolean {
  return INTERNAL_STAFF_ROLES.has(role);
}

export function canAccessRoute(role: UserRole, route: AppRoute): boolean {
  const category = getPrimaryRoleCategory(role);

  if (PUBLIC_SAFE_ROUTES.has(route)) return true;

  if (route === 'role-dashboard') {
    return category !== 'guest';
  }

  if (route === 'enquiries') {
    return category !== 'guest';
  }

  if (route === 'upload' || route === 'my-listings') {
    return UPLOAD_ROLES.has(role);
  }

  if (route === 'tlc-connect') {
    return category === 'broker' || category === 'admin' || role === UserRole.DEVELOPER;
  }

  if (route === 'reverification') {
    return category === 'broker' || category === 'admin';
  }

  if (route === 'pipeline') {
    return INTERNAL_STAFF_ROLES.has(role) || role === UserRole.BROKER;
  }

  if (route === 'settings') {
    return category !== 'guest';
  }

  if (route === 'project-admin') {
    return INTERNAL_STAFF_ROLES.has(role) || role === UserRole.DEVELOPER;
  }

  if (route === 'share-intake') {
    return INTERNAL_STAFF_ROLES.has(role) && role !== UserRole.READ_ONLY;
  }

  return INTERNAL_STAFF_ROLES.has(role);
}

export function canAccessReverificationInventory(role: UserRole): boolean {
  const category = getPrimaryRoleCategory(role);
  return category === 'broker' || category === 'admin';
}

export function canAccessTlcConnect(role: UserRole, status: AccountStatus = 'Active'): boolean {
  if (status === 'Suspended') return false;
  const category = getPrimaryRoleCategory(role);
  return category === 'broker' || category === 'admin' || role === UserRole.DEVELOPER;
}

export function canManageBrokerNetwork(role: UserRole): boolean {
  return APPROVAL_ROLES.has(role);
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
        'Manage Inventory & Projects',
        'Verify & Publish Listings',
        'Manage Users & Enquiries',
        'View Confidential Contacts',
      ];
    case UserRole.COMMERCIAL_MANAGER:
    case UserRole.RESIDENTIAL_MANAGER:
    case UserRole.INVENTORY_MANAGER:
      return [
        'Manage Inventory & Projects',
        'Verify & Publish Listings',
        'Manage Enquiries',
      ];
    case UserRole.SALES_EXECUTIVE:
      return ['Manage Inventory & Enquiries', 'Schedule Site Visits', 'View Approved Contacts'];
    case UserRole.BROKER:
      return ['Explore & Share Inventory', 'Post Properties', 'TLC Connect & Enquiries'];
    case UserRole.OWNER:
      return ['Post Properties', 'Manage My Listings', 'Receive Property Enquiries'];
    case UserRole.DEVELOPER:
      return ['Post Project Inventory', 'Manage My Projects & Listings', 'TLC Connect & Enquiries'];
    case UserRole.CLIENT:
      return ['Explore Properties & Projects', 'Shortlist Properties', 'Enquiries & Site Visits'];
    case UserRole.READ_ONLY:
      return ['Read-Only Workspace', 'Contacts Masked'];
    case UserRole.GUEST:
    default:
      return ['Public Verified Catalog', 'Contacts & Remarks Hidden'];
  }
}

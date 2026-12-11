import {
  BrokerVendorRecord,
  DailyReportRecord,
  EmployeeProfile,
  PropertyEnquiry,
  TenantIssueRecord,
  TenantRecord,
  UserAccount,
  UserRole,
} from '../types/tlc';

export const GUEST_ACCOUNT: UserAccount = {
  id: 'GUEST',
  name: 'Guest Visitor',
  email: 'guest@theleasingcompany.in',
  phone: '',
  role: UserRole.GUEST,
  division: 'External Portal',
  passwordOrPin: '',
  status: 'Active',
  authProvider: 'email',
  createdAt: '2026-01-01',
};

/**
 * Production user accounts, staff profiles, tenants, brokers, and enquiries
 * are served exclusively from authenticated Supabase & PostgreSQL server APIs.
 * Zero hardcoded credentials, PINs, or bundled accounts exist in client builds.
 */
export const SEED_EMPLOYEES: EmployeeProfile[] = [];
export const SEED_USER_ACCOUNTS: UserAccount[] = [];
export const SEED_TENANTS: TenantRecord[] = [];
export const SEED_TENANT_ISSUES: TenantIssueRecord[] = [];
export const SEED_BROKERS_VENDORS: BrokerVendorRecord[] = [];
export const SEED_DAILY_REPORTS: DailyReportRecord[] = [];
export const SEED_ENQUIRIES: PropertyEnquiry[] = [];

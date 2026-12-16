import { UserRole, type EnquiryStatus } from '../src/types/tlc.js';
import { isStaffRole, type AuthenticatedPrincipal } from './roles.js';

const ENQUIRY_STATUSES: ReadonlySet<string> = new Set<EnquiryStatus>([
  'New', 'Site Visit Scheduled', 'In Progress', 'Closed',
]);

export function isEnquiryStatus(value: unknown): value is EnquiryStatus {
  return typeof value === 'string' && ENQUIRY_STATUSES.has(value);
}

export class InvalidEnquiryStatusError extends Error {
  readonly code = 'INVALID_ENQUIRY_STATUS';
  readonly statusCode = 400;

  constructor() {
    super('Invalid enquiry status.');
    this.name = 'InvalidEnquiryStatusError';
  }
}

/** Only server-verified active actors can request a status mutation. */
export function canUpdateEnquiryStatus(principal: AuthenticatedPrincipal): boolean {
  return principal.tokenVerified === true && !!principal.id &&
    principal.status === 'Active' && principal.role !== UserRole.READ_ONLY &&
    (isStaffRole(principal.role) || principal.role === UserRole.OWNER || principal.role === UserRole.DEVELOPER);
}

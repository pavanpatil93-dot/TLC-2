import type { EnquiryStatus } from '../src/types/tlc.js';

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

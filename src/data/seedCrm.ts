import { CrmCallRecord, CrmDealItem, CrmLead } from '../types/tlc';

/**
 * CRM leads, deals, and call logs are served exclusively from authenticated server-side APIs.
 * No CRM datasets or client contacts are bundled into client builds.
 */
export const SEED_CRM_LEADS: CrmLead[] = [];
export const SEED_DEALS: CrmDealItem[] = [];
export const SEED_CALLS: CrmCallRecord[] = [];

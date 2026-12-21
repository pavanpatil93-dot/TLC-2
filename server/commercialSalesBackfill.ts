import type { DirectoryProject, PropertyItem } from '../src/types/tlc.js';
import { AvailabilityStatus, VerificationStatus } from '../src/types/tlc.js';
import {
  isCommercialLandOrPlot,
  isFlaggedUnverifiedPreLeased,
  isTestOrDummyProperty,
} from '../src/utils/commercialSales.js';
import { isExactCpProjectMatch } from '../src/utils/projectMedia.js';
import { isVerifiedPublicAvailable } from './projections.js';

export interface ExistingStoredPropertyRecord {
  id: string;
  propertyCode: string;
  payload: PropertyItem;
}

export interface CommercialSalesJsonbPatch {
  id: string;
  propertyCode: string;
  sourceRef: string;
  projectId?: string;
  matchedBy: 'id' | 'propertyCode' | 'sourceRef';
  jsonbMergePatch: Partial<PropertyItem>;
  changedFields: string[];
  sqlPreview: string;
}

export interface CommercialSalesInventoryCounts {
  totalRows: number;
  commercialSaleRows: number;
  bySaleInventoryType: Record<string, number>;
  byConstructionStatus: Record<string, number>;
  bySaleSourceType: Record<string, number>;
  byOccupancyStatus: Record<string, number>;
  byTransactionType: Record<string, number>;
  publicVerifiedCount: number;
  landOrPlotRowsCount: number;
  flaggedUnverifiedPreLeasedCount: number;
  excludedTestDummyCount: number;
  builderStockCount: number;
}

export interface CommercialSalesBackfillReport {
  dryRunOnly: true;
  mode: 'offline-sample' | 'live-readonly' | 'in-memory';
  generatedAt: string;
  deletionsCount: 0;
  schemaChangesCount: 0;
  beforeCounts: CommercialSalesInventoryCounts;
  afterCounts: CommercialSalesInventoryCounts;
  matchedCount: number;
  updatedCount: number;
  unchangedCount: number;
  unmatchedSheetCount: number;
  preservedIdsCount: number;
  preservedSourceRefsCount: number;
  preservedProjectIdsCount: number;
  exactCpProjectLinkedCount: number;
  excludedTestCodes: string[];
  flaggedUnverifiedPreLeasedCodes: string[];
  landOrPlotCodes: string[];
  unmatchedSheetCodes: string[];
  patches: CommercialSalesJsonbPatch[];
}

function normCode(value?: string | null): string {
  return String(value ?? '').trim().toUpperCase();
}

function normSourceRef(value?: string | null): string {
  return String(value ?? '').trim().toLowerCase();
}

function bumpCounter(map: Record<string, number>, key: string | undefined | null): void {
  const label = String(key ?? '').trim() || 'Unspecified';
  map[label] = (map[label] || 0) + 1;
}

function isCommercialSaleRecord(item: PropertyItem): boolean {
  if (item.portfolio !== 'Commercial') return false;
  const tx = String(item.transactionType || '').toLowerCase();
  return (
    tx.includes('sale') ||
    tx.includes('pre-leased') ||
    tx.includes('pre leased') ||
    String(item.subType || '').toLowerCase().includes('resale')
  );
}

export function summarizeCommercialSalesInventory(
  items: readonly PropertyItem[]
): CommercialSalesInventoryCounts {
  const bySaleInventoryType: Record<string, number> = {};
  const byConstructionStatus: Record<string, number> = {};
  const bySaleSourceType: Record<string, number> = {};
  const byOccupancyStatus: Record<string, number> = {};
  const byTransactionType: Record<string, number> = {};

  let commercialSaleRows = 0;
  let publicVerifiedCount = 0;
  let landOrPlotRowsCount = 0;
  let flaggedUnverifiedPreLeasedCount = 0;
  let excludedTestDummyCount = 0;
  let builderStockCount = 0;

  for (const item of items) {
    if (isTestOrDummyProperty(item)) {
      excludedTestDummyCount += 1;
    }
    if (!isCommercialSaleRecord(item)) continue;
    commercialSaleRows += 1;
    bumpCounter(bySaleInventoryType, item.saleInventoryType);
    bumpCounter(byConstructionStatus, item.constructionStatus);
    bumpCounter(bySaleSourceType, item.saleSourceType);
    bumpCounter(byOccupancyStatus, item.occupancyStatus);
    bumpCounter(byTransactionType, item.transactionType);

    if (item.isBuilderStock === true) builderStockCount += 1;
    if (isCommercialLandOrPlot(item)) landOrPlotRowsCount += 1;
    if (isFlaggedUnverifiedPreLeased(item)) flaggedUnverifiedPreLeasedCount += 1;
    if (isVerifiedPublicAvailable(item)) publicVerifiedCount += 1;
  }

  return {
    totalRows: items.length,
    commercialSaleRows,
    bySaleInventoryType,
    byConstructionStatus,
    bySaleSourceType,
    byOccupancyStatus,
    byTransactionType,
    publicVerifiedCount,
    landOrPlotRowsCount,
    flaggedUnverifiedPreLeasedCount,
    excludedTestDummyCount,
    builderStockCount,
  };
}

const JSONB_BACKFILL_FIELDS: ReadonlyArray<keyof PropertyItem> = [
  'transactionType',
  'tab',
  'saleInventoryType',
  'constructionStatus',
  'saleSourceType',
  'occupancyStatus',
  'isBuilderStock',
  'reraRegistrationNo',
  'reraPossessionDate',
  'constructionMilestone',
  'paymentPlan',
  'lastVerifiedDate',
  'tenantName',
  'rent',
  'lockInMonths',
  'escalationText',
  'roiPercent',
  'possession',
  'landAreaGuntha',
  'landAreaAcres',
  'fsiPotential',
  'zoningType',
  'verificationStatus',
  'approvalStatus',
  'requiresSuperAdminReview',
  'superAdminReviewReason',
];

function equalFieldValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if ((a === undefined || a === null || a === '') && (b === undefined || b === null || b === '')) {
    return true;
  }
  return false;
}

export interface PlanCommercialSalesBackfillOptions {
  mode?: 'offline-sample' | 'live-readonly' | 'in-memory';
  projects?: readonly DirectoryProject[];
  excludedTestCodes?: readonly string[];
}

/**
 * Computes a zero-mutation, non-destructive JSONB merge backfill plan for `tlc_properties.payload`.
 * Preserves `id`, existing `sourceRef`, and existing `projectId`, and guarantees `deletionsCount: 0`.
 */
export function planCommercialSalesJsonbBackfill(
  existingRecords: readonly ExistingStoredPropertyRecord[],
  sheetProperties: readonly PropertyItem[],
  options: PlanCommercialSalesBackfillOptions = {}
): CommercialSalesBackfillReport {
  const projectsByCpId = new Map<string, DirectoryProject>();
  for (const project of options.projects ?? []) {
    const idLower = String(project.id || '').trim().toLowerCase();
    const cpMatch = idLower.match(/(?:^|-)cp-(\d+)$/i);
    if (cpMatch) {
      projectsByCpId.set(`cp-${cpMatch[1]}`, project);
    }
  }

  const existingById = new Map<string, ExistingStoredPropertyRecord>();
  const existingByCode = new Map<string, ExistingStoredPropertyRecord>();
  const existingBySourceRef = new Map<string, ExistingStoredPropertyRecord>();

  for (const rec of existingRecords) {
    const id = String(rec.id || rec.payload?.id || '').trim();
    const code = normCode(rec.propertyCode || rec.payload?.propertyCode);
    const sourceRef = normSourceRef(rec.payload?.sourceRef);
    if (id && !existingById.has(id)) existingById.set(id, rec);
    if (code && !existingByCode.has(code)) existingByCode.set(code, rec);
    if (sourceRef && !existingBySourceRef.has(sourceRef)) existingBySourceRef.set(sourceRef, rec);
  }

  const beforeItems = existingRecords.map((r) => r.payload);
  const afterById = new Map<string, PropertyItem>();
  for (const rec of existingRecords) {
    afterById.set(rec.id, { ...rec.payload });
  }

  const patches: CommercialSalesJsonbPatch[] = [];
  const unmatchedSheetCodes: string[] = [];
  const flaggedUnverifiedPreLeasedCodes = new Set<string>();
  const landOrPlotCodes = new Set<string>();
  const excludedTestCodes = new Set<string>(options.excludedTestCodes ?? []);

  for (const existing of existingRecords) {
    if (isTestOrDummyProperty(existing.payload)) {
      excludedTestCodes.add(existing.propertyCode || existing.payload.propertyCode);
    }
    if (isCommercialLandOrPlot(existing.payload)) {
      landOrPlotCodes.add(existing.propertyCode || existing.payload.propertyCode);
    }
    if (isFlaggedUnverifiedPreLeased(existing.payload)) {
      flaggedUnverifiedPreLeasedCodes.add(existing.propertyCode || existing.payload.propertyCode);
    }
  }

  let matchedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;
  let preservedIdsCount = 0;
  let preservedSourceRefsCount = 0;
  let preservedProjectIdsCount = 0;
  let exactCpProjectLinkedCount = 0;

  for (const sheetItem of sheetProperties) {
    if (isTestOrDummyProperty(sheetItem)) {
      excludedTestCodes.add(sheetItem.propertyCode);
      continue;
    }
    if (isCommercialLandOrPlot(sheetItem)) {
      landOrPlotCodes.add(sheetItem.propertyCode);
    }
    if (isFlaggedUnverifiedPreLeased(sheetItem)) {
      flaggedUnverifiedPreLeasedCodes.add(sheetItem.propertyCode);
    }

    const idKey = String(sheetItem.id || '').trim();
    const codeKey = normCode(sheetItem.propertyCode);
    const refKey = normSourceRef(sheetItem.sourceRef);

    let matchedBy: 'id' | 'propertyCode' | 'sourceRef' | null = null;
    let existing: ExistingStoredPropertyRecord | undefined;

    if (idKey && existingById.has(idKey)) {
      existing = existingById.get(idKey);
      matchedBy = 'id';
    } else if (codeKey && existingByCode.has(codeKey)) {
      existing = existingByCode.get(codeKey);
      matchedBy = 'propertyCode';
    } else if (refKey && existingBySourceRef.has(refKey)) {
      existing = existingBySourceRef.get(refKey);
      matchedBy = 'sourceRef';
    }

    if (!existing || !matchedBy) {
      unmatchedSheetCodes.push(sheetItem.propertyCode);
      continue;
    }

    matchedCount += 1;
    preservedIdsCount += 1;
    if (existing.payload.sourceRef) {
      preservedSourceRefsCount += 1;
    }
    if (existing.payload.projectId) {
      preservedProjectIdsCount += 1;
    }

    const jsonbMergePatch: Partial<PropertyItem> = {};
    const changedFields: string[] = [];

    for (const field of JSONB_BACKFILL_FIELDS) {
      const nextVal = sheetItem[field];
      if (nextVal === undefined) continue;
      // Preserve verified super-admin overrides unless sheet row is explicitly flagged unverified Pre-Leased
      if (
        (field === 'verificationStatus' || field === 'approvalStatus') &&
        existing.payload.verificationStatus === VerificationStatus.VERIFIED &&
        existing.payload.approvalStatus === 'Approved' &&
        !sheetItem.requiresSuperAdminReview &&
        nextVal !== VerificationStatus.VERIFIED &&
        nextVal !== 'Approved'
      ) {
        continue;
      }
      const prevVal = existing.payload[field];
      if (!equalFieldValue(prevVal, nextVal)) {
        (jsonbMergePatch as Record<string, unknown>)[field] = nextVal;
        changedFields.push(String(field));
      }
    }

    // Only fill missing projectId if it passes strict CP-XXXX <-> prj-cp-XXXX exact validation
    if (!existing.payload.projectId && sheetItem.projectId) {
      const cpMatch = String(sheetItem.projectId).trim().toLowerCase().match(/^(?:prj-)?(cp-\d+)$/i);
      const matchedProject = cpMatch ? projectsByCpId.get(cpMatch[1]) : undefined;
      if (matchedProject && isExactCpProjectMatch(sheetItem, matchedProject)) {
        jsonbMergePatch.projectId = matchedProject.id;
        changedFields.push('projectId');
        exactCpProjectLinkedCount += 1;
      }
    }

    // Preserve test exclusion if somehow already stored in existing DB: never delete, mark Withdrawn
    if (isTestOrDummyProperty(existing.payload) && existing.payload.availabilityStatus !== AvailabilityStatus.WITHDRAWN) {
      jsonbMergePatch.availabilityStatus = AvailabilityStatus.WITHDRAWN;
      changedFields.push('availabilityStatus');
    }

    if (changedFields.length > 0) {
      updatedCount += 1;
      afterById.set(existing.id, {
        ...existing.payload,
        ...jsonbMergePatch,
        id: existing.payload.id,
        sourceRef: existing.payload.sourceRef || sheetItem.sourceRef,
        projectId: existing.payload.projectId || jsonbMergePatch.projectId,
      });
      patches.push({
        id: existing.id,
        propertyCode: existing.propertyCode || sheetItem.propertyCode,
        sourceRef: existing.payload.sourceRef || sheetItem.sourceRef || '',
        projectId: existing.payload.projectId || jsonbMergePatch.projectId,
        matchedBy,
        jsonbMergePatch,
        changedFields,
        sqlPreview: 'UPDATE tlc_properties SET payload = payload || $2::jsonb, updated_at = NOW() WHERE id = $1;',
      });
    } else {
      unchangedCount += 1;
    }
  }

  const afterItems = Array.from(afterById.values());

  return {
    dryRunOnly: true,
    mode: options.mode ?? 'in-memory',
    generatedAt: new Date().toISOString(),
    deletionsCount: 0,
    schemaChangesCount: 0,
    beforeCounts: summarizeCommercialSalesInventory(beforeItems),
    afterCounts: summarizeCommercialSalesInventory(afterItems),
    matchedCount,
    updatedCount,
    unchangedCount,
    unmatchedSheetCount: unmatchedSheetCodes.length,
    preservedIdsCount,
    preservedSourceRefsCount,
    preservedProjectIdsCount,
    exactCpProjectLinkedCount,
    excludedTestCodes: Array.from(excludedTestCodes).sort(),
    flaggedUnverifiedPreLeasedCodes: Array.from(flaggedUnverifiedPreLeasedCodes).sort(),
    landOrPlotCodes: Array.from(landOrPlotCodes).sort(),
    unmatchedSheetCodes,
    patches,
  };
}

export interface ProjectEditorFormValues {
  officialName: string;
  alternateName: string;
  developerId: string;
  developerName: string;
  zone: string;
  locality: string;
  sublocality: string;
  category: string;
  subcategory: string;
  reraNumber: string;
  officialUrl: string;
  towers: string[];
  constructionStatus: 'Completed' | 'Ready to Move' | 'Under Construction' | 'New Launch' | '';
  developerStockStatus: '' | 'Unknown' | 'Available' | 'Sold Out';
  expectedPossession: string;
  totalFloors: string;
  totalUnits: string;
  areaRange: string;
  priceRange: string;
  configurationsSummary: string;
  amenities: string[];
  floorPlateDetails: string;
  parkingRatioDetails: string;
  visitorParkingDetails: string;
  powerBackupDetails: string;
  waterStpDetails: string;
  liftDetails: string;
  hvacDetails: string;
  authorizedAccountIds: string[];
  verificationSourceUrl: string;
  developerProposalNote: string;
  overviewDescription: string;
  city: string;
  completeAddress: string;
  pincode: string;
  latitude: string;
  longitude: string;
  launchDate: string;
  landAreaSqFt: string;
  totalDevelopmentSqFt: string;
  numberOfBuildings: string;
  loadingPercent: string;
  floorToFloorHeight: string;
  fireSafetyDetails: string;
  buildingGrade: string;
  greenCertification: string;
  mahareraApplicable: 'Yes' | 'No' | 'Exempt' | '';
  mahareraValidityDate: string;
  ocStatus: string;
  ccStatus: string;
  fireNocStatus: string;
  indicativeLeaseRate: string;
  indicativeSaleRate: string;
  maintenanceCharges: string;
  camCharges: string;
  pricingSource: string;
  lastPricingVerifiedAt: string;
}

export interface ProjectEditorAutosaveRecord {
  version: 1;
  savedAt: string;
  step: number;
  values: ProjectEditorFormValues;
}

export function buildProjectEditorStorageKey(accountId: string, projectId?: string | null): string {
  const safeAccount = (accountId || 'anonymous').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeProject = (projectId || 'new-draft').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `tlc_project_editor_autosave:v1:${safeAccount}:${safeProject}`;
}

export function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function hasAutosaveDraftDiff(
  current: ProjectEditorFormValues,
  baseline: ProjectEditorFormValues
): boolean {
  return JSON.stringify(current) !== JSON.stringify(baseline);
}

export function saveProjectEditorAutosave(
  key: string,
  record: ProjectEditorAutosaveRecord,
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage()
): boolean {
  if (!storage || !key) return false;
  try {
    storage.setItem(key, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function loadProjectEditorAutosave(
  key: string,
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage()
): ProjectEditorAutosaveRecord | null {
  if (!storage || !key) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProjectEditorAutosaveRecord>;
    if (
      parsed?.version !== 1 ||
      typeof parsed.savedAt !== 'string' ||
      typeof parsed.step !== 'number' ||
      !parsed.values ||
      typeof parsed.values !== 'object'
    ) {
      return null;
    }
    return parsed as ProjectEditorAutosaveRecord;
  } catch {
    return null;
  }
}

export function clearProjectEditorAutosave(
  key: string,
  storage: Pick<Storage, 'removeItem'> | null = getDefaultStorage()
): boolean {
  if (!storage || !key) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

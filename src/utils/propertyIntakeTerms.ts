import { ArchiveStatus, AvailabilityStatus, FurnishingType, InventoryTab, type PropertyItem } from '../types/tlc.js';

export const maintenanceBases = ['Included','Excluded','Per sq.ft.','Fixed monthly amount'] as const;
export const parkingChargeOptions = ['Included','Chargeable','Not available'] as const;
export type MaintenanceBasis = typeof maintenanceBases[number];
export type ParkingCharges = typeof parkingChargeOptions[number];
const own = (v: object, key: string) => Object.hasOwn(v,key);
const numericBasis = (v: unknown) => v === 'Per sq.ft.' || v === 'Fixed monthly amount';
export function parseMaintenance(text = '') {
  const match = text.match(/^(Included|Excluded|Per sq\.ft\.|Fixed monthly amount)(?::\s*(.*))?$/);
  const basis = (match?.[1] as MaintenanceBasis | undefined) ?? null;
  const raw = (match?.[2] ?? '').trim();
  const cleaned = raw.replace(/[,₹\s]/g,'');
  const amount = numericBasis(basis) && /^\d+(?:\.\d{1,2})?$/.test(cleaned) ? Number(cleaned) : null;
  return { maintenanceBasis:basis, maintenanceAmount:amount, invalidAmount:numericBasis(basis) && raw !== '' && (amount === null || !Number.isFinite(amount) || amount <= 0) };
}
export function parseParking(text = '') {
  const car = text.match(/^\s*(\d+)(?:;|$)/)?.[1];
  const two = text.match(/(?:^|;\s*)Two-wheelers:\s*(\d+)(?:;|$)/)?.[1];
  const charges = text.match(/(?:^|;\s*)Charges:\s*([^;]+)/)?.[1]?.trim();
  return { carParkingCount:car === undefined ? null : Number(car), twoWheelerParkingCount:two === undefined ? null : Number(two),
    parkingCharges:parkingChargeOptions.find(c=>c===charges) ?? null };
}
export function formatMaintenance(basis: MaintenanceBasis|null, amount: number|null) {
  return basis ? basis + (numericBasis(basis) && amount !== null ? ': ' + amount : '') : '';
}
export function formatParking(car: number|null, two: number|null, charges: ParkingCharges|null) {
  return [car !== null ? String(car) : '', two !== null ? 'Two-wheelers: '+two : '', charges ? 'Charges: '+charges : ''].filter(Boolean).join('; ');
}
export function officeFitoutApplies(p: Partial<PropertyItem>) {
  return p.tab !== InventoryTab.SHOP_LEASE && p.tab !== InventoryTab.SHOP_OUTRIGHT &&
    !(p.tab === InventoryTab.PRE_LEASED && /retail|shop|showroom|food/i.test(p.propertyType??'')) &&
    p.furnishing !== FurnishingType.BARE_SHELL;
}
const fitoutKeys = ['workstations','cabins','conferenceRooms'] as const;
type Result = {ok:true; patch:Partial<PropertyItem>} | {ok:false;field:string};
/** Validate actual write candidates, not just the browser. Null means explicitly not recorded. */
export function validateIntakeTerms(input: Partial<PropertyItem>, existing?: PropertyItem, draft = false): Result {
  const patch = {...input};
  const next = {...existing,...input};
  const changed = (...keys: string[]) => keys.some(k=>own(input,k));
  const fail = (field:string):Result => ({ok:false,field});
  for (const field of ['gstApplicable','gstIncluded'] as const)
    if (changed(field) && next[field] !== undefined && next[field] !== null && typeof next[field] !== 'boolean') return fail(field);
  if (changed('gstApplicable','gstIncluded')) {
    if (next.gstApplicable !== true) {
      if (changed('gstIncluded') && next.gstIncluded != null) return fail('gstIncluded');
      patch.gstIncluded = undefined;
    }
  }
  if (changed('maintenanceText') && input.maintenanceText !== undefined && typeof input.maintenanceText !== 'string') return fail('maintenanceText');
  if (changed('parking') && input.parking !== undefined && typeof input.parking !== 'string') return fail('parking');
  if (changed('maintenanceText','maintenanceBasis','maintenanceAmount')) {
    const fromText = parseMaintenance(input.maintenanceText ?? '');
    const basis = changed('maintenanceBasis') ? input.maintenanceBasis : changed('maintenanceText') ? fromText.maintenanceBasis : next.maintenanceBasis ?? null;
    const amount = changed('maintenanceAmount') ? input.maintenanceAmount : changed('maintenanceText') ? fromText.maintenanceAmount : next.maintenanceAmount ?? null;
    if (basis !== null && !maintenanceBases.includes(basis as MaintenanceBasis)) return fail('maintenanceBasis');
    if (fromText.invalidAmount || (amount !== null && (typeof amount !== 'number'||!Number.isFinite(amount)||amount<=0||Math.round(amount*100)/100!==amount))) return fail('maintenanceAmount');
    if ((!numericBasis(basis) && amount !== null) || (numericBasis(basis) && amount === null && !draft)) return fail('maintenanceAmount');
    if (changed('maintenanceText') && fromText.maintenanceBasis !== null &&
        (basis !== fromText.maintenanceBasis || amount !== fromText.maintenanceAmount)) return fail('maintenanceText');
    patch.maintenanceBasis = basis as MaintenanceBasis|null;
    patch.maintenanceAmount = amount as number|null;
    // Keep legacy descriptive text; generate compatibility text for structured-only writes.
    if (!changed('maintenanceText')) patch.maintenanceText = formatMaintenance(patch.maintenanceBasis,patch.maintenanceAmount);
  } else if (!draft && numericBasis(next.maintenanceBasis) && next.maintenanceAmount == null) return fail('maintenanceAmount');
  if (changed('parking','carParkingCount','twoWheelerParkingCount','parkingCharges')) {
    const parsed = parseParking(input.parking ?? '');
    const car = changed('carParkingCount') ? input.carParkingCount : changed('parking') ? parsed.carParkingCount : next.carParkingCount ?? null;
    const two = changed('twoWheelerParkingCount') ? input.twoWheelerParkingCount : changed('parking') ? parsed.twoWheelerParkingCount : next.twoWheelerParkingCount ?? null;
    const charges = changed('parkingCharges') ? input.parkingCharges : changed('parking') ? parsed.parkingCharges : next.parkingCharges ?? null;
    for (const [key,value] of [['carParkingCount',car],['twoWheelerParkingCount',two]] as const)
      if (value !== null && (typeof value !== 'number'||!Number.isInteger(value)||value<0||value>50)) return fail(key);
    if (charges !== null && !parkingChargeOptions.includes(charges as ParkingCharges)) return fail('parkingCharges');
    if (charges === 'Not available' && ((car??0)>0 || (two??0)>0)) return fail('parkingCharges');
    if (changed('parking') && ((parsed.carParkingCount !== null && car !== parsed.carParkingCount) ||
      (parsed.twoWheelerParkingCount !== null && two !== parsed.twoWheelerParkingCount) ||
      (parsed.parkingCharges !== null && charges !== parsed.parkingCharges))) return fail('parking');
    patch.carParkingCount = car as number|null; patch.twoWheelerParkingCount = two as number|null; patch.parkingCharges = charges as ParkingCharges|null;
    if (!changed('parking')) patch.parking = formatParking(patch.carParkingCount,patch.twoWheelerParkingCount,patch.parkingCharges);
  }
  for (const key of fitoutKeys) {
    if (changed(key) && next[key] != null && (!Number.isSafeInteger(next[key]) || next[key]! < 0)) return fail(key);
    if (!officeFitoutApplies(next) && (changed(key,'furnishing','propertyType','tab') || !existing)) patch[key] = null;
  }
  return {ok:true,patch};
}

const normalize = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g,' ') : '';
export function isActiveIntakeUnit(p: Partial<PropertyItem>) {
  return p.portfolio === 'Commercial' && p.archiveStatus !== ArchiveStatus.ARCHIVED && p.approvalStatus !== 'Rejected' &&
    ![AvailabilityStatus.SOLD,AvailabilityStatus.LEASED,AvailabilityStatus.WITHDRAWN,AvailabilityStatus.NOT_AVAILABLE].includes(p.availabilityStatus!);
}
/** Strong physical-unit identity only: never infer unit or tower from free text. */
export function activeUnitConflict(a: Partial<PropertyItem>, b: Partial<PropertyItem>) {
  if (!isActiveIntakeUnit(a)||!isActiveIntakeUnit(b)||a.id===b.id||!normalize(a.unitNumber)||!normalize(a.projectName)||!normalize(a.location)||!normalize(a.transactionType)) return false;
  if (normalize(a.unitNumber)!==normalize(b.unitNumber)||normalize(a.location)!==normalize(b.location)||normalize(a.towerName)!==normalize(b.towerName)||
    normalize(a.transactionType)!==normalize(b.transactionType) || (normalize(a.floor)&&normalize(b.floor)&&normalize(a.floor)!==normalize(b.floor))) return false;
  return a.projectId && b.projectId ? a.projectId===b.projectId : normalize(a.projectName)===normalize(b.projectName);
}

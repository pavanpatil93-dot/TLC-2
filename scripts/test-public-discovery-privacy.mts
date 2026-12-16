import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { ArchiveStatus, AvailabilityStatus, InventoryTab, VerificationStatus, AreaRateBasis, UserRole, type PropertyItem } from '../src/types/tlc.ts';
import { isVerifiedPublicAvailable, projectPublicProperty, projectReverificationProperty } from '../server/projections.ts';
import { calculateRateForBasis } from '../src/utils/calculations.ts';
import { discoveryRows, isPublicDiscoveryRow, matchesPublicSearch } from '../src/utils/publicPropertySearch.ts';

const raw = { id: 'synthetic-1', propertyCode: 'LO-123', portfolio: 'Commercial', tab: InventoryTab.OFFICE_LEASE,
  transactionType: 'Lease', propertyType: 'Office', projectName: 'Synthetic Business Centre', location: 'Kharadi',
  archiveStatus: ArchiveStatus.ACTIVE, availabilityStatus: AvailabilityStatus.AVAILABLE, verificationStatus: VerificationStatus.VERIFIED,
  approvalStatus: 'Approved', priceOrRent: 60000, rent: 60000, carpetAreaSqFt: 400, builtUpAreaSqFt: 600,
  ownerName: 'PRIVATE_OWNER_SENTINEL', ownerPhone: 'PRIVATE_PHONE_SENTINEL', unitNumber: 'PRIVATE_UNIT_SENTINEL',
  brokerName: 'PRIVATE_BROKER_SENTINEL', brokerPhone: 'PRIVATE_BROKER_PHONE', tenantName: 'PRIVATE_TENANT_SENTINEL',
  remarks: 'PRIVATE_REMARK_SENTINEL', sourceRef: 'Commercial Lease Inventory!R42', source: 'Master Sheet',
  approvalNote: 'PRIVATE_APPROVAL', images: [], furnishing: 'Furnished', lastUpdated: '2026-12-15'
} as PropertyItem;
const pub = projectPublicProperty(raw);
const pending = { ...raw, propertyCode: 'WA-123', verificationStatus: VerificationStatus.PENDING };
const waPub = projectPublicProperty(pending);
const staff = projectReverificationProperty(pending, { role: UserRole.SUPER_ADMIN } as Parameters<typeof projectReverificationProperty>[1]);
let checks = 0;
function eq(actual: unknown, expected: unknown, name: string) { assert.deepEqual(actual, expected, name); checks++; }
eq(isVerifiedPublicAvailable(raw), true, 'server verified eligible');
eq(isPublicDiscoveryRow(pub), true, 'public projection accepted');
eq(isPublicDiscoveryRow(raw), false, 'raw private row rejected');
eq(isVerifiedPublicAvailable(pending), false, 'pending WhatsApp provenance never substitutes for verification');
eq(isVerifiedPublicAvailable({ ...pending, sourceRef: 'unapproved' }), false, 'unapproved source rejected server-side');
eq(isPublicDiscoveryRow(waPub), false, 'pending public projection rejected under verified-only policy');
eq(isPublicDiscoveryRow(staff), false, 'staff reverification projection rejected');
eq(isPublicDiscoveryRow({ ...waPub, availabilityRequiresReconfirmation: true } as PropertyItem), false, 'even redacted reverification row rejected');
eq(discoveryRows([pub, staff, raw], false), [pub], 'public scope');
eq(discoveryRows([pub, staff, raw], true), [pub, staff, raw], 'staff scope preserved');
for (const patch of [
  { portfolio: 'Residential' }, { tab: InventoryTab.RESIDENTIAL_RENT }, { archiveStatus: ArchiveStatus.ARCHIVED },
  { availabilityStatus: AvailabilityStatus.SOLD }, { availabilityStatus: AvailabilityStatus.LEASED },
  { availabilityStatus: AvailabilityStatus.WITHDRAWN }, { availabilityStatus: AvailabilityStatus.NOT_AVAILABLE },
  { availabilityStatus: AvailabilityStatus.NOT_CONFIRMED }, { availabilityStatus: AvailabilityStatus.VERIFICATION_PENDING },
  { approvalStatus: 'Pending Review' }, { sourceMissingFromMasterSheet: true },
  { verificationStatus: VerificationStatus.PENDING }, { priceOrRent: 0 },
  { carpetAreaSqFt: 0, builtUpAreaSqFt: null }, { location: '' }, { propertyCode: 'TEST-123' },
  { ownerPhone: 'PRIVATE' }, { unitNumber: 'PRIVATE' }, { brokerPhone: 'PRIVATE' },
  { approvalNote: 'PRIVATE' }, { sourceRef: 'PRIVATE' }
]) eq(isPublicDiscoveryRow({ ...pub, ...patch } as PropertyItem), false, JSON.stringify(patch));
for (const status of [AvailabilityStatus.ON_HOLD, AvailabilityStatus.UNDER_NEGOTIATION, AvailabilityStatus.TOKEN_RECEIVED])
  eq(isPublicDiscoveryRow({ ...pub, availabilityStatus: status }), true, 'existing public lifecycle retained, not confirmed matching');
eq(JSON.stringify(pub).includes('PRIVATE_'), false, 'public projection strips private sentinels');
eq(matchesPublicSearch('owner_sentinel', [pub.projectName, pub.location, pub.propertyType]), false, 'private query excluded');
eq(calculateRateForBasis(pub, AreaRateBasis.BUILT_UP), 100, 'lease built-up PSF');
eq(calculateRateForBasis(pub, AreaRateBasis.CARPET), 150, 'carpet remains distinct');
eq(calculateRateForBasis({ ...pub, builtUpAreaSqFt: null }, AreaRateBasis.BUILT_UP), null, 'no carpet substitution');
eq(calculateRateForBasis({ ...pub, tab: InventoryTab.OFFICE_OUTRIGHT, transactionType: 'Sale', priceSale: 9000000, priceOrRent: 9000000 }, AreaRateBasis.BUILT_UP), 15000, 'sale built-up PSF');
eq(calculateRateForBasis({ ...pub, tab: InventoryTab.PRE_LEASED, transactionType: 'Pre-Leased', priceSale: 9000000, priceOrRent: 9000000 }, AreaRateBasis.BUILT_UP), 15000, 'pre-leased price not rent');
eq(calculateRateForBasis({ ...pub, tab: InventoryTab.OFFICE_OUTRIGHT, transactionType: 'Sale', priceSale: 9000000 }, AreaRateBasis.BUILT_UP), null, 'contradictory sale mirror rejected');
const screen = readFileSync(new URL('../src/screens/ExploreScreen.tsx', import.meta.url), 'utf8');
const card = readFileSync(new URL('../src/components/PropertyCard.tsx', import.meta.url), 'utf8');
const store = readFileSync(new URL('../src/store/useTlcStore.ts', import.meta.url), 'utf8');
eq(screen.includes('discoveryRows(properties, isStaff)'), true, 'screen scope wiring');
eq(screen.includes('selectPublicShortlist(properties, shortlistIds).items'), true, 'shortlist scope wiring');
eq(screen.split('isStaff ? onOpenProperty(p) : openPropertyPage(p)').length - 1, 2, 'table canonical routing wiring');
eq(card.includes('openPropertyPage(property)'), true, 'grid canonical routing wiring');
eq(screen.includes('formatRateForBasis(p, AreaRateBasis.BUILT_UP, false)'), true, 'table built-up PSF wiring');
eq(card.includes("property.portfolio === 'Commercial' ? AreaRateBasis.BUILT_UP"), true, 'card built-up PSF wiring');
eq(store.includes('/properties/\x24{encodeURIComponent(slug.toLowerCase())}'), true, 'canonical URL wiring');

import { comparisonSelection, comparisonEconomics, comparisonRows, comparisonShareMessage } from '../src/utils/propertyComparison.ts';
import { uniqueShortlistInventory } from '../src/utils/publicShortlist.ts';
const second={...pub,id:'synthetic-2',propertyCode:'LO-456'};
const investment={...second,tab:InventoryTab.PRE_LEASED,transactionType:'Pre-Leased Sale',priceOrRent:9000000,priceSale:9000000,rent:75000,askingPriceUnit:'INR' as const};
eq(comparisonSelection([pub,second,waPub],['synthetic-2',pub.id,waPub.id]).map(p=>p.id),['synthetic-2'],'duplicate ID across pending and public quarantined');
eq(comparisonSelection([pub,second], [second.id,pub.id,pub.id]).map(p=>p.id),[second.id,pub.id],'ordered deduplicated comparison');
eq(comparisonSelection([pub,{...raw,id:'private-collision'}],[pub.id]),[],'restricted duplicate code quarantined');
eq(uniqueShortlistInventory([pub,{...second,propertyCode:pub.propertyCode.toLowerCase()}]),[],'saved duplicate code quarantine');
eq(comparisonEconomics(pub).leasePsf,100,'comparison monthly built-up PSF');
eq(comparisonEconomics(investment).salePsf,15000,'comparison sale built-up PSF');
eq(comparisonEconomics(investment).indicativeGrossYield,10,'indicative yield uses matching INR amounts');
eq(comparisonEconomics({...investment,priceSale:10000000}).indicativeGrossYield,null,'contradictory sale mirror withholds yield');
eq(comparisonEconomics({...investment,priceSale:null}).indicativeGrossYield,null,'missing explicit sale withholds yield');
eq(comparisonEconomics({...investment,priceOrRent:500,priceSale:500}).indicativeGrossYield,180000,'explicit INR is not reinterpreted as crores');
eq(comparisonEconomics({...investment,availabilityStatus:AvailabilityStatus.ON_HOLD}).indicativeGrossYield,null,'hold withholds yield');
eq(comparisonRows([{...pub,maintenanceText:'Owner contact 9876543210'}]).find(r=>r.label==='Maintenance / CAM')?.cells[0].status,'unverified','private contact text withheld');
eq(comparisonShareMessage([raw]),null,'raw comparison share denied');
const compareScreen=readFileSync(new URL('../src/screens/CompareScreen.tsx',import.meta.url),'utf8');
const savedScreen=readFileSync(new URL('../src/screens/SavedScreen.tsx',import.meta.url),'utf8');
eq(compareScreen.includes('comparisonSelection(properties, compareIds)'),true,'public comparison mounted');
eq(compareScreen.includes('if (!inventoryLoadError) onShareProperties(items)'),true,'stale comparison sharing blocked');
eq(savedScreen.includes('uniqueShortlistInventory(properties).filter(isPublicDiscoveryRow)'),true,'public saved scope mounted');
eq(savedScreen.includes('revealPhones={isStaff && canRevealPhones}'),true,'public saved phone reveal denied');
eq(savedScreen.includes('if (!inventoryLoadError) onShareProperties([p])'),true,'stale single share blocked');

console.log(`${checks} public discovery regression assertions passed`);

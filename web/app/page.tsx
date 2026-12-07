// @ts-nocheck
"use client";
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
MapPin,
Building2,
CheckCircle2,
Phone,
MessageSquare,
RefreshCw,
Settings,
X,
Bookmark,
BookmarkCheck,
ChevronRight,
ChevronLeft,
Lock,
Plus,
Pencil,
Trash2,
Archive,
Code2,
Copy,
Check,
KeyRound,
Eye,
EyeOff,
LogOut,
UserCheck,
Users,
Send,
Image as ImageIcon,
FileText,
FolderOpen,
Scale,
Link2
} from 'lucide-react';

const DEFAULT_FEED_URL = '/api/public-properties';
const DRIVE_MEDIA_FOLDER_ID = '1OQl0JShcCAwAFtzto6zrPGVP9ssifl5U';

const WHATSAPP_NUMBER = '919766880099';
const STORAGE_URL_KEY = 'tlc_public_feed_url_v1';
const STORAGE_SHORTLIST_KEY = 'tlc_shortlisted_units_v1';
const STORAGE_ADMIN_INVENTORY_KEY = 'tlc_admin_inventory_v3_clean';
const STORAGE_MEDIA_REGISTRY_KEY = 'tlc_property_media_registry_v2';
const STORAGE_CAPTURED_LEADS_KEY = 'tlc_website_leads_v1';
const STORAGE_ADMIN_PIN_KEY = 'tlc_admin_pin_v2';
const STORAGE_ADMIN_KEY_KEY = 'tlc_admin_api_key_v2';
const STORAGE_GOOGLE_CLIENT_ID_KEY = 'tlc_google_client_id_v3';
const STORAGE_AUTH_USER_KEY = 'tlc_auth_user_v3';
const STORAGE_ALLOWED_ADMINS_KEY = 'tlc_allowed_admin_emails_v3';
const DEFAULT_ADMIN_PIN = '2026';
const DEFAULT_ALLOWED_ADMINS = ['pawan@theleasingcompany.in', 'admin@theleasingcompany.in'];
const FREE_PREVIEW_LIMIT = 12;

const PUNE_LOCALITIES = [
'Kharadi',
'Viman Nagar',
'Kalyani Nagar',
'Koregaon Park',
'Magarpatta City',
'Mundhwa',
'Hadapsar',
'Baner',
'Balewadi',
'Hinjawadi',
'Yerwada',
'Bund Garden',
'Senapati Bapat Road',
'Aundh',
'Wakad'
];

function slugifyProjectName(name) {
return (
String(name || '')
.trim()
.toLowerCase()
.replace(/[^a-z0-9]+/g, '-')
.replace(/^-+|-+$/g, '') || 'commercial-project'
);
}

function normalizeImageUrl(rawUrl) {
const url = String(rawUrl || '').trim();
if (!url) return '';
const firstUrl = url.split(/[\n,]+/)[0].trim();
if (/^[a-zA-Z0-9_-]{25,}$/.test(firstUrl)) {
return 'https://lh3.googleusercontent.com/d/' + firstUrl + '=w1400';
}
const driveFileMatch = firstUrl.match(/drive.google.com/file/d/([a-zA-Z0-9_-]+)/);
if (driveFileMatch) {
return 'https://lh3.googleusercontent.com/d/' + driveFileMatch[1] + '=w1400';
}
const driveOpenMatch = firstUrl.match(/drive.google.com/open?id=([a-zA-Z0-9_-]+)/);
if (driveOpenMatch) {
return 'https://lh3.googleusercontent.com/d/' + driveOpenMatch[1] + '=w1400';
}
const driveUcMatch = firstUrl.match(/drive.google.com/uc?.*?id=([a-zA-Z0-9_-]+)/);
if (driveUcMatch) {
return 'https://lh3.googleusercontent.com/d/' + driveUcMatch[1] + '=w1400';
}
return firstUrl;
}

function extractDriveFileId(rawUrl) {
const str = String(rawUrl || '').trim();
if (/^[a-zA-Z0-9_-]{25,}$/.test(str)) return str;
const match =
str.match(/drive.google.com/file/d/([a-zA-Z0-9_-]+)/) ||
str.match(/[?&]id=([a-zA-Z0-9_-]+)/) ||
str.match(/googleusercontent.com/d/([a-zA-Z0-9_-]+)/);
return match ? match[1] : '';
}

const INITIAL_MEDIA_REGISTRY = [
{
mediaId: 'MED-CP0415-FP',
unitId: '',
projectId: 'CP-0415',
mediaType: 'Public_Brochure',
originalFilename: 'CP-0415 Retail Floor Plans.pdf',
driveFileId: '1OQl0JShcCAwAFtzto6zrPGVP9ssifl5U',
driveUrl: 'https://drive.google.com/drive/folders/1OQl0JShcCAwAFtzto6zrPGVP9ssifl5U',
storagePath: 'Projects/CP-0415/Public_Brochures/CP-0415_Retail_Floor_Plans.pdf',
websiteImageUrl: '',
isCover: false,
displayOrder: 1,
altText: 'CP-0415 Pristine Magarpatta Retail Floor Plans PDF',
visibility: 'Public',
uploadDate: '2026-11-25',
publicationStatus: 'Approved',
isProjectFallback: true
},
{
mediaId: 'MED-CP0405-BR',
unitId: '',
projectId: 'CP-0405',
mediaType: 'Public_Brochure',
originalFilename: 'CP-0405 Pristine Amore The Highstreet Retail Brochure.pdf',
driveFileId: '1OQl0JShcCAwAFtzto6zrPGVP9ssifl5U',
driveUrl: 'https://drive.google.com/drive/folders/1OQl0JShcCAwAFtzto6zrPGVP9ssifl5U',
storagePath: 'Projects/CP-0405/Public_Brochures/CP-0405_Pristine_Amore_Brochure.pdf',
websiteImageUrl: '',
isCover: false,
displayOrder: 1,
altText: 'CP-0405 Pristine Amore Highstreet Retail Brochure',
visibility: 'Public',
uploadDate: '2026-11-25',
publicationStatus: 'Approved',
isProjectFallback: true
}
];

function decodeGoogleJwtPayload(token) {
try {
const parts = String(token || '').split('.');
if (parts.length < 2) return null;
const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
const jsonPayload = decodeURIComponent(
atob(base64)
.split('')
.map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
.join('')
);
return JSON.parse(jsonPayload);
} catch {
return null;
}
}

function parseNumeric(val) {
if (val === null || val === undefined || val === '') return null;
if (typeof val === 'number') return Number.isFinite(val) && val > 0 ? val : null;
const cleaned = String(val).replace(/[,₹\s]/g, '').toLowerCase();
const match = cleaned.match(/^(\d+(?:.\d+)?)(k|l|lac|lakh|lakhs|cr|crore|crores)?$/);
if (!match) return null;
let num = Number(match[1]);
const unit = match[2] || '';
if (unit === 'k') num *= 1000;
else if (['l', 'lac', 'lakh', 'lakhs'].includes(unit)) num *= 100000;
else if (['cr', 'crore', 'crores'].includes(unit)) num *= 10000000;
return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function formatInrCompact(amount, isRent = false) {
if (!amount || amount <= 0) return 'Price on Request';
const suffix = isRent ? ' / mo' : '';
if (amount >= 10000000) {
return '₹' + (amount / 10000000).toFixed(2).replace(/.00$/, '') + ' Cr' + suffix;
}
if (amount >= 100000) {
return '₹' + (amount / 100000).toFixed(2).replace(/.00$/, '') + ' L' + suffix;
}
return '₹' + amount.toLocaleString('en-IN') + suffix;
}

function formatInrExact(amount) {
if (!amount || amount <= 0) return 'Price on Request';
return '₹' + amount.toLocaleString('en-IN');
}

function isDummyOrTestRecord(item) {
const unitStr = String(item.unitId || '').trim().toUpperCase();
const nameStr = String(item.projectName || '').trim().toUpperCase();
return (
unitStr.startsWith('TEST-') ||
nameStr.startsWith('TEST SAMPLE') ||
nameStr.includes('EXAMPLE INVESTMENT') ||
nameStr.includes('EXAMPLE FUTURE') ||
nameStr.includes('EXAMPLE BUSINESS') ||
nameStr.includes('EXAMPLE COMMERCIAL')
);
}

// Immediate-live rule: any row with Project Name, Locality, and Asset Type is live
// unless explicitly marked Sold, Leased, Withdrawn, On Hold, Inactive, or Test.
function isListingPublicEligible(item) {
if (!item || isDummyOrTestRecord(item)) return false;
if (!item.isCommercial || item.isUnderConstruction) return false;
if (['residential-uc', 'residential-resale', 'residential-rental'].includes(item.categoryKey)) {
return false;
}
const inv = String(item.inventoryStatus || '').trim().toLowerCase();
const ver = String(item.verificationStatus || '').trim().toLowerCase();
const dup = String(item.duplicateCheck || '').trim().toLowerCase();
const excluded =
inv.includes('sold') ||
inv.includes('leased') ||
inv.includes('withdrawn') ||
inv.includes('on hold') ||
inv.includes('unavailable') ||
inv.includes('inactive') ||
ver.includes('rejected');
const dupOk = !dup || dup === 'clear';
return !excluded && dupOk && Boolean(item.projectName) && Boolean(item.location) && Boolean(item.assetType);
}

function computeAreasAndRates(rawCarpet, rawBuiltUp, assetType, priceInr) {
const lower = String(assetType || '').toLowerCase();
const isRetailOrShowroom =
lower.includes('shop') ||
lower.includes('showroom') ||
lower.includes('retail') ||
lower.includes('f&b');
const loadingPercent = isRetailOrShowroom ? 50 : 45;
const factor = 1 + loadingPercent / 100;

let carpetArea = rawCarpet;
let builtUpArea = rawBuiltUp;
let carpetEstimated = false;
let builtUpEstimated = false;

if (carpetArea && !builtUpArea) {
builtUpArea = Math.round(carpetArea * factor);
builtUpEstimated = true;
} else if (!carpetArea && builtUpArea) {
carpetArea = Math.round(builtUpArea / factor);
carpetEstimated = true;
}

const ratePerSqFt = priceInr && carpetArea ? Math.round(priceInr / carpetArea) : null;
const builtUpRatePerSqFt = priceInr && builtUpArea ? Math.round(priceInr / builtUpArea) : null;

return {
carpetArea,
builtUpArea,
carpetEstimated,
builtUpEstimated,
loadingPercent,
ratePerSqFt,
builtUpRatePerSqFt
};
}

function enrichListingFields(base) {
const tab = String(base.tab || 'Commercial Lease Inventory').trim();
const isLease = tab === 'Commercial Lease Inventory' || tab === 'Residential Rentals';
const isCommercial =
tab === 'Commercial Lease Inventory' || tab === 'Commercial Resale Inventory';
const isUnderConstruction =
tab === 'Residential Under Construction' ||
String(base.constructionStage || '').toLowerCase().includes('under construction');
const isPreLeased = Boolean(base.isPreLeased);
const priceInr = parseNumeric(base.priceInr);
const assetType = String(base.assetType || 'Office Space').trim();
const typeLower = assetType.toLowerCase();
const isRetailOrShowroom =
typeLower.includes('shop') ||
typeLower.includes('showroom') ||
typeLower.includes('retail') ||
typeLower.includes('f&b');

const {
carpetArea,
builtUpArea,
carpetEstimated,
builtUpEstimated,
loadingPercent,
ratePerSqFt,
builtUpRatePerSqFt
} = computeAreasAndRates(
parseNumeric(base.carpetArea),
parseNumeric(base.builtUpArea),
assetType,
priceInr
);

const currentMonthlyRent = parseNumeric(base.currentMonthlyRent);
const yieldPct =
isPreLeased && currentMonthlyRent && priceInr
? Number(((currentMonthlyRent * 12 * 100) / priceInr).toFixed(2))
: null;

let categoryKey = 'commercial-lease';
let categoryLabel = 'Commercial Lease';
let armLabel = 'Ascend Commercial Solutions';

if (tab === 'Commercial Lease Inventory') {
categoryKey = 'commercial-lease';
categoryLabel = 'Commercial Lease';
} else if (tab === 'Commercial Resale Inventory') {
categoryKey = isPreLeased ? 'pre-leased' : 'commercial-sale';
categoryLabel = isPreLeased ? 'Pre-Leased Asset' : 'Outright Sale';
} else if (tab === 'Residential Under Construction') {
categoryKey = 'residential-uc';
categoryLabel = 'Under Construction';
armLabel = 'Aurea Living';
} else if (tab === 'Residential Resale') {
categoryKey = 'residential-resale';
categoryLabel = 'Residential Resale';
armLabel = 'Aurea Living';
} else if (tab === 'Residential Rentals') {
categoryKey = 'residential-rental';
categoryLabel = 'Residential Rental';
armLabel = 'Aurea Living';
}

const rawCondition = String(base.condition || '').trim();
const condition = rawCondition || (isRetailOrShowroom ? 'Bare Shell' : 'Warm Shell');
const isFurnished =
condition.toLowerCase().includes('furnished') &&
!condition.toLowerCase().includes('unfurnished') &&
!condition.toLowerCase().includes('semi');

const rawFloor = String(base.floorNumber || '').trim();
const floorIsStandard = !rawFloor;
const floorNumber =
rawFloor || (isRetailOrShowroom ? 'Ground / High-Street' : 'Mid / Upper Floor');

const rawPossession = String(base.possessionStatus || '').trim();
const possessionIsStandard = !rawPossession;
const possessionStatus = rawPossession || 'Immediate / Ready to Move';

const rawDeposit = String(base.securityDeposit || '').trim();
const depositIsStandard = isLease && !rawDeposit;
const securityDeposit =
rawDeposit || (isLease ? (isFurnished ? '6 Months Rent' : '3 Months Rent') : 'As per agreement');

const rawParking = String(base.carParking || '').trim();
const parkingIsStandard = !rawParking;
const carParking =
rawParking || (carpetArea ? '1 Covered Parking per 1,000 sq.ft.' : 'As per building norms');

const priceIsStandard = !priceInr;
const areaIsStandard = !carpetArea && !builtUpArea;

const projectName = String(base.projectName || 'Commercial Property').trim();

return {
...base,
id: tab + ':' + base.unitId,
tab,
projectName,
projectSlug: slugifyProjectName(projectName),
projectId: String(base.projectId || '').trim(),
assetType,
isLease,
isCommercial,
isUnderConstruction,
isPreLeased,
priceInr,
priceIsStandard,
carpetArea,
builtUpArea,
carpetEstimated,
builtUpEstimated,
loadingPercent,
areaIsStandard,
currentMonthlyRent,
yieldPct,
ratePerSqFt,
builtUpRatePerSqFt,
categoryKey,
categoryLabel,
armLabel,
condition,
constructionStage: base.constructionStage || '',
targetPossessionDate: base.targetPossessionDate || '',
workstations: String(base.workstations || '').trim(),
cabins: String(base.cabins || '').trim(),
meetingRooms: String(base.meetingRooms || '').trim(),
pantry: String(base.pantry || '').trim(),
buildingGrade: String(base.buildingGrade || '').trim(),
floorNumber,
floorIsStandard,
carParking,
parkingIsStandard,
possessionStatus,
possessionIsStandard,
retailFrontage: String(base.retailFrontage || '').trim(),
securityDeposit,
depositIsStandard,
lockInPeriod: String(base.lockInPeriod || '').trim(),
escalation: String(base.escalation || '').trim(),
camCharges: String(base.camCharges || '').trim(),
tenantProfile: String(base.tenantProfile || '').trim(),
balanceTenure: String(base.balanceTenure || '').trim(),
postedDate: base.postedDate || new Date().toISOString().slice(0, 10),
imageUrl: normalizeImageUrl(base.imageUrl || ''),
inventoryStatus: base.inventoryStatus || 'Available',
verificationStatus: base.verificationStatus || 'Confirmed / Verified',
duplicateCheck: base.duplicateCheck || 'Clear'
};
}

function normalizeListing(raw, index) {
const tab = String(raw.tab || '').trim();
const unitId = String(raw['Unit ID'] || 'TLC-' + (index + 1)).trim();
const projectId = String(raw['Project ID'] || '').trim();
const rawTitle =
raw['Project / Building Name'] ||
raw['Project Name'] ||
raw['Society / Project Name'] ||
'Verified Property';
const projectName = String(rawTitle).trim();

const location = String(raw['Location'] || 'Pune').trim();
const zone = String(raw['Pune Zone / Region'] || 'East Pune').trim();
const assetType = String(raw['Asset Type'] || raw['Configuration'] || 'Office Space').trim();
const carpetArea = parseNumeric(raw['Total Carpet Area (Sq Ft)'] || raw['Carpet Area (Sq Ft)']);
const builtUpArea = parseNumeric(raw['Total Built-Up Area (Sq Ft)']);
const priceInr = parseNumeric(
raw['Asking Rent / Month (₹)'] ||
raw['Base / Agreement Value (₹)'] ||
raw['Agreement Value (₹)'] ||
raw['Asking Price (₹)']
);
const condition = String(raw['Condition / Fit-out'] || raw['Condition & Furnishing'] || '').trim();
const preLeasedRaw = String(raw['Pre-Leased Status'] || '').toLowerCase();
const currentMonthlyRent = parseNumeric(raw['Current Monthly Rent (₹)']);
const isPreLeased =
tab === 'Commercial Resale Inventory' &&
(['yes', 'pre-leased', 'preleased', 'true'].includes(preLeasedRaw) ||
Boolean(currentMonthlyRent));

const rawImageUrl =
raw['Photo URL'] || raw['Image URL'] || raw['Property Photo'] || raw['Photos'] || '';

return enrichListingFields({
unitId,
projectId,
tab,
projectName,
location,
zone,
assetType,
carpetArea,
builtUpArea,
priceInr,
condition,
isPreLeased,
currentMonthlyRent,
constructionStage: String(raw['Construction Stage'] || '').trim(),
targetPossessionDate: String(raw['Target Possession Date'] || '').trim(),
workstations: String(raw['Workstations'] || '').trim(),
cabins: String(raw['Cabins'] || '').trim(),
meetingRooms: String(raw['Meeting Rooms'] || '').trim(),
pantry: String(raw['Pantry'] || '').trim(),
buildingGrade: String(raw['Building Grade'] || '').trim(),
floorNumber: String(raw['Floor No'] || raw['Floor Number'] || raw['Floor'] || '').trim(),
carParking: String(raw['Car Parking'] || raw['Parking'] || '').trim(),
possessionStatus: String(raw['Possession Status'] || raw['Possession'] || '').trim(),
retailFrontage: String(raw['Retail Frontage'] || '').trim(),
securityDeposit: String(raw['Security Deposit'] || raw['Deposit'] || '').trim(),
lockInPeriod: String(raw['Lock-in Period'] || '').trim(),
escalation: String(raw['Escalation'] || '').trim(),
camCharges: String(raw['CAM Charges'] || '').trim(),
tenantProfile: String(raw['Tenant Profile'] || '').trim(),
balanceTenure: String(raw['Balance Lease Tenure'] || '').trim(),
postedDate: String(raw['Posted Date'] || '').trim(),
imageUrl: normalizeImageUrl(rawImageUrl),
inventoryStatus: String(raw['Inventory Status'] || 'Available').trim(),
verificationStatus: String(raw['Verification Status'] || 'Confirmed / Verified').trim(),
duplicateCheck: String(raw['Duplicate Check'] || 'Clear').trim(),
ownerName: String(raw['Owner / Developer Name'] || raw['Contact Name'] || '').trim(),
ownerPhone: String(raw['Owner / Developer Phone'] || raw['Contact Phone'] || '').trim(),
internalRemarks: String(raw['Remarks'] || '').trim()
});
}

function resolvePropertyMedia(listing, mediaRegistry) {
const approvedPublic = (mediaRegistry || [])
.filter(
(m) =>
String(m.visibility).toLowerCase() === 'public' &&
String(m.publicationStatus).toLowerCase() === 'approved'
)
.sort((a, b) => (Number(a.displayOrder) || 99) - (Number(b.displayOrder) || 99));

const unitPhotos = approvedPublic.filter(
(m) => m.unitId && m.unitId === listing.unitId && m.mediaType === 'Photo' && m.websiteImageUrl
);
const projectPhotos = listing.projectId
? approvedPublic.filter(
(m) =>
!m.unitId &&
m.projectId === listing.projectId &&
m.mediaType === 'Photo' &&
m.websiteImageUrl
)
: [];

let photos = [];
let sourceType = 'none';

if (unitPhotos.length > 0) {
const coverFirst = [...unitPhotos].sort((a, b) => (b.isCover ? 1 : 0) - (a.isCover ? 1 : 0));
photos = coverFirst.map((m) => ({
url: normalizeImageUrl(m.websiteImageUrl),
alt: m.altText || listing.projectName + ' — ' + listing.unitId,
label: 'Actual Unit Photo'
}));
sourceType = 'unit';
} else if (listing.imageUrl) {
photos = [
{
url: normalizeImageUrl(listing.imageUrl),
alt: listing.projectName + ' — ' + listing.unitId,
label: 'Verified Unit Photo'
}
];
sourceType = 'direct-field';
} else if (projectPhotos.length > 0) {
photos = projectPhotos.map((m) => ({
url: normalizeImageUrl(m.websiteImageUrl),
alt: m.altText || listing.projectName + ' Representative Image',
label: 'Project Representative Image'
}));
sourceType = 'project-fallback';
}

const documents = approvedPublic.filter(
(m) =>
(m.mediaType === 'Public_Brochure' || m.mediaType === 'Floor_Plan') &&
((m.unitId && m.unitId === listing.unitId) ||
(listing.projectId && m.projectId === listing.projectId))
);

return { photos, documents, sourceType };
}

function generateSuggestedUnitId(tab, existingListings) {
const prefixMap = {
'Commercial Lease Inventory': 'CLI',
'Commercial Resale Inventory': 'CRI',
'Residential Under Construction': 'RUC',
'Residential Resale': 'RR',
'Residential Rentals': 'RL'
};
const prefix = prefixMap[tab] || 'TLC';
let num = 101;
const existingIds = new Set(existingListings.map((l) => l.unitId.toUpperCase()));
while (existingIds.has(prefix + '-' + num)) {
num += 1;
}
return prefix + '-' + num;
}

function buildPropertyDeepLink(unitId) {
const origin =
typeof window !== 'undefined' && window.location?.origin
? window.location.origin
: 'https://www.theleasingcompany.in';
return origin + '/property/' + encodeURIComponent(unitId);
}

function buildWhatsAppUrl(listing, user = null) {
const priceText = listing.priceInr
? formatInrCompact(listing.priceInr, listing.isLease) + ' (' + formatInrExact(listing.priceInr) + ')'
: 'Price on Request';
const areaText = listing.carpetArea
? listing.carpetArea.toLocaleString('en-IN') + ' Sq Ft Carpet'
: 'Area on Request';

const roleHeader =
user?.role === 'Broker'
? 'Hello The Leasing Company, I am a Channel Partner / Broker requesting side-by-side inspection details for:'
: 'Hello The Leasing Company, I am interested in the following verified property:';

const message = [
roleHeader,
'',
'• Unit ID: ' + listing.unitId + (listing.projectId ? ' (' + listing.projectId + ')' : ''),
'• Project: ' + listing.projectName,
'• Location: ' + listing.location + ' (' + listing.zone + ')',
'• Floor & Category: ' + listing.floorNumber + ' — ' + listing.categoryLabel + ' (' + listing.assetType + ')',
'• Area: ' + areaText,
'• Quoting: ' + priceText,
user?.name ? '• Registered Name: ' + user.name + ' (' + (user.role || 'Client') + ')' : '',
'',
'Property Link: ' + buildPropertyDeepLink(listing.unitId),
'Please share complete details and availability for a site visit.'
]
.filter(Boolean)
.join('\n');

return 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + encodeURIComponent(message);
}

function buildBulkWhatsAppUrl(listings) {
const lines = [
'Hello The Leasing Company,',
'I have shortlisted ' + listings.length + ' verified properties from theleasingcompany.in:',
''
];
listings.forEach((item, idx) => {
lines.push(
idx +
1 +
'. ' +
item.projectName +
' (' +
item.location +
', ' +
item.floorNumber +
') — ' +
item.assetType +
' | ' +
(item.carpetArea ? item.carpetArea.toLocaleString('en-IN') + ' Sq Ft' : 'Area on Request') +
' | ' +
formatInrCompact(item.priceInr, item.isLease) +
' [ID: ' +
item.unitId +
']'
);
});
lines.push('', 'Please share further details and coordinate site visits.');
return 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + encodeURIComponent(lines.join('\n'));
}

function buildBrokerGroupBroadcastUrl(listings, unbrandedForClient = false) {
const items = Array.isArray(listings) ? listings : [listings];
const header = unbrandedForClient
? 'COMMERCIAL PROPERTY OPTION — PUNE'
: items.length === 1
? 'VERIFIED MANDATE AVAILABLE — PUNE\n_(Direct Mandate via The Leasing Company — Side-by-Side Co-Broking Welcome)'
: 'VERIFIED PUNE INVENTORY LIST (' +
items.length +
' UNITS)\n(Direct Mandates via The Leasing Company — Co-Broking Welcome)_';

const body = items.map((item, idx) => {
const prefix = items.length > 1 ? '' + (idx + 1) + '. ' : '';
const priceStr = formatInrCompact(item.priceInr, item.isLease);
const areaStr = item.carpetArea
? item.carpetArea.toLocaleString('en-IN') + ' sq.ft. Carpet'
: 'Area on Request';
const yieldStr = item.isPreLeased && item.yieldPct ? ' | Yield: ' + item.yieldPct + '%' : '';
const condStr = item.condition ? ' | ' + item.condition : '';
return [
prefix + item.projectName + '* (' + item.location + ', ' + item.floorNumber + ')',
'• Type: ' + item.categoryLabel + ' — ' + item.assetType + condStr,
'• Area: ' + areaStr,
'• Quoting: ' + priceStr + yieldStr,
'• Ref ID: ' + item.unitId + ' | Preview: ' + buildPropertyDeepLink(item.unitId)
]
.filter(Boolean)
.join('\n');
});

const footer = unbrandedForClient
? '\nLet me know if you would like to schedule a site inspection.'
: [
'',
'Browse full live inventory: https://www.theleasingcompany.in',
'Call / WhatsApp for inspection: +91 9766880099'
].join('\n');

return 'https://wa.me/?text=' + encodeURIComponent([header, '', body.join('\n\n'), footer].join('\n'));
}

function getEmptyFormState(tab = 'Commercial Lease Inventory', existingListings = []) {
return {
tab,
unitId: generateSuggestedUnitId(tab, existingListings),
projectId: '',
projectName: '',
location: 'Kharadi',
customLocation: '',
zone: 'East Pune',
assetType: 'Office Space',
carpetArea: '',
builtUpArea: '',
priceInr: '',
condition: 'Warm Shell',
isPreLeased: false,
currentMonthlyRent: '',
workstations: '',
cabins: '',
meetingRooms: '',
pantry: '',
buildingGrade: 'Grade-A IT Park',
floorNumber: '',
carParking: '',
possessionStatus: '',
retailFrontage: '',
securityDeposit: '',
lockInPeriod: '',
escalation: '',
tenantProfile: '',
balanceTenure: '',
imageUrl: '',
inventoryStatus: 'Available',
verificationStatus: 'Confirmed / Verified',
duplicateCheck: 'Clear',
ownerName: '',
ownerPhone: '',
internalRemarks: ''
};
}

function getDaysSincePosted(postedDateStr) {
if (!postedDateStr) return 999;
const parsed = new Date(postedDateStr);
if (Number.isNaN(parsed.getTime())) return 999;
const diffMs = Date.now() - parsed.getTime();
return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export default function App() {
const [feedUrl, setFeedUrl] = useState(() => {
try {
return localStorage.getItem(STORAGE_URL_KEY) || DEFAULT_FEED_URL;
} catch {
return DEFAULT_FEED_URL;
}
});
const [urlInput, setUrlInput] = useState(feedUrl);

const [allRecords, setAllRecords] = useState(() => {
try {
const saved = JSON.parse(localStorage.getItem(STORAGE_ADMIN_INVENTORY_KEY) || 'null');
if (Array.isArray(saved) && saved.length > 0) {
return saved.map((item) => enrichListingFields(item)).filter((i) => !isDummyOrTestRecord(i));
}
} catch {}
return [];
});

const [mediaRegistry, setMediaRegistry] = useState(() => {
try {
const saved = JSON.parse(localStorage.getItem(STORAGE_MEDIA_REGISTRY_KEY) || 'null');
if (Array.isArray(saved) && saved.length > 0) return saved;
} catch {}
return INITIAL_MEDIA_REGISTRY;
});

const [capturedLeads, setCapturedLeads] = useState(() => {
try {
const saved = JSON.parse(localStorage.getItem(STORAGE_CAPTURED_LEADS_KEY) || 'null');
return Array.isArray(saved) ? saved : [];
} catch {
return [];
}
});

const [feedStatus, setFeedStatus] = useState('loading');
const [statusNote, setStatusNote] = useState('Syncing live TLC Master Sheet...');
const [toastMessage, setToastMessage] = useState(null);

// Admin & View States
const [activeView, setActiveView] = useState('public');
const [adminSubTab, setAdminSubTab] = useState('inventory');
const [adminPin, setAdminPin] = useState(() => {
try {
return localStorage.getItem(STORAGE_ADMIN_PIN_KEY) || DEFAULT_ADMIN_PIN;
} catch {
return DEFAULT_ADMIN_PIN;
}
});
const [adminApiKey, setAdminApiKey] = useState(() => {
try {
return localStorage.getItem(STORAGE_ADMIN_KEY_KEY) || '';
} catch {
return '';
}
});
const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
const [pinEntry, setPinEntry] = useState('');
const [pinError, setPinError] = useState('');
const [showPinValue, setShowPinValue] = useState(false);

const [adminTabFilter, setAdminTabFilter] = useState('all');
const [adminStatusFilter, setAdminStatusFilter] = useState('all');
const [adminSearch, setAdminSearch] = useState('');
const [editorModalOpen, setEditorModalOpen] = useState(false);
const [mediaForm, setMediaForm] = useState({
unitId: '',
projectId: '',
mediaType: 'Photo',
originalFilename: '',
driveUrl: '',
altText: '',
visibility: 'Public',
isCover: true
});

const [googleClientId] = useState(() => {
try {
return localStorage.getItem(STORAGE_GOOGLE_CLIENT_ID_KEY) || '';
} catch {
return '';
}
});
const [allowedAdminEmails] = useState(() => {
try {
const saved = JSON.parse(localStorage.getItem(STORAGE_ALLOWED_ADMINS_KEY) || 'null');
return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_ALLOWED_ADMINS;
} catch {
return DEFAULT_ALLOWED_ADMINS;
}
});
const [currentUser, setCurrentUser] = useState(() => {
try {
return JSON.parse(localStorage.getItem(STORAGE_AUTH_USER_KEY) || 'null');
} catch {
return null;
}
});

const isPrivilegedAdmin = Boolean(isAdminUnlocked || currentUser?.role === 'Admin');

const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
const [gateTriggerContext, setGateTriggerContext] = useState({
reason: 'Unlock Verified Commercial Inventory & Floor Plans',
pendingAction: null
});
const [regRole, setRegRole] = useState('Client');
const [regName, setRegName] = useState('');
const [regPhone, setRegPhone] = useState('');
const [regEmail, setRegEmail] = useState('');
const [regCompanyOrRera, setRegCompanyOrRera] = useState('');
const [regWhatsappAlerts, setRegWhatsappAlerts] = useState(true);
const [regError, setRegError] = useState('');
const [gisReady, setGisReady] = useState(false);

const [unlockedFullCatalog, setUnlockedFullCatalog] = useState(false);
const [visibleLimit, setVisibleLimit] = useState(FREE_PREVIEW_LIMIT);

const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
const [submitModalTab, setSubmitModalTab] = useState('form');
const [wizardStep, setWizardStep] = useState(1);
const [submitSuccessId, setSubmitSuccessId] = useState(null);
const [isSubmittingPartner, setIsSubmittingPartner] = useState(false);
const [partnerFormError, setPartnerFormError] = useState('');
const [partnerForm, setPartnerForm] = useState(() => ({
submitterRole: 'Owner',
submitterName: '',
submitterPhone: '',
submitterEmail: '',
reraOrFirm: '',
tab: 'Commercial Lease Inventory',
projectName: '',
location: 'Kharadi',
customLocation: '',
zone: 'East Pune',
assetType: 'Office Space',
carpetArea: '',
builtUpArea: '',
priceInr: '',
condition: 'Warm Shell',
isPreLeased: false,
currentMonthlyRent: '',
workstations: '',
cabins: '',
meetingRooms: '',
pantry: '',
buildingGrade: 'Grade-A IT Park',
floorNumber: '',
carParking: '',
securityDeposit: '3 Months Rent',
lockInPeriod: '36 Months',
escalation: '5% / yr',
photoDriveUrl: '',
floorPlanDriveUrl: '',
notes: ''
}));

const [compareIds, setCompareIds] = useState([]);
const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);

const [reqBannerForm, setReqBannerForm] = useState({
name: '',
phone: '',
locality: 'Kharadi',
transaction: 'Commercial Lease',
areaReq: '2,000 - 4,000 sq.ft.',
budgetReq: ''
});
const [reqBannerSubmitted, setReqBannerSubmitted] = useState(false);

const [roiHorizonYears, setRoiHorizonYears] = useState(5);
const [roiAppreciationPct] = useState(6);

const [editingOriginalId, setEditingOriginalId] = useState(null);
const [formState, setFormState] = useState(() => getEmptyFormState());
const [formError, setFormError] = useState('');
const [isSavingRecord, setIsSavingRecord] = useState(false);
const [deleteConfirmItem, setDeleteConfirmItem] = useState(null);

const [activeCategory, setActiveCategory] = useState('all');
const [searchQuery, setSearchQuery] = useState('');
const [selectedLocation, setSelectedLocation] = useState('all');
const [selectedAssetTypes, setSelectedAssetTypes] = useState([]);
const [isAssetDropdownOpen, setIsAssetDropdownOpen] = useState(false);
const [budgetPreset, setBudgetPreset] = useState('all');
const [minBudgetInput, setMinBudgetInput] = useState('');
const [maxBudgetInput, setMaxBudgetInput] = useState('');
const [areaPreset, setAreaPreset] = useState('all');
const [minAreaInput, setMinAreaInput] = useState('');
const [maxAreaInput, setMaxAreaInput] = useState('');
const [freshnessFilter, setFreshnessFilter] = useState('all');
const [sortBy, setSortBy] = useState('featured');

const [selectedProperty, setSelectedProperty] = useState(null);
const [activeGalleryIdx, setActiveGalleryIdx] = useState(0);
const [lightboxPhoto, setLightboxPhoto] = useState(null);
const [isSettingsOpen, setIsSettingsOpen] = useState(false);
const [isShortlistOpen, setIsShortlistOpen] = useState(false);
const [shortlistIds, setShortlistIds] = useState(() => {
try {
const saved = JSON.parse(localStorage.getItem(STORAGE_SHORTLIST_KEY) || '[]');
return Array.isArray(saved) ? saved : [];
} catch {
return [];
}
});

const showToast = useCallback((text, type = 'success') => {
setToastMessage({ text, type });
setTimeout(() => {
setToastMessage((prev) => (prev?.text === text ? null : prev));
}, 4500);
}, []);

const handleCopyPropertyLink = async (item, e) => {
if (e) e.stopPropagation();
const link = buildPropertyDeepLink(item.unitId);
try {
await navigator.clipboard.writeText(link);
showToast('Copied WhatsApp preview link for ' + item.projectName + ' (' + item.unitId + ')!');
} catch {
showToast(link);
}
};

const fetchLiveListings = useCallback(async (targetUrl) => {
setFeedStatus('loading');
setStatusNote('Syncing live TLC Master Sheet...');
try {
const useWebsiteFeed = !targetUrl || targetUrl === DEFAULT_FEED_URL;
const endpoint = useWebsiteFeed ? '/api/public-properties' : targetUrl;
const res = await fetch(endpoint);
if (!res.ok) throw new Error('HTTP ' + res.status);
const data = await res.json();
const rawItems = Array.isArray(data)
? data
: Array.isArray(data?.listings)
? data.listings
: Array.isArray(data?.data)
? data.data
: null;

  if (rawItems && rawItems.length > 0) {
    const normalized = rawItems
      .map((item, index) => {
        if (!useWebsiteFeed) return normalizeListing(item, index);
        const separator = String(item.id || '').indexOf(':');
        const tabName =
          separator > 0
            ? item.id.slice(0, separator)
            : item.transaction === 'sale'
            ? 'Commercial Resale Inventory'
            : 'Commercial Lease Inventory';
        const unitIdVal =
          item.unitId || (separator > 0 ? item.id.slice(separator + 1) : 'TLC-' + (index + 1));
        const listing = enrichListingFields({
          tab: tabName,
          unitId: unitIdVal,
          projectId: item.projectId || '',
          projectName: item.projectName || item.title,
          location: item.location,
          zone: item.zone || 'Pune',
          assetType: item.assetType,
          floorNumber: item.floor || '',
          carpetArea: item.areaSqFt,
          builtUpArea: item.builtUpSqFt,
          priceInr: item.priceInr,
          condition: item.furnishing,
          possessionStatus: item.possessionStatus || '',
          securityDeposit: item.securityDeposit || '',
          carParking: item.carParking || '',
          isPreLeased: item.isPreLeased,
          currentMonthlyRent: item.currentRentInr,
          constructionStage: item.constructionStatus,
          targetPossessionDate: item.targetPossessionDate,
          imageUrl: item.photoUrl || ''
        });
        return { ...listing, postedDate: item.postedDate || '' };
      })
      .filter((item) => !isDummyOrTestRecord(item));
    setAllRecords(normalized);
    setFeedStatus('live');
    setStatusNote(
      data.status === 'VERIFIED_INVENTORY_SNAPSHOT'
        ? 'Showing ' + normalized.length + ' listings from the last verified inventory update'
        : 'Synced ' + normalized.length + ' verified records from TLC Master Sheet'
    );
  } else {
    setAllRecords([]);
    setFeedStatus('empty');
    setStatusNote('Connected to TLC Master Sheet — Awaiting Live Inventory');
  }
} catch {
  setFeedStatus('offline');
  if (!targetUrl || targetUrl === DEFAULT_FEED_URL) setAllRecords([]);
  setStatusNote('Inventory refresh is temporarily unavailable.');
}


}, []);

useEffect(() => {
fetchLiveListings(feedUrl);
}, [feedUrl, fetchLiveListings]);

useEffect(() => {
if (typeof window === 'undefined' || allRecords.length === 0) return;
const params = new URLSearchParams(window.location.search);
const targetUnit = params.get('unit');
if (targetUnit) {
const found = allRecords.find(
(r) => r.unitId.toLowerCase() === targetUnit.trim().toLowerCase() && isListingPublicEligible(r)
);
if (found) {
setActiveGalleryIdx(0);
setSelectedProperty(found);
}
}
}, [allRecords]);

const pushAdminMutationToAppsScript = useCallback(
async (action, listing) => {
const isPermanentExec =
feedUrl.includes('script.google.com/macros/s/') && feedUrl.includes('/exec');
if (!isPermanentExec) return false;
try {
const cleanEndpoint = feedUrl.split('?')[0];
await fetch(cleanEndpoint, {
method: 'POST',
headers: { 'Content-Type': 'text/plain;charset=utf-8' },
body: JSON.stringify({
adminAction: action,
websitePartnerSubmission: action === 'partner-create',
adminKey: adminApiKey,
googleIdToken: currentUser?.idToken || '',
tab: listing.tab,
unitId: listing.unitId,
listing
})
});
return true;
} catch {
return false;
}
},
[feedUrl, adminApiKey, currentUser]
);

useEffect(() => {
try {
localStorage.setItem(STORAGE_ADMIN_INVENTORY_KEY, JSON.stringify(allRecords));
} catch {}
}, [allRecords]);

useEffect(() => {
try {
localStorage.setItem(STORAGE_MEDIA_REGISTRY_KEY, JSON.stringify(mediaRegistry));
} catch {}
}, [mediaRegistry]);

useEffect(() => {
try {
localStorage.setItem(STORAGE_CAPTURED_LEADS_KEY, JSON.stringify(capturedLeads));
} catch {}
}, [capturedLeads]);

useEffect(() => {
try {
localStorage.setItem(STORAGE_SHORTLIST_KEY, JSON.stringify(shortlistIds));
} catch {}
}, [shortlistIds]);

const resolveUserRole = useCallback(
(email, fallbackRole = 'Client') => {
const normalized = String(email || '').trim().toLowerCase();
if (
normalized &&
(allowedAdminEmails.map((e) => e.toLowerCase()).includes(normalized) ||
normalized.endsWith('@theleasingcompany.in'))
) {
return 'Admin';
}
return fallbackRole;
},
[allowedAdminEmails]
);

useEffect(() => {
if (currentUser && resolveUserRole(currentUser.email, currentUser.role) === 'Admin') {
setIsAdminUnlocked(true);
}
}, [currentUser, resolveUserRole]);

const recordLeadAndIntent = useCallback(
async (leadPayload) => {
const entry = {
id: 'LEAD-' + Date.now(),
timestamp: new Date().toISOString(),
...leadPayload
};
setCapturedLeads((prev) => [entry, ...prev.slice(0, 199)]);

  const isPermanentExec =
    feedUrl.includes('script.google.com/macros/s/') && feedUrl.includes('/exec');
  if (isPermanentExec) {
    try {
      const cleanEndpoint = feedUrl.split('?')[0];
      await fetch(cleanEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          websiteLeadCapture: true,
          lead: entry
        })
      });
    } catch {}
  }
},
[feedUrl]


);

const promptLoginGate = useCallback(
(reason, pendingAction = null, preferredRole = 'Client') => {
setRegError('');
setRegRole(preferredRole);
setGateTriggerContext({ reason, pendingAction });
setIsAuthModalOpen(true);
},
[]
);

const executePendingGateAction = useCallback((pendingAction, userObj) => {
if (!pendingAction) return;
if (pendingAction.type === 'property' && pendingAction.item) {
setActiveGalleryIdx(0);
setSelectedProperty(pendingAction.item);
} else if (pendingAction.type === 'pagination') {
setUnlockedFullCatalog(true);
setVisibleLimit(50);
} else if (pendingAction.type === 'post-property') {
setPartnerForm((prev) => ({
...prev,
submitterRole: userObj?.role === 'Broker' ? 'Channel Partner / Broker' : 'Owner',
submitterName: userObj?.name || prev.submitterName,
submitterPhone: userObj?.phone || prev.submitterPhone,
submitterEmail: userObj?.email || prev.submitterEmail,
reraOrFirm: userObj?.companyOrRera || prev.reraOrFirm
}));
setSubmitSuccessId(null);
setWizardStep(1);
setSubmitModalTab('form');
setIsSubmitModalOpen(true);
} else if (pendingAction.type === 'filter' && pendingAction.applyFilter) {
pendingAction.applyFilter();
}
}, []);

useEffect(() => {
if (!googleClientId) {
setGisReady(false);
return;
}
const existingScript = document.getElementById('google-gsi-client');
const initGis = () => {
if (!window.google?.accounts?.id) return;
window.google.accounts.id.initialize({
client_id: googleClientId,
callback: (response) => {
const payload = decodeGoogleJwtPayload(response.credential);
if (!payload?.email) return;
setRegEmail(payload.email);
if (!regName && payload.name) setRegName(payload.name);
const role = resolveUserRole(payload.email, regRole);
const userObj = {
name: payload.name || payload.email.split('@')[0],
email: payload.email,
phone: regPhone.trim(),
companyOrRera: regCompanyOrRera.trim(),
role,
provider: 'google-live',
idToken: response.credential,
signedInAt: new Date().toISOString()
};
setCurrentUser(userObj);
try {
localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(userObj));
} catch {}
recordLeadAndIntent({
role,
name: userObj.name,
phone: userObj.phone || 'Google OAuth Sign-In',
email: userObj.email,
companyOrRera: userObj.companyOrRera,
triggerReason: gateTriggerContext.reason,
intentSummary: 'Category: ' + activeCategory + ', Locality: ' + selectedLocation,
whatsappAlerts: regWhatsappAlerts
});
setIsAuthModalOpen(false);
executePendingGateAction(gateTriggerContext.pendingAction, userObj);
showToast('Welcome ' + userObj.name + '! Signed in as ' + role + '.');
}
});
setGisReady(true);
};

if (existingScript) {
  initGis();
  return;
}
const script = document.createElement('script');
script.id = 'google-gsi-client';
script.src = 'https://accounts.google.com/gsi/client';
script.async = true;
script.defer = true;
script.onload = initGis;
document.head.appendChild(script);


}, [
googleClientId,
resolveUserRole,
regRole,
regName,
regPhone,
regCompanyOrRera,
regWhatsappAlerts,
gateTriggerContext,
activeCategory,
selectedLocation,
recordLeadAndIntent,
executePendingGateAction,
showToast
]);

const handleCompleteGateRegistration = async (e) => {
e.preventDefault();
setRegError('');
const cleanName = regName.trim();
const cleanPhone = regPhone.trim();
const cleanEmail = regEmail.trim().toLowerCase();

if (!cleanName) return setRegError('Please enter your full name.');
if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 10) {
  return setRegError('Please enter a valid 10-digit WhatsApp / Mobile number.');
}

const assignedRole = resolveUserRole(cleanEmail, regRole);
const userObj = {
  name: cleanName,
  phone: cleanPhone,
  email: cleanEmail,
  companyOrRera: regCompanyOrRera.trim(),
  role: assignedRole,
  provider: 'tlc-verified-lead',
  signedInAt: new Date().toISOString()
};

setCurrentUser(userObj);
try {
  localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(userObj));
} catch {}

await recordLeadAndIntent({
  role: assignedRole,
  name: cleanName,
  phone: cleanPhone,
  email: cleanEmail,
  companyOrRera: regCompanyOrRera.trim(),
  triggerReason: gateTriggerContext.reason,
  intentSummary: 'Full Inventory Access',
  whatsappAlerts: regWhatsappAlerts
});

setIsAuthModalOpen(false);
executePendingGateAction(gateTriggerContext.pendingAction, userObj);
showToast('Access unlocked for ' + cleanName + ' (' + assignedRole + ').');


};

const handleGoogleSignOut = () => {
setCurrentUser(null);
setIsAdminUnlocked(false);
setUnlockedFullCatalog(false);
setVisibleLimit(FREE_PREVIEW_LIMIT);
try {
localStorage.removeItem(STORAGE_AUTH_USER_KEY);
} catch {}
showToast('Signed out.');
};

const handlePropertyClick = (item) => {
if (!currentUser && !isPrivilegedAdmin) {
promptLoginGate(
'Sign in to unlock full floor details, photos & brochure for ' + item.projectName,
{ type: 'property', item },
'Client'
);
return;
}
if (currentUser) {
recordLeadAndIntent({
role: currentUser.role,
name: currentUser.name,
phone: currentUser.phone,
email: currentUser.email,
companyOrRera: currentUser.companyOrRera,
triggerReason: 'Property Detail Opened',
intentSummary: item.unitId + ' — ' + item.projectName + ' (' + item.location + ')',
whatsappAlerts: true
});
}
setActiveGalleryIdx(0);
setSelectedProperty(item);
};

const countActiveFilters = () => {
let count = 0;
if (activeCategory !== 'all') count += 1;
if (selectedLocation !== 'all') count += 1;
if (selectedAssetTypes.length > 0) count += 1;
if (budgetPreset !== 'all' || minBudgetInput || maxBudgetInput) count += 1;
if (areaPreset !== 'all' || minAreaInput || maxAreaInput) count += 1;
if (freshnessFilter !== 'all') count += 1;
if (searchQuery.trim()) count += 1;
return count;
};

const applyFilterWithGate = (applyFn, filterLabel) => {
const currentFilters = countActiveFilters();
if (!currentUser && !isPrivilegedAdmin && currentFilters >= 1) {
promptLoginGate(
'Log in once to unlock multi-filter search results (' + filterLabel + ')',
{ type: 'filter', applyFilter: applyFn },
'Client'
);
return;
}
applyFn();
};

const openPartnerSubmissionModal = (initialView = 'form') => {
if (!currentUser && !isPrivilegedAdmin) {
promptLoginGate(
'Register as a Property Owner or Channel Partner / Broker to submit inventory',
{ type: 'post-property' },
'Owner'
);
return;
}
setPartnerFormError('');
setSubmitSuccessId(null);
setWizardStep(1);
setSubmitModalTab(initialView);
setPartnerForm((prev) => ({
...prev,
submitterRole: currentUser?.role === 'Broker' ? 'Channel Partner / Broker' : 'Owner',
submitterName: currentUser?.name || prev.submitterName,
submitterPhone: currentUser?.phone || prev.submitterPhone,
submitterEmail: currentUser?.email || prev.submitterEmail,
reraOrFirm: currentUser?.companyOrRera || prev.reraOrFirm
}));
setIsSubmitModalOpen(true);
};

const handlePartnerSubmitProperty = async (e) => {
e.preventDefault();
setPartnerFormError('');

const cleanName = partnerForm.submitterName.trim();
const cleanPhone = partnerForm.submitterPhone.trim();
const cleanProject = partnerForm.projectName.trim();
const cleanLocation =
  partnerForm.location === '__custom__'
    ? partnerForm.customLocation.trim()
    : partnerForm.location.trim();

if (!cleanName) return setPartnerFormError('Your full name is required.');
if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 10) {
  return setPartnerFormError('Please enter a valid 10-digit mobile / WhatsApp number.');
}
if (!cleanProject) return setPartnerFormError('Project / Building Name is required.');
if (!cleanLocation) return setPartnerFormError('Please select or enter a Pune locality.');

setIsSubmittingPartner(true);
const generatedUnitId = generateSuggestedUnitId(partnerForm.tab, allRecords);
const submitterEmail = (partnerForm.submitterEmail || currentUser?.email || '')
  .trim()
  .toLowerCase();

const pendingRecord = enrichListingFields({
  tab: partnerForm.tab,
  unitId: generatedUnitId,
  projectName: cleanProject,
  location: cleanLocation,
  zone: partnerForm.zone,
  assetType: partnerForm.assetType.trim() || 'Office Space',
  carpetArea: parseNumeric(partnerForm.carpetArea),
  builtUpArea: parseNumeric(partnerForm.builtUpArea),
  priceInr: parseNumeric(partnerForm.priceInr),
  condition: partnerForm.condition.trim(),
  isPreLeased: partnerForm.tab === 'Commercial Resale Inventory' && partnerForm.isPreLeased,
  currentMonthlyRent:
    partnerForm.tab === 'Commercial Resale Inventory' && partnerForm.isPreLeased
      ? parseNumeric(partnerForm.currentMonthlyRent)
      : null,
  workstations: partnerForm.workstations.trim(),
  cabins: partnerForm.cabins.trim(),
  meetingRooms: partnerForm.meetingRooms.trim(),
  pantry: partnerForm.pantry.trim(),
  buildingGrade: partnerForm.buildingGrade.trim(),
  floorNumber: partnerForm.floorNumber.trim(),
  carParking: partnerForm.carParking.trim(),
  securityDeposit: partnerForm.securityDeposit.trim(),
  lockInPeriod: partnerForm.lockInPeriod.trim(),
  escalation: partnerForm.escalation.trim(),
  imageUrl: normalizeImageUrl(partnerForm.photoDriveUrl),
  postedDate: new Date().toISOString().slice(0, 10),
  inventoryStatus: 'Available',
  verificationStatus: 'Pending Admin Approval',
  duplicateCheck: 'Clear',
  ownerName:
    cleanName +
    ' (' +
    partnerForm.submitterRole +
    (partnerForm.reraOrFirm.trim() ? ' • ' + partnerForm.reraOrFirm.trim() : '') +
    ')',
  ownerPhone: cleanPhone,
  submittedByEmail: submitterEmail,
  submitterRole: partnerForm.submitterRole,
  internalRemarks: [submitterEmail ? 'Email: ' + submitterEmail : '', partnerForm.notes.trim()]
    .filter(Boolean)
    .join(' | '),
  isLocalAdminEdit: true
});

setAllRecords((prev) => [pendingRecord, ...prev]);
await pushAdminMutationToAppsScript('partner-create', pendingRecord);

setIsSubmittingPartner(false);
setSubmitSuccessId(generatedUnitId);
showToast('Submitted ' + generatedUnitId + ' for TLC Admin verification!');


};

const toggleCompareProperty = (id, e) => {
if (e) e.stopPropagation();
setCompareIds((prev) => {
if (prev.includes(id)) return prev.filter((item) => item !== id);
if (prev.length >= 3) {
showToast('You can compare up to 3 properties side-by-side.', 'error');
return prev;
}
return [...prev, id];
});
};

const handleRequirementBannerSubmit = async (e) => {
e.preventDefault();
if (!reqBannerForm.name.trim() || reqBannerForm.phone.replace(/\D/g, '').length < 10) {
showToast('Please enter your name and 10-digit WhatsApp number.', 'error');
return;
}
await recordLeadAndIntent({
role: currentUser?.role || 'Client',
name: reqBannerForm.name.trim(),
phone: reqBannerForm.phone.trim(),
email: currentUser?.email || '',
companyOrRera: currentUser?.companyOrRera || '',
triggerReason: 'Custom Requirement Callback Banner',
intentSummary:
reqBannerForm.transaction +
' in ' +
reqBannerForm.locality +
' | Area: ' +
reqBannerForm.areaReq,
whatsappAlerts: true
});
setReqBannerSubmitted(true);
showToast('Requirement received! TLC Advisory will share 3 matching options on WhatsApp.');
};

const handleAddMediaRecord = (e) => {
e.preventDefault();
const cleanUrl = mediaForm.driveUrl.trim();
const fileId = extractDriveFileId(cleanUrl);
if (!mediaForm.unitId.trim() && !mediaForm.projectId.trim()) {
showToast('Enter either a Unit ID or a Project ID.', 'error');
return;
}
if (!cleanUrl) {
showToast('Paste a Google Drive link or File ID.', 'error');
return;
}

const isPhoto = mediaForm.mediaType === 'Photo';
const newMedia = {
  mediaId: 'MED-' + Math.floor(100 + Math.random() * 900),
  unitId: mediaForm.unitId.trim(),
  projectId: mediaForm.projectId.trim(),
  mediaType: mediaForm.mediaType,
  originalFilename:
    mediaForm.originalFilename.trim() ||
    (mediaForm.unitId || mediaForm.projectId) + '_' + mediaForm.mediaType,
  driveFileId: fileId,
  driveUrl: cleanUrl,
  storagePath:
    (mediaForm.unitId ? 'Units/' + mediaForm.unitId : 'Projects/' + mediaForm.projectId) +
    '/' +
    mediaForm.mediaType +
    's/',
  websiteImageUrl: isPhoto ? normalizeImageUrl(cleanUrl) : '',
  isCover: isPhoto && mediaForm.isCover,
  displayOrder: mediaRegistry.length + 1,
  altText:
    mediaForm.altText.trim() ||
    (mediaForm.unitId || mediaForm.projectId) + ' ' + mediaForm.mediaType,
  visibility: mediaForm.visibility,
  uploadDate: new Date().toISOString().slice(0, 10),
  publicationStatus: mediaForm.visibility === 'Public' ? 'Approved' : 'Internal Only',
  isProjectFallback: !mediaForm.unitId.trim()
};

setMediaRegistry((prev) => [newMedia, ...prev]);
setMediaForm({
  unitId: '',
  projectId: '',
  mediaType: 'Photo',
  originalFilename: '',
  driveUrl: '',
  altText: '',
  visibility: 'Public',
  isCover: true
});
showToast('Registered ' + newMedia.mediaId + ' in Property Media Registry!');


};

const handleSaveFeedUrl = (e) => {
e.preventDefault();
const cleaned = urlInput.trim();
if (!cleaned) return;
setFeedUrl(cleaned);
try {
localStorage.setItem(STORAGE_URL_KEY, cleaned);
} catch {}
setIsSettingsOpen(false);
};

const handleResetDefaultUrl = () => {
setUrlInput(DEFAULT_FEED_URL);
setFeedUrl(DEFAULT_FEED_URL);
try {
localStorage.removeItem(STORAGE_URL_KEY);
} catch {}
setIsSettingsOpen(false);
};

const toggleShortlist = (id, e) => {
if (e) e.stopPropagation();
setShortlistIds((prev) =>
prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
);
};

const resetAllFilters = () => {
setActiveCategory('all');
setSearchQuery('');
setSelectedLocation('all');
setSelectedAssetTypes([]);
setBudgetPreset('all');
setMinBudgetInput('');
setMaxBudgetInput('');
setAreaPreset('all');
setMinAreaInput('');
setMaxAreaInput('');
setFreshnessFilter('all');
};

const toggleAssetTypeSelection = (type) => {
applyFilterWithGate(() => {
setSelectedAssetTypes((prev) =>
prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
);
}, 'Property Type: ' + type);
};

const handleUnlockAdmin = (e) => {
e.preventDefault();
if (pinEntry.trim() === adminPin) {
setIsAdminUnlocked(true);
setPinError('');
setPinEntry('');
showToast('Admin Panel unlocked.');
} else {
setPinError('Incorrect Admin PIN. Default PIN is 2026.');
}
};

const openAddModal = (defaultTab = 'Commercial Lease Inventory') => {
setEditingOriginalId(null);
setFormError('');
setFormState(getEmptyFormState(defaultTab, allRecords));
setEditorModalOpen(true);
};

const openEditModal = (item) => {
setEditingOriginalId(item.id);
setFormError('');
const isKnownLoc = PUNE_LOCALITIES.includes(item.location);
setFormState({
tab: item.tab,
unitId: item.unitId,
projectId: item.projectId || '',
projectName: item.projectName,
location: isKnownLoc ? item.location : 'custom',
customLocation: isKnownLoc ? '' : item.location,
zone: item.zone || 'East Pune',
assetType: item.assetType || 'Office Space',
carpetArea: item.carpetArea ? String(item.carpetArea) : '',
builtUpArea: item.builtUpArea ? String(item.builtUpArea) : '',
priceInr: item.priceInr ? String(item.priceInr) : '',
condition: item.condition || 'Warm Shell',
isPreLeased: Boolean(item.isPreLeased),
currentMonthlyRent: item.currentMonthlyRent ? String(item.currentMonthlyRent) : '',
workstations: item.workstations || '',
cabins: item.cabins || '',
meetingRooms: item.meetingRooms || '',
pantry: item.pantry || '',
buildingGrade: item.buildingGrade || 'Grade-A IT Park',
floorNumber: item.floorNumber || '',
carParking: item.carParking || '',
possessionStatus: item.possessionStatus || '',
retailFrontage: item.retailFrontage || '',
securityDeposit: item.securityDeposit || '',
lockInPeriod: item.lockInPeriod || '',
escalation: item.escalation || '',
tenantProfile: item.tenantProfile || '',
balanceTenure: item.balanceTenure || '',
imageUrl: item.imageUrl || '',
inventoryStatus: item.inventoryStatus || 'Available',
verificationStatus: item.verificationStatus || 'Confirmed / Verified',
duplicateCheck: item.duplicateCheck || 'Clear',
ownerName: item.ownerName || '',
ownerPhone: item.ownerPhone || '',
internalRemarks: item.internalRemarks || ''
});
setEditorModalOpen(true);
};

const handleSavePropertyForm = async (e) => {
e.preventDefault();
setFormError('');
const cleanUnitId = formState.unitId.trim();
const cleanProject = formState.projectName.trim();
const cleanLocation =
formState.location === 'custom'
? formState.customLocation.trim()
: formState.location.trim();

if (!cleanUnitId) return setFormError('Unit ID is required.');
if (!cleanProject) return setFormError('Project Name is required.');
if (!cleanLocation) return setFormError('Please select a locality.');

setIsSavingRecord(true);
const enriched = enrichListingFields({
  tab: formState.tab,
  unitId: cleanUnitId,
  projectId: formState.projectId.trim(),
  projectName: cleanProject,
  location: cleanLocation,
  zone: formState.zone,
  assetType: formState.assetType.trim() || 'Office Space',
  carpetArea: parseNumeric(formState.carpetArea),
  builtUpArea: parseNumeric(formState.builtUpArea),
  priceInr: parseNumeric(formState.priceInr),
  condition: formState.condition.trim(),
  isPreLeased: formState.tab === 'Commercial Resale Inventory' && formState.isPreLeased,
  currentMonthlyRent:
    formState.tab === 'Commercial Resale Inventory' && formState.isPreLeased
      ? parseNumeric(formState.currentMonthlyRent)
      : null,
  workstations: formState.workstations.trim(),
  cabins: formState.cabins.trim(),
  meetingRooms: formState.meetingRooms.trim(),
  pantry: formState.pantry.trim(),
  buildingGrade: formState.buildingGrade.trim(),
  floorNumber: formState.floorNumber.trim(),
  carParking: formState.carParking.trim(),
  possessionStatus: formState.possessionStatus.trim(),
  retailFrontage: formState.retailFrontage.trim(),
  securityDeposit: formState.securityDeposit.trim(),
  lockInPeriod: formState.lockInPeriod.trim(),
  escalation: formState.escalation.trim(),
  tenantProfile: formState.tenantProfile.trim(),
  balanceTenure: formState.balanceTenure.trim(),
  imageUrl: normalizeImageUrl(formState.imageUrl),
  inventoryStatus: formState.inventoryStatus,
  verificationStatus: formState.verificationStatus,
  duplicateCheck: formState.duplicateCheck,
  ownerName: formState.ownerName.trim(),
  ownerPhone: formState.ownerPhone.trim(),
  internalRemarks: formState.internalRemarks.trim(),
  isLocalAdminEdit: true
});

setAllRecords((prev) =>
  editingOriginalId
    ? prev.map((item) => (item.id === editingOriginalId ? enriched : item))
    : [enriched, ...prev]
);
await pushAdminMutationToAppsScript(editingOriginalId ? 'update' : 'create', enriched);
setIsSavingRecord(false);
setEditorModalOpen(false);
showToast((editingOriginalId ? 'Updated ' : 'Saved ') + enriched.unitId + '.');


};

const handleQuickArchiveToggle = async (item) => {
const currentlyPublic = isListingPublicEligible(item);
const nextStatus = currentlyPublic ? (item.isLease ? 'Leased' : 'Sold') : 'Available';
const updated = enrichListingFields({
...item,
inventoryStatus: nextStatus,
verificationStatus: currentlyPublic ? item.verificationStatus : 'Confirmed / Verified',
duplicateCheck: 'Clear',
isLocalAdminEdit: true
});
setAllRecords((prev) => prev.map((r) => (r.id === item.id ? updated : r)));
await pushAdminMutationToAppsScript('update', updated);
showToast(currentlyPublic ? 'Archived ' + item.unitId + '.' : 'Published ' + item.unitId + ' live!');
};

const handleApprovePartnerSubmission = async (item) => {
const approved = enrichListingFields({
...item,
inventoryStatus: 'Available',
verificationStatus: 'Confirmed / Verified',
duplicateCheck: 'Clear',
isLocalAdminEdit: true
});
setAllRecords((prev) => prev.map((r) => (r.id === item.id ? approved : r)));
await pushAdminMutationToAppsScript('update', approved);
showToast('Approved ' + item.unitId + ' — now live on Public Portal!');
};

const handleConfirmDelete = async () => {
if (!deleteConfirmItem) return;
const target = deleteConfirmItem;
setAllRecords((prev) => prev.filter((r) => r.id !== target.id));
setShortlistIds((prev) => prev.filter((id) => id !== target.id));
setDeleteConfirmItem(null);
await pushAdminMutationToAppsScript('delete', target);
showToast('Deleted ' + target.unitId + '.');
};

const publicListings = useMemo(() => {
return allRecords.filter((item) => isListingPublicEligible(item));
}, [allRecords]);

const locations = useMemo(() => {
return Array.from(new Set(publicListings.map((l) => l.location).filter(Boolean))).sort();
}, [publicListings]);

const assetTypes = useMemo(() => {
return Array.from(new Set(publicListings.map((l) => l.assetType).filter(Boolean))).sort();
}, [publicListings]);

const categoryCounts = useMemo(() => {
return {
all: publicListings.length,
'commercial-lease': publicListings.filter((l) => l.categoryKey === 'commercial-lease').length,
'commercial-sale': publicListings.filter((l) => l.categoryKey === 'commercial-sale').length,
'pre-leased': publicListings.filter((l) => l.isPreLeased).length
};
}, [publicListings]);

const filteredListings = useMemo(() => {
return publicListings
.filter((item) => {
if (activeCategory !== 'all') {
if (activeCategory === 'pre-leased') {
if (!item.isPreLeased) return false;
} else if (item.categoryKey !== activeCategory) {
return false;
}
}
if (selectedLocation !== 'all' && item.location !== selectedLocation) return false;
if (selectedAssetTypes.length > 0 && !selectedAssetTypes.includes(item.assetType))
return false;

    if (budgetPreset !== 'all' && item.priceInr) {
      if (budgetPreset === 'rent-under-1l' && (!item.isLease || item.priceInr > 100000))
        return false;
      if (
        budgetPreset === 'rent-1l-3l' &&
        (!item.isLease || item.priceInr < 100000 || item.priceInr > 300000)
      )
        return false;
      if (budgetPreset === 'rent-above-3l' && (!item.isLease || item.priceInr < 300000))
        return false;
      if (budgetPreset === 'buy-under-1cr' && (item.isLease || item.priceInr > 10000000))
        return false;
      if (
        budgetPreset === 'buy-1cr-3cr' &&
        (item.isLease || item.priceInr < 10000000 || item.priceInr > 30000000)
      )
        return false;
      if (budgetPreset === 'buy-above-3cr' && (item.isLease || item.priceInr < 30000000))
        return false;
    }

    const parsedMinBudget = parseNumeric(minBudgetInput);
    const parsedMaxBudget = parseNumeric(maxBudgetInput);
    if (parsedMinBudget && (!item.priceInr || item.priceInr < parsedMinBudget)) return false;
    if (parsedMaxBudget && (!item.priceInr || item.priceInr > parsedMaxBudget)) return false;

    if (areaPreset !== 'all' && item.carpetArea) {
      if (areaPreset === 'under-1000' && item.carpetArea >= 1000) return false;
      if (areaPreset === '1000-2500' && (item.carpetArea < 1000 || item.carpetArea > 2500))
        return false;
      if (areaPreset === 'above-2500' && item.carpetArea <= 2500) return false;
    }

    const parsedMinArea = parseNumeric(minAreaInput);
    const parsedMaxArea = parseNumeric(maxAreaInput);
    if (parsedMinArea && (!item.carpetArea || item.carpetArea < parsedMinArea)) return false;
    if (parsedMaxArea && (!item.carpetArea || item.carpetArea > parsedMaxArea)) return false;

    if (freshnessFilter !== 'all') {
      const daysOld = getDaysSincePosted(item.postedDate);
      if (freshnessFilter === '7d' && daysOld > 7) return false;
      if (freshnessFilter === '30d' && daysOld > 30) return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const haystack = [
        item.unitId,
        item.projectId,
        item.projectName,
        item.location,
        item.zone,
        item.assetType,
        item.floorNumber,
        item.categoryLabel,
        item.condition
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  })
  .sort((a, b) => {
    if (sortBy === 'price-asc') return (a.priceInr || 0) - (b.priceInr || 0);
    if (sortBy === 'price-desc') return (b.priceInr || 0) - (a.priceInr || 0);
    if (sortBy === 'area-desc') return (b.carpetArea || 0) - (a.carpetArea || 0);
    return 0;
  });


}, [
publicListings,
activeCategory,
selectedLocation,
selectedAssetTypes,
budgetPreset,
minBudgetInput,
maxBudgetInput,
areaPreset,
minAreaInput,
maxAreaInput,
freshnessFilter,
searchQuery,
sortBy
]);

const compareItems = useMemo(() => {
return publicListings.filter((item) => compareIds.includes(item.id));
}, [publicListings, compareIds]);

const displayedListings = useMemo(() => {
if (currentUser || isPrivilegedAdmin || unlockedFullCatalog) return filteredListings;
return filteredListings.slice(0, visibleLimit);
}, [filteredListings, currentUser, isPrivilegedAdmin, unlockedFullCatalog, visibleLimit]);

const shortlistedItems = useMemo(() => {
return publicListings.filter((item) => shortlistIds.includes(item.id));
}, [publicListings, shortlistIds]);

const filteredAdminRecords = useMemo(() => {
return allRecords.filter((item) => {
if (adminTabFilter !== 'all' && item.tab !== adminTabFilter) return false;
const isLivePublic = isListingPublicEligible(item);
const isNeedsCompletion =
item.priceIsStandard || item.areaIsStandard || !item.imageUrl;
if (adminStatusFilter === 'live' && !isLivePublic) return false;
if (adminStatusFilter === 'needs-completion' && !isNeedsCompletion) return false;
if (adminStatusFilter === 'hidden' && isLivePublic) return false;

  if (adminSearch.trim()) {
    const q = adminSearch.toLowerCase().trim();
    const hay = [
      item.unitId,
      item.projectId,
      item.projectName,
      item.location,
      item.assetType,
      item.ownerName,
      item.ownerPhone
    ]
      .join(' ')
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
});


}, [allRecords, adminTabFilter, adminStatusFilter, adminSearch]);

const adminStats = useMemo(() => {
const liveCount = allRecords.filter((r) => isListingPublicEligible(r)).length;
const needsCompletionCount = allRecords.filter(
(r) => r.priceIsStandard || r.areaIsStandard || !r.imageUrl
).length;
const missingMediaCount = publicListings.filter(
(r) => resolvePropertyMedia(r, mediaRegistry).sourceType === 'none'
).length;
return {
liveCount,
needsCompletionCount,
missingMediaCount,
totalLeads: capturedLeads.length
};
}, [allRecords, publicListings, mediaRegistry, capturedLeads]);

const selectedPropertyMedia = useMemo(() => {
if (!selectedProperty) return { photos: [], documents: [], sourceType: 'none' };
return resolvePropertyMedia(selectedProperty, mediaRegistry);
}, [selectedProperty, mediaRegistry]);

return (

{toastMessage && (


{toastMessage.text}
<button
onClick={() => setToastMessage(null)}
className="text-slate-400 hover:text-slate-800 ml-1"
>



)}

  {/* Top Live Sheet Sync Bar */}
  <div className="bg-[#F3F1EC] border-b border-[#E5E2DC] text-[11px] text-slate-600">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white text-slate-700 border border-[#DEDAD2] font-medium">
          <span
            className={
              'w-1.5 h-1.5 rounded-full ' +
              (feedStatus === 'live'
                ? 'bg-emerald-500 animate-pulse'
                : feedStatus === 'loading'
                ? 'bg-amber-500 animate-ping'
                : 'bg-slate-400')
            }
          />
          <span>{statusNote}</span>
        </span>
      </div>

      <div className="flex items-center gap-3 ml-auto">
        <a
          href={
            'https://wa.me/' +
            WHATSAPP_NUMBER +
            '?text=' +
            encodeURIComponent(
              'Hello The Leasing Company, I would like to discuss a commercial property requirement in Pune.'
            )
          }
          target="_blank"
          rel="noopener noreferrer"
          className="hidden sm:inline-flex items-center gap-1 text-slate-700 hover:text-[#E86124] font-semibold transition"
        >
          <Phone className="w-3 h-3 text-[#E86124]" />
          <span>+91 9766880099</span>
        </a>
        <button
          onClick={() => fetchLiveListings(feedUrl)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white hover:bg-slate-100 text-slate-700 border border-[#DEDAD2] font-medium transition"
        >
          <RefreshCw className={'w-3 h-3 ' + (feedStatus === 'loading' ? 'animate-spin' : '')} />
          <span>Refresh</span>
        </button>
        <button
          onClick={() => {
            setUrlInput(feedUrl);
            setIsSettingsOpen(true);
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white hover:bg-slate-100 text-slate-700 border border-[#DEDAD2] font-medium transition"
        >
          <Settings className="w-3 h-3 text-[#E86124]" />
          <span>Feed URL</span>
        </button>
      </div>
    </div>
  </div>

  {/* Main Header */}
  <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E8E5DF]">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
      <div
        onClick={() => {
          setActiveView('public');
          setActiveCategory('all');
        }}
        className="flex items-center gap-3 cursor-pointer select-none"
      >
        <svg className="w-10 h-6 text-[#111827] shrink-0" viewBox="0 0 64 32" fill="currentColor">
          <path d="M2 6 L28 15 L25 19 L5 11 Z M6 13 L26 20 L24 23 L9 17 Z M11 19 L25 24 L23 27 L14 23 Z" />
          <path d="M62 6 L36 15 L39 19 L59 11 Z M58 13 L38 20 L40 23 L55 17 Z M53 19 L39 24 L41 27 L50 23 Z" />
          <polygon points="32,12 28,22 32,20 36,22" />
        </svg>
        <div>
          <h1 className="text-sm sm:text-base font-extrabold tracking-[0.06em] text-[#111827] leading-none">
            THE LEASING COMPANY
          </h1>
          <p className="text-[9px] sm:text-[10px] font-bold tracking-[0.22em] text-slate-500 uppercase mt-1">
            COMMERCIAL REAL ESTATE
          </p>
        </div>
      </div>

      <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#1F2937]">
        {[
          { id: 'all', label: 'All Commercial' },
          { id: 'commercial-lease', label: 'Lease' },
          { id: 'commercial-sale', label: 'Outright Sale' },
          { id: 'pre-leased', label: 'Pre-Leased' }
        ].map((nav) => {
          const isActive = activeView === 'public' && activeCategory === nav.id;
          return (
            <button
              key={nav.id}
              onClick={() => {
                setActiveView('public');
                applyFilterWithGate(() => setActiveCategory(nav.id), nav.label);
              }}
              className={
                'transition hover:text-[#E86124] ' +
                (isActive ? 'text-[#E86124] font-semibold' : '')
              }
            >
              {nav.label}
            </button>
          );
        })}
        <button
          onClick={() => setActiveView(activeView === 'admin' ? 'public' : 'admin')}
          className={
            'inline-flex items-center gap-1.5 transition hover:text-[#E86124] ' +
            (activeView === 'admin' ? 'text-[#E86124] font-semibold' : '')
          }
        >
          <span>Admin</span>
          {adminStats.needsCompletionCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-[#E86124] text-white">
              {adminStats.needsCompletionCount}
            </span>
          )}
        </button>
      </nav>

      <div className="flex items-center gap-2.5">
        {shortlistIds.length > 0 && activeView === 'public' && (
          <button
            onClick={() => setIsShortlistOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-[#111827] border border-[#DEDAD2] text-xs sm:text-sm font-semibold transition"
          >
            <BookmarkCheck className="w-4 h-4 text-[#E86124]" />
            <span>Shortlist ({shortlistIds.length})</span>
          </button>
        )}

        <button
          onClick={() => openPartnerSubmissionModal('form')}
          className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#F7F5F0] text-[#111827] border border-[#DEDAD2] text-xs sm:text-sm font-bold shadow-xs transition"
        >
          List Property
        </button>

        {currentUser ? (
          <div className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#DEDAD2]">
            <div className="w-6 h-6 rounded-full bg-[#E86124] text-white flex items-center justify-center text-xs font-bold uppercase">
              {currentUser.name?.[0] || 'U'}
            </div>
            <div className="hidden sm:block text-left leading-tight">
              <span className="block text-xs font-bold text-[#111827] max-w-[100px] truncate">
                {currentUser.name}
              </span>
              <span className="block text-[9px] font-bold uppercase tracking-wider text-[#C8531E]">
                {currentUser.role}
              </span>
            </div>
            <button
              onClick={() => setActiveView(activeView === 'admin' ? 'public' : 'admin')}
              className="px-2 py-1 rounded-lg bg-white border border-[#DEDAD2] text-[11px] font-semibold text-slate-700 hover:text-[#E86124]"
            >
              {activeView === 'admin' ? 'Portal' : 'Admin'}
            </button>
            <button
              onClick={handleGoogleSignOut}
              title="Sign Out"
              className="p-1 rounded-lg hover:bg-rose-50 text-slate-500 hover:text-rose-600"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={() =>
              promptLoginGate(
                'Sign in as a Client, Property Owner, or Channel Partner / Broker',
                null,
                'Client'
              )
            }
            className="px-5 py-2.5 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-xs sm:text-sm font-bold shadow-sm transition"
          >
            Login
          </button>
        )}
      </div>
    </div>
  </header>

  {activeView === 'public' ? (
    <>
      <section className="bg-[#ECEAE4] border-b border-[#E2DFD7]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-9 sm:py-11 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C8531E]">
              THE LEASING COMPANY / COMMERCIAL INVENTORY
            </p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold text-[#111827] tracking-tight">
              Explore Commercial Properties
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#4B5563]">
              Verified Grade-A offices, high-street retail, and pre-leased investment assets
              across Pune.
            </p>
          </div>

          {currentUser && (
            <div className="px-4 py-2.5 rounded-xl bg-white border border-[#DEDAD2] text-xs flex items-center gap-2.5">
              <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Signed in as <strong>{currentUser.name}</strong> ({currentUser.role}) — Full
                Inventory &amp; Project Dossiers Unlocked
              </span>
            </div>
          )}
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT FILTER SIDEBAR */}
          <aside className="lg:col-span-3 lg:sticky lg:top-24 rounded-2xl bg-white border border-[#E5E2DC] p-5 shadow-xs space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#111827]">Filter properties</h3>
              {!currentUser && !isPrivilegedAdmin && (
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#FDF4EF] text-[#C8531E]">
                  1 Free Filter
                </span>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#64748B] mb-1.5">
                LOCATION / PROJECT / UNIT ID
              </label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  applyFilterWithGate(() => setSearchQuery(val), 'Keyword Search');
                }}
                placeholder="Location, building or unit"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DEDAD2] text-sm text-[#111827] placeholder-slate-400 focus:outline-none focus:border-[#E86124]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#64748B] mb-1.5">
                TRANSACTION
              </label>
              <select
                value={activeCategory}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  applyFilterWithGate(() => setActiveCategory(nextCat), 'Transaction Type');
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DEDAD2] text-sm font-medium text-[#111827] focus:outline-none focus:border-[#E86124]"
              >
                <option value="all">All Commercial ({categoryCounts.all})</option>
                <option value="commercial-lease">
                  For Lease ({categoryCounts['commercial-lease']})
                </option>
                <option value="commercial-sale">
                  Outright Sale ({categoryCounts['commercial-sale']})
                </option>
                <option value="pre-leased">
                  Pre-Leased Investment ({categoryCounts['pre-leased']})
                </option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#64748B] mb-1.5">
                PUNE LOCALITY
              </label>
              <select
                value={selectedLocation}
                onChange={(e) => {
                  const nextLoc = e.target.value;
                  applyFilterWithGate(
                    () => setSelectedLocation(nextLoc),
                    'Locality: ' + nextLoc
                  );
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DEDAD2] text-sm font-medium text-[#111827] focus:outline-none focus:border-[#E86124]"
              >
                <option value="all">All Pune localities</option>
                {locations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#64748B] mb-1.5 leading-snug">
                PROPERTY TYPES · SELECT MULTIPLE
              </label>
              <button
                type="button"
                onClick={() => setIsAssetDropdownOpen(!isAssetDropdownOpen)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DEDAD2] text-sm font-medium text-[#111827] flex items-center justify-between text-left hover:border-slate-400"
              >
                <span className="truncate">
                  {selectedAssetTypes.length === 0
                    ? 'All property types'
                    : selectedAssetTypes.length + ' selected (' + selectedAssetTypes.join(', ') + ')'}
                </span>
                <span className="text-xs text-slate-500 ml-2">▾</span>
              </button>

              {isAssetDropdownOpen && (
                <div className="mt-1.5 p-2.5 rounded-xl bg-white border border-[#DEDAD2] shadow-lg space-y-1.5">
                  {assetTypes.map((type) => (
                    <label
                      key={type}
                      className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-[#FAF8F5] cursor-pointer text-xs font-medium text-[#111827]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedAssetTypes.includes(type)}
                        onChange={() => toggleAssetTypeSelection(type)}
                        className="accent-[#E86124] rounded"
                      />
                      <span>{type}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#64748B] mb-1.5">
                PRICE / RENT
              </label>
              <select
                value={budgetPreset}
                onChange={(e) => {
                  const val = e.target.value;
                  applyFilterWithGate(() => setBudgetPreset(val), 'Budget Filter');
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DEDAD2] text-sm font-medium text-[#111827] focus:outline-none focus:border-[#E86124]"
              >
                <option value="all">Any budget</option>
                <optgroup label="Monthly Rent">
                  <option value="rent-under-1l">Under ₹1 Lakh / month</option>
                  <option value="rent-1l-3l">₹1 L – ₹3 L / month</option>
                  <option value="rent-above-3l">Above ₹3 L / month</option>
                </optgroup>
                <optgroup label="Asking Price">
                  <option value="buy-under-1cr">Under ₹1 Cr</option>
                  <option value="buy-1cr-3cr">₹1 Cr – ₹3 Cr</option>
                  <option value="buy-above-3cr">Above ₹3 Cr</option>
                </optgroup>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#64748B] mb-1.5">
                CARPET AREA (SQ.FT.)
              </label>
              <select
                value={areaPreset}
                onChange={(e) => {
                  const val = e.target.value;
                  applyFilterWithGate(() => setAreaPreset(val), 'Carpet Area Filter');
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DEDAD2] text-sm font-medium text-[#111827] focus:outline-none focus:border-[#E86124]"
              >
                <option value="all">Any area</option>
                <option value="under-1000">Under 1,000 sq.ft.</option>
                <option value="1000-2500">1,000 – 2,500 sq.ft.</option>
                <option value="above-2500">Above 2,500 sq.ft.</option>
              </select>
            </div>

            <button
              type="button"
              onClick={resetAllFilters}
              className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-[#FAF8F5] text-[#111827] border border-[#DEDAD2] text-xs font-extrabold transition"
            >
              Clear filters
            </button>
          </aside>

          {/* RIGHT RESULTS COLUMN */}
          <div className="lg:col-span-9 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: 'All Commercial', count: categoryCounts.all },
                  {
                    id: 'commercial-lease',
                    label: 'For Lease',
                    count: categoryCounts['commercial-lease']
                  },
                  {
                    id: 'commercial-sale',
                    label: 'Outright Sale',
                    count: categoryCounts['commercial-sale']
                  },
                  {
                    id: 'pre-leased',
                    label: 'Pre-Leased',
                    count: categoryCounts['pre-leased']
                  }
                ].map((pill) => {
                  const active = activeCategory === pill.id;
                  return (
                    <button
                      key={pill.id}
                      onClick={() =>
                        applyFilterWithGate(() => setActiveCategory(pill.id), pill.label)
                      }
                      className={
                        'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ' +
                        (active
                          ? 'bg-[#FDF4EF] text-[#111827] border-[#E86124] shadow-2xs'
                          : 'bg-white text-slate-700 border-[#DEDAD2] hover:border-slate-400')
                      }
                    >
                      {pill.label}{' '}
                      <span className="text-slate-500 font-semibold">({pill.count})</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-white border border-[#DEDAD2] text-xs font-bold text-[#111827]"
                >
                  <option value="featured">Sort: Featured</option>
                  <option value="price-asc">Rent / Price: Low to High</option>
                  <option value="price-desc">Rent / Price: High to Low</option>
                  <option value="area-desc">Carpet Area: Largest First</option>
                </select>

                {filteredListings.length > 0 && isPrivilegedAdmin && (
                  <a
                    href={buildBrokerGroupBroadcastUrl(filteredListings.slice(0, 6), false)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Broadcast to Broker Group ↗</span>
                  </a>
                )}
              </div>
            </div>

            <div>
              <h3 className="text-xl font-extrabold text-[#111827]">Property results</h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Showing {displayedListings.length} of {filteredListings.length} verified
                commercial properties in Pune
              </p>
            </div>

            {displayedListings.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#E5E2DC] p-10 text-center space-y-3">
                <Building2 className="w-10 h-10 text-[#E86124] mx-auto" />
                <h4 className="text-base font-extrabold text-[#111827]">
                  {feedStatus === 'loading'
                    ? 'Syncing Verified Inventory from TLC Master Sheet...'
                    : 'No commercial properties match these filters'}
                </h4>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="px-4 py-2 rounded-xl bg-[#E86124] text-white text-xs font-bold"
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {displayedListings.map((item, idx) => {
                  const isShortlisted = shortlistIds.includes(item.id);
                  const isCompared = compareIds.includes(item.id);
                  const mediaInfo = resolvePropertyMedia(item, mediaRegistry);
                  const primaryPhoto = mediaInfo.photos[0];
                  const isRecentlyAdded = getDaysSincePosted(item.postedDate) <= 7;

                  return (
                    <React.Fragment key={item.id}>
                      <article
                        onClick={() => handlePropertyClick(item)}
                        className="group cursor-pointer rounded-2xl bg-white border border-[#E5E2DC] hover:border-[#E86124]/60 shadow-xs hover:shadow-xl transition-all duration-200 overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          <div className="relative h-56 w-full bg-[#ECEAE4] overflow-hidden">
                            {primaryPhoto ? (
                              <>
                                <img
                                  src={primaryPhoto.url}
                                  alt={primaryPhoto.alt}
                                  loading="lazy"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                                <span className="absolute bottom-3 left-3.5 text-[11px] font-semibold text-white/95 drop-shadow">
                                  {primaryPhoto.label}
                                </span>
                              </>
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#F3F1EC] to-[#E6E2D8]">
                                <Building2 className="w-9 h-9 text-[#9CA3AF] mb-2" />
                                <span className="text-xs font-extrabold text-[#374151]">
                                  {item.projectName}
                                </span>
                                <span className="text-[11px] text-[#64748B] mt-1">
                                  Request Live Walkthrough &amp; Photos on WhatsApp
                                </span>
                              </div>
                            )}

                            <div className="absolute top-3.5 left-3.5 flex items-center gap-1.5">
                              <span className="px-3 py-1.5 rounded-lg bg-white text-[#111827] text-[10px] font-extrabold uppercase tracking-wider shadow">
                                {item.categoryLabel}
                              </span>
                              {isRecentlyAdded && (
                                <span className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[10px] font-extrabold uppercase tracking-wider shadow">
                                  New
                                </span>
                              )}
                            </div>

                            <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => toggleCompareProperty(item.id, e)}
                                className={
                                  'px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold shadow transition inline-flex items-center gap-1 ' +
                                  (isCompared
                                    ? 'bg-[#111827] text-white'
                                    : 'bg-white/95 text-slate-700 hover:text-[#E86124]')
                                }
                              >
                                <Scale className="w-3 h-3" />
                                <span>{isCompared ? 'Comparing' : 'Compare'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => toggleShortlist(item.id, e)}
                                className={
                                  'p-2 rounded-lg shadow transition ' +
                                  (isShortlisted
                                    ? 'bg-[#E86124] text-white'
                                    : 'bg-white/95 text-slate-700 hover:text-[#E86124]')
                                }
                              >
                                {isShortlisted ? (
                                  <BookmarkCheck className="w-4 h-4" />
                                ) : (
                                  <Bookmark className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="p-5">
                            {/* Verified Badge + Floor No. + Unit ID */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#E8F5EC] text-[#1E6F3D] text-xs font-bold">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#228B4E]" />
                                Verified by TLC
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#DEDAD2] text-[#111827] text-[10px] font-bold">
                                  Floor: {item.floorNumber}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-[#FDF4EF] border border-[#E86124]/30 text-[10px] font-mono font-extrabold text-[#C8531E]">
                                  {item.unitId}
                                </span>
                              </div>
                            </div>

                            {/* Clickable Project Name linking to Dedicated Project Page */}
                            <h4 className="mt-3 text-lg sm:text-xl font-extrabold text-[#111827] leading-snug">
                              <a
                                href={'/projects/' + item.projectSlug}
                                onClick={(e) => e.stopPropagation()}
                                className="hover:text-[#E86124] underline decoration-[#E86124]/35"
                              >
                                {item.projectName}
                              </a>{' '}
                              · {item.assetType}
                            </h4>

                            <p className="mt-1 text-xs sm:text-sm text-[#64748B] flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>
                                {item.location}, Pune · {item.possessionStatus}
                                {item.possessionIsStandard ? ' (Standard)' : ''}
                              </span>
                            </p>

                            {/* Dual Carpet & Built-Up Rate + Standard Fallback Box */}
                            <div className="mt-4 p-4 rounded-xl bg-[#F7F5F0] grid grid-cols-2 gap-4">
                              <div>
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] block">
                                  {item.isLease ? 'MONTHLY RENT' : 'ASKING PRICE'}
                                </span>
                                <span className="text-lg sm:text-xl font-extrabold text-[#111827] mt-0.5 block">
                                  {formatInrCompact(item.priceInr, item.isLease)}
                                  {item.priceIsStandard && (
                                    <span className="ml-1 text-[10px] font-bold text-slate-400">
                                      (Standard)
                                    </span>
                                  )}
                                </span>
                                {item.ratePerSqFt && (
                                  <span className="text-[11px] font-semibold text-[#374151] block mt-0.5">
                                    ₹{item.ratePerSqFt.toLocaleString('en-IN')}/sq.ft. carpet
                                  </span>
                                )}
                                {item.builtUpRatePerSqFt && (
                                  <span className="text-[11px] font-semibold text-[#64748B] block">
                                    ₹{item.builtUpRatePerSqFt.toLocaleString('en-IN')}/sq.ft. built-up
                                  </span>
                                )}
                              </div>

                              <div>
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] block">
                                  CARPET / BUILT-UP
                                </span>
                                <span className="text-lg sm:text-xl font-extrabold text-[#111827] mt-0.5 block">
                                  {item.carpetArea
                                    ? item.carpetArea.toLocaleString('en-IN') + ' sq.ft.'
                                    : 'Area on Request'}
                                </span>
                                {item.builtUpArea && (
                                  <span className="text-[11px] font-semibold text-[#64748B] block mt-0.5">
                                    {item.builtUpArea.toLocaleString('en-IN')} sq.ft. built-up
                                    {item.builtUpEstimated ? ' (Std ' + item.loadingPercent + '%)' : ''}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                              <span className="px-2.5 py-1 rounded-md bg-[#F7F5F0] text-[#374151] text-[11px] font-semibold">
                                {item.condition}
                              </span>
                              <span className="px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E5E2DC] text-[#1F2937] text-[11px] font-semibold">
                                {item.carParking}
                              </span>
                              {item.isLease && (
                                <span className="px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E5E2DC] text-[#1F2937] text-[11px] font-semibold">
                                  Deposit: {item.securityDeposit}
                                </span>
                              )}
                              {item.isPreLeased && item.yieldPct && (
                                <span className="px-2.5 py-1 rounded-md bg-[#E8F5EC] text-[#1E6F3D] text-[11px] font-extrabold">
                                  {item.yieldPct.toFixed(2)}% Gross Yield
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="px-5 pb-5 pt-3 border-t border-[#F0EDE6] space-y-2">
                          <div className="grid grid-cols-2 gap-2.5">
                            <a
                              href={'/property/' + encodeURIComponent(item.unitId)}
                              onClick={(e) => {
                                if (!currentUser && !isPrivilegedAdmin) {
                                  e.preventDefault();
                                  handlePropertyClick(item);
                                } else {
                                  e.stopPropagation();
                                }
                              }}
                              className="py-2.5 px-3 rounded-xl bg-white hover:bg-[#FAF8F5] text-[#111827] border border-[#DEDAD2] text-xs sm:text-sm font-bold transition inline-flex items-center justify-center gap-1.5"
                            >
                              {!currentUser && !isPrivilegedAdmin && (
                                <Lock className="w-3.5 h-3.5 text-[#E86124]" />
                              )}
                              <span>View details</span>
                            </a>

                            <a
                              href={buildWhatsAppUrl(item, currentUser)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="py-2.5 px-3 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-xs sm:text-sm font-bold text-center shadow-xs transition inline-flex items-center justify-center gap-1"
                            >
                              <span>Enquire / Visit</span>
                              <span>↗</span>
                            </a>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <a
                              href={'/projects/' + item.projectSlug}
                              onClick={(e) => e.stopPropagation()}
                              className="py-2 px-3 rounded-xl bg-[#FDF4EF] hover:bg-[#FBE6DA] text-[#C8531E] text-xs font-bold text-center transition"
                            >
                              All Units in Building →
                            </a>
                            <button
                              type="button"
                              onClick={(e) => handleCopyPropertyLink(item, e)}
                              className="py-2 px-3 rounded-xl bg-[#FAF8F5] hover:bg-[#F3F1EC] text-slate-700 border border-[#DEDAD2] text-xs font-bold text-center transition inline-flex items-center justify-center gap-1"
                            >
                              <Link2 className="w-3.5 h-3.5 text-[#E86124]" />
                              <span>Copy Link</span>
                            </button>
                          </div>
                        </div>
                      </article>

                      {idx === 1 && (
                        <div className="md:col-span-2 rounded-2xl bg-gradient-to-r from-[#111827] via-[#1E293B] to-[#111827] text-white p-6 sm:p-7 shadow-lg border border-slate-800">
                          {reqBannerSubmitted ? (
                            <div className="flex flex-wrap items-center justify-between gap-4">
                              <div className="flex items-center gap-3">
                                <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
                                <div>
                                  <h4 className="text-base sm:text-lg font-extrabold">
                                    Requirement Logged with TLC Advisory Desk
                                  </h4>
                                  <p className="text-xs text-slate-300 mt-0.5">
                                    We are curating 3 commercial spaces in{' '}
                                    {reqBannerForm.locality} and sending them to{' '}
                                    {reqBannerForm.phone} on WhatsApp.
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setReqBannerSubmitted(false)}
                                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold"
                              >
                                Submit Another Requirement
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-4">
                              <div>
                                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#F59E0B]">
                                  OFF-MARKET MANDATE DESK · PUNE
                                </span>
                                <h4 className="text-lg sm:text-xl font-extrabold mt-0.5">
                                  Looking for a specific floor plate, fit-out or pre-leased
                                  yield?
                                </h4>
                              </div>

                              <form
                                onSubmit={handleRequirementBannerSubmit}
                                className="grid grid-cols-1 sm:grid-cols-5 gap-2.5"
                              >
                                <input
                                  type="text"
                                  value={reqBannerForm.name}
                                  onChange={(e) =>
                                    setReqBannerForm({ ...reqBannerForm, name: e.target.value })
                                  }
                                  placeholder="Your Name *"
                                  className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-xs text-white placeholder-slate-300"
                                />
                                <input
                                  type="tel"
                                  value={reqBannerForm.phone}
                                  onChange={(e) =>
                                    setReqBannerForm({
                                      ...reqBannerForm,
                                      phone: e.target.value
                                    })
                                  }
                                  placeholder="WhatsApp Number *"
                                  className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-xs text-white placeholder-slate-300"
                                />
                                <select
                                  value={reqBannerForm.locality}
                                  onChange={(e) =>
                                    setReqBannerForm({
                                      ...reqBannerForm,
                                      locality: e.target.value
                                    })
                                  }
                                  className="px-3.5 py-2.5 rounded-xl bg-[#1E293B] border border-white/20 text-xs text-white"
                                >
                                  {PUNE_LOCALITIES.map((loc) => (
                                    <option key={loc} value={loc}>
                                      {loc}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="text"
                                  value={reqBannerForm.areaReq}
                                  onChange={(e) =>
                                    setReqBannerForm({
                                      ...reqBannerForm,
                                      areaReq: e.target.value
                                    })
                                  }
                                  placeholder="Area (e.g., 3,000 sq.ft.)"
                                  className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-xs text-white placeholder-slate-300"
                                />
                                <button
                                  type="submit"
                                  className="py-2.5 px-4 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-xs font-extrabold shadow transition"
                                >
                                  Get Options on WhatsApp →
                                </button>
                              </form>
                            </div>
                          )}
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            )}

            {displayedListings.length < filteredListings.length && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((limit) => limit + FREE_PREVIEW_LIMIT)}
                  className="rounded-xl bg-[#E86124] px-6 py-3 text-sm font-bold text-white hover:bg-[#D45319]"
                >
                  Show more properties ({filteredListings.length - displayedListings.length} remaining)
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    </>
  ) : (
    /* ADMIN CONSOLE */
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {!isAdminUnlocked ? (
        <div className="max-w-md mx-auto my-8 rounded-2xl bg-white border border-[#E5E2DC] p-7 shadow-xl">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF0E9] border border-[#E86124]/30 flex items-center justify-center text-[#E86124] mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-extrabold text-[#111827] text-center mt-4">
            TLC Admin Console
          </h2>
          <p className="text-xs text-[#64748B] text-center mt-1.5">
            Enter your Admin PIN (Default: <strong className="text-[#E86124]">2026</strong>).
          </p>

          <form onSubmit={handleUnlockAdmin} className="mt-5 space-y-4">
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPinValue ? 'text' : 'password'}
                value={pinEntry}
                onChange={(e) => {
                  setPinEntry(e.target.value);
                  setPinError('');
                }}
                placeholder="Enter PIN (2026)"
                autoFocus
                className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white border border-[#DEDAD2] text-sm text-[#111827] tracking-widest"
              />
              <button
                type="button"
                onClick={() => setShowPinValue(!showPinValue)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
              >
                {showPinValue ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {pinError && <p className="text-xs text-rose-600">{pinError}</p>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white font-bold text-sm shadow transition"
            >
              Unlock Admin Workspace
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E5E2DC]">
            <div>
              <h2 className="text-2xl font-extrabold text-[#111827]">
                TLC Master Control Center
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Manage Commercial Inventory, Needs Completion Alerts, and Captured Leads.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => openAddModal('Commercial Lease Inventory')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-xs font-bold shadow"
              >
                <Plus className="w-4 h-4" />
                <span>Add Property</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => {
                setAdminSubTab('inventory');
                setAdminStatusFilter('all');
              }}
              className={
                'px-4 py-2 rounded-xl text-xs font-bold border ' +
                (adminSubTab === 'inventory' && adminStatusFilter === 'all'
                  ? 'bg-[#FDF4EF] border-[#E86124] text-[#111827]'
                  : 'bg-white border-[#E5E2DC]')
              }
            >
              All Inventory ({allRecords.length})
            </button>
            <button
              onClick={() => {
                setAdminSubTab('inventory');
                setAdminStatusFilter('needs-completion');
              }}
              className={
                'px-4 py-2 rounded-xl text-xs font-bold border ' +
                (adminSubTab === 'inventory' && adminStatusFilter === 'needs-completion'
                  ? 'bg-amber-50 border-amber-500 text-amber-900'
                  : 'bg-white border-[#E5E2DC]')
              }
            >
              Needs Completion ({adminStats.needsCompletionCount})
            </button>
            <button
              onClick={() => setAdminSubTab('leads')}
              className={
                'px-4 py-2 rounded-xl text-xs font-bold border ' +
                (adminSubTab === 'leads'
                  ? 'bg-[#FDF4EF] border-[#E86124] text-[#111827]'
                  : 'bg-white border-[#E5E2DC]')
              }
            >
              Captured Leads ({capturedLeads.length})
            </button>
          </div>

          {adminSubTab === 'inventory' && (
            <div className="rounded-2xl bg-white border border-[#E5E2DC] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F3F1EC] border-b border-[#E5E2DC] text-[11px] font-extrabold uppercase text-[#64748B]">
                    <th className="py-3 px-4">Unit / Floor</th>
                    <th className="py-3 px-4">Project &amp; Locality</th>
                    <th className="py-3 px-4">Quoting &amp; Area</th>
                    <th className="py-3 px-4">Completion Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E2DC] text-xs sm:text-sm">
                  {filteredAdminRecords.map((item) => {
                    const needsData =
                      item.priceIsStandard || item.areaIsStandard || !item.imageUrl;
                    return (
                      <tr key={item.id} className="hover:bg-[#FAF8F5]">
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-[#C8531E] block">
                            {item.unitId}
                          </span>
                          <span className="text-[11px] text-slate-500">{item.floorNumber}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-[#111827] block">
                            {item.projectName}
                          </span>
                          <span className="text-xs text-[#64748B]">{item.location}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-emerald-700 block">
                            {formatInrCompact(item.priceInr, item.isLease)}
                          </span>
                          <span className="text-xs text-[#64748B]">
                            {item.carpetArea
                              ? item.carpetArea.toLocaleString('en-IN') + ' sq.ft.'
                              : 'Area on Request'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {needsData ? (
                            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                              Needs Completion (Standard Defaults)
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                              Complete
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right space-x-1.5">
                          <button
                            onClick={() => openEditModal(item)}
                            className="p-1.5 rounded-lg bg-[#FAF8F5] border border-[#DEDAD2]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleQuickArchiveToggle(item)}
                            className="p-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteConfirmItem(item)}
                            className="p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {adminSubTab === 'leads' && (
            <div className="rounded-2xl bg-white border border-[#E5E2DC] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F3F1EC] border-b border-[#E5E2DC] text-[11px] font-extrabold uppercase text-[#64748B]">
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Name &amp; Contact</th>
                    <th className="py-3 px-4">Trigger &amp; Intent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E2DC] text-xs">
                  {capturedLeads.map((lead) => (
                    <tr key={lead.id}>
                      <td className="py-3 px-4 font-bold">{lead.role}</td>
                      <td className="py-3 px-4">
                        {lead.name} · {lead.phone}
                      </td>
                      <td className="py-3 px-4">{lead.intentSummary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </main>
  )}

  {/* Footer */}
  <footer className="mt-16 bg-[#ECEAE4] border-t border-[#E2DFD7] text-[#4B5563]">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-3 gap-8">
      <div>
        <div className="flex items-center gap-2.5 text-[#111827] font-extrabold text-sm tracking-wide">
          <span className="px-2 py-0.5 rounded bg-[#E86124] text-white text-xs font-extrabold">
            TLC
          </span>
          <span>THE LEASING COMPANY</span>
        </div>
        <p className="mt-3 text-xs leading-relaxed">
          Pune&apos;s commercial real estate advisory across Grade-A IT office leasing,
          high-street retail, and pre-leased institutional assets.
        </p>
      </div>
      <div>
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#C8531E]">
          Micro-Markets Covered
        </h4>
        <ul className="mt-3 space-y-1.5 text-xs">
          <li>Kharadi · EON IT Park · World Trade Center</li>
          <li>Viman Nagar · Kalyani Nagar · Koregaon Park</li>
          <li>Magarpatta City · Hadapsar · Yerwada</li>
          <li>Baner · Balewadi High Street · Hinjawadi</li>
        </ul>
      </div>
      <div>
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#C8531E]">
          Direct Advisory Desk
        </h4>
        <p className="mt-3 text-xs text-[#111827] font-bold">
          Pawan S. Thorat Patil — Founder &amp; Director
        </p>
        <div className="mt-2 flex flex-col gap-1.5 text-xs">
          <a
            href={'https://wa.me/' + WHATSAPP_NUMBER}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#C8531E] hover:underline font-bold inline-flex items-center gap-1.5"
          >
            <MessageSquare className="w-3.5 h-3.5" /> WhatsApp / Call: +91 9766880099
          </a>
          <span>Email: Pawan@theleasingcompany.in</span>
        </div>
      </div>
    </div>
  </footer>

  {/* Login Gate Modal */}
  {isAuthModalOpen && (
    <div
      onClick={() => setIsAuthModalOpen(false)}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-white border border-[#E5E2DC] shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 bg-[#ECEAE4] border-b border-[#E2DFD7] flex items-center justify-between">
          <h3 className="text-base font-extrabold text-[#111827]">
            {gateTriggerContext.reason}
          </h3>
          <button onClick={() => setIsAuthModalOpen(false)}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleCompleteGateRegistration} className="p-6 space-y-3">
          {regError && <p className="text-xs text-rose-600 font-bold">{regError}</p>}
          <div className="grid grid-cols-3 gap-2">
            {['Client', 'Owner', 'Broker'].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRegRole(r)}
                className={
                  'p-2 rounded-xl border text-xs font-extrabold ' +
                  (regRole === r ? 'bg-[#FDF4EF] border-[#E86124]' : 'border-[#DEDAD2]')
                }
              >
                {r}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={regName}
            onChange={(e) => setRegName(e.target.value)}
            placeholder="Full Name *"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEDAD2] text-xs"
          />
          <input
            type="tel"
            value={regPhone}
            onChange={(e) => setRegPhone(e.target.value)}
            placeholder="10-Digit WhatsApp Number *"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEDAD2] text-xs"
          />
          <input
            type="email"
            value={regEmail}
            onChange={(e) => setRegEmail(e.target.value)}
            placeholder="Email (Optional)"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEDAD2] text-xs"
          />
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-[#E86124] text-white font-extrabold text-sm"
          >
            Unlock Full Inventory →
          </button>
        </form>
      </div>
    </div>
  )}

  {/* Feed URL Settings Modal */}
  {isSettingsOpen && (
    <div
      onClick={() => setIsSettingsOpen(false)}
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-white border border-[#E5E2DC] p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-[#111827]">
            TLC Master Sheet Feed Endpoint
          </h3>
          <button onClick={() => setIsSettingsOpen(false)}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSaveFeedUrl} className="space-y-3">
          <textarea
            rows={2}
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            className="w-full p-3 rounded-xl border border-[#DEDAD2] text-xs font-mono"
          />
          <div className="flex justify-between">
            <button
              type="button"
              onClick={handleResetDefaultUrl}
              className="px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs font-bold"
            >
              Use Default (/api/public-properties)
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#E86124] text-white text-xs font-bold"
            >
              Save &amp; Sync
            </button>
          </div>
        </form>
      </div>
    </div>
  )}
</div>


);
}


### Final Verification Checklist Once File 6 Commits & Vercel Turns Green:
1. Open your Vercel preview URL (and **`https://www.theleasingcompany.in/`** after merging PR #7 to `main`) in an **Incognito mobile browser**.
2. Verify all eligible commercial units load immediately with **Floor No. + Unit ID**, **dual Carpet & Built-Up ₹/sq.ft. rates**, and `Standard` tags where optional fields were left blank.
3. Tap any **Building / Project Name** to verify its dedicated **`/projects/[slug]`** page opens with specs + all units inside that building, and paste a **`/property/[unitId]`** URL into WhatsApp to verify the rich thumbnail preview!

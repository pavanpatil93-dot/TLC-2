```react
"use client";
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search,
  MapPin,
  Building2,
  Home,
  CheckCircle2,
  Phone,
  MessageSquare,
  SlidersHorizontal,
  RefreshCw,
  Settings,
  X,
  ArrowUpDown,
  Bookmark,
  BookmarkCheck,
  Sparkles,
  Calendar,
  TrendingUp,
  Layers,
  Maximize2,
  ExternalLink,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  Info,
  AlertCircle,
  Lock,
  Unlock,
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
  LayoutDashboard,
  Globe,
  RotateCcw,
  LogIn,
  LogOut,
  UserCheck,
  Users,
  Send,
  FileCheck2,
  Clock,
  Building,
  UserPlus,
  CheckCircle,
  Image as ImageIcon,
  FileText,
  FolderOpen,
  Star,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  Scale,
  Car,
  Briefcase,
  IndianRupee,
  Calculator,
  Sparkle,
  ClipboardCheck,
  Link2
} from 'lucide-react';

// Default Google Apps Script endpoint
const DEFAULT_FEED_URL =
  'https://script.googleusercontent.com/macros/echo?user_content_key=AUkAhnR-qnslqOkuiGIVB4FrESMjXIxRbHqAsEI7c3qAFeYIcG_3wyQ954pMU7f_VNtjS4u1ZxhLuyV6D1fwxFFsh1WGrs2onDoPipE90_0SsD1tP-x09PgdSV1a0ztIgkYmWJYFxRcaPRKOKW3KsOAXcui3qmXMzcPa4YwI8IyxuPfNnugng_XA80-06ozaYh5Ee8P9hC7A1QF9uC23rmsLypY1LBWdFyjCfUln4C6Pfrnj4WGhnLktC9jzEn5I-jGpTe5DHSkvcB8nr4i_z3ShF0WRh9Of20K4DKULE0tH&lib=MivvmRey8rtJxZVsFg5NSrTQpKUrsqyHt';

const DRIVE_MEDIA_FOLDER_ID = '1OQl0JShcCAwAFtzto6zrPGVP9ssifl5U';
const MASTER_SPREADSHEET_ID = '1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';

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
const FREE_PREVIEW_LIMIT = 4;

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

const PUNE_ZONES = ['East Pune', 'West Pune', 'Central Pune', 'North Pune', 'South Pune'];

// Convert Google Drive share links or Drive File IDs into direct embeddable image / PDF URLs
function normalizeImageUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  const firstUrl = url.split(/[\n,]+/)[0].trim();
  if (/^[a-zA-Z0-9_-]{25,}$/.test(firstUrl)) {
    return `https://lh3.googleusercontent.com/d/${firstUrl}=w1400`;
  }
  const driveFileMatch = firstUrl.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveFileMatch) {
    return `https://lh3.googleusercontent.com/d/${driveFileMatch[1]}=w1400`;
  }
  const driveOpenMatch = firstUrl.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (driveOpenMatch) {
    return `https://lh3.googleusercontent.com/d/${driveOpenMatch[1]}=w1400`;
  }
  const driveUcMatch = firstUrl.match(/drive\.google\.com\/uc\?.*?id=([a-zA-Z0-9_-]+)/);
  if (driveUcMatch) {
    return `https://lh3.googleusercontent.com/d/${driveUcMatch[1]}=w1400`;
  }
  return firstUrl;
}

function extractDriveFileId(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (/^[a-zA-Z0-9_-]{25,}$/.test(str)) return str;
  const match =
    str.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/) ||
    str.match(/[?&]id=([a-zA-Z0-9_-]+)/) ||
    str.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : '';
}

// Verified project documents existing in TLC1_Property_Media (No dummy units)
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
    mediaId: 'MED-CP0415-CS',
    unitId: '',
    projectId: 'CP-0415',
    mediaType: 'Confidential_Document',
    originalFilename: 'CP-0415 Showroom Cost Sheet.xlsx',
    driveFileId: '',
    driveUrl: '',
    storagePath: 'Projects/CP-0415/Confidential_Documents/CP-0415_Showroom_Cost_Sheet.xlsx',
    websiteImageUrl: '',
    isCover: false,
    displayOrder: 99,
    altText: 'Internal Showroom Cost Sheet (Strictly Confidential)',
    visibility: 'Confidential',
    uploadDate: '2026-11-25',
    publicationStatus: 'Internal Only',
    isProjectFallback: false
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

const UNIFIED_APPS_SCRIPT_SNIPPET = `/**
 * UNIFIED TLC APPS SCRIPT:
 * 1. Syncs approved public media from TLC1_Property_Media (1OQl0JShcCAwAFtzto6zrPGVP9ssifl5U)
 *    into the "Property Media Registry" tab without making the parent folder public.
 * 2. Captures Website Leads & User Logins (Clients, Owners, Brokers) into "Website Leads & Users".
 * 3. Handles Admin CRUD & Partner Property Approvals in TLC Master Sheet.
 */
const TLC_MEDIA_FOLDER_ID = "1OQl0JShcCAwAFtzto6zrPGVP9ssifl5U";

function syncApprovedDriveMediaToRegistry() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let regSheet = ss.getSheetByName("Property Media Registry");
  if (!regSheet) {
    regSheet = ss.insertSheet("Property Media Registry");
    regSheet.appendRow([
      "Media ID", "Unit ID", "Project ID", "Media Type", "Original Filename",
      "Google Drive File ID", "Google Drive URL", "Storage Path", "Website Image URL",
      "Cover Image Flag", "Display Order", "SEO Alt Text", "Visibility",
      "Upload Date", "Publication Status"
    ]);
  }
  const existingData = regSheet.getDataRange().getValues();
  const knownFileIds = new Set(existingData.slice(1).map(r => String(r[5] || "").trim()));
  const rootFolder = DriveApp.getFolderById(TLC_MEDIA_FOLDER_ID);

  function scanFolder(folder, pathPrefix, unitId, projectId) {
    const files = folder.getFiles();
    while (files.hasNext()) {
      const file = files.next();
      const fileId = file.getId();
      if (knownFileIds.has(fileId)) continue;
      const name = file.getName();
      const lower = name.toLowerCase();
      const isConfidential = pathPrefix.indexOf("Confidential") !== -1 || lower.indexOf("cost sheet") !== -1 || lower.indexOf("agreement") !== -1;
      const mediaType = lower.endsWith(".pdf") ? (lower.indexOf("floor") !== -1 ? "Floor_Plan" : "Public_Brochure") : "Photo";
      const visibility = isConfidential ? "Confidential" : "Public";
      const status = isConfidential ? "Internal Only" : "Pending Review";
      const webUrl = !isConfidential && mediaType === "Photo" ? "https://lh3.googleusercontent.com/d/" + fileId + "=w1400" : file.getUrl();

      regSheet.appendRow([
        "MED-" + fileId.slice(0, 6).toUpperCase(),
        unitId,
        projectId,
        mediaType,
        name,
        fileId,
        file.getUrl(),
        pathPrefix + "/" + name,
        webUrl,
        "No",
        10,
        name.replace(/\\.[^.]+$/, ""),
        visibility,
        new Date().toISOString().slice(0, 10),
        status
      ]);
      knownFileIds.add(fileId);
    }
    const subs = folder.getFolders();
    while (subs.hasNext()) {
      const sub = subs.next();
      const subName = sub.getName();
      const nextUnit = /^(CL|CR|CLI|CRI)-/i.test(subName) ? subName : unitId;
      const nextProj = /^CP-/i.test(subName) ? subName : projectId;
      scanFolder(sub, pathPrefix ? pathPrefix + "/" + subName : subName, nextUnit, nextProj);
    }
  }
  scanFolder(rootFolder, "", "", "");
}

function handleWebsitePost(e) {
  if (!e || !e.postData || !e.postData.contents) return null;
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return null; }
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  if (body.websiteLeadCapture) {
    let leadSheet = ss.getSheetByName("Website Leads & Users");
    if (!leadSheet) {
      leadSheet = ss.insertSheet("Website Leads & Users");
      leadSheet.appendRow([
        "Timestamp", "User Role", "Full Name", "WhatsApp / Mobile", "Email",
        "Company / RERA", "Trigger Action", "Property / Search Intent", "Alert Opt-In"
      ]);
    }
    const lead = body.lead || {};
    leadSheet.appendRow([
      new Date().toISOString(),
      lead.role || "Client",
      lead.name || "",
      lead.phone || "",
      lead.email || "",
      lead.companyOrRera || "",
      lead.triggerReason || "",
      lead.intentSummary || "",
      lead.whatsappAlerts ? "Yes" : "No"
    ]);
    return ContentService.createTextOutput(JSON.stringify({ ok: true, leadCaptured: true }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  return null;
}`;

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
  const match = cleaned.match(/^(\d+(?:\.\d+)?)(k|l|lac|lakh|lakhs|cr|crore|crores)?$/);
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
  if (isRent) {
    if (amount >= 100000) {
      return `₹${(amount / 100000).toFixed(2).replace(/\.00$/, '')} L / mo`;
    }
    return `₹${amount.toLocaleString('en-IN')} / mo`;
  }
  if (amount >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2).replace(/\.00$/, '')} Cr`;
  }
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2).replace(/\.00$/, '')} L`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}

function formatInrExact(amount) {
  if (!amount || amount <= 0) return '';
  return `₹${amount.toLocaleString('en-IN')}`;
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

function isListingPublicEligible(item) {
  if (!item || isDummyOrTestRecord(item)) return false;
  if (!item.isCommercial || item.isUnderConstruction) return false;
  if (['residential-uc', 'residential-resale', 'residential-rental'].includes(item.categoryKey)) {
    return false;
  }
  const inv = String(item.inventoryStatus || 'Available').trim().toLowerCase();
  const ver = String(item.verificationStatus || 'Confirmed / Verified').trim().toLowerCase();
  const dup = String(item.duplicateCheck || 'Clear').trim().toLowerCase();
  const invOk = ['available', 'available - verified', 'available - pre-leased'].includes(inv);
  const verOk = ['confirmed / verified', 'verified', 'verified confirmed'].includes(ver);
  const dupOk = !dup || dup === 'clear';
  return invOk && verOk && dupOk && Boolean(item.priceInr) && Boolean(item.carpetArea);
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
  const carpetArea = parseNumeric(base.carpetArea);
  const builtUpArea = parseNumeric(base.builtUpArea);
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

  const ratePerSqFt = priceInr && carpetArea ? Math.round(priceInr / carpetArea) : null;

  return {
    ...base,
    id: `${tab}:${base.unitId}`,
    tab,
    projectId: String(base.projectId || '').trim(),
    isLease,
    isCommercial,
    isUnderConstruction,
    isPreLeased,
    priceInr,
    carpetArea,
    builtUpArea,
    currentMonthlyRent,
    yieldPct,
    ratePerSqFt,
    categoryKey,
    categoryLabel,
    armLabel,
    constructionStage: base.constructionStage || '',
    targetPossessionDate: base.targetPossessionDate || '',
    workstations: String(base.workstations || '').trim(),
    cabins: String(base.cabins || '').trim(),
    meetingRooms: String(base.meetingRooms || '').trim(),
    pantry: String(base.pantry || '').trim(),
    buildingGrade: String(base.buildingGrade || '').trim(),
    floorNumber: String(base.floorNumber || '').trim(),
    carParking: String(base.carParking || '').trim(),
    retailFrontage: String(base.retailFrontage || '').trim(),
    securityDeposit: String(base.securityDeposit || '').trim(),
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
  const unitId = String(raw['Unit ID'] || `TLC-${index + 1}`).trim();
  const projectId = String(raw['Project ID'] || '').trim();
  const rawTitle =
    raw['Project / Building Name'] ||
    raw['Project Name'] ||
    raw['Society / Project Name'] ||
    'Verified Property';
  const projectName = String(rawTitle).trim();

  const location = String(raw['Location'] || 'Pune').trim();
  const zone = String(raw['Pune Zone / Region'] || 'East Pune').trim();
  const assetType = String(raw['Asset Type'] || raw['Configuration'] || 'Commercial Space').trim();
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
    floorNumber: String(raw['Floor Number'] || '').trim(),
    carParking: String(raw['Car Parking'] || '').trim(),
    retailFrontage: String(raw['Retail Frontage'] || '').trim(),
    securityDeposit: String(raw['Security Deposit'] || '').trim(),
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
    ownerPhone: String(raw['Owner / Developer Phone'] || raw['Contact Phone'] |

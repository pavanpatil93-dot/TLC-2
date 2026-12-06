// @ts-nocheck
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
import { authenticatedFetch } from '../lib/auth-client';
import { AdminPhotoPicker } from '../components/admin-photo-picker';
import { GeraImperiumAlphaGuide } from '../components/gera-imperium-alpha-guide';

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
    inventoryStatus: String(raw['Inventory Status'] || 'Availability to Confirm').trim(),
    verificationStatus: String(raw['Verification Status'] || 'Availability to Confirm').trim(),
    duplicateCheck: String(raw['Duplicate Check'] || 'Review required').trim(),
    ownerName: String(raw['Owner / Developer Name'] || raw['Contact Person'] || raw['Contact Name'] || '').trim(),
    brokerName: String(raw['Broker Name'] || raw['Broker / Agency'] || '').trim(),
    brokerPhone: String(raw['Broker Phone'] || raw['Broker Contact'] || '').trim(),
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
      alt: m.altText || `${listing.projectName} — ${listing.unitId}`,
      label: 'Actual Unit Photo'
    }));
    sourceType = 'unit';
  }
  if (listing.imageUrl) {
    const coverUrl = normalizeImageUrl(listing.imageUrl);
    photos = [
      {
        url: coverUrl,
        alt: `${listing.projectName} — ${listing.unitId}`,
        label: 'Verified Unit Photo'
      },
      ...photos.filter((photo) => photo.url !== coverUrl)
    ];
    sourceType = 'direct-field';
  } else if (photos.length === 0 && projectPhotos.length > 0) {
    photos = projectPhotos.map((m) => ({
      url: normalizeImageUrl(m.websiteImageUrl),
      alt: m.altText || `${listing.projectName} Representative Image`,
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
  while (existingIds.has(`${prefix}-${num}`)) {
    num += 1;
  }
  return `${prefix}-${num}`;
}

function buildPropertyDeepLink(unitId, isBrokerUnbranded = false) {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://theleasingcompany.in';
  const params = new URLSearchParams();
  params.set('unit', unitId);
  if (isBrokerUnbranded) params.set('mode', 'partner');
  return `${origin}/?${params.toString()}`;
}

function buildWhatsAppUrl(listing, user = null) {
  const priceText = `${formatInrCompact(listing.priceInr, listing.isLease)} (${formatInrExact(
    listing.priceInr
  )})`;
  const areaText = listing.carpetArea
    ? `${listing.carpetArea.toLocaleString('en-IN')} Sq Ft Carpet`
    : 'Area on Request';

  const roleHeader =
    user?.role === 'Broker'
      ? `Hello The Leasing Company, I am a Channel Partner / Broker requesting side-by-side inspection details for:`
      : `Hello The Leasing Company, I am interested in the following verified property:`;

  const message = [
    roleHeader,
    ``,
    `• *Unit ID:* ${listing.unitId}${listing.projectId ? ` (${listing.projectId})` : ''}`,
    `• *Project:* ${listing.projectName}`,
    `• *Location:* ${listing.location} (${listing.zone})`,
    `• *Category:* ${listing.categoryLabel} — ${listing.assetType}`,
    `• *Area:* ${areaText}`,
    `• *Quoting:* ${priceText}`,
    user?.name ? `• *Registered Name:* ${user.name} (${user.role || 'Client'})` : '',
    ``,
    `Property Link: ${buildPropertyDeepLink(listing.unitId, false)}`,
    `Please share complete details and availability for a site visit.`
  ]
    .filter(Boolean)
    .join('\n');

  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

function buildBulkWhatsAppUrl(listings) {
  const lines = [
    `Hello The Leasing Company,`,
    `I have shortlisted ${listings.length} verified properties from theleasingcompany.in:`,
    ``
  ];
  listings.forEach((item, idx) => {
    lines.push(
      `${idx + 1}. *${item.projectName}* (${item.location}) — ${item.assetType} | ${
        item.carpetArea ? item.carpetArea.toLocaleString('en-IN') + ' Sq Ft' : ''
      } | ${formatInrCompact(item.priceInr, item.isLease)} [ID: ${item.unitId}]`
    );
  });
  lines.push(``, `Please share further details and coordinate site visits.`);
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function buildBrokerGroupBroadcastUrl(listings, unbrandedForClient = false, includePublicLink = true) {
  const items = Array.isArray(listings) ? listings : [listings];
  const header = unbrandedForClient
    ? `*COMMERCIAL PROPERTY OPTION — PUNE*`
    : items.length === 1
    ? `*VERIFIED MANDATE AVAILABLE — PUNE*\n_(Direct Mandate via The Leasing Company — Side-by-Side Co-Broking Welcome)_`
    : `*VERIFIED PUNE INVENTORY LIST (${items.length} UNITS)*\n_(Direct Mandates via The Leasing Company — Co-Broking Welcome)_`;

  const body = items.map((item, idx) => {
    const prefix = items.length > 1 ? `*${idx + 1}. ` : `*`;
    const priceStr = formatInrCompact(item.priceInr, item.isLease);
    const areaStr = item.carpetArea
      ? `${item.carpetArea.toLocaleString('en-IN')} sq.ft. Carpet`
      : 'Area on Request';
    const yieldStr = item.isPreLeased && item.yieldPct ? ` | Yield: ${item.yieldPct}%` : '';
    const condStr = item.condition ? ` | ${item.condition}` : '';
    const seatingStr = item.workstations
      ? `\n• Layout: ${item.workstations} WS, ${item.cabins || 0} Cabins`
      : '';
    return [
      `${prefix}${item.projectName}* (${item.location}, ${item.zone})`,
      `• Type: ${item.categoryLabel} — ${item.assetType}${condStr}`,
      `• Area: ${areaStr}`,
      `• Quoting: ${priceStr}${yieldStr}${seatingStr}`,
      !includePublicLink
        ? '• Availability: Please confirm before arranging a visit'
        : unbrandedForClient
        ? `• Preview: ${buildPropertyDeepLink(item.unitId, true)}`
        : `• Ref ID: ${item.unitId} | Preview: ${buildPropertyDeepLink(item.unitId, false)}`
    ]
      .filter(Boolean)
      .join('\n');
  });

  const footer = unbrandedForClient
    ? `\nLet me know if you would like to schedule a site inspection.`
    : [
        ``,
        `Browse full live inventory: https://theleasingcompany.in`,
        `Call / WhatsApp for inspection & exact floor: +91 9766880099`
      ].join('\n');

  return `https://wa.me/?text=${encodeURIComponent([header, ``, body.join('\n\n'), footer].join('\n'))}`;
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
    retailFrontage: '',
    securityDeposit: '6 Months',
    lockInPeriod: '36 Months',
    escalation: '5% / yr',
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
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!document.getElementById('tlc-tailwind-cdn')) {
      const script = document.createElement('script');
      script.id = 'tlc-tailwind-cdn';
      script.src = 'https://cdn.tailwindcss.com';
      document.head.appendChild(script);
    }
  }, []);

  const [feedUrl, setFeedUrl] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_URL_KEY) || DEFAULT_FEED_URL;
    } catch {
      return DEFAULT_FEED_URL;
    }
  });
  const [urlInput, setUrlInput] = useState(feedUrl);

  // Zero dummy properties: initializes clean and loads strictly from TLC Master Sheet or Admin additions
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
  const [staffInventory, setStaffInventory] = useState(null);
  const [staffInventoryNote, setStaffInventoryNote] = useState('');
  const [staffCanEdit, setStaffCanEdit] = useState(false);
  const [staffCanPublish, setStaffCanPublish] = useState(false);
  const [pendingAvailabilityId, setPendingAvailabilityId] = useState(null);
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

  // Admin Filters & Modals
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

  // Unified 4-Role User Session (Admin / Client / Owner / Broker)
  const [googleClientId, setGoogleClientId] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_GOOGLE_CLIENT_ID_KEY) || '';
    } catch {
      return '';
    }
  });
  const [allowedAdminEmails, setAllowedAdminEmails] = useState(() => {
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

  // Progressive Lead-Capture Gate Modal State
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

  // Pagination Unlock State
  const [unlockedFullCatalog, setUnlockedFullCatalog] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(FREE_PREVIEW_LIMIT);

  // Owner & Broker Property Submission Portal State (3-Step Wizard)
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
    securityDeposit: '6 Months',
    lockInPeriod: '36 Months',
    escalation: '5% / yr',
    photoDriveUrl: '',
    floorPlanDriveUrl: '',
    notes: ''
  }));

  // Side-by-Side Comparison Tray State
  const [compareIds, setCompareIds] = useState([]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);

  // Inline Requirement Callback Banner State
  const [reqBannerForm, setReqBannerForm] = useState({
    name: '',
    phone: '',
    locality: 'Kharadi',
    transaction: 'Commercial Lease',
    areaReq: '2,000 - 4,000 sq.ft.',
    budgetReq: ''
  });
  const [reqBannerSubmitted, setReqBannerSubmitted] = useState(false);

  // Pre-Leased Yield & Appreciation Estimator State
  const [roiHorizonYears, setRoiHorizonYears] = useState(5);
  const [roiAppreciationPct, setRoiAppreciationPct] = useState(6);

  const [editingOriginalId, setEditingOriginalId] = useState(null);
  const [formState, setFormState] = useState(() => getEmptyFormState());
  const [formError, setFormError] = useState('');
  const [isSavingRecord, setIsSavingRecord] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoPending, setPhotoPending] = useState(false);
  const [deleteConfirmItem, setDeleteConfirmItem] = useState(null);
  const [isScriptModalOpen, setIsScriptModalOpen] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  // Public Filter States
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

  // Public UI Drawers & Lightbox Modals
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
    const link = buildPropertyDeepLink(item.unitId, currentUser?.role === 'Broker');
    try {
      await navigator.clipboard.writeText(link);
      showToast(`Copied WhatsApp preview link for ${item.projectName} (${item.unitId})!`);
    } catch {
      showToast(link);
    }
  };

  // Fetch live inventory from Google Apps Script endpoint
  const fetchLiveListings = useCallback(async (targetUrl) => {
    if (!targetUrl) return;
    setFeedStatus('loading');
    setStatusNote('Syncing live TLC Master Sheet...');
    try {
      const res = await fetch(targetUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
          .map((r, i) => ({ ...normalizeListing(r, i), ownerName: '', ownerPhone: '', brokerName: '', brokerPhone: '', internalRemarks: '' }))
          .filter((item) => !isDummyOrTestRecord(item));
        setAllRecords(normalized);
        setFeedStatus('live');
        setStatusNote(`Synced ${normalized.length} verified records from TLC Master Sheet`);
      } else {
        setFeedStatus('empty');
        setStatusNote('Connected to TLC Master Sheet — Awaiting Live Inventory');
      }
    } catch {
      setFeedStatus('offline');
      setStatusNote('Configure permanent /exec?public=1 Feed URL to sync live sheet');
    }
  }, []);

  useEffect(() => {
    fetchLiveListings(feedUrl);
  }, [feedUrl, fetchLiveListings]);

  const loadStaffInventory = useCallback(async () => {
    setStaffInventoryNote('Loading Master Sheet…');
    try {
      const response = await authenticatedFetch('/api/v1/admin/master-inventory');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Staff inventory is unavailable.');
      const unitCounts = new Map();
      for (const row of data.listings) {
        const key = `${row.tab}:${String(row['Unit ID'] || '').toLowerCase()}`;
        unitCounts.set(key, (unitCounts.get(key) || 0) + 1);
      }
      setStaffInventory(data.listings.map((row, index) => {
        const listing = normalizeListing({
          ...row,
          'Inventory Status': row['Inventory Status'] || 'Availability to Confirm',
          'Verification Status': row['Verification Status'] || 'Availability to Confirm',
          'Duplicate Check': row['Duplicate Check'] || 'Review required'
        }, index);
        const key = `${row.tab}:${String(row['Unit ID'] || '').toLowerCase()}`;
        const invalidSheetId = !row['Unit ID'] || unitCounts.get(key) > 1;
        return invalidSheetId
          ? { ...listing, id: `${row.tab}:row-${row.sheetRow}`, invalidSheetId: true }
          : listing;
      }));
      setStaffCanEdit(data.canEdit === true);
      setStaffCanPublish(data.canPublish === true);
      setStaffInventoryNote('');
    } catch (error) {
      setStaffInventory(null);
      setStaffCanEdit(false);
      setStaffCanPublish(false);
      const reason = error instanceof Error ? error.message : '';
      setStaffInventoryNote(
        reason === 'LOGIN_REQUIRED' ? 'Sign in with your staff account to see all Master Sheet rows and private contacts.'
          : reason === 'IDENTITY_PROVIDER_NOT_CONFIGURED' ? 'Staff sign-in is unavailable on this deployment.'
          : reason || 'Staff inventory is unavailable.'
      );
    }
  }, []);

  useEffect(() => {
    if (activeView === 'admin' && isAdminUnlocked) void loadStaffInventory();
    else {
      setStaffInventory(null);
      setStaffCanEdit(false);
      setStaffCanPublish(false);
    }
  }, [activeView, isAdminUnlocked, loadStaffInventory]);

  // Handle ?unit= deep link when shared via WhatsApp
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

  // Push Admin or Partner mutations back to Google Apps Script
  const pushAdminMutationToAppsScript = useCallback(
    async (action, listing) => {
      const isPermanentExec =
        feedUrl.includes('script.google.com/macros/s/') && feedUrl.includes('/exec');
      if (!isPermanentExec) return false;
      try {
        const cleanEndpoint = feedUrl.split('?')[0];
        const response = await fetch(cleanEndpoint, {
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
        const result = await response.json();
        return response.ok && (result?.ok === true || result?.success === true);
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
        id: `LEAD-${Date.now()}`,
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
            intentSummary: `Category: ${activeCategory}, Locality: ${selectedLocation}`,
            whatsappAlerts: regWhatsappAlerts
          });
          setIsAuthModalOpen(false);
          executePendingGateAction(gateTriggerContext.pendingAction, userObj);
          showToast(`Welcome ${userObj.name}! Signed in as ${role}.`);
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

  useEffect(() => {
    if (!isAuthModalOpen || !gisReady || !window.google?.accounts?.id) return;
    const container = document.getElementById('tlc-google-signin-btn');
    if (container) {
      container.innerHTML = '';
      window.google.accounts.id.renderButton(container, {
        theme: 'outline',
        size: 'large',
        width: 340,
        text: 'continue_with'
      });
    }
  }, [isAuthModalOpen, gisReady]);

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

    const intentParts = [
      gateTriggerContext.pendingAction?.item
        ? `Viewed Unit: ${gateTriggerContext.pendingAction.item.unitId} (${gateTriggerContext.pendingAction.item.projectName})`
        : '',
      activeCategory !== 'all' ? `Category: ${activeCategory}` : '',
      selectedLocation !== 'all' ? `Locality: ${selectedLocation}` : '',
      budgetPreset !== 'all' ? `Budget: ${budgetPreset}` : ''
    ]
      .filter(Boolean)
      .join(' | ');

    await recordLeadAndIntent({
      role: assignedRole,
      name: cleanName,
      phone: cleanPhone,
      email: cleanEmail,
      companyOrRera: regCompanyOrRera.trim(),
      triggerReason: gateTriggerContext.reason,
      intentSummary: intentParts || 'Full Inventory Access',
      whatsappAlerts: regWhatsappAlerts
    });

    setIsAuthModalOpen(false);
    executePendingGateAction(gateTriggerContext.pendingAction, userObj);
    showToast(`Access unlocked for ${cleanName} (${assignedRole}).`);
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
        `Sign in to unlock full floor details, photos & brochure for ${item.projectName}`,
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
        intentSummary: `${item.unitId} — ${item.projectName} (${item.location})`,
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
        `Log in once to unlock multi-filter search results (${filterLabel})`,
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
    const parsedArea = parseNumeric(partnerForm.carpetArea);
    const parsedPrice = parseNumeric(partnerForm.priceInr);

    if (!cleanName) return setPartnerFormError('Your full name is required.');
    if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 10) {
      return setPartnerFormError('Please enter a valid 10-digit mobile / WhatsApp number.');
    }
    if (!cleanProject) return setPartnerFormError('Project / Building Name is required.');
    if (!cleanLocation) return setPartnerFormError('Please select or enter a Pune locality.');
    if (!parsedArea) return setPartnerFormError('Please enter a valid Carpet Area in Sq Ft.');
    if (!parsedPrice) return setPartnerFormError('Please enter a valid Price or Monthly Rent in ₹.');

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
      carpetArea: parsedArea,
      builtUpArea: parseNumeric(partnerForm.builtUpArea),
      priceInr: parsedPrice,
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
      ownerName: `${cleanName} (${partnerForm.submitterRole}${
        partnerForm.reraOrFirm.trim() ? ' • ' + partnerForm.reraOrFirm.trim() : ''
      })`,
      ownerPhone: cleanPhone,
      submittedByEmail: submitterEmail,
      submitterRole: partnerForm.submitterRole,
      internalRemarks: [submitterEmail ? `Email: ${submitterEmail}` : '', partnerForm.notes.trim()]
        .filter(Boolean)
        .join(' | '),
      isLocalAdminEdit: true
    });

    const stagedMedia = [];
    if (partnerForm.photoDriveUrl.trim()) {
      stagedMedia.push({
        mediaId: `MED-${Math.floor(100 + Math.random() * 900)}`,
        unitId: generatedUnitId,
        projectId: '',
        mediaType: 'Photo',
        originalFilename: `${generatedUnitId}_Partner_Photo`,
        driveFileId: extractDriveFileId(partnerForm.photoDriveUrl),
        driveUrl: partnerForm.photoDriveUrl.trim(),
        storagePath: `Partner_Submissions/${generatedUnitId}/Photos/`,
        websiteImageUrl: normalizeImageUrl(partnerForm.photoDriveUrl),
        isCover: true,
        displayOrder: 1,
        altText: `${cleanProject} ${cleanLocation}`,
        visibility: 'Public',
        uploadDate: new Date().toISOString().slice(0, 10),
        publicationStatus: 'Pending Review',
        isProjectFallback: false
      });
    }
    if (partnerForm.floorPlanDriveUrl.trim()) {
      stagedMedia.push({
        mediaId: `MED-${Math.floor(100 + Math.random() * 900)}`,
        unitId: generatedUnitId,
        projectId: '',
        mediaType: 'Floor_Plan',
        originalFilename: `${generatedUnitId}_Floor_Plan.pdf`,
        driveFileId: extractDriveFileId(partnerForm.floorPlanDriveUrl),
        driveUrl: partnerForm.floorPlanDriveUrl.trim(),
        storagePath: `Partner_Submissions/${generatedUnitId}/Floor_Plans/`,
        websiteImageUrl: '',
        isCover: false,
        displayOrder: 2,
        altText: `${cleanProject} Floor Plan`,
        visibility: 'Public',
        uploadDate: new Date().toISOString().slice(0, 10),
        publicationStatus: 'Pending Review',
        isProjectFallback: false
      });
    }
    if (stagedMedia.length > 0) {
      setMediaRegistry((prev) => [...stagedMedia, ...prev]);
    }

    setAllRecords((prev) => [pendingRecord, ...prev]);
    await pushAdminMutationToAppsScript('partner-create', pendingRecord);

    setIsSubmittingPartner(false);
    setSubmitSuccessId(generatedUnitId);
    showToast(`Submitted ${generatedUnitId} for TLC Admin verification!`);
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
      intentSummary: `${reqBannerForm.transaction} in ${reqBannerForm.locality} | Area: ${reqBannerForm.areaReq} | Budget: ${
        reqBannerForm.budgetReq || 'Flexible'
      }`,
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

    if (
      fileId &&
      mediaRegistry.some((m) => m.driveFileId === fileId && m.unitId === mediaForm.unitId.trim())
    ) {
      showToast(
        'Duplicate media blocked — this Drive File ID is already linked to this unit.',
        'error'
      );
      return;
    }

    const isPhoto = mediaForm.mediaType === 'Photo';
    const newMedia = {
      mediaId: `MED-${Math.floor(100 + Math.random() * 900)}`,
      unitId: mediaForm.unitId.trim(),
      projectId: mediaForm.projectId.trim(),
      mediaType: mediaForm.mediaType,
      originalFilename:
        mediaForm.originalFilename.trim() ||
        `${mediaForm.unitId || mediaForm.projectId}_${mediaForm.mediaType}`,
      driveFileId: fileId,
      driveUrl: cleanUrl,
      storagePath: `${
        mediaForm.unitId ? 'Units/' + mediaForm.unitId : 'Projects/' + mediaForm.projectId
      }/${mediaForm.mediaType}s/`,
      websiteImageUrl: isPhoto ? normalizeImageUrl(cleanUrl) : '',
      isCover: isPhoto && mediaForm.isCover,
      displayOrder: mediaRegistry.length + 1,
      altText:
        mediaForm.altText.trim() || `${mediaForm.unitId || mediaForm.projectId} ${mediaForm.mediaType}`,
      visibility: mediaForm.visibility,
      uploadDate: new Date().toISOString().slice(0, 10),
      publicationStatus: mediaForm.visibility === 'Public' ? 'Approved' : 'Internal Only',
      isProjectFallback: !mediaForm.unitId.trim()
    };

    setMediaRegistry((prev) => {
      const cleaned =
        newMedia.isCover && newMedia.unitId
          ? prev.map((m) => (m.unitId === newMedia.unitId ? { ...m, isCover: false } : m))
          : prev;
      return [newMedia, ...cleaned];
    });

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
    showToast(`Registered ${newMedia.mediaId} in Property Media Registry!`);
  };

  const handleToggleMediaApproval = (mediaId) => {
    setMediaRegistry((prev) =>
      prev.map((m) => {
        if (m.mediaId !== mediaId) return m;
        const nextApproved = m.publicationStatus !== 'Approved';
        return {
          ...m,
          visibility: nextApproved ? 'Public' : m.visibility,
          publicationStatus: nextApproved ? 'Approved' : 'Hidden'
        };
      })
    );
  };

  const handleSetMediaCover = (mediaId, unitId) => {
    setMediaRegistry((prev) =>
      prev.map((m) => ({
        ...m,
        isCover: m.mediaId === mediaId ? true : m.unitId === unitId ? false : m.isCover
      }))
    );
    showToast('Updated primary cover photograph.');
  };

  const handleDeleteMediaRecord = (mediaId) => {
    setMediaRegistry((prev) => prev.filter((m) => m.mediaId !== mediaId));
    showToast('Removed media entry from registry.');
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
    }, `Property Type: ${type}`);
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

  const closePropertyEditor = () => {
    if (isSavingRecord || photoUploading) return;
    setPhotoPending(false);
    setEditorModalOpen(false);
  };

  const openAddModal = (defaultTab = 'Commercial Lease Inventory') => {
    setEditingOriginalId(null);
    setFormError('');
    setFormState(getEmptyFormState(defaultTab, staffInventory || allRecords));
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
      location: isKnownLoc ? item.location : '__custom__',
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
    if (isSavingRecord || photoUploading || photoPending) return;
    const cleanUnitId = formState.unitId.trim();
    const cleanProject = formState.projectName.trim();
    const cleanLocation =
      formState.location === '__custom__'
        ? formState.customLocation.trim()
        : formState.location.trim();
    const parsedArea = parseNumeric(formState.carpetArea);
    const parsedPrice = parseNumeric(formState.priceInr);

    if (!cleanUnitId) return setFormError('Unit ID is required.');
    if (editingOriginalId && staffInventory && !staffCanEdit) return setFormError('Staff edit permission is required.');
    if (!cleanProject) return setFormError('Project Name is required.');
    if (!cleanLocation) return setFormError('Please select a locality.');
    if (!parsedArea) return setFormError('Enter a valid Carpet Area.');
    if (!parsedPrice) return setFormError('Enter a valid Price or Monthly Rent.');

    setIsSavingRecord(true);
    const original = (staffInventory || allRecords).find((item) => item.id === editingOriginalId);
    if (original && (cleanUnitId !== original.unitId || formState.tab !== original.tab)) {
      setIsSavingRecord(false);
      return setFormError('Edit the Unit ID or inventory tab directly in the Master Sheet.');
    }
    const enriched = enrichListingFields({
      ...original,
      tab: formState.tab,
      unitId: cleanUnitId,
      projectId: formState.projectId.trim(),
      projectName: cleanProject,
      location: cleanLocation,
      zone: formState.zone,
      assetType: formState.assetType.trim() || 'Office Space',
      carpetArea: parsedArea,
      builtUpArea: parseNumeric(formState.builtUpArea),
      priceInr: parsedPrice,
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

    const synced = await pushAdminMutationToAppsScript(editingOriginalId ? 'update' : 'create', enriched);
    setIsSavingRecord(false);
    if (!synced) {
      setFormError('The inventory sheet did not confirm the save. Your changes are still in this form.');
      return;
    }
    setEditorModalOpen(false);
    await Promise.all([loadStaffInventory(), fetchLiveListings(feedUrl)]);
    showToast(`Saved ${enriched.unitId} to the inventory sheet.`);
  };

  const canUpdateWebsiteAvailability = staffCanPublish && /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(?:[?#]|$)/.test(feedUrl);
  const handleQuickArchiveToggle = async (item) => {
    if (!canUpdateWebsiteAvailability || pendingAvailabilityId || item.invalidSheetId) return;
    const currentlyPublic = isListingPublicEligible(item);
    const updated = enrichListingFields({
      ...item,
      inventoryStatus: currentlyPublic
        ? 'On Hold'
        : item.isPreLeased ? 'Available - Pre-Leased' : 'Available',
      verificationStatus: currentlyPublic ? item.verificationStatus : 'Confirmed / Verified'
    });
    if (!currentlyPublic && !isListingPublicEligible(updated)) {
      showToast('Check the unit’s price, carpet area, category and duplicate status before publishing.', 'error');
      return;
    }

    setPendingAvailabilityId(item.id);
    try {
      const saved = await pushAdminMutationToAppsScript('update', updated);
      if (!saved) {
        showToast('The inventory sheet did not confirm the change. Website visibility was not updated here.', 'error');
        return;
      }
      await Promise.all([loadStaffInventory(), fetchLiveListings(feedUrl)]);
      showToast(currentlyPublic ? 'Availability set to On Hold in the inventory sheet.' : 'Availability verified in the inventory sheet.');
    } finally {
      setPendingAvailabilityId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmItem) return;
    const target = deleteConfirmItem;
    setAllRecords((prev) => prev.filter((r) => r.id !== target.id));
    setShortlistIds((prev) => prev.filter((id) => id !== target.id));
    setDeleteConfirmItem(null);
    await pushAdminMutationToAppsScript('delete', target);
    showToast(`Deleted ${target.unitId}.`);
  };

  // Public Listings & Filters
  const publicListings = useMemo(() => {
    return allRecords.filter((item) => isListingPublicEligible(item));
  }, [allRecords]);

  const geraOffices = useMemo(() => {
    if (feedStatus !== 'live') return [];
    return publicListings
      .filter((office) =>
        office.isLease &&
        office.projectName.trim().toLowerCase() === 'gera imperium alpha' &&
        /\boffice\b/i.test(office.assetType)
      )
      .sort((a, b) => a.priceInr - b.priceInr || a.unitId.localeCompare(b.unitId));
  }, [feedStatus, publicListings]);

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
    return (staffInventory || allRecords).filter((item) => {
      if (adminTabFilter !== 'all' && item.tab !== adminTabFilter) return false;
      const isLivePublic = !item.invalidSheetId && isListingPublicEligible(item);
      const isPending = !['confirmed / verified', 'verified', 'verified confirmed'].includes(
        String(item.verificationStatus || '').toLowerCase().trim()
      );
      if (adminStatusFilter === 'live' && !isLivePublic) return false;
      if (adminStatusFilter === 'pending' && !isPending) return false;
      if (adminStatusFilter === 'hidden' && isLivePublic) return false;

      if (adminSearch.trim()) {
        const q = adminSearch.toLowerCase().trim();
        const hay = [
          item.unitId,
          item.projectId,
          item.projectName,
          item.location,
          item.assetType,
          ...(staffInventory ? [item.ownerName, item.ownerPhone, item.brokerName, item.brokerPhone] : [])
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [staffInventory, allRecords, adminTabFilter, adminStatusFilter, adminSearch]);

  const adminStats = useMemo(() => {
    const liveCount = allRecords.filter((r) => isListingPublicEligible(r)).length;
    const pendingCount = allRecords.filter(
      (r) => String(r.verificationStatus || '').toLowerCase() === 'pending admin approval'
    ).length;
    const missingMediaCount = publicListings.filter(
      (r) => resolvePropertyMedia(r, mediaRegistry).sourceType === 'none'
    ).length;
    return {
      liveCount,
      pendingCount,
      missingMediaCount,
      totalLeads: capturedLeads.length
    };
  }, [allRecords, publicListings, mediaRegistry, capturedLeads]);

  const myPartnerSubmissions = useMemo(() => {
    if (!currentUser?.email) return allRecords.filter((r) => Boolean(r.submitterRole));
    const userEmail = currentUser.email.toLowerCase();
    return allRecords.filter(
      (r) =>
        (r.submittedByEmail && r.submittedByEmail.toLowerCase() === userEmail) ||
        (r.internalRemarks && r.internalRemarks.toLowerCase().includes(userEmail))
    );
  }, [allRecords, currentUser]);

  const selectedPropertyMedia = useMemo(() => {
    if (!selectedProperty) return { photos: [], documents: [], sourceType: 'none' };
    return resolvePropertyMedia(selectedProperty, mediaRegistry);
  }, [selectedProperty, mediaRegistry]);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#111827] font-sans antialiased selection:bg-[#E86124] selection:text-white">
      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-xl bg-white border border-[#E86124]/50 shadow-2xl flex items-center gap-3 text-xs sm:text-sm text-[#111827]">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span className="leading-snug font-medium">{toastMessage.text}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-slate-800 ml-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Subtle Live Sheet Sync Utility Ribbon */}
      <div className="bg-[#F3F1EC] border-b border-[#E5E2DC] text-[11px] text-slate-600">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white text-slate-700 border border-[#DEDAD2] font-medium">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  feedStatus === 'live'
                    ? 'bg-emerald-500 animate-pulse'
                    : feedStatus === 'loading'
                    ? 'bg-amber-500 animate-ping'
                    : 'bg-slate-400'
                }`}
              />
              <span>{statusNote}</span>
            </span>
          </div>

          <div className="flex items-center gap-3 ml-auto">
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
                'Hello The Leasing Company, I would like to discuss a commercial property requirement in Pune.'
              )}`}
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
              <RefreshCw className={`w-3 h-3 ${feedStatus === 'loading' ? 'animate-spin' : ''}`} />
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

      {/* Main White Editorial Navigation Bar */}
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
                  className={`transition hover:text-[#E86124] ${
                    isActive ? 'text-[#E86124] font-semibold' : ''
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
            <button
              onClick={() => setActiveView(activeView === 'admin' ? 'public' : 'admin')}
              className={`inline-flex items-center gap-1.5 transition hover:text-[#E86124] ${
                activeView === 'admin' ? 'text-[#E86124] font-semibold' : ''
              }`}
            >
              <span>Admin</span>
              {(adminStats.pendingCount > 0 || adminStats.totalLeads > 0) && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-[#E86124] text-white">
                  {adminStats.pendingCount + adminStats.totalLeads}
                </span>
              )}
            </button>
          </nav>

          {/* Right Action Buttons */}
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

      {/* ===================================================================== */}
      {/* VIEW 1: PUBLIC COMMERCIAL PORTAL                                      */}
      {/* ===================================================================== */}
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
                <a href="#gera-imperium-alpha-guide"
                  className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#9A3412] underline underline-offset-4">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                  Compare offices at Gera Imperium Alpha
                </a>
              </div>

              {currentUser && (
                <div className="px-4 py-2.5 rounded-xl bg-white border border-[#DEDAD2] text-xs flex items-center gap-2.5">
                  <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Signed in as <strong>{currentUser.name}</strong> ({currentUser.role}) — Full
                    Inventory &amp; Brochures Unlocked
                  </span>
                </div>
              )}
            </div>
          </section>

          <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* LEFT SIDEBAR: Filter properties */}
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
                    LOCATION / PROJECT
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
                        `Locality: ${nextLoc}`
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
                        : `${selectedAssetTypes.length} selected (${selectedAssetTypes.join(', ')})`}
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
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <input
                      type="text"
                      value={minBudgetInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        applyFilterWithGate(() => setMinBudgetInput(val), 'Min Budget');
                      }}
                      placeholder="Min (e.g. 1L / 1Cr)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#DEDAD2] text-xs"
                    />
                    <input
                      type="text"
                      value={maxBudgetInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        applyFilterWithGate(() => setMaxBudgetInput(val), 'Max Budget');
                      }}
                      placeholder="Max (e.g. 3L / 5Cr)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#DEDAD2] text-xs"
                    />
                  </div>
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
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <input
                      type="number"
                      value={minAreaInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        applyFilterWithGate(() => setMinAreaInput(val), 'Min Area');
                      }}
                      placeholder="Min sq.ft."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#DEDAD2] text-xs"
                    />
                    <input
                      type="number"
                      value={maxAreaInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        applyFilterWithGate(() => setMaxAreaInput(val), 'Max Area');
                      }}
                      placeholder="Max sq.ft."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#DEDAD2] text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#64748B] mb-1.5">
                    POSTED WITHIN (FRESHNESS)
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'all', label: 'Any Time' },
                      { id: '7d', label: 'Last 7d' },
                      { id: '30d', label: 'Last 30d' }
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          applyFilterWithGate(() => setFreshnessFilter(f.id), `Posted ${f.label}`)
                        }
                        className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition ${
                          freshnessFilter === f.id
                            ? 'bg-[#FDF4EF] border-[#E86124] text-[#C8531E]'
                            : 'bg-white border-[#DEDAD2] text-slate-600'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-[#FAF8F5] text-[#111827] border border-[#DEDAD2] text-xs font-extrabold transition"
                >
                  Clear filters
                </button>
              </aside>

              {/* RIGHT MAIN COLUMN: Category Pills, Toolbar & 2-Column Property Grid */}
              <div className="lg:col-span-9 space-y-6">
                {/* Category Filter Pills & Sort Controls */}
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
                          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
                            active
                              ? 'bg-[#FDF4EF] text-[#111827] border-[#E86124] shadow-2xs'
                              : 'bg-white text-slate-700 border-[#DEDAD2] hover:border-slate-400'
                          }`}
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

                    {/* Role-Scoped Bulk Broadcast: Only shown to TLC Admin or Signed-in Broker */}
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
                    {filteredListings.length > 0 &&
                      !isPrivilegedAdmin &&
                      currentUser?.role === 'Broker' && (
                        <a
                          href={buildBrokerGroupBroadcastUrl(filteredListings.slice(0, 6), true)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Share Unbranded List to Client ↗</span>
                        </a>
                      )}
                  </div>
                </div>

                {/* Results Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xl font-extrabold text-[#111827]">Property results</h3>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Showing {displayedListings.length} of {filteredListings.length} verified
                      commercial properties in Pune
                    </p>
                  </div>
                </div>

                {publicListings.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-[#E5E2DC] p-10 text-center space-y-4">
                    <Building2 className="w-11 h-11 text-[#E86124] mx-auto" />
                    <h4 className="text-lg font-extrabold text-[#111827]">
                      {feedStatus === 'loading'
                        ? 'Syncing Verified Inventory from TLC Master Sheet...'
                        : 'Awaiting Live Verified Inventory Sync'}
                    </h4>
                    <p className="text-xs sm:text-sm text-[#64748B] max-w-lg mx-auto leading-relaxed">
                      All sample / dummy listings have been removed. Connect your permanent Google
                      Apps Script URL (ending in <code>/exec?public=1</code>) or add verified units
                      in the <strong>Admin Panel</strong> to publish live properties immediately.
                    </p>
                    <div className="flex flex-wrap justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setUrlInput(feedUrl);
                          setIsSettingsOpen(true);
                        }}
                        className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAF8F5] text-[#111827] border border-[#DEDAD2] text-xs font-bold"
                      >
                        Configure Feed URL
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveView('admin')}
                        className="px-4 py-2.5 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-xs font-bold"
                      >
                        Open Admin Console
                      </button>
                    </div>
                  </div>
                ) : displayedListings.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-[#E5E2DC] p-10 text-center space-y-3">
                    <Building2 className="w-10 h-10 text-slate-400 mx-auto" />
                    <h4 className="text-base font-extrabold text-[#111827]">
                      No commercial properties match these filters
                    </h4>
                    <p className="text-xs text-[#64748B]">
                      Try broadening your locality, budget, or carpet area range.
                    </p>
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="px-4 py-2 rounded-xl bg-[#E86124] text-white text-xs font-bold"
                    >
                      Reset All Filters
                    </button>
                  </div>
                ) : (
                  /* 2-Column Editorial Property Cards with Role-Scoped Sharing & Accurate Details */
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
                              {/* Property Media Frame */}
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
                                      {mediaInfo.photos.length > 1
                                        ? ` · ${mediaInfo.photos.length} Photos`
                                        : ''}
                                    </span>
                                  </>
                                ) : (
                                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#F3F1EC] to-[#E6E2D8]">
                                    <Building2 className="w-9 h-9 text-[#9CA3AF] mb-2" />
                                    <span className="text-xs font-extrabold text-[#374151]">
                                      {item.projectName}
                                    </span>
                                    <span className="text-[11px] text-[#64748B] mt-1">
                                      Unit Photos Awaiting Upload · Request Photos on WhatsApp
                                    </span>
                                  </div>
                                )}

                                {/* Top-Left Category & Freshness Pills */}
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

                                {/* Top-Right Compare + Bookmark Actions */}
                                <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => toggleCompareProperty(item.id, e)}
                                    title="Compare side-by-side"
                                    className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold shadow transition inline-flex items-center gap-1 ${
                                      isCompared
                                        ? 'bg-[#111827] text-white'
                                        : 'bg-white/95 text-slate-700 hover:text-[#E86124]'
                                    }`}
                                  >
                                    <Scale className="w-3 h-3" />
                                    <span>{isCompared ? 'Comparing' : 'Compare'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => toggleShortlist(item.id, e)}
                                    title={
                                      isShortlisted ? 'Remove from Shortlist' : 'Save to Shortlist'
                                    }
                                    className={`p-2 rounded-lg shadow transition ${
                                      isShortlisted
                                        ? 'bg-[#E86124] text-white'
                                        : 'bg-white/95 text-slate-700 hover:text-[#E86124]'
                                    }`}
                                  >
                                    {isShortlisted ? (
                                      <BookmarkCheck className="w-4 h-4" />
                                    ) : (
                                      <Bookmark className="w-4 h-4" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              {/* Card Body */}
                              <div className="p-5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#E8F5EC] text-[#1E6F3D] text-xs font-bold">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#228B4E]" />
                                    Verified by TLC
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    {item.buildingGrade && (
                                      <span className="px-2 py-0.5 rounded bg-[#F3F1EC] text-slate-700 text-[10px] font-bold">
                                        {item.buildingGrade}
                                      </span>
                                    )}
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                      {item.unitId}
                                    </span>
                                  </div>
                                </div>

                                <h4 className="mt-3 text-lg sm:text-xl font-extrabold text-[#111827] group-hover:text-[#E86124] transition leading-snug">
                                  {item.projectName} · {item.assetType}
                                </h4>

                                <p className="mt-1 text-xs sm:text-sm text-[#64748B] flex items-center gap-1.5">
                                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span>
                                    {item.location}, Pune
                                    {item.floorNumber ? ` · ${item.floorNumber}` : ` · ${item.zone}`}
                                  </span>
                                </p>

                                {/* Warm Stone Financial & Carpet Area Metric Box */}
                                <div className="mt-4 p-4 rounded-xl bg-[#F7F5F0] grid grid-cols-2 gap-4">
                                  <div>
                                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] block">
                                      {item.isLease ? 'MONTHLY RENT' : 'ASKING PRICE'}
                                    </span>
                                    <span className="text-lg sm:text-xl font-extrabold text-[#111827] mt-0.5 block">
                                      {formatInrCompact(item.priceInr, item.isLease)}
                                    </span>
                                    {item.ratePerSqFt && (
                                      <span className="text-[11px] font-semibold text-[#64748B] block mt-0.5">
                                        ₹{item.ratePerSqFt.toLocaleString('en-IN')}/sq.ft.
                                        {item.isLease ? '/mo' : ''}
                                      </span>
                                    )}
                                  </div>

                                  <div>
                                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] block">
                                      CARPET AREA
                                    </span>
                                    <span className="text-lg sm:text-xl font-extrabold text-[#111827] mt-0.5 block">
                                      {item.carpetArea
                                        ? `${item.carpetArea.toLocaleString('en-IN')} sq.ft.`
                                        : 'On Request'}
                                    </span>
                                    {item.builtUpArea && (
                                      <span className="text-[11px] font-semibold text-[#64748B] block mt-0.5">
                                        {item.builtUpArea.toLocaleString('en-IN')} sq.ft. built-up
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Commercial Office & Retail Micro-Spec Strip */}
                                <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                                  {item.workstations && (
                                    <span className="px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E5E2DC] text-[#1F2937] text-[11px] font-semibold">
                                      {item.workstations} Workstations
                                    </span>
                                  )}
                                  {item.cabins && (
                                    <span className="px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E5E2DC] text-[#1F2937] text-[11px] font-semibold">
                                      {item.cabins} Cabins
                                    </span>
                                  )}
                                  {item.carParking && (
                                    <span className="px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E5E2DC] text-[#1F2937] text-[11px] font-semibold">
                                      {item.carParking}
                                    </span>
                                  )}
                                  {item.retailFrontage && (
                                    <span className="px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E5E2DC] text-[#1F2937] text-[11px] font-semibold">
                                      {item.retailFrontage}
                                    </span>
                                  )}
                                  {item.isPreLeased && item.yieldPct && (
                                    <span className="px-2.5 py-1 rounded-md bg-[#E8F5EC] text-[#1E6F3D] text-[11px] font-extrabold">
                                      {item.yieldPct.toFixed(2)}% Gross Yield
                                    </span>
                                  )}
                                  {item.condition && (
                                    <span className="px-2.5 py-1 rounded-md bg-[#F7F5F0] text-[#374151] text-[11px] font-semibold">
                                      {item.condition}
                                    </span>
                                  )}
                                </div>

                                <div className="mt-3.5 flex items-center justify-between">
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#C8531E] border-b border-[#C8531E]/60 pb-0.5">
                                    {currentUser || isPrivilegedAdmin
                                      ? 'View specs, deposit & floor plan →'
                                      : 'Login for fit-out, deposit & photos →'}
                                  </span>
                                  {mediaInfo.documents.length > 0 && (
                                    <span className="text-[10px] font-extrabold text-[#C8531E] bg-[#FDF4EF] px-2 py-0.5 rounded">
                                      PDF Brochure
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Role-Scoped Card Action Buttons */}
                            <div className="px-5 pb-5 pt-3 border-t border-[#F0EDE6] space-y-2">
                              <div className="grid grid-cols-2 gap-2.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handlePropertyClick(item);
                                  }}
                                  className="py-2.5 px-3 rounded-xl bg-white hover:bg-[#FAF8F5] text-[#111827] border border-[#DEDAD2] text-xs sm:text-sm font-bold transition inline-flex items-center justify-center gap-1.5"
                                >
                                  {!currentUser && !isPrivilegedAdmin && (
                                    <Lock className="w-3.5 h-3.5 text-[#E86124]" />
                                  )}
                                  <span>View details</span>
                                </button>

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

                              {/* Role-Scoped Secondary Action: Admin sees Broker Group Broadcast; Brokers see Unbranded Client Spec; Clients/Public see Copy Rich WhatsApp Link */}
                              {isPrivilegedAdmin ? (
                                <a
                                  href={buildBrokerGroupBroadcastUrl(item, false)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-full py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold text-center transition flex items-center justify-center gap-1.5"
                                >
                                  <Send className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>Forward to Broker WhatsApp Group ↗</span>
                                </a>
                              ) : currentUser?.role === 'Broker' ? (
                                <a
                                  href={buildBrokerGroupBroadcastUrl(item, true)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-full py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold text-center transition flex items-center justify-center gap-1.5"
                                >
                                  <Send className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>Forward Unbranded Spec to My Client ↗</span>
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => handleCopyPropertyLink(item, e)}
                                  className="w-full py-2 px-3 rounded-xl bg-[#FAF8F5] hover:bg-[#F3F1EC] text-slate-700 border border-[#DEDAD2] text-xs font-bold text-center transition flex items-center justify-center gap-1.5"
                                >
                                  <Link2 className="w-3.5 h-3.5 text-[#E86124]" />
                                  <span>Copy WhatsApp Preview Link</span>
                                </button>
                              )}
                            </div>
                          </article>

                          {/* Inline Lead-Capture Banner After Row 1 (2nd Card) */}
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
                                        We are curating 3 off-market commercial spaces in{' '}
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
                                    <p className="text-xs text-slate-300 mt-0.5">
                                      Share your exact requirement — TLC Advisory sends 3 curated
                                      options on WhatsApp within 2 hours.
                                    </p>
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
                                      className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-xs text-white placeholder-slate-300 focus:outline-none focus:border-[#E86124]"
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
                                      className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-xs text-white placeholder-slate-300 focus:outline-none focus:border-[#E86124]"
                                    />
                                    <select
                                      value={reqBannerForm.locality}
                                      onChange={(e) =>
                                        setReqBannerForm({
                                          ...reqBannerForm,
                                          locality: e.target.value
                                        })
                                      }
                                      className="px-3.5 py-2.5 rounded-xl bg-[#1E293B] border border-white/20 text-xs text-white focus:outline-none focus:border-[#E86124]"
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
                                      className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-xs text-white placeholder-slate-300 focus:outline-none focus:border-[#E86124]"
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

                {/* Pagination Gate Banner (Page 2 / View All Verified Properties) */}
                {!currentUser &&
                  !isPrivilegedAdmin &&
                  !unlockedFullCatalog &&
                  filteredListings.length > visibleLimit && (
                    <div className="rounded-2xl bg-white border-2 border-[#E86124]/40 p-6 sm:p-8 text-center shadow-sm space-y-3">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF4EF] text-[#C8531E] text-xs font-extrabold uppercase tracking-wider">
                        <Lock className="w-3.5 h-3.5" />
                        Showing {visibleLimit} of {filteredListings.length} Verified Properties
                      </span>
                      <h4 className="text-xl font-extrabold text-[#111827]">
                        Unlock All {filteredListings.length} Commercial Mandates &amp; Floor Plans
                      </h4>
                      <p className="text-xs sm:text-sm text-[#4B5563] max-w-lg mx-auto">
                        Sign in once as a <strong>Client / Investor</strong>,{' '}
                        <strong>Property Owner</strong>, or{' '}
                        <strong>Channel Partner / Broker</strong> to view Page 2+, download
                        approved brochures, and access multi-filter search.
                      </p>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            promptLoginGate(
                              `Unlock all ${filteredListings.length} verified commercial properties (Page 2+)`,
                              { type: 'pagination' },
                              'Client'
                            )
                          }
                          className="px-6 py-3 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white font-bold text-sm shadow transition inline-flex items-center gap-2"
                        >
                          <LogIn className="w-4 h-4" />
                          <span>
                            Log In to View Next Property Page (
                            {filteredListings.length - visibleLimit} More)
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
              </div>
            </div>
            <div className="mt-8">
              <GeraImperiumAlphaGuide
                offices={geraOffices}
                loading={feedStatus === 'loading'}
                whatsappNumber={WHATSAPP_NUMBER}
                visitUrl={(office) => buildWhatsAppUrl(office)}
                photoFor={(office) => {
                  const media = resolvePropertyMedia(office, mediaRegistry);
                  return media.sourceType === 'unit' || media.sourceType === 'direct-field'
                    ? media.photos[0]
                    : undefined;
                }}
              />
            </div>
          </main>
        </>
      ) : (
        /* ===================================================================== */
        /* VIEW 2: ADMIN CONSOLE (INVENTORY + MEDIA REGISTRY + CAPTURED LEADS)   */
        /* ===================================================================== */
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
                Sign in with <strong className="text-[#111827]">@theleasingcompany.in</strong> or
                enter your Admin PIN (Default: <strong className="text-[#E86124]">2026</strong>).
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
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white border border-[#DEDAD2] text-sm text-[#111827] tracking-widest focus:outline-none focus:border-[#E86124]"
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
                    Manage Properties
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Add listings, update details and manage property photos.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setIsScriptModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#F7F5F0] text-[#111827] border border-[#DEDAD2] text-xs font-bold"
                  >
                    <Code2 className="w-4 h-4 text-[#E86124]" />
                    <span>Drive &amp; Leads Apps Script</span>
                  </button>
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
                  onClick={() => setAdminSubTab('inventory')}
                  className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition ${
                    adminSubTab === 'inventory'
                      ? 'bg-[#FDF4EF] text-[#111827] border-[#E86124]'
                      : 'bg-white text-slate-700 border-[#E5E2DC]'
                  }`}
                >
                  Properties ({allRecords.length})
                </button>
                <button
                  onClick={() => setAdminSubTab('media')}
                  className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition inline-flex items-center gap-2 ${
                    adminSubTab === 'media'
                      ? 'bg-[#FDF4EF] text-[#111827] border-[#E86124]'
                      : 'bg-white text-slate-700 border-[#E5E2DC]'
                  }`}
                >
                  <ImageIcon className="w-4 h-4 text-[#E86124]" />
                  <span>Photos ({mediaRegistry.length})</span>
                </button>
                <button
                  onClick={() => setAdminSubTab('leads')}
                  className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition inline-flex items-center gap-2 ${
                    adminSubTab === 'leads'
                      ? 'bg-[#FDF4EF] text-[#111827] border-[#E86124]'
                      : 'bg-white text-slate-700 border-[#E5E2DC]'
                  }`}
                >
                  <Users className="w-4 h-4 text-[#E86124]" />
                  <span>
                    Enquiries ({capturedLeads.length})
                  </span>
                </button>
              </div>

              {adminSubTab === 'inventory' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-4 rounded-2xl bg-white border border-[#E5E2DC]">
                      <span className="text-xs text-[#64748B]">Live Public Properties</span>
                      <span className="text-2xl font-extrabold text-emerald-700 block mt-1">
                        {adminStats.liveCount}
                      </span>
                    </div>
                    <div className="p-4 rounded-2xl bg-white border border-[#E5E2DC]">
                      <span className="text-xs text-[#64748B]">Pending Partner Approvals</span>
                      <span className="text-2xl font-extrabold text-[#E86124] block mt-1">
                        {adminStats.pendingCount}
                      </span>
                    </div>
                    <div className="p-4 rounded-2xl bg-white border border-[#E5E2DC]">
                      <span className="text-xs text-[#64748B]">Units Missing Photos</span>
                      <span className="text-2xl font-extrabold text-amber-600 block mt-1">
                        {adminStats.missingMediaCount}
                      </span>
                    </div>
                    <div className="p-4 rounded-2xl bg-white border border-[#E5E2DC]">
                      <span className="text-xs text-[#64748B]">Registered Website Leads</span>
                      <span className="text-2xl font-extrabold text-[#111827] block mt-1">
                        {adminStats.totalLeads}
                      </span>
                    </div>
                  </div>

                  {staffInventoryNote && (
                    <p role="status" className="rounded-xl bg-white p-3 text-sm text-slate-700">
                      {staffInventoryNote}{' '}
                      <a href="/login" className="font-bold underline">Staff sign-in</a>
                    </p>
                  )}
                  {staffCanPublish && !canUpdateWebsiteAvailability && (
                    <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                      Website availability switches require the inventory sheet’s writable Apps Script connection.
                    </p>
                  )}
                  <p className="text-sm text-slate-600">
                    {filteredAdminRecords.length} properties shown · {(staffInventory || allRecords).length} loaded
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input aria-label="Search admin properties" value={adminSearch}
                      onChange={(event) => setAdminSearch(event.target.value)} placeholder="Search building, unit or locality"
                      className="min-h-11 flex-1 rounded-lg border border-[#DEDAD2] bg-white px-3 text-sm" />
                    <select aria-label="Filter by website status" value={adminStatusFilter}
                      onChange={(event) => setAdminStatusFilter(event.target.value)}
                      className="min-h-11 rounded-lg border border-[#DEDAD2] bg-white px-3 text-sm">
                      <option value="all">All properties</option>
                      <option value="live">Eligible for website</option>
                      <option value="pending">Needs verification</option>
                      <option value="hidden">Hidden from website</option>
                    </select>
                    <select aria-label="Filter by transaction" value={adminTabFilter}
                      onChange={(event) => setAdminTabFilter(event.target.value)}
                      className="min-h-11 rounded-lg border border-[#DEDAD2] bg-white px-3 text-sm">
                      <option value="all">Lease and sale</option>
                      <option value="Commercial Lease Inventory">Lease</option>
                      <option value="Commercial Resale Inventory">Sale</option>
                    </select>
                    <button type="button" onClick={() => void loadStaffInventory()}
                      className="min-h-11 rounded-lg border border-[#DEDAD2] bg-white px-3 text-sm font-semibold">
                      Reload Sheet
                    </button>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {filteredAdminRecords.map((item) => {
                      const live = !item.invalidSheetId && isListingPublicEligible(item);
                      const photo = resolvePropertyMedia(item, mediaRegistry).photos[0];
                      const contacts = staffInventory ? [
                        { label: 'Owner / source contact', name: item.ownerName, phone: item.ownerPhone },
                        { label: 'Broker', name: item.brokerName, phone: item.brokerPhone }
                      ].filter(({ name, phone }) => name || phone) : [];
                      return (
                        <article key={item.id} className="rounded-2xl border border-[#DEDAD2] bg-white p-4 space-y-3">
                          <div className="flex items-start gap-3">
                            {photo && <img src={photo.url} alt="" loading="lazy" className="h-16 w-20 shrink-0 rounded-lg object-cover" />}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#9A3412]">{item.unitId} · {item.assetType}</p>
                              <h3 className="font-extrabold text-[#111827]">{item.projectName}</h3>
                              <p className="text-xs text-slate-600">{item.location}</p>
                            </div>
                          </div>
                          <p className="text-sm font-semibold">{formatInrCompact(item.priceInr, item.isLease)}
                            {item.carpetArea ? ` · ${item.carpetArea.toLocaleString('en-IN')} sq.ft. carpet` : ''}
                          </p>
                          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] px-3 py-2">
                            <div>
                              <p className="text-sm font-bold">{live ? 'Eligible for website' : 'Hidden from website'}</p>
                              <p className="text-xs text-slate-600">{item.inventoryStatus} · {item.verificationStatus}</p>
                              {item.invalidSheetId && <p className="text-xs text-amber-800">Resolve missing or duplicate Unit ID in the sheet.</p>}
                              {item.duplicateCheck?.trim().toLowerCase() !== 'clear' && (
                                <p className="text-xs text-amber-800">Duplicate check: {item.duplicateCheck}</p>
                              )}
                            </div>
                            <button type="button" role="switch" aria-checked={live}
                              aria-label={`Website availability for ${item.unitId}`}
                              disabled={!canUpdateWebsiteAvailability || !!pendingAvailabilityId || item.invalidSheetId}
                              onClick={() => void handleQuickArchiveToggle(item)}
                              className={`min-h-11 min-w-16 rounded-full px-3 text-xs font-bold text-white disabled:opacity-60 ${live ? 'bg-emerald-700' : 'bg-slate-600'}`}>
                              {pendingAvailabilityId === item.id ? 'Saving…' : live ? 'On' : 'Off'}
                            </button>
                          </div>
                          {contacts.map(({ label, name, phone }) => {
                            const digits = String(phone || '').replace(/\D/g, '');
                            const number = digits.length === 10 ? `91${digits}` : /^91\d{10}$/.test(digits) ? digits : '';
                            return (
                              <div key={label} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div><strong>{label}</strong><p>{[name, phone].filter(Boolean).join(' · ')}</p></div>
                                {number && <a href={`https://wa.me/${number}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-bold text-emerald-800 underline">WhatsApp</a>}
                              </div>
                            );
                          })}
                          <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={!staffCanEdit || item.invalidSheetId}
                              onClick={() => openEditModal(item)}
                              className="min-h-11 rounded-lg border border-[#DEDAD2] px-3 text-sm font-bold disabled:opacity-50">
                              Edit
                            </button>
                            <a href={buildBrokerGroupBroadcastUrl(item, true, live)} target="_blank" rel="noopener noreferrer"
                              className="inline-flex min-h-11 items-center rounded-lg border border-[#DEDAD2] px-3 text-sm font-bold">
                              Share Property
                            </a>
                          </div>
                        </article>
                      );
                    })}
                    {!filteredAdminRecords.length && <p className="py-4 text-sm text-slate-600">No properties match these filters.</p>}
                  </div>
                </div>
              )}

              {adminSubTab === 'media' && (
                <div className="space-y-6">
                  <div className="p-5 rounded-2xl bg-white border border-[#E5E2DC] flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-extrabold text-[#111827]">
                        Property Media Registry (`TLC1_Property_Media` Bridge)
                      </h3>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        Private Drive Folder ID:{' '}
                        <code className="text-[#C8531E] font-mono">{DRIVE_MEDIA_FOLDER_ID}</code> ·
                        Confidential cost sheets &amp; agreements are never exposed publicly.
                      </p>
                    </div>
                    <a
                      href={`https://drive.google.com/drive/folders/${DRIVE_MEDIA_FOLDER_ID}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAF8F5] hover:bg-[#F3F1EC] text-[#111827] border border-[#DEDAD2] text-xs font-bold"
                    >
                      <FolderOpen className="w-4 h-4 text-[#E86124]" />
                      <span>Open Private Drive Folder ↗</span>
                    </a>
                  </div>

                  <form
                    onSubmit={handleAddMediaRecord}
                    className="p-5 rounded-2xl bg-white border border-[#E5E2DC] grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
                  >
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] mb-1">
                        Unit ID (or blank for Project)
                      </label>
                      <input
                        type="text"
                        value={mediaForm.unitId}
                        onChange={(e) => setMediaForm({ ...mediaForm, unitId: e.target.value })}
                        placeholder="e.g., CLI-101"
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] mb-1">
                        Project ID
                      </label>
                      <input
                        type="text"
                        value={mediaForm.projectId}
                        onChange={(e) => setMediaForm({ ...mediaForm, projectId: e.target.value })}
                        placeholder="e.g., CP-0415"
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] mb-1">
                        Media Type
                      </label>
                      <select
                        value={mediaForm.mediaType}
                        onChange={(e) => setMediaForm({ ...mediaForm, mediaType: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      >
                        <option value="Photo">Photo</option>
                        <option value="Floor_Plan">Floor Plan (PDF)</option>
                        <option value="Public_Brochure">Public Brochure (PDF)</option>
                        <option value="Confidential_Document">Confidential Document</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] mb-1">
                        Visibility
                      </label>
                      <select
                        value={mediaForm.visibility}
                        onChange={(e) => setMediaForm({ ...mediaForm, visibility: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      >
                        <option value="Public">Public (Website Approved)</option>
                        <option value="Confidential">Confidential (Internal Only)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] mb-1">
                        Drive Share Link / File ID *
                      </label>
                      <input
                        type="text"
                        value={mediaForm.driveUrl}
                        onChange={(e) => setMediaForm({ ...mediaForm, driveUrl: e.target.value })}
                        placeholder="https://drive.google.com/file/d/..."
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      className="py-2 px-4 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-xs font-bold"
                    >
                      + Link Media
                    </button>
                  </form>

                  <div className="rounded-2xl bg-white border border-[#E5E2DC] overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#F3F1EC] border-b border-[#E5E2DC] text-[11px] font-extrabold uppercase text-[#64748B]">
                          <th className="py-3 px-4">Preview</th>
                          <th className="py-3 px-4">Media ID &amp; Target</th>
                          <th className="py-3 px-4">Filename &amp; Type</th>
                          <th className="py-3 px-4">Visibility &amp; Status</th>
                          <th className="py-3 px-4 text-right">Controls</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E2DC] text-xs">
                        {mediaRegistry.map((m) => (
                          <tr key={m.mediaId} className="hover:bg-[#FAF8F5]">
                            <td className="py-3 px-4">
                              {m.websiteImageUrl ? (
                                <img
                                  src={normalizeImageUrl(m.websiteImageUrl)}
                                  alt={m.altText}
                                  className="w-16 h-12 object-cover rounded-lg border border-[#DEDAD2]"
                                />
                              ) : (
                                <div className="w-16 h-12 rounded-lg bg-[#F3F1EC] flex items-center justify-center text-slate-500">
                                  <FileText className="w-5 h-5" />
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <span className="font-mono font-bold text-[#C8531E] block">
                                {m.mediaId}
                              </span>
                              <span className="text-slate-600">
                                {m.unitId ? `Unit: ${m.unitId}` : `Project: ${m.projectId}`}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <span className="font-bold text-[#111827] block">
                                {m.originalFilename}
                              </span>
                              <span className="text-slate-500">{m.mediaType}</span>
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                                  m.visibility === 'Public' && m.publicationStatus === 'Approved'
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                                }`}
                              >
                                {m.visibility} · {m.publicationStatus}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right space-x-1.5">
                              {m.mediaType === 'Photo' && m.unitId && (
                                <button
                                  onClick={() => handleSetMediaCover(m.mediaId, m.unitId)}
                                  className={`px-2 py-1 rounded border text-[11px] font-bold ${
                                    m.isCover
                                      ? 'bg-[#FDF4EF] border-[#E86124] text-[#C8531E]'
                                      : 'bg-white border-[#DEDAD2] text-slate-600'
                                  }`}
                                >
                                  {m.isCover ? '★ Cover' : 'Set Cover'}
                                </button>
                              )}
                              <button
                                onClick={() => handleToggleMediaApproval(m.mediaId)}
                                className="px-2.5 py-1 rounded bg-white border border-[#DEDAD2] font-bold"
                              >
                                {m.publicationStatus === 'Approved' ? 'Hide' : 'Publish'}
                              </button>
                              <button
                                onClick={() => handleDeleteMediaRecord(m.mediaId)}
                                className="p-1.5 rounded bg-rose-50 text-rose-700 border border-rose-200"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {adminSubTab === 'leads' && (
                <div className="rounded-2xl bg-white border border-[#E5E2DC] overflow-x-auto">
                  <div className="p-4 border-b border-[#E5E2DC] flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-extrabold text-[#111827]">
                        Captured Website Leads &amp; Registered Users
                      </h3>
                      <p className="text-xs text-[#64748B]">
                        Automatically captured whenever visitors unlock details, apply filters, view
                        Page 2+, or post inventory.
                      </p>
                    </div>
                  </div>
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F3F1EC] border-b border-[#E5E2DC] text-[11px] font-extrabold uppercase text-[#64748B]">
                        <th className="py-3 px-4">Role</th>
                        <th className="py-3 px-4">Name &amp; Contact</th>
                        <th className="py-3 px-4">Company / RERA</th>
                        <th className="py-3 px-4">Trigger &amp; Intent</th>
                        <th className="py-3 px-4 text-right">Follow-Up</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E2DC] text-xs">
                      {capturedLeads.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-[#64748B]">
                            No website leads captured yet. Every visitor login or filter unlock
                            will appear here and sync to your Google Sheet.
                          </td>
                        </tr>
                      ) : (
                        capturedLeads.map((lead) => (
                          <tr key={lead.id} className="hover:bg-[#FAF8F5]">
                            <td className="py-3 px-4">
                              <span
                                className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                                  lead.role === 'Broker'
                                    ? 'bg-purple-50 text-purple-800 border border-purple-200'
                                    : lead.role === 'Owner'
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'bg-[#FDF4EF] text-[#C8531E] border border-[#E86124]/30'
                                }`}
                              >
                                {lead.role}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <span className="font-bold text-[#111827] block">{lead.name}</span>
                              <span className="text-slate-600">
                                {lead.phone} {lead.email ? `· ${lead.email}` : ''}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-600">
                              {lead.companyOrRera || '—'}
                            </td>
                            <td className="py-3 px-4">
                              <span className="font-semibold text-[#111827] block">
                                {lead.triggerReason}
                              </span>
                              <span className="text-slate-500">{lead.intentSummary}</span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              {lead.phone && (
                                <a
                                  href={`https://wa.me/91${lead.phone
                                    .replace(/\D/g, '')
                                    .slice(-10)}?text=${encodeURIComponent(
                                    `Hello ${lead.name}, thank you for registering on The Leasing Company (theleasingcompany.in). How can I assist you with your commercial property requirement in Pune?`
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
      )}

      {/* Editorial Footer */}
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
              high-street retail, and pre-leased institutional assets under{' '}
              <span className="text-[#111827] font-semibold">Ascend Commercial Solutions</span>.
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
                href={`https://wa.me/${WHATSAPP_NUMBER}`}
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

      {/* ===================================================================== */}
      {/* PROGRESSIVE LEAD CAPTURE & 4-ROLE LOGIN MODAL                         */}
      {/* ===================================================================== */}
      {isAuthModalOpen && (
        <div
          onClick={() => setIsAuthModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white border border-[#E5E2DC] shadow-2xl overflow-hidden my-8"
          >
            <div className="px-6 py-4 bg-[#ECEAE4] border-b border-[#E2DFD7] flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#C8531E]">
                  THE LEASING COMPANY · VERIFIED ACCESS
                </span>
                <h3 className="text-base sm:text-lg font-extrabold text-[#111827] mt-0.5">
                  {gateTriggerContext.reason}
                </h3>
              </div>
              <button
                onClick={() => setIsAuthModalOpen(false)}
                className="p-2 rounded-xl bg-white border border-[#DEDAD2]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#64748B] mb-2">
                  Select Your Role *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'Client', label: 'Client / Investor', desc: 'Searching space' },
                    { id: 'Owner', label: 'Property Owner', desc: 'Post my property' },
                    { id: 'Broker', label: 'Broker / Partner', desc: 'Explore & post' }
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRegRole(r.id)}
                      className={`p-2.5 rounded-xl border text-left transition ${
                        regRole === r.id
                          ? 'bg-[#FDF4EF] border-[#E86124] text-[#111827]'
                          : 'bg-white border-[#DEDAD2] text-slate-600'
                      }`}
                    >
                      <span className="block text-xs font-extrabold">{r.label}</span>
                      <span className="block text-[10px] text-slate-500 mt-0.5">{r.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {gisReady && (
                <div className="flex flex-col items-center py-2 border-b border-[#E5E2DC]">
                  <div id="tlc-google-signin-btn" />
                  <span className="text-[11px] text-slate-400 mt-2">or register with mobile</span>
                </div>
              )}

              {regError && (
                <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
                  {regError}
                </div>
              )}

              <form onSubmit={handleCompleteGateRegistration} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">Full Name *</label>
                    <input
                      type="text"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="e.g., Rohan Kulkarni"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEDAD2] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">
                      10-Digit WhatsApp Number *
                    </label>
                    <input
                      type="tel"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="e.g., 98220XXXXX"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEDAD2] text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">Email (Optional)</label>
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEDAD2] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">
                      {regRole === 'Broker'
                        ? 'Agency Name / MahaRERA'
                        : regRole === 'Owner'
                        ? 'Building / Project Name'
                        : 'Company / Brand Name'}
                    </label>
                    <input
                      type="text"
                      value={regCompanyOrRera}
                      onChange={(e) => setRegCompanyOrRera(e.target.value)}
                      placeholder={
                        regRole === 'Broker'
                          ? 'e.g., Apex Realty / A521000...'
                          : 'e.g., TechCorp India Pvt Ltd'
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEDAD2] text-xs"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={regWhatsappAlerts}
                    onChange={(e) => setRegWhatsappAlerts(e.target.checked)}
                    className="accent-[#E86124] rounded"
                  />
                  <span>Send matching Pune commercial mandates &amp; floor plans on WhatsApp</span>
                </label>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white font-extrabold text-sm shadow transition"
                >
                  Unlock Full Inventory &amp; Continue →
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* FLOATING SIDE-BY-SIDE COMPARISON BAR                                  */}
      {/* ===================================================================== */}
      {compareItems.length > 0 && activeView === 'public' && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-3xl rounded-2xl bg-[#111827] text-white border border-slate-700 shadow-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E86124] text-white text-xs font-extrabold">
              <Scale className="w-3.5 h-3.5" />
              <span>Compare ({compareItems.length}/3)</span>
            </span>
            {compareItems.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 text-xs font-semibold"
              >
                <span className="truncate max-w-[130px]">{c.projectName}</span>
                <button
                  type="button"
                  onClick={() => toggleCompareProperty(c.id)}
                  className="text-slate-300 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setIsCompareModalOpen(true)}
              className="px-4 py-1.5 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-xs font-extrabold"
            >
              Compare Side-by-Side →
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SIDE-BY-SIDE PROPERTY COMPARISON MODAL                                */}
      {/* ===================================================================== */}
      {isCompareModalOpen && compareItems.length > 0 && (
        <div
          onClick={() => setIsCompareModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl rounded-2xl bg-white border border-[#E5E2DC] shadow-2xl overflow-hidden my-8"
          >
            <div className="px-6 py-4 bg-[#ECEAE4] border-b border-[#E2DFD7] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-[#111827]">
                  Side-by-Side Commercial Property Comparison ({compareItems.length} Units)
                </h3>
                <p className="text-xs text-[#4B5563]">
                  Compare Carpet Area, Effective ₹/sq.ft., Workstations, Parking &amp; Yield before
                  scheduling site visits.
                </p>
              </div>
              <button
                onClick={() => setIsCompareModalOpen(false)}
                className="p-2 rounded-xl bg-white border border-[#DEDAD2]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E5E2DC]">
                    <th className="py-3 px-4 font-extrabold text-[#64748B] w-44">Parameter</th>
                    {compareItems.map((c) => (
                      <th key={c.id} className="py-3 px-4 font-extrabold text-[#111827]">
                        <span className="text-[10px] font-mono text-[#C8531E] block">
                          {c.unitId}
                        </span>
                        {c.projectName}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E2DC]">
                  <tr>
                    <td className="py-2.5 px-4 font-bold text-[#64748B]">Locality &amp; Floor</td>
                    {compareItems.map((c) => (
                      <td key={c.id} className="py-2.5 px-4 font-semibold">
                        {c.location} {c.floorNumber ? `(${c.floorNumber})` : ''}
                      </td>
                    ))}
                  </tr>
                  <tr className="bg-[#FAF8F5]">
                    <td className="py-2.5 px-4 font-bold text-[#64748B]">Transaction &amp; Rate</td>
                    {compareItems.map((c) => (
                      <td key={c.id} className="py-2.5 px-4 font-extrabold text-[#111827]">
                        {formatInrCompact(c.priceInr, c.isLease)}
                        {c.ratePerSqFt ? ` (₹${c.ratePerSqFt}/sq.ft.)` : ''}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-bold text-[#64748B]">Carpet / Built-Up</td>
                    {compareItems.map((c) => (
                      <td key={c.id} className="py-2.5 px-4">
                        {c.carpetArea?.toLocaleString('en-IN')} sq.ft. Carpet
                        {c.builtUpArea ? ` / ${c.builtUpArea.toLocaleString('en-IN')} Built-Up` : ''}
                      </td>
                    ))}
                  </tr>
                  <tr className="bg-[#FAF8F5]">
                    <td className="py-2.5 px-4 font-bold text-[#64748B]">Fit-Out &amp; Seating</td>
                    {compareItems.map((c) => (
                      <td key={c.id} className="py-2.5 px-4">
                        {c.condition || 'Standard'}
                        {c.workstations ? ` · ${c.workstations} WS, ${c.cabins || 0} Cabins` : ''}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-bold text-[#64748B]">Parking &amp; Grade</td>
                    {compareItems.map((c) => (
                      <td key={c.id} className="py-2.5 px-4">
                        {c.carParking || 'Standard'} · {c.buildingGrade || 'Commercial'}
                      </td>
                    ))}
                  </tr>
                  <tr className="bg-[#FAF8F5]">
                    <td className="py-2.5 px-4 font-bold text-[#64748B]">
                      Deposit / Lock-in / Yield
                    </td>
                    {compareItems.map((c) => (
                      <td key={c.id} className="py-2.5 px-4 font-semibold text-emerald-700">
                        {c.isPreLeased && c.yieldPct
                          ? `${c.yieldPct}% Yield (${c.balanceTenure || 'Pre-Leased'})`
                          : `${c.securityDeposit || 'Standard Deposit'} · ${
                              c.lockInPeriod || 'Standard Lock-in'
                            }`}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>

              <div className="mt-5 flex flex-wrap justify-end gap-3">
                {isPrivilegedAdmin && (
                  <a
                    href={buildBrokerGroupBroadcastUrl(compareItems, false)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Share Comparison to Broker Group ↗</span>
                  </a>
                )}
                {currentUser?.role === 'Broker' && (
                  <a
                    href={buildBrokerGroupBroadcastUrl(compareItems, true)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Share Unbranded Comparison to Client ↗</span>
                  </a>
                )}
                <a
                  href={buildBulkWhatsAppUrl(compareItems)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-2.5 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Schedule Inspection for All {compareItems.length} ↗</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PROPERTY DETAIL MODAL (GALLERY, SPECS, DEPOSIT/ROI CALCULATOR & PDF)  */}
      {/* ===================================================================== */}
      {selectedProperty && (
        <div
          onClick={() => setSelectedProperty(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl bg-white border border-[#E5E2DC] shadow-2xl overflow-hidden my-8"
          >
            {/* Gallery Carousel Header */}
            <div className="relative h-64 sm:h-80 w-full bg-[#ECEAE4]">
              {selectedPropertyMedia.photos.length > 0 ? (
                <>
                  <img
                    src={
                      selectedPropertyMedia.photos[
                        activeGalleryIdx % selectedPropertyMedia.photos.length
                      ]?.url
                    }
                    alt={
                      selectedPropertyMedia.photos[
                        activeGalleryIdx % selectedPropertyMedia.photos.length
                      ]?.alt
                    }
                    onClick={() =>
                      setLightboxPhoto(
                        selectedPropertyMedia.photos[
                          activeGalleryIdx % selectedPropertyMedia.photos.length
                        ]
                      )
                    }
                    className="w-full h-full object-cover cursor-zoom-in"
                  />
                  <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />
                  <span className="absolute bottom-3 left-4 text-xs font-bold text-white">
                    {
                      selectedPropertyMedia.photos[
                        activeGalleryIdx % selectedPropertyMedia.photos.length
                      ]?.label
                    }{' '}
                    ({(activeGalleryIdx % selectedPropertyMedia.photos.length) + 1}/
                    {selectedPropertyMedia.photos.length}) · Click photo to enlarge
                  </span>

                  {selectedPropertyMedia.photos.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveGalleryIdx(
                            (prev) =>
                              (prev - 1 + selectedPropertyMedia.photos.length) %
                              selectedPropertyMedia.photos.length
                          )
                        }
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 text-[#111827] shadow"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveGalleryIdx(
                            (prev) => (prev + 1) % selectedPropertyMedia.photos.length
                          )
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 text-[#111827] shadow"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                  <Building2 className="w-12 h-12 text-[#9CA3AF] mb-2" />
                  <h4 className="text-base font-extrabold text-[#111827]">
                    {selectedProperty.projectName} ({selectedProperty.unitId})
                  </h4>
                  <p className="text-xs text-[#64748B] mt-1">
                    Unit photographs are currently being verified. Click WhatsApp below for live
                    walkthrough video &amp; photos.
                  </p>
                </div>
              )}

              <button
                onClick={() => setSelectedProperty(null)}
                className="absolute top-3.5 right-3.5 p-2 rounded-full bg-white/95 text-[#111827] shadow"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded bg-[#FDF4EF] text-[#C8531E] text-xs font-extrabold uppercase">
                      {selectedProperty.categoryLabel}
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-500">
                      Unit: {selectedProperty.unitId}
                      {selectedProperty.projectId ? ` · Project: ${selectedProperty.projectId}` : ''}
                    </span>
                  </div>
                  <h3 className="text-2xl font-extrabold text-[#111827] mt-1">
                    {selectedProperty.projectName} — {selectedProperty.assetType}
                  </h3>
                  <p className="text-sm text-[#64748B] flex items-center gap-1 mt-0.5">
                    <MapPin className="w-4 h-4 text-[#E86124]" />
                    {selectedProperty.location}, {selectedProperty.zone}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F7F5F0] text-right">
                  <span className="text-[10px] font-extrabold uppercase text-[#64748B] block">
                    {selectedProperty.isLease ? 'ASKING MONTHLY RENT' : 'QUOTING VALUE'}
                  </span>
                  <span className="text-2xl font-extrabold text-[#111827]">
                    {formatInrCompact(selectedProperty.priceInr, selectedProperty.isLease)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC]">
                  <span className="text-[#64748B] block">Carpet Area</span>
                  <span className="font-extrabold text-[#111827] text-sm mt-0.5 block">
                    {selectedProperty.carpetArea?.toLocaleString('en-IN')} sq.ft.
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC]">
                  <span className="text-[#64748B] block">Built-Up Area</span>
                  <span className="font-extrabold text-[#111827] text-sm mt-0.5 block">
                    {selectedProperty.builtUpArea
                      ? `${selectedProperty.builtUpArea.toLocaleString('en-IN')} sq.ft.`
                      : 'On Request'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC]">
                  <span className="text-[#64748B] block">Fit-Out / Condition</span>
                  <span className="font-extrabold text-[#111827] text-sm mt-0.5 block">
                    {selectedProperty.condition || 'Standard'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC]">
                  <span className="text-[#64748B] block">Effective Rate</span>
                  <span className="font-extrabold text-[#111827] text-sm mt-0.5 block">
                    {selectedProperty.ratePerSqFt
                      ? `₹${selectedProperty.ratePerSqFt}/sq.ft.`
                      : 'On Request'}
                  </span>
                </div>
              </div>

              {/* Commercial Office Seating, Parking & Commercial Terms */}
              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC] space-y-3">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#111827] block">
                  Commercial Layout, Parking &amp; Lease / Investment Terms
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-[#64748B] block">Building &amp; Floor</span>
                    <span className="font-bold text-[#111827]">
                      {selectedProperty.buildingGrade || 'Commercial'}{' '}
                      {selectedProperty.floorNumber ? `· ${selectedProperty.floorNumber}` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block">Seating / Layout</span>
                    <span className="font-bold text-[#111827]">
                      {selectedProperty.workstations
                        ? `${selectedProperty.workstations} WS · ${
                            selectedProperty.cabins || 0
                          } Cabins · ${selectedProperty.meetingRooms || 0} Mtg`
                        : selectedProperty.retailFrontage || 'Open Floor Plate'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block">Car Parking &amp; Pantry</span>
                    <span className="font-bold text-[#111827]">
                      {selectedProperty.carParking || 'On Request'}{' '}
                      {selectedProperty.pantry ? `· ${selectedProperty.pantry}` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block">Deposit / Lock-in</span>
                    <span className="font-bold text-[#111827]">
                      {selectedProperty.securityDeposit || 'Standard'}{' '}
                      {selectedProperty.lockInPeriod ? `· ${selectedProperty.lockInPeriod}` : ''}
                    </span>
                  </div>
                </div>
              </div>

              {/* Interactive Pre-Leased Investor Yield & Appreciation Estimator */}
              {selectedProperty.isPreLeased &&
                selectedProperty.priceInr &&
                selectedProperty.currentMonthlyRent && (
                  <div className="p-4 rounded-xl bg-[#E8F5EC] border border-emerald-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#1E6F3D]">
                          PRE-LEASED INVESTOR SNAPSHOT &amp; {roiHorizonYears}-YEAR RETURN ESTIMATOR
                        </span>
                        <h4 className="text-sm font-extrabold text-[#111827]">
                          Tenant: {selectedProperty.tenantProfile || 'Corporate MNC Tenant'} ·
                          Balance Tenure: {selectedProperty.balanceTenure || 'Long-Term Lease'}
                        </h4>
                      </div>
                      <span className="px-3 py-1 rounded-lg bg-white text-[#1E6F3D] text-xs font-extrabold border border-emerald-200">
                        {selectedProperty.yieldPct}% Gross Yield
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                      <div className="p-3 rounded-xl bg-white border border-emerald-100">
                        <span className="text-[#64748B] block">
                          Projected {roiHorizonYears}-Yr Rental Income
                        </span>
                        <span className="text-base font-extrabold text-[#111827] mt-0.5 block">
                          {formatInrCompact(
                            Math.round(
                              selectedProperty.currentMonthlyRent * 12 * roiHorizonYears * 1.08
                            )
                          )}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-white border border-emerald-100">
                        <span className="text-[#64748B] block">
                          Est. Capital Value ({roiAppreciationPct}%/yr)
                        </span>
                        <span className="text-base font-extrabold text-[#111827] mt-0.5 block">
                          {formatInrCompact(
                            Math.round(
                              selectedProperty.priceInr *
                                Math.pow(1 + roiAppreciationPct / 100, roiHorizonYears)
                            )
                          )}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-white border border-emerald-100 flex flex-col justify-center">
                        <label className="text-[11px] font-bold text-[#64748B] flex justify-between">
                          <span>Horizon: {roiHorizonYears} Yrs</span>
                          <span>Growth: {roiAppreciationPct}%</span>
                        </label>
                        <input
                          type="range"
                          min={3}
                          max={10}
                          value={roiHorizonYears}
                          onChange={(e) => setRoiHorizonYears(Number(e.target.value))}
                          className="accent-[#1E6F3D] mt-1.5"
                        />
                      </div>
                    </div>
                  </div>
                )}

              {/* Approved Floor Plans & Brochures from Property Media Registry */}
              {selectedPropertyMedia.documents.length > 0 && (
                <div className="p-4 rounded-xl bg-[#FDF4EF] border border-[#E86124]/30 space-y-2">
                  <span className="text-xs font-extrabold uppercase text-[#C8531E] block">
                    Approved Floor Plans &amp; Brochures
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {selectedPropertyMedia.documents.map((doc) => (
                      <a
                        key={doc.mediaId}
                        href={doc.driveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#DEDAD2] text-xs font-bold text-[#111827] hover:border-[#E86124]"
                      >
                        <FileText className="w-4 h-4 text-[#E86124]" />
                        <span>{doc.originalFilename} ↗</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Role-Scoped Bottom Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E5E2DC]">
                <a
                  href={buildWhatsAppUrl(selectedProperty, currentUser)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-3 px-4 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-xs sm:text-sm font-extrabold text-center shadow transition inline-flex items-center justify-center gap-1.5"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Schedule Site Visit on WhatsApp ↗</span>
                </a>

                {isPrivilegedAdmin ? (
                  <a
                    href={buildBrokerGroupBroadcastUrl(selectedProperty, false)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold text-center transition inline-flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-4 h-4" />
                    <span>Share to Broker WhatsApp Group ↗</span>
                  </a>
                ) : currentUser?.role === 'Broker' ? (
                  <a
                    href={buildBrokerGroupBroadcastUrl(selectedProperty, true)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold text-center transition inline-flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-4 h-4" />
                    <span>Forward Unbranded Spec to Client ↗</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => handleCopyPropertyLink(selectedProperty, e)}
                    className="py-3 px-4 rounded-xl bg-white hover:bg-[#FAF8F5] text-[#111827] border border-[#DEDAD2] text-xs sm:text-sm font-extrabold text-center transition inline-flex items-center justify-center gap-1.5"
                  >
                    <Link2 className="w-4 h-4 text-[#E86124]" />
                    <span>Copy Rich WhatsApp Link</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Photo Lightbox */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
        >
          <button
            onClick={() => setLightboxPhoto(null)}
            className="absolute top-5 right-5 p-2.5 rounded-full bg-white text-[#111827]"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxPhoto.url}
            alt={lightboxPhoto.alt}
            className="max-h-[82vh] max-w-full rounded-xl object-contain"
          />
          <p className="text-white text-xs font-semibold mt-3">{lightboxPhoto.alt}</p>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3-STEP GUIDED "LIST PROPERTY" WIZARD & MY SUBMISSIONS INSIGHTS        */}
      {/* ===================================================================== */}
      {isSubmitModalOpen && (
        <div
          onClick={() => setIsSubmitModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-white border border-[#E5E2DC] shadow-2xl overflow-hidden my-8"
          >
            <div className="px-6 py-4 bg-[#ECEAE4] border-b border-[#E2DFD7] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-[#111827]">
                  Partner &amp; Owner Commercial Listing Portal
                </h3>
                <p className="text-xs text-[#4B5563]">
                  Owner &amp; Broker contacts stay strictly private with TLC Advisory.
                </p>
              </div>
              <button
                onClick={() => setIsSubmitModalOpen(false)}
                className="p-2 rounded-xl bg-white border border-[#DEDAD2]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 pt-4 border-b border-[#E5E2DC] flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSubmitModalTab('form')}
                className={`pb-3 text-xs font-extrabold border-b-2 transition ${
                  submitModalTab === 'form'
                    ? 'border-[#E86124] text-[#C8531E]'
                    : 'border-transparent text-slate-500'
                }`}
              >
                + Post New Property (3-Step Wizard)
              </button>
              <button
                type="button"
                onClick={() => setSubmitModalTab('my-submissions')}
                className={`pb-3 text-xs font-extrabold border-b-2 transition ${
                  submitModalTab === 'my-submissions'
                    ? 'border-[#E86124] text-[#C8531E]'
                    : 'border-transparent text-slate-500'
                }`}
              >
                My Submissions &amp; Performance ({myPartnerSubmissions.length})
              </button>
            </div>

            {submitModalTab === 'my-submissions' ? (
              <div className="p-6 space-y-3 max-h-[65vh] overflow-y-auto">
                {myPartnerSubmissions.length === 0 ? (
                  <p className="text-xs text-center text-[#64748B] py-8">
                    You haven&apos;t submitted any commercial mandates yet. Use the 3-step wizard to
                    post your property.
                  </p>
                ) : (
                  myPartnerSubmissions.map((sub) => {
                    const isLive = isListingPublicEligible(sub);
                    const matchingViews = capturedLeads.filter((l) =>
                      String(l.intentSummary || '').includes(sub.unitId)
                    ).length;
                    return (
                      <div
                        key={sub.id}
                        className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#C8531E]">
                              {sub.unitId}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                isLive
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {isLive ? 'Live & Verified' : sub.verificationStatus}
                            </span>
                          </div>
                          <h4 className="text-sm font-extrabold text-[#111827] mt-1">
                            {sub.projectName} · {sub.location}
                          </h4>
                          <p className="text-xs text-[#64748B]">
                            {sub.carpetArea?.toLocaleString('en-IN')} sq.ft. ·{' '}
                            {formatInrCompact(sub.priceInr, sub.isLease)}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-extrabold text-[#111827] block">
                            {matchingViews} Verified Views
                          </span>
                          <span className="text-[10px] text-[#64748B]">
                            Leads routed via TLC Desk
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : submitSuccessId ? (
              <div className="p-8 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-xl font-extrabold text-[#111827]">
                  Submitted for Verification ({submitSuccessId})
                </h4>
                <p className="text-xs text-[#4B5563] max-w-md mx-auto">
                  Our team will verify your mandate, approve attached media, and publish it live on
                  theleasingcompany.in.
                </p>
                <div className="flex justify-center gap-2 pt-2">
                  <button
                    onClick={() => setSubmitModalTab('my-submissions')}
                    className="px-4 py-2.5 rounded-xl border border-[#DEDAD2] text-xs font-bold"
                  >
                    Track in My Submissions
                  </button>
                  <button
                    onClick={() => setIsSubmitModalOpen(false)}
                    className="px-5 py-2.5 rounded-xl bg-[#E86124] text-white text-xs font-bold"
                  >
                    Back to Portal
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handlePartnerSubmitProperty} className="p-6 space-y-4">
                {(() => {
                  let score = 40;
                  if (partnerForm.projectName && partnerForm.carpetArea && partnerForm.priceInr)
                    score += 25;
                  if (
                    partnerForm.workstations ||
                    partnerForm.carParking ||
                    partnerForm.floorNumber
                  )
                    score += 15;
                  if (partnerForm.photoDriveUrl.trim()) score += 10;
                  if (partnerForm.floorPlanDriveUrl.trim()) score += 10;

                  return (
                    <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC] space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 font-extrabold">
                          <span
                            className={`px-2 py-0.5 rounded ${
                              wizardStep === 1
                                ? 'bg-[#E86124] text-white'
                                : 'bg-white border border-[#DEDAD2] text-slate-600'
                            }`}
                          >
                            1. Location &amp; Price
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded ${
                              wizardStep === 2
                                ? 'bg-[#E86124] text-white'
                                : 'bg-white border border-[#DEDAD2] text-slate-600'
                            }`}
                          >
                            2. Fit-Out &amp; Terms
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded ${
                              wizardStep === 3
                                ? 'bg-[#E86124] text-white'
                                : 'bg-white border border-[#DEDAD2] text-slate-600'
                            }`}
                          >
                            3. Photos &amp; Plan
                          </span>
                        </div>
                        <span className="font-extrabold text-emerald-700">
                          Listing Score: {score}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 transition-all"
                          style={{ width: `${score}%` }}
                        />
                      </div>
                    </div>
                  );
                })()}

                {partnerFormError && (
                  <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium">
                    {partnerFormError}
                  </div>
                )}

                {wizardStep === 1 && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold mb-1">Role *</label>
                        <select
                          value={partnerForm.submitterRole}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, submitterRole: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        >
                          <option value="Owner">Direct Property Owner</option>
                          <option value="Channel Partner / Broker">Channel Partner / Broker</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Full Name *</label>
                        <input
                          type="text"
                          value={partnerForm.submitterName}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, submitterName: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Mobile / WhatsApp *</label>
                        <input
                          type="tel"
                          value={partnerForm.submitterPhone}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, submitterPhone: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold mb-1">
                          Transaction Category *
                        </label>
                        <select
                          value={partnerForm.tab}
                          onChange={(e) => setPartnerForm({ ...partnerForm, tab: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        >
                          <option value="Commercial Lease Inventory">Commercial Lease</option>
                          <option value="Commercial Resale Inventory">
                            Commercial Outright / Pre-Leased
                          </option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">
                          Project / Building Name *
                        </label>
                        <input
                          type="text"
                          value={partnerForm.projectName}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, projectName: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold mb-1">Locality *</label>
                        <select
                          value={partnerForm.location}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, location: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        >
                          {PUNE_LOCALITIES.map((loc) => (
                            <option key={loc} value={loc}>
                              {loc}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">
                          Carpet Area (Sq Ft) *
                        </label>
                        <input
                          type="number"
                          value={partnerForm.carpetArea}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, carpetArea: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">
                          Expected Rent / Price (₹) *
                        </label>
                        <input
                          type="text"
                          value={partnerForm.priceInr}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, priceInr: e.target.value })
                          }
                          placeholder="e.g., 175000 or 2.5 Cr"
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {wizardStep === 2 && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-bold mb-1">Fit-Out Condition</label>
                        <select
                          value={partnerForm.condition}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, condition: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        >
                          <option value="Warm Shell">Warm Shell</option>
                          <option value="Fully Furnished">Fully Furnished</option>
                          <option value="Bare Shell">Bare Shell</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Workstations</label>
                        <input
                          type="number"
                          value={partnerForm.workstations}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, workstations: e.target.value })
                          }
                          placeholder="e.g., 45"
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Cabins</label>
                        <input
                          type="number"
                          value={partnerForm.cabins}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, cabins: e.target.value })
                          }
                          placeholder="e.g., 3"
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Car Parking</label>
                        <input
                          type="text"
                          value={partnerForm.carParking}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, carParking: e.target.value })
                          }
                          placeholder="e.g., 3 Covered"
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold mb-1">Floor Number</label>
                        <input
                          type="text"
                          value={partnerForm.floorNumber}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, floorNumber: e.target.value })
                          }
                          placeholder="e.g., 8th Floor"
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Security Deposit</label>
                        <input
                          type="text"
                          value={partnerForm.securityDeposit}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, securityDeposit: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Lock-in Period</label>
                        <input
                          type="text"
                          value={partnerForm.lockInPeriod}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, lockInPeriod: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {wizardStep === 3 && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        Property Photos Google Drive Link (Optional — Boosts Score +10%)
                      </label>
                      <input
                        type="text"
                        value={partnerForm.photoDriveUrl}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, photoDriveUrl: e.target.value })
                        }
                        placeholder="https://drive.google.com/file/d/..."
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        Floor Plan / Brochure PDF Link (Optional — Boosts Score +10%)
                      </label>
                      <input
                        type="text"
                        value={partnerForm.floorPlanDriveUrl}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, floorPlanDriveUrl: e.target.value })
                        }
                        placeholder="https://drive.google.com/file/d/..."
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        Private Remarks for TLC Advisory (Never shown publicly)
                      </label>
                      <textarea
                        rows={2}
                        value={partnerForm.notes}
                        onChange={(e) => setPartnerForm({ ...partnerForm, notes: e.target.value })}
                        placeholder="Key possession availability, visiting hours, or brokerage terms..."
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="flex justify-between items-center pt-2 border-t border-[#E5E2DC]">
                  {wizardStep > 1 ? (
                    <button
                      type="button"
                      onClick={() => setWizardStep((s) => s - 1)}
                      className="px-4 py-2 rounded-xl border border-[#DEDAD2] text-xs font-bold"
                    >
                      ← Previous Step
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsSubmitModalOpen(false)}
                      className="px-4 py-2 rounded-xl border border-[#DEDAD2] text-xs font-bold"
                    >
                      Cancel
                    </button>
                  )}

                  {wizardStep < 3 ? (
                    <button
                      type="button"
                      onClick={() => setWizardStep((s) => s + 1)}
                      className="px-5 py-2 rounded-xl bg-[#111827] text-white text-xs font-bold"
                    >
                      Next Step →
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={isSubmittingPartner}
                      className="px-5 py-2 rounded-xl bg-[#E86124] text-white text-xs font-bold"
                    >
                      {isSubmittingPartner ? 'Submitting...' : 'Submit Property for Approval'}
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Apps Script Integration Code Modal */}
      {isScriptModalOpen && (
        <div
          onClick={() => setIsScriptModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl bg-white border border-[#E5E2DC] p-6 space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-[#111827]">
                Google Apps Script: Drive Media Sync &amp; Website Leads Bridge
              </h3>
              <button
                onClick={() => setIsScriptModalOpen(false)}
                className="p-1.5 rounded-lg border border-[#DEDAD2]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4B5563]">
              Paste this into your <strong>TLC App script</strong> (`PublicWebsiteFeed.gs`). It
              indexes <code>TLC1_Property_Media</code> (`1OQl0JShcCAwAFtzto6zrPGVP9ssifl5U`) into
              the <strong>Property Media Registry</strong> tab while keeping confidential cost
              sheets internal, and logs all Client/Owner/Broker logins into{' '}
              <strong>Website Leads &amp; Users</strong>.
            </p>
            <pre className="p-4 rounded-xl bg-[#111827] text-emerald-300 text-[11px] font-mono overflow-x-auto max-h-80">
              {UNIFIED_APPS_SCRIPT_SNIPPET}
            </pre>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(UNIFIED_APPS_SCRIPT_SNIPPET);
                setCopiedScript(true);
                setTimeout(() => setCopiedScript(false), 2000);
              }}
              className="px-4 py-2 rounded-xl bg-[#E86124] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              {copiedScript ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copiedScript ? 'Copied!' : 'Copy Apps Script Code'}</span>
            </button>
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
                TLC Master Sheet Web App URL
              </h3>
              <button onClick={() => setIsSettingsOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveFeedUrl} className="space-y-3">
              <textarea
                rows={3}
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec?public=1"
                className="w-full p-3 rounded-xl border border-[#DEDAD2] text-xs font-mono"
              />
              <div className="flex justify-between">
                <button
                  type="button"
                  onClick={handleResetDefaultUrl}
                  className="px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs font-bold"
                >
                  Reset Default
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

      {/* Admin Add/Edit Modal with Complete Commercial Office & Financial Fields */}
      {editorModalOpen && (
        <div
          onClick={closePropertyEditor}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl bg-white border border-[#E5E2DC] p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-[#111827]">
                {editingOriginalId ? `Edit ${formState.unitId}` : 'Add Property'}
              </h3>
              <button onClick={closePropertyEditor}>
                <X className="w-4 h-4" />
              </button>
            </div>
            {formError && <p className="text-xs text-rose-600 font-bold">{formError}</p>}
            <form onSubmit={handleSavePropertyForm} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Transaction *</label>
                  <select
                    value={formState.tab}
                    disabled={Boolean(editingOriginalId)}
                    onChange={(e) => setFormState({ ...formState, tab: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                  >
                    <option value="Commercial Lease Inventory">Lease</option>
                    <option value="Commercial Resale Inventory">Sale</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Unit ID *</label>
                  <input
                    type="text"
                    value={formState.unitId}
                    readOnly={Boolean(editingOriginalId)}
                    onChange={(e) => setFormState({ ...formState, unitId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Project ID (Drive Link)</label>
                  <input
                    type="text"
                    value={formState.projectId}
                    onChange={(e) => setFormState({ ...formState, projectId: e.target.value })}
                    placeholder="e.g., CP-0415"
                    className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Project Name *</label>
                  <input
                    type="text"
                    value={formState.projectName}
                    onChange={(e) => setFormState({ ...formState, projectName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Locality *</label>
                  <select
                    value={formState.location}
                    onChange={(e) => setFormState({ ...formState, location: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                  >
                    {PUNE_LOCALITIES.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Asset Type *</label>
                  <input
                    type="text"
                    value={formState.assetType}
                    onChange={(e) => setFormState({ ...formState, assetType: e.target.value })}
                    placeholder="Office Space / Retail Shop / Showroom"
                    className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Carpet Area (Sq Ft) *</label>
                  <input
                    type="number"
                    value={formState.carpetArea}
                    onChange={(e) => setFormState({ ...formState, carpetArea: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Built-Up Area (Sq Ft)</label>
                  <input
                    type="number"
                    value={formState.builtUpArea}
                    onChange={(e) => setFormState({ ...formState, builtUpArea: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Rent / Price (₹) *</label>
                  <input
                    type="text"
                    value={formState.priceInr}
                    onChange={(e) => setFormState({ ...formState, priceInr: e.target.value })}
                    placeholder="e.g., 175000 or 2.5 Cr"
                    className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Fit-Out Condition</label>
                  <select
                    value={formState.condition}
                    onChange={(e) => setFormState({ ...formState, condition: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                  >
                    <option value="Warm Shell">Warm Shell</option>
                    <option value="Fully Furnished">Fully Furnished</option>
                    <option value="Bare Shell">Bare Shell</option>
                  </select>
                </div>
              </div>

              <AdminPhotoPicker
                clientId={googleClientId}
                value={formState.imageUrl}
                imageUrl={normalizeImageUrl(formState.imageUrl)}
                onChange={(imageUrl) => setFormState((previous) => ({ ...previous, imageUrl }))}
                onBusyChange={setPhotoUploading}
                onPendingChange={setPhotoPending}
                disabled={isSavingRecord}
              />
              <details open={formState.isPreLeased} className="rounded-xl border border-[#DEDAD2] p-3">
                <summary className="cursor-pointer text-sm font-bold">More details and private contacts</summary>
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1">Building Grade</label>
                      <input
                        type="text"
                        value={formState.buildingGrade}
                        onChange={(e) => setFormState({ ...formState, buildingGrade: e.target.value })}
                        placeholder="Grade-A IT Park"
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Floor Number</label>
                      <input
                        type="text"
                        value={formState.floorNumber}
                        onChange={(e) => setFormState({ ...formState, floorNumber: e.target.value })}
                        placeholder="e.g., 8th Floor"
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Workstations</label>
                      <input
                        type="number"
                        value={formState.workstations}
                        onChange={(e) => setFormState({ ...formState, workstations: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Cabins / Meeting Rms</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="number"
                          value={formState.cabins}
                          onChange={(e) => setFormState({ ...formState, cabins: e.target.value })}
                          placeholder="Cabins"
                          className="w-full px-2 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                        <input
                          type="number"
                          value={formState.meetingRooms}
                          onChange={(e) => setFormState({ ...formState, meetingRooms: e.target.value })}
                          placeholder="Mtg"
                          className="w-full px-2 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1">Car Parking</label>
                      <input
                        type="text"
                        value={formState.carParking}
                        onChange={(e) => setFormState({ ...formState, carParking: e.target.value })}
                        placeholder="e.g., 3 Covered"
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Pantry / Frontage</label>
                      <input
                        type="text"
                        value={formState.pantry}
                        onChange={(e) => setFormState({ ...formState, pantry: e.target.value })}
                        placeholder="Dry Pantry / 30ft Frontage"
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Security Deposit</label>
                      <input
                        type="text"
                        value={formState.securityDeposit}
                        onChange={(e) =>
                          setFormState({ ...formState, securityDeposit: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Lock-in Period</label>
                      <input
                        type="text"
                        value={formState.lockInPeriod}
                        onChange={(e) => setFormState({ ...formState, lockInPeriod: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                  </div>

                  {formState.tab === 'Commercial Resale Inventory' && (
                    <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC] space-y-2.5">
                      <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formState.isPreLeased}
                          onChange={(e) =>
                            setFormState({ ...formState, isPreLeased: e.target.checked })
                          }
                          className="accent-[#E86124] rounded"
                        />
                        <span>Pre-Leased Investment Asset (Auto-calculates Gross Yield %)</span>
                      </label>
                      {formState.isPreLeased && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <input
                            type="text"
                            value={formState.currentMonthlyRent}
                            onChange={(e) =>
                              setFormState({ ...formState, currentMonthlyRent: e.target.value })
                            }
                            placeholder="Current Monthly Rent (₹)"
                            className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                          />
                          <input
                            type="text"
                            value={formState.tenantProfile}
                            onChange={(e) =>
                              setFormState({ ...formState, tenantProfile: e.target.value })
                            }
                            placeholder="Tenant Profile (e.g., MNC IT)"
                            className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                          />
                          <input
                            type="text"
                            value={formState.balanceTenure}
                            onChange={(e) =>
                              setFormState({ ...formState, balanceTenure: e.target.value })
                            }
                            placeholder="Balance Tenure (e.g., 6 Yrs)"
                            className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        Owner / Broker Name (Private CRM Only)
                      </label>
                      <input
                        type="text"
                        value={formState.ownerName}
                        onChange={(e) => setFormState({ ...formState, ownerName: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        Owner / Broker Phone (Private CRM Only)
                      </label>
                      <input
                        type="tel"
                        value={formState.ownerPhone}
                        onChange={(e) => setFormState({ ...formState, ownerPhone: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DEDAD2] text-xs"
                      />
                    </div>
                  </div>

                </div>
              </details>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closePropertyEditor}
                  className="px-4 py-2 rounded-xl border border-[#DEDAD2] text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingRecord || photoUploading || photoPending}
                  className="px-5 py-2 rounded-xl bg-[#E86124] text-white text-xs font-bold"
                >
                  {isSavingRecord ? 'Saving...' : 'Save Property'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shortlist Drawer */}
      {isShortlistOpen && (
        <div
          onClick={() => setIsShortlistOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white h-full p-6 flex flex-col justify-between overflow-y-auto"
          >
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#E5E2DC]">
                <h3 className="text-lg font-extrabold text-[#111827]">
                  Shortlisted ({shortlistedItems.length})
                </h3>
                <button onClick={() => setIsShortlistOpen(false)}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="mt-4 space-y-3">
                {shortlistedItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC] flex justify-between"
                  >
                    <div>
                      <span className="text-[10px] font-mono text-[#C8531E]">{item.unitId}</span>
                      <h4 className="text-sm font-bold text-[#111827]">{item.projectName}</h4>
                      <p className="text-xs text-[#64748B]">
                        {item.location} · {formatInrCompact(item.priceInr, item.isLease)}
                      </p>
                    </div>
                    <button onClick={() => toggleShortlist(item.id)}>
                      <X className="w-4 h-4 text-slate-400" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            {shortlistedItems.length > 0 && (
              <div className="space-y-2 pt-4 border-t border-[#E5E2DC]">
                <a
                  href={buildBulkWhatsAppUrl(shortlistedItems)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 rounded-xl bg-[#E86124] text-white font-bold text-xs text-center block"
                >
                  Send Client Enquiry ({shortlistedItems.length} Units) ↗
                </a>
                {isPrivilegedAdmin && (
                  <a
                    href={buildBrokerGroupBroadcastUrl(shortlistedItems, false)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs text-center block"
                  >
                    Forward All to Broker WhatsApp Group ↗
                  </a>
                )}
                {currentUser?.role === 'Broker' && !isPrivilegedAdmin && (
                  <a
                    href={buildBrokerGroupBroadcastUrl(shortlistedItems, true)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs text-center block"
                  >
                    Share Unbranded Specs to My Client ↗
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmItem && (
        <div
          onClick={() => setDeleteConfirmItem(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white p-6 space-y-4"
          >
            <h4 className="text-base font-extrabold text-[#111827]">
              Delete {deleteConfirmItem.unitId}?
            </h4>
            <p className="text-xs text-[#64748B]">
              This removes the property permanently from the portal.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteConfirmItem(null)}
                className="px-4 py-2 rounded-xl border border-[#DEDAD2] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

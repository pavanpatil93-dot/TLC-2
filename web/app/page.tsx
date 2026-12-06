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
  CheckCircle
} from 'lucide-react';

// Default Google Apps Script endpoint supplied by user
const DEFAULT_FEED_URL =
  'https://script.googleusercontent.com/macros/echo?user_content_key=AUkAhnR-qnslqOkuiGIVB4FrESMjXIxRbHqAsEI7c3qAFeYIcG_3wyQ954pMU7f_VNtjS4u1ZxhLuyV6D1fwxFFsh1WGrs2onDoPipE90_0SsD1tP-x09PgdSV1a0ztIgkYmWJYFxRcaPRKOKW3KsOAXcui3qmXMzcPa4YwI8IyxuPfNnugng_XA80-06ozaYh5Ee8P9hC7A1QF9uC23rmsLypY1LBWdFyjCfUln4C6Pfrnj4WGhnLktC9jzEn5I-jGpTe5DHSkvcB8nr4i_z3ShF0WRh9Of20K4DKULE0tH&lib=MivvmRey8rtJxZVsFg5NSrTQpKUrsqyHt';

const WHATSAPP_NUMBER = '919766880099';
const STORAGE_URL_KEY = 'tlc_public_feed_url_v1';
const STORAGE_SHORTLIST_KEY = 'tlc_shortlisted_units_v1';
const STORAGE_ADMIN_INVENTORY_KEY = 'tlc_admin_inventory_v2';
const STORAGE_ADMIN_PIN_KEY = 'tlc_admin_pin_v2';
const STORAGE_ADMIN_KEY_KEY = 'tlc_admin_api_key_v2';
const STORAGE_GOOGLE_CLIENT_ID_KEY = 'tlc_google_client_id_v3';
const STORAGE_AUTH_USER_KEY = 'tlc_auth_user_v3';
const STORAGE_ALLOWED_ADMINS_KEY = 'tlc_allowed_admin_emails_v3';
const DEFAULT_ADMIN_PIN = '2026';
const DEFAULT_ALLOWED_ADMINS = ['pawan@theleasingcompany.in', 'admin@theleasingcompany.in'];

const SHEET_TABS = [
  'Commercial Lease Inventory',
  'Commercial Resale Inventory',
  'Residential Under Construction',
  'Residential Resale',
  'Residential Rentals'
];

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

const PHASE2_APPS_SCRIPT_SNIPPET = `/**
 * PHASE 2 & 3 ADMIN WRITE-BACK HANDLER (Paste inside PublicWebsiteFeed.gs)
 * Verifies either API_KEY or a valid Google Sign-In ID token from an authorized TLC Admin email.
 * Then call handleAdminWebsitePost(e) at the top of doPost(e) in Code.gs:
 *   const adminRes = handleAdminWebsitePost(e);
 *   if (adminRes) return adminRes;
 */
function handleAdminWebsitePost(e) {
  if (!e || !e.postData || !e.postData.contents) return null;
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return null;
  }
  if (!body || !body.websiteAdminAction) return null;

  const expectedKey = PropertiesService.getScriptProperties().getProperty("API_KEY") || "";
  const allowedAdmins = ["pawan@theleasingcompany.in", "admin@theleasingcompany.in"];
  let authorizedEmail = "";

  if (body.googleIdToken) {
    try {
      const tokenRes = UrlFetchApp.fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(body.googleIdToken));
      const tokenInfo = JSON.parse(tokenRes.getContentText());
      const email = String(tokenInfo.email || "").toLowerCase();
      if (tokenInfo.email_verified === "true" && (allowedAdmins.includes(email) || email.endsWith("@theleasingcompany.in"))) {
        authorizedEmail = email;
      }
    } catch (tokenErr) {}
  }

  const keyValid = expectedKey && body.adminKey === expectedKey;
  if (!authorizedEmail && !keyValid) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "UNAUTHORIZED_GOOGLE_OR_KEY" }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(body.tab);
  if (!sheet) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "TAB_NOT_FOUND" }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const data = sheet.getDataRange().getValues();
  const headers = data[0].map(h => String(h).trim());
  const unitIdx = headers.indexOf("Unit ID");
  const item = body.listing || {};
  const unitId = String(item.unitId || "").trim();

  // Map normalized fields back to exact sheet column headers
  const fieldMap = {
    "Unit ID": unitId,
    "Project / Building Name": item.projectName,
    "Project Name": item.projectName,
    "Society / Project Name": item.projectName,
    "Location": item.location,
    "Pune Zone / Region": item.zone,
    "Asset Type": item.assetType,
    "Configuration": item.assetType,
    "Total Carpet Area (Sq Ft)": item.carpetArea || "",
    "Carpet Area (Sq Ft)": item.carpetArea || "",
    "Total Built-Up Area (Sq Ft)": item.builtUpArea || "",
    "Asking Rent / Month (₹)": item.isLease ? (item.priceInr || "") : "",
    "Base / Agreement Value (₹)": !item.isLease ? (item.priceInr || "") : "",
    "Agreement Value (₹)": !item.isLease ? (item.priceInr || "") : "",
    "Asking Price (₹)": !item.isLease ? (item.priceInr || "") : "",
    "Condition / Fit-out": item.condition || "",
    "Condition & Furnishing": item.condition || "",
    "Pre-Leased Status": item.isPreLeased ? "Yes" : "No",
    "Current Monthly Rent (₹)": item.currentMonthlyRent || "",
    "Construction Stage": item.constructionStage || "",
    "Target Possession Date": item.targetPossessionDate || "",
    "Inventory Status": item.inventoryStatus || "Available",
    "Verification Status": item.verificationStatus || "Confirmed / Verified",
    "Duplicate Check": item.duplicateCheck || "Clear",
    "Owner / Developer Name": item.ownerName || "",
    "Owner / Developer Phone": item.ownerPhone || "",
    "Contact Name": item.ownerName || "",
    "Contact Phone": item.ownerPhone || "",
    "Remarks": item.internalRemarks || ""
  };

  let targetRow = -1;
  for (let r = 1; r < data.length; r++) {
    if (String(data[r][unitIdx] || "").trim() === unitId) {
      targetRow = r + 1;
      break;
    }
  }

  if (body.action === "delete") {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, action: body.action, unitId, by: authorizedEmail || "api_key" }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

// Decode a Google Identity Services JWT credential payload safely on the client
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

// Built-in fallback cache matching the 10 verified East Pune test listings in TLC Master sheet
const FALLBACK_RAW_LISTINGS = [
  {
    tab: 'Commercial Lease Inventory',
    'Unit ID': 'TEST-CL-001',
    'Project / Building Name': 'Gera Imperium Alpha',
    Location: 'Kharadi',
    'Pune Zone / Region': 'East Pune',
    'Asset Type': 'Office Space',
    'Total Carpet Area (Sq Ft)': '2500',
    'Total Built-Up Area (Sq Ft)': '3375',
    'Asking Rent / Month (₹)': '175000',
    'Condition / Fit-out': 'Warm Shell',
    'Inventory Status': 'Available',
    'Verification Status': 'Confirmed / Verified',
    'Duplicate Check': 'Clear'
  },
  {
    tab: 'Commercial Lease Inventory',
    'Unit ID': 'TEST-CL-002',
    'Project / Building Name': 'Gera Imperium Alpha',
    Location: 'Viman Nagar',
    'Pune Zone / Region': 'East Pune',
    'Asset Type': 'Retail Shop',
    'Total Carpet Area (Sq Ft)': '4200',
    'Total Built-Up Area (Sq Ft)': '5670',
    'Asking Rent / Month (₹)': '294000',
    'Condition / Fit-out': 'Bare Shell',
    'Inventory Status': 'Available',
    'Verification Status': 'Confirmed / Verified',
    'Duplicate Check': 'Clear'
  },
  {
    tab: 'Commercial Resale Inventory',
    'Unit ID': 'TEST-CR-001',
    'Project / Building Name': 'WTC Tower 1',
    Location: 'Kharadi',
    'Pune Zone / Region': 'East Pune',
    'Asset Type': 'Office Space',
    'Total Carpet Area (Sq Ft)': '3000',
    'Total Built-Up Area (Sq Ft)': '4050',
    'Base / Agreement Value (₹)': '45000000',
    'Condition / Fit-out': 'Fully Furnished',
    'Pre-Leased Status': 'Yes',
    'Current Monthly Rent (₹)': '270000',
    'Inventory Status': 'Available - Pre-Leased',
    'Verification Status': 'Confirmed / Verified',
    'Duplicate Check': 'Clear'
  },
  {
    tab: 'Commercial Resale Inventory',
    'Unit ID': 'TEST-CR-002',
    'Project / Building Name': 'WTC Tower 1',
    Location: 'Kalyani Nagar',
    'Pune Zone / Region': 'East Pune',
    'Asset Type': 'Retail Shop',
    'Total Carpet Area (Sq Ft)': '1800',
    'Total Built-Up Area (Sq Ft)': '2430',
    'Base / Agreement Value (₹)': '22000000',
    'Condition / Fit-out': 'Warm Shell',
    'Inventory Status': 'Available',
    'Verification Status': 'Confirmed / Verified',
    'Duplicate Check': 'Clear'
  },
  {
    tab: 'Residential Under Construction',
    'Unit ID': 'TEST-RUC-001',
    'Project Name': 'Lodha Giardino',
    Location: 'Kharadi',
    'Pune Zone / Region': 'East Pune',
    Configuration: '2 BHK',
    'Carpet Area (Sq Ft)': '785',
    'Agreement Value (₹)': '8200000',
    'Construction Stage': 'RCC Superstructure',
    'Target Possession Date': '2027-12-31',
    'Inventory Status': 'Available',
    'Verification Status': 'Confirmed / Verified',
    'Duplicate Check': 'Clear'
  },
  {
    tab: 'Residential Under Construction',
    'Unit ID': 'TEST-RUC-002',
    'Project Name': 'Lodha Giardino',
    Location: 'Viman Nagar',
    'Pune Zone / Region': 'East Pune',
    Configuration: '3 BHK',
    'Carpet Area (Sq Ft)': '1120',
    'Agreement Value (₹)': '13500000',
    'Construction Stage': 'Finishing Stage',
    'Target Possession Date': '2027-06-30',
    'Inventory Status': 'Available',
    'Verification Status': 'Confirmed / Verified',
    'Duplicate Check': 'Clear'
  },
  {
    tab: 'Residential Resale',
    'Unit ID': 'TEST-RR-001',
    'Society / Project Name': 'Panchshil Towers',
    Location: 'Kharadi',
    'Pune Zone / Region': 'East Pune',
    Configuration: '3 BHK',
    'Carpet Area (Sq Ft)': '1450',
    'Asking Price (₹)': '18500000',
    'Condition & Furnishing': 'Semi-Furnished',
    'Inventory Status': 'Available',
    'Verification Status': 'Confirmed / Verified',
    'Duplicate Check': 'Clear'
  },
  {
    tab: 'Residential Resale',
    'Unit ID': 'TEST-RR-002',
    'Society / Project Name': 'Panchshil Towers',
    Location: 'Kalyani Nagar',
    'Pune Zone / Region': 'East Pune',
    Configuration: '2 BHK',
    'Carpet Area (Sq Ft)': '850',
    'Asking Price (₹)': '9500000',
    'Condition & Furnishing': 'Fully Furnished',
    'Inventory Status': 'Available',
    'Verification Status': 'Confirmed / Verified',
    'Duplicate Check': 'Clear'
  },
  {
    tab: 'Residential Rentals',
    'Unit ID': 'TEST-RL-001',
    'Society / Project Name': 'Godrej Parkridge',
    Location: 'Koregaon Park',
    'Pune Zone / Region': 'East Pune',
    Configuration: '2 BHK',
    'Carpet Area (Sq Ft)': '750',
    'Asking Rent / Month (₹)': '32000',
    'Condition & Furnishing': 'Semi-Furnished',
    'Inventory Status': 'Available',
    'Verification Status': 'Confirmed / Verified',
    'Duplicate Check': 'Clear'
  },
  {
    tab: 'Residential Rentals',
    'Unit ID': 'TEST-RL-002',
    'Society / Project Name': 'Godrej Parkridge',
    Location: 'Magarpatta City',
    'Pune Zone / Region': 'East Pune',
    Configuration: '3 BHK',
    'Carpet Area (Sq Ft)': '1300',
    'Asking Rent / Month (₹)': '52000',
    'Condition & Furnishing': 'Fully Furnished',
    'Inventory Status': 'Available',
    'Verification Status': 'Confirmed / Verified',
    'Duplicate Check': 'Clear'
  }
];

// Parse Indian currency/number values safely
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

// Format Indian Rupees in Lakhs / Crores or monthly rent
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

// Determine whether a listing meets public visibility rules
function isListingPublicEligible(item) {
  const inv = String(item.inventoryStatus || 'Available').trim().toLowerCase();
  const ver = String(item.verificationStatus || 'Confirmed / Verified').trim().toLowerCase();
  const dup = String(item.duplicateCheck || 'Clear').trim().toLowerCase();
  const invOk = ['available', 'available - verified', 'available - pre-leased'].includes(inv);
  const verOk = ['confirmed / verified', 'verified', 'verified confirmed'].includes(ver);
  const dupOk = !dup || dup === 'clear';
  return invOk && verOk && dupOk && Boolean(item.priceInr) && Boolean(item.carpetArea);
}

// Recompute derived display properties whenever a listing is created or edited
function enrichListingFields(base) {
  const tab = String(base.tab || 'Commercial Lease Inventory').trim();
  const isLease = tab === 'Commercial Lease Inventory' || tab === 'Residential Rentals';
  const isCommercial =
    tab === 'Commercial Lease Inventory' || tab === 'Commercial Resale Inventory';
  const isUnderConstruction = tab === 'Residential Under Construction';

  const priceInr = parseNumeric(base.priceInr);
  const carpetArea = parseNumeric(base.carpetArea);
  const builtUpArea = parseNumeric(base.builtUpArea);
  const currentMonthlyRent = parseNumeric(base.currentMonthlyRent);

  const isPreLeased =
    tab === 'Commercial Resale Inventory' &&
    (Boolean(base.isPreLeased) ||
      String(base.inventoryStatus || '').toLowerCase() === 'available - pre-leased' ||
      Boolean(currentMonthlyRent));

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
    armLabel = 'Ascend Commercial Solutions';
  } else if (tab === 'Commercial Resale Inventory') {
    categoryKey = isPreLeased ? 'pre-leased' : 'commercial-sale';
    categoryLabel = isPreLeased ? 'Pre-Leased Asset' : 'Outright Sale';
    armLabel = 'Ascend Commercial Solutions';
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
    inventoryStatus: base.inventoryStatus || 'Available',
    verificationStatus: base.verificationStatus || 'Confirmed / Verified',
    duplicateCheck: base.duplicateCheck || 'Clear'
  };
}

// Normalize raw row from Google Apps Script into a structured listing object
function normalizeListing(raw, index) {
  const tab = String(raw.tab || '').trim();
  const unitId = String(raw['Unit ID'] || `TLC-${index + 1}`).trim();
  const rawTitle =
    raw['Project / Building Name'] ||
    raw['Project Name'] ||
    raw['Society / Project Name'] ||
    'Verified Property';
  const projectName = String(rawTitle).replace(/^TEST SAMPLE\s*-\s*/i, '').trim();
  const isSample = /^TEST SAMPLE/i.test(String(rawTitle)) || /^TEST-/i.test(unitId);

  const location = String(raw['Location'] || 'Pune').trim();
  const zone = String(raw['Pune Zone / Region'] || 'East Pune').trim();
  const assetType = String(raw['Asset Type'] || raw['Configuration'] || 'Property').trim();

  const carpetArea = parseNumeric(
    raw['Total Carpet Area (Sq Ft)'] || raw['Carpet Area (Sq Ft)']
  );
  const builtUpArea = parseNumeric(raw['Total Built-Up Area (Sq Ft)']);

  const priceInr = parseNumeric(
    raw['Asking Rent / Month (₹)'] ||
      raw['Base / Agreement Value (₹)'] ||
      raw['Agreement Value (₹)'] ||
      raw['Asking Price (₹)']
  );

  const condition = String(
    raw['Condition / Fit-out'] || raw['Condition & Furnishing'] || ''
  ).trim();

  const preLeasedRaw = String(raw['Pre-Leased Status'] || '').toLowerCase();
  const currentMonthlyRent = parseNumeric(raw['Current Monthly Rent (₹)']);
  const isPreLeased =
    tab === 'Commercial Resale Inventory' &&
    (['yes', 'pre-leased', 'preleased', 'true'].includes(preLeasedRaw) ||
      Boolean(currentMonthlyRent));

  const constructionStage = String(raw['Construction Stage'] || '').trim();
  const targetPossessionDate = String(raw['Target Possession Date'] || '').trim();

  return enrichListingFields({
    unitId,
    tab,
    projectName,
    isSample,
    location,
    zone,
    assetType,
    carpetArea,
    builtUpArea,
    priceInr,
    condition,
    isPreLeased,
    currentMonthlyRent,
    constructionStage,
    targetPossessionDate,
    inventoryStatus: String(raw['Inventory Status'] || 'Available').trim(),
    verificationStatus: String(raw['Verification Status'] || 'Confirmed / Verified').trim(),
    duplicateCheck: String(raw['Duplicate Check'] || 'Clear').trim(),
    // Private internal fields (never rendered in public cards/modals)
    ownerName: String(raw['Owner / Developer Name'] || raw['Contact Name'] || '').trim(),
    ownerPhone: String(raw['Owner / Developer Phone'] || raw['Contact Phone'] || '').trim(),
    internalRemarks: String(raw['Remarks'] || '').trim()
  });
}

function generateSuggestedUnitId(tab, existingListings) {
  const prefixMap = {
    'Commercial Lease Inventory': 'CL',
    'Commercial Resale Inventory': 'CR',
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

function buildWhatsAppUrl(listing) {
  const priceText = `${formatInrCompact(listing.priceInr, listing.isLease)} (${formatInrExact(
    listing.priceInr
  )})`;
  const areaText = listing.carpetArea
    ? `${listing.carpetArea.toLocaleString('en-IN')} Sq Ft Carpet`
    : 'Area on Request';

  const message = [
    `Hello The Leasing Company,`,
    `I am interested in the following verified property:`,
    ``,
    `• *Unit ID:* ${listing.unitId}`,
    `• *Project:* ${listing.projectName}`,
    `• *Location:* ${listing.location} (${listing.zone})`,
    `• *Category:* ${listing.categoryLabel} — ${listing.assetType}`,
    `• *Area:* ${areaText}`,
    `• *Quoting:* ${priceText}`,
    ``,
    `Please share complete details and availability for a site visit.`
  ].join('\n');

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

function getEmptyFormState(tab = 'Commercial Lease Inventory', existingListings = []) {
  return {
    tab,
    unitId: generateSuggestedUnitId(tab, existingListings),
    projectName: '',
    location: 'Kharadi',
    customLocation: '',
    zone: 'East Pune',
    assetType:
      tab === 'Commercial Lease Inventory' || tab === 'Commercial Resale Inventory'
        ? 'Office Space'
        : '3 BHK',
    carpetArea: '',
    builtUpArea: '',
    priceInr: '',
    condition: 'Warm Shell',
    isPreLeased: false,
    currentMonthlyRent: '',
    constructionStage: 'RCC Superstructure',
    targetPossessionDate: '',
    inventoryStatus: 'Available',
    verificationStatus: 'Confirmed / Verified',
    duplicateCheck: 'Clear',
    ownerName: '',
    ownerPhone: '',
    internalRemarks: ''
  };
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

  // Master inventory store (all records, including archived/unverified for Admin Panel)
  const [allRecords, setAllRecords] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_ADMIN_INVENTORY_KEY) || 'null');
      if (Array.isArray(saved) && saved.length > 0) {
        return saved.map((item) => enrichListingFields(item));
      }
    } catch {
      // ignore
    }
    return FALLBACK_RAW_LISTINGS.map((r, i) => normalizeListing(r, i));
  });

  const [feedStatus, setFeedStatus] = useState('loading'); // 'loading' | 'live' | 'fallback'
  const [statusNote, setStatusNote] = useState('Connecting to TLC Master Sheet...');
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  // Phase 2 View & Auth State
  const [activeView, setActiveView] = useState('public'); // 'public' | 'admin'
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

  // Phase 3 Google Account Authentication & RBAC State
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
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [googleClientIdInput, setGoogleClientIdInput] = useState('');
  const [allowedEmailsInput, setAllowedEmailsInput] = useState('');
  const [customDemoEmail, setCustomDemoEmail] = useState('');
  const [gisReady, setGisReady] = useState(false);

  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState('');
  const [showPinValue, setShowPinValue] = useState(false);

  // Admin Table Filters & Modals
  const [adminSearch, setAdminSearch] = useState('');
  const [adminTabFilter, setAdminTabFilter] = useState('all');
  const [adminStatusFilter, setAdminStatusFilter] = useState('all');
  const [editorModalOpen, setEditorModalOpen] = useState(false);

  // Phase 4: Broker & Owner Property Submission Portal State
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [submitModalTab, setSubmitModalTab] = useState('form'); // 'form' | 'my-submissions'
  const [submitSuccessId, setSubmitSuccessId] = useState(null);
  const [isSubmittingPartner, setIsSubmittingPartner] = useState(false);
  const [partnerFormError, setPartnerFormError] = useState('');
  const [partnerForm, setPartnerForm] = useState(() => ({
    submitterRole: 'Owner', // 'Owner' | 'Channel Partner / Broker'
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
    notes: ''
  }));
  const [editingOriginalId, setEditingOriginalId] = useState(null);
  const [formState, setFormState] = useState(() => getEmptyFormState());
  const [formError, setFormError] = useState('');
  const [isSavingRecord, setIsSavingRecord] = useState(false);
  const [deleteConfirmItem, setDeleteConfirmItem] = useState(null);
  const [isScriptModalOpen, setIsScriptModalOpen] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [isPinSettingsOpen, setIsPinSettingsOpen] = useState(false);
  const [newPinInput, setNewPinInput] = useState('');
  const [adminKeyInput, setAdminKeyInput] = useState('');
  const [toastMessage, setToastMessage] = useState(null);

  // Public Filter states
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('all');
  const [selectedAssetType, setSelectedAssetType] = useState('all');
  const [budgetPreset, setBudgetPreset] = useState('all');
  const [areaPreset, setAreaPreset] = useState('all');
  const [sortBy, setSortBy] = useState('featured');

  // Public UI Drawers & Modals
  const [selectedProperty, setSelectedProperty] = useState(null);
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

  // Determine role ('admin' | 'partner' | null) from signed-in Google account
  const resolveUserRole = useCallback(
    (email) => {
      const normalized = String(email || '').trim().toLowerCase();
      if (!normalized) return 'partner';
      if (
        allowedAdminEmails.map((e) => e.toLowerCase()).includes(normalized) ||
        normalized.endsWith('@theleasingcompany.in')
      ) {
        return 'admin';
      }
      return 'partner';
    },
    [allowedAdminEmails]
  );

  // Auto-unlock Admin Panel when an authorized TLC Admin signs in with Google
  useEffect(() => {
    if (currentUser && resolveUserRole(currentUser.email) === 'admin') {
      setIsAdminUnlocked(true);
    }
  }, [currentUser, resolveUserRole]);

  // Load Google Identity Services SDK when a Google OAuth Client ID is configured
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
          const role = resolveUserRole(payload.email);
          const userObj = {
            name: payload.name || payload.email.split('@')[0],
            email: payload.email,
            picture: payload.picture || '',
            role,
            provider: 'google-live',
            idToken: response.credential,
            signedInAt: new Date().toISOString()
          };
          setCurrentUser(userObj);
          try {
            localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(userObj));
          } catch {
            // ignore
          }
          setIsAuthModalOpen(false);
          showToast(
            `Signed in as ${userObj.name} (${role === 'admin' ? 'TLC Admin' : 'Verified Partner'})`
          );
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
  }, [googleClientId, resolveUserRole, showToast]);

  // Render live Google Sign-In button inside Auth Modal whenever opened
  useEffect(() => {
    if (!isAuthModalOpen || !gisReady || !window.google?.accounts?.id) return;
    const container = document.getElementById('tlc-google-signin-btn');
    if (container) {
      container.innerHTML = '';
      window.google.accounts.id.renderButton(container, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        width: 320,
        text: 'continue_with'
      });
    }
  }, [isAuthModalOpen, gisReady]);

  const handleInstantGoogleAccountSelect = (email, name) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) return;
    const role = resolveUserRole(cleanEmail);
    const userObj = {
      name: name || cleanEmail.split('@')[0],
      email: cleanEmail,
      picture: '',
      role,
      provider: 'google-session',
      idToken: '',
      signedInAt: new Date().toISOString()
    };
    setCurrentUser(userObj);
    try {
      localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(userObj));
    } catch {
      // ignore
    }
    setIsAuthModalOpen(false);
    showToast(
      `Signed in with Google (${cleanEmail}) — Role: ${
        role === 'admin' ? 'TLC Admin (Full Access)' : 'Partner / Broker'
      }`
    );
  };

  // Phase 4: Open Broker/Owner Submission Portal & pre-fill signed-in user details
  const openPartnerSubmissionModal = (initialView = 'form') => {
    setPartnerFormError('');
    setSubmitSuccessId(null);
    setSubmitModalTab(initialView);
    setPartnerForm((prev) => ({
      ...prev,
      submitterName: prev.submitterName || currentUser?.name || '',
      submitterEmail: prev.submitterEmail || currentUser?.email || ''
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
    if (!cleanProject) return setPartnerFormError('Project / Building / Society Name is required.');
    if (!cleanLocation) return setPartnerFormError('Please select or enter a Pune locality.');
    if (!parsedArea) return setPartnerFormError('Please enter a valid Carpet Area in Sq Ft.');
    if (!parsedPrice) return setPartnerFormError('Please enter a valid Price or Monthly Rent in ₹.');

    setIsSubmittingPartner(true);
    const generatedUnitId = generateSuggestedUnitId(partnerForm.tab, allRecords);
    const submitterEmail = (partnerForm.submitterEmail || currentUser?.email || '').trim().toLowerCase();

    const pendingRecord = enrichListingFields({
      tab: partnerForm.tab,
      unitId: generatedUnitId,
      projectName: cleanProject,
      isSample: false,
      location: cleanLocation,
      zone: partnerForm.zone,
      assetType: partnerForm.assetType.trim() || 'Property',
      carpetArea: parsedArea,
      builtUpArea: parseNumeric(partnerForm.builtUpArea),
      priceInr: parsedPrice,
      condition: partnerForm.condition.trim(),
      isPreLeased: partnerForm.tab === 'Commercial Resale Inventory' && partnerForm.isPreLeased,
      currentMonthlyRent:
        partnerForm.tab === 'Commercial Resale Inventory' && partnerForm.isPreLeased
          ? parseNumeric(partnerForm.currentMonthlyRent)
          : null,
      constructionStage: '',
      targetPossessionDate: '',
      // Strict Phase 4 Moderation Gate: stays hidden from Public Portal until TLC Admin approves
      inventoryStatus:
        partnerForm.tab === 'Commercial Resale Inventory' && partnerForm.isPreLeased
          ? 'Available - Pre-Leased'
          : 'Available',
      verificationStatus: 'Pending Admin Approval',
      duplicateCheck: 'Pending Review',
      ownerName: `${cleanName} (${partnerForm.submitterRole})`,
      ownerPhone: cleanPhone,
      internalRemarks: [
        `Submitted via Portal by ${partnerForm.submitterRole}: ${cleanName}`,
        submitterEmail ? `Email: ${submitterEmail}` : '',
        partnerForm.reraOrFirm ? `Firm/RERA: ${partnerForm.reraOrFirm.trim()}` : '',
        partnerForm.notes.trim() ? `Notes: ${partnerForm.notes.trim()}` : ''
      ]
        .filter(Boolean)
        .join(' | '),
      submittedByEmail: submitterEmail,
      submitterRole: partnerForm.submitterRole,
      submittedAt: new Date().toISOString(),
      isLocalAdminEdit: true
    });

    setAllRecords((prev) => [pendingRecord, ...prev]);

    // Also push to Apps Script if permanent /exec endpoint is active
    const isPermanentExec =
      feedUrl.includes('script.google.com/macros/s/') && feedUrl.includes('/exec');
    if (isPermanentExec) {
      try {
        const cleanEndpoint = feedUrl.split('?')[0];
        await fetch(cleanEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            websiteAdminAction: true,
            action: 'create',
            adminKey: adminApiKey,
            googleIdToken: currentUser?.idToken || '',
            actorEmail: submitterEmail,
            tab: pendingRecord.tab,
            listing: pendingRecord
          })
        });
      } catch {
        // Stored locally in moderation queue even if offline
      }
    }

    setIsSubmittingPartner(false);
    setSubmitSuccessId(generatedUnitId);
    showToast(`Property submitted (${generatedUnitId}) — queued for TLC Admin verification.`);
  };

  // Phase 4: Admin One-Click Approve & Publish for Broker/Owner Submissions
  const handleApprovePartnerSubmission = async (item) => {
    const approved = enrichListingFields({
      ...item,
      inventoryStatus: item.isPreLeased ? 'Available - Pre-Leased' : 'Available',
      verificationStatus: 'Confirmed / Verified',
      duplicateCheck: 'Clear',
      isLocalAdminEdit: true
    });
    setAllRecords((prev) => prev.map((r) => (r.id === item.id ? approved : r)));
    const syncResult = await pushAdminMutationToAppsScript('update', approved);
    showToast(
      syncResult.synced
        ? `Approved & published ${item.unitId} live to Public Portal & TLC Master Sheet!`
        : `Approved & published ${item.unitId} live on Public Portal!`
    );
  };

  const handleRejectPartnerSubmission = async (item) => {
    const rejected = enrichListingFields({
      ...item,
      inventoryStatus: 'On Hold',
      verificationStatus: 'Rejected / Duplicate',
      duplicateCheck: 'Rejected',
      isLocalAdminEdit: true
    });
    setAllRecords((prev) => prev.map((r) => (r.id === item.id ? rejected : r)));
    await pushAdminMutationToAppsScript('update', rejected);
    showToast(`Marked ${item.unitId} as Rejected / On Hold.`);
  };

  const handleSaveGoogleOAuthConfig = (e) => {
    e.preventDefault();
    const trimmedClient = googleClientIdInput.trim();
    const parsedEmails = allowedEmailsInput
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const finalAdmins = parsedEmails.length > 0 ? parsedEmails : DEFAULT_ALLOWED_ADMINS;

    setGoogleClientId(trimmedClient);
    setAllowedAdminEmails(finalAdmins);
    try {
      localStorage.setItem(STORAGE_GOOGLE_CLIENT_ID_KEY, trimmedClient);
      localStorage.setItem(STORAGE_ALLOWED_ADMINS_KEY, JSON.stringify(finalAdmins));
    } catch {
      // ignore
    }
    if (currentUser) {
      const updatedUser = { ...currentUser, role: resolveUserRole(currentUser.email) };
      setCurrentUser(updatedUser);
      try {
        localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(updatedUser));
      } catch {
        // ignore
      }
    }
    showToast('Google Sign-In Client ID & Admin Allowlist updated.');
  };

  const handleGoogleSignOut = () => {
    setCurrentUser(null);
    setIsAdminUnlocked(false);
    try {
      localStorage.removeItem(STORAGE_AUTH_USER_KEY);
    } catch {
      // ignore
    }
    showToast('Signed out of Google Account.');
  };

  const resetAllFilters = () => {
    setActiveCategory('all');
    setSearchQuery('');
    setSelectedLocation('all');
    setSelectedAssetType('all');
    setBudgetPreset('all');
    setAreaPreset('all');
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SHORTLIST_KEY, JSON.stringify(shortlistIds));
    } catch {
      // ignore storage errors
    }
  }, [shortlistIds]);

  // Public listings strictly filtered by verification + availability + clear duplicate gates
  const publicListings = useMemo(
    () => allRecords.filter((item) => isListingPublicEligible(item)),
    [allRecords]
  );

  const shortlistedItems = useMemo(
    () => publicListings.filter((item) => shortlistIds.includes(item.id)),
    [publicListings, shortlistIds]
  );

  const fetchLiveListings = useCallback(
    async (targetUrl = feedUrl) => {
      setFeedStatus('loading');
      setStatusNote('Syncing verified inventory from TLC Master Sheet...');
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        const response = await fetch(targetUrl, {
          method: 'GET',
          redirect: 'follow',
          signal: controller.signal
        });
        clearTimeout(timeout);

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        const rawArray = Array.isArray(data?.listings)
          ? data.listings
          : Array.isArray(data)
          ? data
          : null;

        if (!rawArray) {
          throw new Error('Unexpected JSON structure');
        }

        const normalized = rawArray
          .map((item, idx) => normalizeListing(item, idx))
          .filter((item) => item.priceInr && item.carpetArea);

        if (normalized.length > 0) {
          setAllRecords((prev) => {
            // Merge live sheet rows with any local admin-created/modified records
            const liveMap = new Map(normalized.map((item) => [item.id, item]));
            const localOnly = prev.filter((item) => item.isLocalAdminEdit && !liveMap.has(item.id));
            return [...normalized, ...localOnly];
          });
          setFeedStatus('live');
          setStatusNote(`Live Sheet Connected (${normalized.length} Verified Properties)`);
          setLastSyncedAt(new Date());
        } else {
          setFeedStatus('fallback');
          setStatusNote('Sheet returned 0 active rows — showing Active Local Inventory');
        }
      } catch (err) {
        setFeedStatus('fallback');
        setStatusNote(
          'Local / Preview Inventory Active (Paste permanent /exec?public=1 URL in Feed URL for 24/7 live sync)'
        );
      }
    },
    [feedUrl]
  );

  useEffect(() => {
    fetchLiveListings(feedUrl);
  }, [feedUrl, fetchLiveListings]);

  // Sync Admin CRUD operation to Google Apps Script if permanent /exec URL is configured
  const pushAdminMutationToAppsScript = async (action, listing) => {
    const isPermanentExec =
      feedUrl.includes('script.google.com/macros/s/') && feedUrl.includes('/exec');
    if (!isPermanentExec) {
      return { synced: false, reason: 'local_only' };
    }

    try {
      const cleanEndpoint = feedUrl.split('?')[0];
      const res = await fetch(cleanEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          websiteAdminAction: true,
          action,
          adminKey: adminApiKey,
          googleIdToken: currentUser?.idToken || '',
          actorEmail: currentUser?.email || '',
          tab: listing.tab,
          listing
        })
      });
      if (!res.ok) return { synced: false, reason: `HTTP ${res.status}` };
      const json = await res.json();
      return { synced: Boolean(json?.ok), reason: json?.error || '' };
    } catch {
      return { synced: false, reason: 'network_or_cors' };
    }
  };

  const handleSaveFeedUrl = (e) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    try {
      localStorage.setItem(STORAGE_URL_KEY, trimmed);
    } catch {
      // ignore
    }
    setFeedUrl(trimmed);
    setIsSettingsOpen(false);
    fetchLiveListings(trimmed);
  };

  const handleResetDefaultUrl = () => {
    setUrlInput(DEFAULT_FEED_URL);
    try {
      localStorage.setItem(STORAGE_URL_KEY, DEFAULT_FEED_URL);
    } catch {
      // ignore
    }
    setFeedUrl(DEFAULT_FEED_URL);
    fetchLiveListings(DEFAULT_FEED_URL);
  };

  const toggleShortlist = (id, e) => {
    if (e) e.stopPropagation();
    setShortlistIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Admin Unlock & Security Handlers
  const handleUnlockAdmin = (e) => {
    e.preventDefault();
    if (pinEntry.trim() === adminPin) {
      setIsAdminUnlocked(true);
      setPinError('');
      setPinEntry('');
      showToast('Admin Panel unlocked. You can now add, edit, or archive properties.');
    } else {
      setPinError('Incorrect Admin PIN. Default PIN is 2026.');
    }
  };

  const handleSaveSecuritySettings = (e) => {
    e.preventDefault();
    if (newPinInput.trim().length >= 4) {
      setAdminPin(newPinInput.trim());
      try {
        localStorage.setItem(STORAGE_ADMIN_PIN_KEY, newPinInput.trim());
      } catch {
        // ignore
      }
    }
    setAdminApiKey(adminKeyInput.trim());
    try {
      localStorage.setItem(STORAGE_ADMIN_KEY_KEY, adminKeyInput.trim());
    } catch {
      // ignore
    }
    setIsPinSettingsOpen(false);
    showToast('Admin PIN & Apps Script Write-Back key saved.');
  };

  // Admin Add / Edit / Archive / Delete Handlers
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
      constructionStage: item.constructionStage || 'RCC Superstructure',
      targetPossessionDate: item.targetPossessionDate || '',
      inventoryStatus: item.inventoryStatus || 'Available',
      verificationStatus: item.verificationStatus || 'Confirmed / Verified',
      duplicateCheck: item.duplicateCheck || 'Clear',
      ownerName: item.ownerName || '',
      ownerPhone: item.ownerPhone || '',
      internalRemarks: item.internalRemarks || ''
    });
    setEditorModalOpen(true);
  };

  const handleTabSelectionChange = (nextTab) => {
    setFormState((prev) => ({
      ...prev,
      tab: nextTab,
      unitId: editingOriginalId ? prev.unitId : generateSuggestedUnitId(nextTab, allRecords),
      assetType:
        nextTab === 'Commercial Lease Inventory' || nextTab === 'Commercial Resale Inventory'
          ? 'Office Space'
          : '3 BHK',
      condition:
        nextTab === 'Commercial Lease Inventory' || nextTab === 'Commercial Resale Inventory'
          ? 'Warm Shell'
          : 'Semi-Furnished'
    }));
  };

  const handleSavePropertyForm = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanUnitId = formState.unitId.trim();
    const cleanProject = formState.projectName.trim();
    const cleanLocation =
      formState.location === '__custom__'
        ? formState.customLocation.trim()
        : formState.location.trim();
    const parsedArea = parseNumeric(formState.carpetArea);
    const parsedPrice = parseNumeric(formState.priceInr);

    if (!cleanUnitId) return setFormError('Unit ID is required (e.g., CL-101).');
    if (!cleanProject) return setFormError('Project / Building / Society Name is required.');
    if (!cleanLocation) return setFormError('Please select or enter a Pune locality.');
    if (!parsedArea) return setFormError('Please enter a valid Carpet Area in Sq Ft.');
    if (!parsedPrice) return setFormError('Please enter a valid Price or Monthly Rent in ₹.');

    const newCompositeId = `${formState.tab}:${cleanUnitId}`;
    const duplicateExists = allRecords.some(
      (r) => r.id === newCompositeId && r.id !== editingOriginalId
    );
    if (duplicateExists) {
      return setFormError(
        `Unit ID "${cleanUnitId}" already exists in ${formState.tab}. Please use a unique ID.`
      );
    }

    setIsSavingRecord(true);
    const enriched = enrichListingFields({
      tab: formState.tab,
      unitId: cleanUnitId,
      projectName: cleanProject,
      isSample: false,
      location: cleanLocation,
      zone: formState.zone,
      assetType: formState.assetType.trim() || 'Property',
      carpetArea: parsedArea,
      builtUpArea: parseNumeric(formState.builtUpArea),
      priceInr: parsedPrice,
      condition: formState.condition.trim(),
      isPreLeased: formState.tab === 'Commercial Resale Inventory' && formState.isPreLeased,
      currentMonthlyRent:
        formState.tab === 'Commercial Resale Inventory' && formState.isPreLeased
          ? parseNumeric(formState.currentMonthlyRent)
          : null,
      constructionStage:
        formState.tab === 'Residential Under Construction' ? formState.constructionStage : '',
      targetPossessionDate:
        formState.tab === 'Residential Under Construction' ? formState.targetPossessionDate : '',
      inventoryStatus: formState.inventoryStatus,
      verificationStatus: formState.verificationStatus,
      duplicateCheck: formState.duplicateCheck,
      ownerName: formState.ownerName.trim(),
      ownerPhone: formState.ownerPhone.trim(),
      internalRemarks: formState.internalRemarks.trim(),
      isLocalAdminEdit: true
    });

    setAllRecords((prev) => {
      if (editingOriginalId) {
        return prev.map((item) => (item.id === editingOriginalId ? enriched : item));
      }
      return [enriched, ...prev];
    });

    const syncResult = await pushAdminMutationToAppsScript(
      editingOriginalId ? 'update' : 'create',
      enriched
    );

    setIsSavingRecord(false);
    setEditorModalOpen(false);

    if (syncResult.synced) {
      showToast(
        `${editingOriginalId ? 'Updated' : 'Added'} ${enriched.unitId} & synced live to TLC Master Sheet!`
      );
    } else {
      showToast(
        `${
          editingOriginalId ? 'Updated' : 'Added'
        } ${enriched.unitId} in Portal (Configure permanent /exec URL + Admin Key for direct Sheet write-back).`
      );
    }
  };

  const handleQuickArchiveToggle = async (item) => {
    const currentlyPublic = isListingPublicEligible(item);
    const nextStatus = currentlyPublic
      ? item.isLease
        ? 'Leased'
        : 'Sold'
      : 'Available';

    const updated = enrichListingFields({
      ...item,
      inventoryStatus: nextStatus,
      verificationStatus: currentlyPublic ? item.verificationStatus : 'Confirmed / Verified',
      duplicateCheck: currentlyPublic ? item.duplicateCheck : 'Clear',
      isLocalAdminEdit: true
    });

    setAllRecords((prev) => prev.map((r) => (r.id === item.id ? updated : r)));
    const syncResult = await pushAdminMutationToAppsScript('update', updated);

    if (currentlyPublic) {
      showToast(
        syncResult.synced
          ? `Archived ${item.unitId} (${nextStatus}) — hidden from Public Portal & synced to Sheet.`
          : `Archived ${item.unitId} (${nextStatus}) — immediately hidden from Public Portal.`
      );
    } else {
      showToast(
        syncResult.synced
          ? `Re-published ${item.unitId} — live on Public Portal & synced to Sheet.`
          : `Re-published ${item.unitId} — now visible on Public Portal.`
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmItem) return;
    const target = deleteConfirmItem;
    setAllRecords((prev) => prev.filter((r) => r.id !== target.id));
    setShortlistIds((prev) => prev.filter((id) => id !== target.id));
    setDeleteConfirmItem(null);

    const syncResult = await pushAdminMutationToAppsScript('delete', target);
    showToast(
      syncResult.synced
        ? `Deleted ${target.unitId} from Portal & TLC Master Sheet.`
        : `Deleted ${target.unitId} from Portal inventory.`
    );
  };

  const handleResetDemoInventory = () => {
    const defaults = FALLBACK_RAW_LISTINGS.map((r, i) => normalizeListing(r, i));
    setAllRecords(defaults);
    showToast('Reset inventory to default 10 Pune properties.');
  };

  const handleCopyScriptSnippet = async () => {
    try {
      await navigator.clipboard.writeText(PHASE2_APPS_SCRIPT_SNIPPET);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      // ignore
    }
  };

  // Dynamic filter options derived from public-eligible dataset
  const locations = useMemo(() => {
    const set = new Set(publicListings.map((l) => l.location).filter(Boolean));
    return Array.from(set).sort();
  }, [publicListings]);

  const assetTypes = useMemo(() => {
    const set = new Set(publicListings.map((l) => l.assetType).filter(Boolean));
    return Array.from(set).sort();
  }, [publicListings]);

  const categoryCounts = useMemo(() => {
    return {
      all: publicListings.length,
      'commercial-lease': publicListings.filter((l) => l.categoryKey === 'commercial-lease').length,
      'commercial-sale': publicListings.filter((l) => l.categoryKey === 'commercial-sale').length,
      'pre-leased': publicListings.filter((l) => l.isPreLeased).length,
      'residential-resale': publicListings.filter((l) => l.categoryKey === 'residential-resale')
        .length,
      'residential-rental': publicListings.filter((l) => l.categoryKey === 'residential-rental')
        .length,
      'residential-uc': publicListings.filter((l) => l.categoryKey === 'residential-uc').length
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

        if (selectedLocation !== 'all' && item.location !== selectedLocation) {
          return false;
        }

        if (selectedAssetType !== 'all' && item.assetType !== selectedAssetType) {
          return false;
        }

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

        if (areaPreset !== 'all' && item.carpetArea) {
          if (areaPreset === 'under-1000' && item.carpetArea >= 1000) return false;
          if (areaPreset === '1000-2500' && (item.carpetArea < 1000 || item.carpetArea > 2500))
            return false;
          if (areaPreset === 'above-2500' && item.carpetArea <= 2500) return false;
        }

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const haystack = [
            item.unitId,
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
    selectedAssetType,
    budgetPreset,
    areaPreset,
    searchQuery,
    sortBy
  ]);

  // Admin table filtered records
  const filteredAdminRecords = useMemo(() => {
    return allRecords.filter((item) => {
      if (adminTabFilter !== 'all' && item.tab !== adminTabFilter) return false;
      const isLivePublic = isListingPublicEligible(item);
      const isPending =
        String(item.verificationStatus || '').toLowerCase() === 'pending admin approval';
      if (adminStatusFilter === 'live' && !isLivePublic) return false;
      if (adminStatusFilter === 'pending' && !isPending) return false;
      if (adminStatusFilter === 'hidden' && isLivePublic) return false;

      if (adminSearch.trim()) {
        const q = adminSearch.toLowerCase().trim();
        const hay = [
          item.unitId,
          item.projectName,
          item.location,
          item.assetType,
          item.tab,
          item.inventoryStatus,
          item.verificationStatus,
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
    const pendingCount = allRecords.filter(
      (r) => String(r.verificationStatus || '').toLowerCase() === 'pending admin approval'
    ).length;
    const archivedOrHidden = allRecords.length - liveCount - pendingCount;
    const commLease = allRecords.filter(
      (r) => r.tab === 'Commercial Lease Inventory' && isListingPublicEligible(r)
    ).length;
    const commSale = allRecords.filter(
      (r) => r.tab === 'Commercial Resale Inventory' && isListingPublicEligible(r)
    ).length;
    const resiTotal = allRecords.filter(
      (r) => !r.isCommercial && isListingPublicEligible(r)
    ).length;
    return { liveCount, pendingCount, archivedOrHidden, commLease, commSale, resiTotal };
  }, [allRecords]);

  // Partner / Owner submissions belonging to the currently signed-in Google account
  const myPartnerSubmissions = useMemo(() => {
    if (!currentUser?.email) {
      return allRecords.filter((r) => Boolean(r.submitterRole));
    }
    const userEmail = currentUser.email.toLowerCase();
    return allRecords.filter(
      (r) =>
        (r.submittedByEmail && r.submittedByEmail.toLowerCase() === userEmail) ||
        (r.internalRemarks && r.internalRemarks.toLowerCase().includes(userEmail))
    );
  }, [allRecords, currentUser]);
  return (
    <div className="min-h-screen bg-[#070D1F] text-slate-100 font-sans antialiased selection:bg-[#D4AF37] selection:text-[#070D1F]">
      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-xl bg-[#0F172A] border border-[#D4AF37]/60 shadow-2xl flex items-center gap-3 text-xs sm:text-sm text-white animate-fade-in">
          <CheckCircle2 className="w-5 h-5 text-[#D4AF37] shrink-0" />
          <span className="leading-snug">{toastMessage.text}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white ml-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Status & Direct Contact Ribbon */}
      <div className="bg-[#050916] border-b border-slate-800/80 text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {feedStatus === 'live' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {statusNote}
              </span>
            ) : feedStatus === 'loading' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
                <RefreshCw className="w-3 h-3 animate-spin" />
                {statusNote}
              </span>
            ) : (
              <button
                onClick={() => setIsSettingsOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-medium transition text-left"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[240px] sm:max-w-none">{statusNote}</span>
              </button>
            )}
            {lastSyncedAt && feedStatus === 'live' && (
              <span className="hidden md:inline text-slate-500">
                Updated {lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
                'Hello The Leasing Company, I would like to discuss a commercial or residential property requirement in Pune.'
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 text-slate-300 hover:text-[#D4AF37] transition font-medium"
            >
              <Phone className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>+91 9766880099</span>
            </a>
            <button
              onClick={() => fetchLiveListings(feedUrl)}
              title="Refresh Live Sheet"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
            >
              <RefreshCw className={`w-3 h-3 ${feedStatus === 'loading' ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              onClick={() => {
                setUrlInput(feedUrl);
                setIsSettingsOpen(true);
              }}
              title="Configure Google Apps Script Feed URL"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800/90 hover:bg-slate-700 text-[#D4AF37] border border-slate-700 transition"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Feed URL</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Header with Phase 1 / Phase 2 View Switcher */}
      <header className="sticky top-0 z-30 bg-[#0A1128]/95 backdrop-blur-md border-b border-slate-800/90 shadow-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div
            onClick={() => setActiveView('public')}
            className="flex items-center gap-3.5 cursor-pointer"
          >
            {/* Brand Monogram */}
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#D4AF37] via-[#F3E5AB] to-[#AA7C11] p-[1.5px] shadow-lg shadow-[#D4AF37]/10 shrink-0">
              <div className="w-full h-full rounded-[10px] bg-[#0A1128] flex flex-col items-center justify-center">
                <span className="text-[#D4AF37] font-extrabold text-sm tracking-tighter leading-none">
                  TLC
                </span>
                <span className="text-[8px] tracking-[0.2em] text-slate-400 uppercase mt-0.5">
                  PUNE
                </span>
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-xl font-bold tracking-wide text-white">
                  THE LEASING COMPANY
                </h1>
                <span className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30">
                  <ShieldCheck className="w-3 h-3" /> Verified Inventory
                </span>
              </div>
              <p className="text-xs text-slate-400 tracking-wide">
                Ascend Commercial Solutions <span className="text-[#D4AF37] mx-1">•</span> Aurea
                Living
              </p>
            </div>
          </div>

          {/* Mode Toggle + Actions */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Public vs Admin Toggle Pill */}
            <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800">
              <button
                onClick={() => setActiveView('public')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeView === 'public'
                    ? 'bg-[#D4AF37] text-[#070D1F] shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Public Portal</span>
              </button>
              <button
                onClick={() => setActiveView('admin')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeView === 'admin'
                    ? 'bg-[#D4AF37] text-[#070D1F] shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {isAdminUnlocked ? (
                  <LayoutDashboard className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span>Admin Panel</span>
                {adminStats.pendingCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-amber-500 text-[#070D1F]">
                    {adminStats.pendingCount}
                  </span>
                )}
              </button>
            </div>

            {/* Phase 4: List Property CTA for Brokers & Owners */}
            <button
              onClick={() => openPartnerSubmissionModal('form')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-xs sm:text-sm font-semibold transition"
            >
              <UserPlus className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">List Property</span>
            </button>

            {activeView === 'public' && (
              <>
                <button
                  onClick={() => setIsShortlistOpen(true)}
                  className="relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-800 text-slate-200 border border-slate-700/80 text-xs sm:text-sm font-medium transition"
                >
                  <Bookmark className="w-4 h-4 text-[#D4AF37]" />
                  <span className="hidden md:inline">Shortlist</span>
                  {shortlistIds.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-xs font-bold bg-[#D4AF37] text-[#070D1F]">
                      {shortlistIds.length}
                    </span>
                  )}
                </button>

                <a
                  href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
                    'Hello The Leasing Company, I am looking for verified commercial/residential options in Pune.'
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden lg:inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] hover:from-[#E5C158] hover:to-[#C9971A] text-[#070D1F] font-bold text-sm shadow-lg shadow-[#D4AF37]/20 transition"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Advisory Desk</span>
                </a>
              </>
            )}

            {/* Phase 3: Google Account Sign-In / Signed-In Profile Pill */}
            {currentUser ? (
              <div className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1 rounded-xl bg-slate-900 border border-slate-700/90">
                {currentUser.picture ? (
                  <img
                    src={currentUser.picture}
                    alt={currentUser.name}
                    className="w-6 h-6 rounded-full object-cover border border-[#D4AF37]/60"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/50 text-[#D4AF37] flex items-center justify-center text-xs font-bold uppercase">
                    {currentUser.name?.[0] || 'G'}
                  </div>
                )}
                <div className="hidden sm:block text-left leading-tight">
                  <span className="text-xs font-semibold text-white block max-w-[115px] truncate">
                    {currentUser.name}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider block ${
                      currentUser.role === 'admin' ? 'text-emerald-400' : 'text-sky-400'
                    }`}
                  >
                    {currentUser.role === 'admin' ? 'TLC Admin' : 'Partner'}
                  </span>
                </div>
                <button
                  onClick={() => {
                    setGoogleClientIdInput(googleClientId);
                    setAllowedEmailsInput(allowedAdminEmails.join(', '));
                    setIsAuthModalOpen(true);
                  }}
                  title="Google Account & Role Settings"
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition"
                >
                  <UserCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                </button>
                <button
                  onClick={handleGoogleSignOut}
                  title="Sign Out"
                  className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  setGoogleClientIdInput(googleClientId);
                  setAllowedEmailsInput(allowedAdminEmails.join(', '));
                  setIsAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs sm:text-sm shadow-md transition"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.275c0-.85-.075-1.675-.215-2.475H12v4.685h6.445c-.28 1.495-1.125 2.76-2.395 3.61v3.005h3.875c2.265-2.085 3.565-5.155 3.565-8.825z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.955-1.075 7.94-2.9l-3.875-3.005c-1.075.72-2.45 1.15-4.065 1.15-3.125 0-5.77-2.11-6.715-4.945H1.28v3.1C3.255 21.32 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.285 14.3c-.24-.72-.38-1.49-.38-2.3s.14-1.58.38-2.3V6.6H1.28C.465 8.225 0 10.06 0 12s.465 3.775 1.28 5.4l4.005-3.1z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.76 0 3.34.605 4.585 1.795l3.435-3.435C17.95 1.185 15.235 0 12 0 7.31 0 3.255 2.68 1.28 6.6l4.005 3.1c.945-2.835 3.59-4.95 6.715-4.95z"
                  />
                </svg>
                <span>Sign in with Google</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* VIEW 1: PUBLIC PROPERTY PORTAL (PHASE 1)                              */}
      {/* ===================================================================== */}
      {activeView === 'public' ? (
        <>
          {/* Hero Section & Interactive Search Bar */}
          <section className="relative overflow-hidden border-b border-slate-800/80 bg-gradient-to-b from-[#0D1736] via-[#0A1128] to-[#070D1F]">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(212,175,55,0.12),transparent_50%)] pointer-events-none" />
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10 relative">
              <div className="max-w-3xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/90 border border-slate-700/80 text-xs text-[#D4AF37] font-medium mb-4">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Direct Verified Inventory • Zero Brokerage Friction • Instant WhatsApp Desk</span>
                </div>
                <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
                  Curated Commercial & Luxury Residential Spaces Across{' '}
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#F3E5AB] via-[#D4AF37] to-[#AA7C11]">
                    Pune
                  </span>
                </h2>
                <p className="mt-2.5 text-sm sm:text-base text-slate-300 leading-relaxed">
                  Every listing below is physically verified and available in our live master
                  inventory—covering Grade-A IT offices, high-street retail, pre-leased yield
                  assets, and signature residences.
                </p>
              </div>

              {/* Category Pills */}
              <div className="mt-7 flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar">
                {[
                  { id: 'all', label: 'All Verified', count: categoryCounts.all },
                  {
                    id: 'commercial-lease',
                    label: 'Commercial Lease',
                    count: categoryCounts['commercial-lease']
                  },
                  {
                    id: 'commercial-sale',
                    label: 'Outright Sale',
                    count: categoryCounts['commercial-sale']
                  },
                  { id: 'pre-leased', label: 'Pre-Leased', count: categoryCounts['pre-leased'] },
                  {
                    id: 'residential-resale',
                    label: 'Residential Resale',
                    count: categoryCounts['residential-resale']
                  },
                  {
                    id: 'residential-rental',
                    label: 'Residential Rentals',
                    count: categoryCounts['residential-rental']
                  },
                  {
                    id: 'residential-uc',
                    label: 'Under Construction',
                    count: categoryCounts['residential-uc']
                  }
                ].map((tab) => {
                  const active = activeCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveCategory(tab.id)}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap border transition ${
                        active
                          ? 'bg-[#D4AF37] text-[#070D1F] border-[#D4AF37] shadow-md shadow-[#D4AF37]/20'
                          : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[11px] ${
                          active
                            ? 'bg-[#070D1F]/15 text-[#070D1F] font-bold'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Multi-Criteria Filter Console */}
              <div className="mt-4 p-4 rounded-2xl bg-[#0F172A]/95 border border-slate-800 shadow-2xl">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                  {/* Search Box */}
                  <div className="lg:col-span-4 relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search project, Kharadi, WTC, Unit ID..."
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700/90 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  {/* Locality Filter */}
                  <div className="lg:col-span-2">
                    <select
                      value={selectedLocation}
                      onChange={(e) => setSelectedLocation(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700/90 text-sm text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                    >
                      <option value="all">All Pune Localities</option>
                      {locations.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Asset Type / Config */}
                  <div className="lg:col-span-2">
                    <select
                      value={selectedAssetType}
                      onChange={(e) => setSelectedAssetType(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700/90 text-sm text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                    >
                      <option value="all">All Asset Types</option>
                      {assetTypes.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Budget / Rent Filter */}
                  <div className="lg:col-span-2">
                    <select
                      value={budgetPreset}
                      onChange={(e) => setBudgetPreset(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700/90 text-sm text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                    >
                      <option value="all">Any Budget / Rent</option>
                      <optgroup label="Monthly Lease / Rent">
                        <option value="rent-under-1l">Rent: Under ₹1 Lakh / mo</option>
                        <option value="rent-1l-3l">Rent: ₹1 L – ₹3 L / mo</option>
                        <option value="rent-above-3l">Rent: Above ₹3 L / mo</option>
                      </optgroup>
                      <optgroup label="Outright Purchase">
                        <option value="buy-under-1cr">Buy: Under ₹1 Cr</option>
                        <option value="buy-1cr-3cr">Buy: ₹1 Cr – ₹3 Cr</option>
                        <option value="buy-above-3cr">Buy: Above ₹3 Cr</option>
                      </optgroup>
                    </select>
                  </div>

                  {/* Carpet Area Filter */}
                  <div className="lg:col-span-2">
                    <select
                      value={areaPreset}
                      onChange={(e) => setAreaPreset(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700/90 text-sm text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                    >
                      <option value="all">Any Carpet Area</option>
                      <option value="under-1000">Under 1,000 Sq Ft</option>
                      <option value="1000-2500">1,000 – 2,500 Sq Ft</option>
                      <option value="above-2500">Above 2,500 Sq Ft</option>
                    </select>
                  </div>
                </div>

                {/* Active Filter Summary & Sort */}
                <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-400">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>
                      Showing <strong className="text-white">{filteredListings.length}</strong> of{' '}
                      {publicListings.length} verified properties
                    </span>
                    {(activeCategory !== 'all' ||
                      searchQuery ||
                      selectedLocation !== 'all' ||
                      selectedAssetType !== 'all' ||
                      budgetPreset !== 'all' ||
                      areaPreset !== 'all') && (
                      <button
                        onClick={resetAllFilters}
                        className="ml-2 text-[#D4AF37] hover:underline font-medium"
                      >
                        Reset all filters
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-slate-400">Sort by:</span>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      className="bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1 text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                    >
                      <option value="featured">Featured Order</option>
                      <option value="price-asc">Price / Rent: Low to High</option>
                      <option value="price-desc">Price / Rent: High to Low</option>
                      <option value="area-desc">Carpet Area: Largest First</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Property Grid */}
          <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            {filteredListings.length === 0 ? (
              <div className="rounded-2xl bg-[#0F172A] border border-slate-800 p-12 text-center max-w-xl mx-auto">
                <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center mx-auto mb-4 text-[#D4AF37]">
                  <Search className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-white">No matching properties found</h3>
                <p className="text-sm text-slate-400 mt-1">
                  Try broadening your locality, budget, or carpet area filters—or message our Pune
                  advisory desk directly for off-market options.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={resetAllFilters}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-medium transition"
                  >
                    Clear Filters
                  </button>
                  <a
                    href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
                      'Hello The Leasing Company, I could not find an exact match on the portal. Here is my requirement:'
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-xl bg-[#D4AF37] text-[#070D1F] text-sm font-bold transition"
                  >
                    Share Requirement on WhatsApp
                  </a>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredListings.map((item) => {
                  const isShortlisted = shortlistIds.includes(item.id);
                  return (
                    <article
                      key={item.id}
                      onClick={() => setSelectedProperty(item)}
                      className="group cursor-pointer rounded-2xl bg-[#0F172A] border border-slate-800/90 hover:border-[#D4AF37]/60 shadow-lg hover:shadow-2xl hover:shadow-[#D4AF37]/5 transition-all duration-200 flex flex-col justify-between overflow-hidden"
                    >
                      <div>
                        {/* Top Card Banner */}
                        <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider ${
                                item.isPreLeased
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : item.isCommercial
                                  ? 'bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30'
                                  : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                              }`}
                            >
                              {item.categoryLabel}
                            </span>
                            <span className="px-2 py-1 rounded-md text-[11px] font-mono bg-slate-900 text-slate-400 border border-slate-800">
                              {item.unitId}
                            </span>
                          </div>

                          <button
                            onClick={(e) => toggleShortlist(item.id, e)}
                            title={isShortlisted ? 'Remove from Shortlist' : 'Save to Shortlist'}
                            className={`p-2 rounded-lg border transition ${
                              isShortlisted
                                ? 'bg-[#D4AF37]/20 border-[#D4AF37]/50 text-[#D4AF37]'
                                : 'bg-slate-900/90 border-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            {isShortlisted ? (
                              <BookmarkCheck className="w-4 h-4" />
                            ) : (
                              <Bookmark className="w-4 h-4" />
                            )}
                          </button>
                        </div>

                        {/* Title & Location */}
                        <div className="px-5">
                          <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-medium mb-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirmed / Verified • Available</span>
                          </div>
                          <h3 className="text-lg font-bold text-white group-hover:text-[#D4AF37] transition line-clamp-1">
                            {item.projectName}
                          </h3>
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                            <MapPin className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                            <span>
                              {item.location}, {item.zone}
                            </span>
                          </div>
                        </div>

                        {/* Key Specs Grid */}
                        <div className="mx-5 mt-4 p-3.5 rounded-xl bg-slate-900/90 border border-slate-800/80 grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <span className="text-slate-500 block">Configuration</span>
                            <span className="text-slate-200 font-semibold mt-0.5 flex items-center gap-1.5">
                              {item.isCommercial ? (
                                <Building2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                              ) : (
                                <Home className="w-3.5 h-3.5 text-[#D4AF37]" />
                              )}
                              {item.assetType}
                            </span>
                          </div>

                          <div>
                            <span className="text-slate-500 block">Carpet Area</span>
                            <span className="text-slate-200 font-semibold mt-0.5 flex items-center gap-1.5">
                              <Maximize2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                              {item.carpetArea
                                ? `${item.carpetArea.toLocaleString('en-IN')} Sq Ft`
                                : 'On Request'}
                            </span>
                          </div>

                          {item.condition && (
                            <div>
                              <span className="text-slate-500 block">Condition / Fit-out</span>
                              <span className="text-slate-200 font-medium mt-0.5 block truncate">
                                {item.condition}
                              </span>
                            </div>
                          )}

                          {item.isUnderConstruction && item.targetPossessionDate && (
                            <div>
                              <span className="text-slate-500 block">Possession</span>
                              <span className="text-slate-200 font-medium mt-0.5 flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-[#D4AF37]" />
                                {item.targetPossessionDate}
                              </span>
                            </div>
                          )}

                          {item.isPreLeased && item.yieldPct && (
                            <div>
                              <span className="text-slate-500 block">Gross Yield</span>
                              <span className="text-emerald-400 font-bold mt-0.5 flex items-center gap-1">
                                <TrendingUp className="w-3.5 h-3.5" />
                                {item.yieldPct}% p.a.
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Price & Action Footer */}
                      <div className="p-5 mt-2">
                        <div className="flex items-end justify-between gap-2 pb-4 border-b border-slate-800/80">
                          <div>
                            <span className="text-[11px] uppercase tracking-wider text-slate-400 block">
                              {item.isLease ? 'Asking Monthly Rent' : 'Quoting Value'}
                            </span>
                            <span className="text-xl font-extrabold text-white">
                              {formatInrCompact(item.priceInr, item.isLease)}
                            </span>
                            <span className="text-[11px] text-slate-500 block">
                              {formatInrExact(item.priceInr)}
                            </span>
                          </div>
                          {item.ratePerSqFt && (
                            <div className="text-right">
                              <span className="text-[11px] text-slate-400 block">Per Sq Ft</span>
                              <span className="text-xs font-semibold text-[#D4AF37]">
                                ₹{item.ratePerSqFt.toLocaleString('en-IN')}
                                {item.isLease ? '/mo' : ''}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="mt-4 flex items-center gap-2.5">
                          <a
                            href={buildWhatsAppUrl(item)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-950/50 transition"
                          >
                            <MessageSquare className="w-4 h-4" />
                            <span>Enquire on WhatsApp</span>
                          </a>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedProperty(item);
                            }}
                            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-semibold border border-slate-700 transition"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </main>
        </>
      ) : (
        /* ===================================================================== */
        /* VIEW 2: PHASE 2 PIN-PROTECTED ADMIN PANEL                             */
        /* ===================================================================== */
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {!isAdminUnlocked ? (
            /* PIN & Google Sign-In Gate Screen */
            <div className="max-w-md mx-auto my-8 rounded-2xl bg-[#0F172A] border border-slate-800 p-7 shadow-2xl">
              <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-extrabold text-white text-center mt-4">
                TLC Inventory Admin Panel
              </h2>
              <p className="text-xs text-slate-400 text-center mt-1.5 leading-relaxed">
                Sign in with an authorized <strong className="text-white">@theleasingcompany.in</strong>{' '}
                Google Account for instant access, or unlock using your Admin PIN.
              </p>

              {/* Phase 3 Instant Google Unlock Option */}
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => {
                    setGoogleClientIdInput(googleClientId);
                    setAllowedEmailsInput(allowedAdminEmails.join(', '));
                    setIsAuthModalOpen(true);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-sm shadow-md transition flex items-center justify-center gap-2.5"
                >
                  <LogIn className="w-4 h-4 text-[#4285F4]" />
                  <span>Sign in with Google Account</span>
                </button>
                {currentUser && currentUser.role !== 'admin' && (
                  <p className="text-[11px] text-amber-300 text-center mt-2">
                    Signed in as <strong>{currentUser.email}</strong> (Partner role). Add this email
                    to the TLC Admin Allowlist or enter the Admin PIN below.
                  </p>
                )}
              </div>

              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-800" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase">
                  <span className="bg-[#0F172A] px-2.5 text-slate-500">Or Unlock via PIN</span>
                </div>
              </div>

              <form onSubmit={handleUnlockAdmin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Admin Passcode (Default PIN: <span className="text-[#D4AF37]">2026</span>)
                  </label>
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
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white tracking-widest focus:outline-none focus:border-[#D4AF37]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPinValue(!showPinValue)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      {showPinValue ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {pinError && <p className="text-xs text-rose-400 mt-1.5">{pinError}</p>}
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] hover:from-[#E5C158] hover:to-[#C9971A] text-[#070D1F] font-bold text-sm shadow-lg transition flex items-center justify-center gap-2"
                >
                  <Unlock className="w-4 h-4" />
                  <span>Unlock Admin Workspace</span>
                </button>
              </form>
            </div>
          ) : (
            /* Unlocked Admin Inventory Manager */
            <div className="space-y-6">
              {/* Admin Top Action Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      Phase 3 Active
                    </span>
                    <span className="text-xs text-slate-400">
                      {currentUser
                        ? `Authenticated as ${currentUser.email}`
                        : 'PIN Session — TLC Master Sheet Controller'}
                    </span>
                  </div>
                  <h2 className="text-2xl font-extrabold text-white mt-1">
                    Inventory Management Console
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    onClick={() => setIsScriptModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold transition"
                  >
                    <Code2 className="w-4 h-4 text-[#D4AF37]" />
                    <span>Apps Script Write-Back Code</span>
                  </button>

                  <button
                    onClick={() => {
                      setNewPinInput(adminPin);
                      setAdminKeyInput(adminApiKey);
                      setIsPinSettingsOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold transition"
                  >
                    <KeyRound className="w-4 h-4 text-[#D4AF37]" />
                    <span>PIN &amp; API Key</span>
                  </button>

                  <button
                    onClick={() => setIsAdminUnlocked(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 text-xs font-semibold transition"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock</span>
                  </button>

                  <button
                    onClick={() => openAddModal('Commercial Lease Inventory')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] hover:from-[#E5C158] hover:to-[#C9971A] text-[#070D1F] font-bold text-xs sm:text-sm shadow-lg shadow-[#D4AF37]/20 transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New Property</span>
                  </button>
                </div>
              </div>

              {/* Admin KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                <div className="p-4 rounded-2xl bg-[#0F172A] border border-slate-800">
                  <span className="text-xs text-slate-400 block">Live Public Listings</span>
                  <span className="text-2xl font-extrabold text-emerald-400 mt-1 block">
                    {adminStats.liveCount}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAdminStatusFilter(adminStatusFilter === 'pending' ? 'all' : 'pending')
                  }
                  className={`p-4 rounded-2xl border text-left transition ${
                    adminStatusFilter === 'pending'
                      ? 'bg-amber-500/20 border-amber-400'
                      : 'bg-[#0F172A] border-amber-500/40 hover:border-amber-400'
                  }`}
                >
                  <span className="text-xs text-amber-300 font-semibold block">
                    Pending Approvals
                  </span>
                  <span className="text-2xl font-extrabold text-amber-400 mt-1 block">
                    {adminStats.pendingCount}
                  </span>
                </button>
                <div className="p-4 rounded-2xl bg-[#0F172A] border border-slate-800">
                  <span className="text-xs text-slate-400 block">Commercial Lease</span>
                  <span className="text-2xl font-extrabold text-[#D4AF37] mt-1 block">
                    {adminStats.commLease}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-[#0F172A] border border-slate-800">
                  <span className="text-xs text-slate-400 block">Commercial Sale / Pre-Leased</span>
                  <span className="text-2xl font-extrabold text-white mt-1 block">
                    {adminStats.commSale}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-[#0F172A] border border-slate-800">
                  <span className="text-xs text-slate-400 block">Residential Active</span>
                  <span className="text-2xl font-extrabold text-sky-400 mt-1 block">
                    {adminStats.resiTotal}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-[#0F172A] border border-slate-800">
                  <span className="text-xs text-slate-400 block">Archived / On Hold</span>
                  <span className="text-2xl font-extrabold text-slate-400 mt-1 block">
                    {adminStats.archivedOrHidden}
                  </span>
                </div>
              </div>

              {/* Phase 4 Moderation Banner when Broker/Owner submissions await review */}
              {adminStats.pendingCount > 0 && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Clock className="w-5 h-5 text-amber-400 shrink-0" />
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-white">
                        {adminStats.pendingCount} Broker / Owner{' '}
                        {adminStats.pendingCount === 1 ? 'submission awaits' : 'submissions await'}{' '}
                        verification
                      </p>
                      <p className="text-xs text-slate-300">
                        Review owner/partner contact details and click Approve to publish live on{' '}
                        theleasingcompany.in.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setAdminStatusFilter(adminStatusFilter === 'pending' ? 'all' : 'pending')
                    }
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#070D1F] font-bold text-xs transition"
                  >
                    {adminStatusFilter === 'pending'
                      ? 'Show All Inventory'
                      : `Review Pending (${adminStats.pendingCount})`}
                  </button>
                </div>
              )}

              {/* Admin Search & Tab Filter Bar */}
              <div className="p-4 rounded-2xl bg-[#0F172A] border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={adminSearch}
                      onChange={(e) => setAdminSearch(e.target.value)}
                      placeholder="Filter by Unit ID, Project, Locality, Owner..."
                      className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <select
                    value={adminTabFilter}
                    onChange={(e) => setAdminTabFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                  >
                    <option value="all">All 5 Sheet Tabs</option>
                    {SHEET_TABS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>

                  <select
                    value={adminStatusFilter}
                    onChange={(e) => setAdminStatusFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                  >
                    <option value="all">All Visibility States</option>
                    <option value="pending">Pending Admin Approval ({adminStats.pendingCount})</option>
                    <option value="live">Live on Public Portal</option>
                    <option value="hidden">Hidden / Archived / Unverified</option>
                  </select>
                </div>

                <button
                  onClick={handleResetDemoInventory}
                  title="Restore initial 10 sample records"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 text-xs transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Sample Set</span>
                </button>
              </div>

              {/* Admin Inventory Table */}
              <div className="rounded-2xl bg-[#0F172A] border border-slate-800 overflow-hidden shadow-xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#0A1128] border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                        <th className="py-3.5 px-4">Unit ID &amp; Tab</th>
                        <th className="py-3.5 px-4">Project &amp; Locality</th>
                        <th className="py-3.5 px-4">Specs &amp; Quoting</th>
                        <th className="py-3.5 px-4">Public Gates</th>
                        <th className="py-3.5 px-4">Private Notes</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 text-xs sm:text-sm">
                      {filteredAdminRecords.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-400">
                            No records match your filter. Click{' '}
                            <button
                              onClick={() => openAddModal()}
                              className="text-[#D4AF37] underline font-semibold"
                            >
                              Add New Property
                            </button>{' '}
                            to create one.
                          </td>
                        </tr>
                      ) : (
                        filteredAdminRecords.map((item) => {
                          const isPublicLive = isListingPublicEligible(item);
                          const isPendingApproval =
                            String(item.verificationStatus || '').toLowerCase() ===
                            'pending admin approval';
                          return (
                            <tr
                              key={item.id}
                              className="hover:bg-slate-900/60 transition align-top"
                            >
                              <td className="py-3.5 px-4">
                                <span className="font-mono font-bold text-[#D4AF37] block">
                                  {item.unitId}
                                </span>
                                <span className="text-[11px] text-slate-400 block mt-0.5">
                                  {item.tab}
                                </span>
                              </td>

                              <td className="py-3.5 px-4">
                                <span className="font-bold text-white block">
                                  {item.projectName}
                                </span>
                                <span className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                                  <MapPin className="w-3 h-3 text-[#D4AF37]" />
                                  {item.location} ({item.zone})
                                </span>
                              </td>

                              <td className="py-3.5 px-4">
                                <span className="text-slate-200 font-medium block">
                                  {item.assetType} •{' '}
                                  {item.carpetArea
                                    ? `${item.carpetArea.toLocaleString('en-IN')} Sq Ft`
                                    : '-'}
                                </span>
                                <span className="text-xs font-bold text-emerald-400 block mt-0.5">
                                  {formatInrCompact(item.priceInr, item.isLease)}
                                </span>
                              </td>

                              <td className="py-3.5 px-4">
                                <div className="flex flex-col gap-1">
                                  <span
                                    className={`inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded text-[11px] font-semibold ${
                                      isPublicLive
                                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                        : isPendingApproval
                                        ? 'bg-sky-500/15 text-sky-300 border border-sky-500/40'
                                        : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                    }`}
                                  >
                                    {isPublicLive
                                      ? 'LIVE ON PORTAL'
                                      : isPendingApproval
                                      ? 'PENDING APPROVAL'
                                      : 'HIDDEN FROM PUBLIC'}
                                  </span>
                                  <span className="text-[11px] text-slate-400">
                                    {item.inventoryStatus} • {item.verificationStatus}
                                  </span>
                                </div>
                              </td>

                              <td className="py-3.5 px-4 max-w-[200px]">
                                {item.ownerName || item.ownerPhone || item.internalRemarks ? (
                                  <div className="text-[11px] text-slate-400 space-y-0.5">
                                    {item.ownerName && (
                                      <p className="text-slate-300 font-medium truncate">
                                        {item.ownerName}
                                      </p>
                                    )}
                                    {item.ownerPhone && <p>{item.ownerPhone}</p>}
                                    {item.internalRemarks && (
                                      <p className="truncate italic text-slate-500">
                                        {item.internalRemarks}
                                      </p>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-600">No private notes</span>
                                )}
                              </td>

                              <td className="py-3.5 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {isPendingApproval && (
                                    <>
                                      <button
                                        onClick={() => handleApprovePartnerSubmission(item)}
                                        title="Approve & Publish Live"
                                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] transition inline-flex items-center gap-1"
                                      >
                                        <CheckCircle className="w-3.5 h-3.5" />
                                        <span>Approve</span>
                                      </button>
                                      <button
                                        onClick={() => handleRejectPartnerSubmission(item)}
                                        title="Reject Submission"
                                        className="px-2 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-semibold transition"
                                      >
                                        Reject
                                      </button>
                                    </>
                                  )}

                                  <button
                                    onClick={() => openEditModal(item)}
                                    title="Edit Property"
                                    className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    onClick={() => handleQuickArchiveToggle(item)}
                                    title={
                                      isPublicLive
                                        ? 'Archive (Hide from Public Portal)'
                                        : 'Re-publish to Public Portal'
                                    }
                                    className={`p-2 rounded-lg border transition ${
                                      isPublicLive
                                        ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                                        : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                    }`}
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    onClick={() => setDeleteConfirmItem(item)}
                                    title="Delete Permanently"
                                    className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </main>
      )}

      {/* Footer */}
      <footer className="mt-16 bg-[#050916] border-t border-slate-800/90 text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div>
            <div className="flex items-center gap-2.5 text-white font-bold text-base">
              <span className="px-2 py-0.5 rounded bg-[#D4AF37] text-[#070D1F] text-xs font-extrabold">
                TLC
              </span>
              <span>THE LEASING COMPANY</span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Pune&apos;s trusted real estate advisory across Grade-A commercial leasing,
              pre-leased institutional investments, and luxury residential mandates under{' '}
              <span className="text-slate-200">Ascend Commercial Solutions</span> &amp;{' '}
              <span className="text-slate-200">Aurea Living</span>.
            </p>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
              Micro-Markets Covered
            </h4>
            <ul className="mt-3 space-y-1.5 text-xs">
              <li>Kharadi • EON IT Park • World Trade Center</li>
              <li>Viman Nagar • Kalyani Nagar • Koregaon Park</li>
              <li>Magarpatta City • Hadapsar • Bund Garden</li>
              <li>Baner • Balewadi High Street • Hinjawadi</li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
              Direct Advisory Desk
            </h4>
            <p className="mt-3 text-xs text-slate-200 font-semibold">
              Pawan S. Thorat Patil — Founder &amp; Director
            </p>
            <p className="mt-1 text-xs">Pune, Maharashtra, India</p>
            <div className="mt-3 flex flex-col gap-1.5 text-xs">
              <a
                href={`https://wa.me/${WHATSAPP_NUMBER}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-400 hover:underline font-medium inline-flex items-center gap-1.5"
              >
                <MessageSquare className="w-3.5 h-3.5" /> WhatsApp / Call: +91 9766880099
              </a>
              <a
                href="mailto:Pawan@theleasingcompany.in"
                className="text-slate-300 hover:text-[#D4AF37] transition"
              >
                Email: Pawan@theleasingcompany.in
              </a>
            </div>
          </div>
        </div>
        <div className="border-t border-slate-900 py-4 text-center text-[11px] text-slate-500">
          © {new Date().getFullYear()} The Leasing Company (theleasingcompany.in). Verified public
          inventory synced live from TLC Master Sheet.
        </div>
      </footer>

      {/* Property Detail Modal */}
      {selectedProperty && (
        <div
          onClick={() => setSelectedProperty(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-[#0F172A] border border-slate-700 shadow-2xl overflow-hidden my-8"
          >
            <div className="px-6 py-5 bg-[#0A1128] border-b border-slate-800 flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded text-xs font-bold uppercase bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/40">
                    {selectedProperty.categoryLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded text-xs font-mono bg-slate-900 text-slate-300 border border-slate-700">
                    Unit ID: {selectedProperty.unitId}
                  </span>
                  <span className="text-xs text-slate-400">{selectedProperty.armLabel}</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-extrabold text-white mt-2">
                  {selectedProperty.projectName}
                </h3>
                <p className="text-sm text-slate-300 flex items-center gap-1.5 mt-1">
                  <MapPin className="w-4 h-4 text-[#D4AF37]" />
                  {selectedProperty.location}, {selectedProperty.zone}
                </p>
              </div>
              <button
                onClick={() => setSelectedProperty(null)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Highlight Price Box */}
              <div className="p-4 rounded-xl bg-gradient-to-r from-[#0A1128] to-slate-900 border border-[#D4AF37]/30 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs uppercase tracking-wider text-slate-400">
                    {selectedProperty.isLease ? 'Asking Monthly Rent' : 'Quoting Agreement Value'}
                  </span>
                  <div className="text-2xl sm:text-3xl font-extrabold text-[#D4AF37] mt-0.5">
                    {formatInrCompact(selectedProperty.priceInr, selectedProperty.isLease)}
                  </div>
                  <span className="text-xs text-slate-400">
                    Exact: {formatInrExact(selectedProperty.priceInr)}
                  </span>
                </div>

                {selectedProperty.ratePerSqFt && (
                  <div className="px-4 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-right">
                    <span className="text-xs text-slate-400 block">Effective Carpet Rate</span>
                    <span className="text-base font-bold text-white">
                      ₹{selectedProperty.ratePerSqFt.toLocaleString('en-IN')} / Sq Ft
                      {selectedProperty.isLease ? ' / mo' : ''}
                    </span>
                  </div>
                )}
              </div>

              {/* Specifications Table */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <span className="text-xs text-slate-500 block">Asset / Config</span>
                  <span className="font-semibold text-white mt-0.5 block">
                    {selectedProperty.assetType}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <span className="text-xs text-slate-500 block">Carpet Area</span>
                  <span className="font-semibold text-white mt-0.5 block">
                    {selectedProperty.carpetArea
                      ? `${selectedProperty.carpetArea.toLocaleString('en-IN')} Sq Ft`
                      : 'On Request'}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <span className="text-xs text-slate-500 block">Built-Up Area</span>
                  <span className="font-semibold text-white mt-0.5 block">
                    {selectedProperty.builtUpArea
                      ? `${selectedProperty.builtUpArea.toLocaleString('en-IN')} Sq Ft`
                      : 'Standard Loading'}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <span className="text-xs text-slate-500 block">Condition / Fit-out</span>
                  <span className="font-semibold text-white mt-0.5 block">
                    {selectedProperty.condition || 'Standard'}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <span className="text-xs text-slate-500 block">Verification</span>
                  <span className="font-semibold text-emerald-400 mt-0.5 flex items-center gap-1">
                    <ShieldCheck className="w-4 h-4" /> Confirmed / Verified
                  </span>
                </div>

                {selectedProperty.isPreLeased && (
                  <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30">
                    <span className="text-xs text-emerald-300 block">Pre-Leased Yield</span>
                    <span className="font-bold text-emerald-400 mt-0.5 block">
                      {selectedProperty.yieldPct ? `${selectedProperty.yieldPct}% Gross` : 'Active Lease'}
                    </span>
                  </div>
                )}

                {selectedProperty.isUnderConstruction && (
                  <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-xs text-slate-500 block">Possession Target</span>
                    <span className="font-semibold text-white mt-0.5 block">
                      {selectedProperty.targetPossessionDate || selectedProperty.constructionStage || 'Under Construction'}
                    </span>
                  </div>
                )}
              </div>

              {!selectedProperty.isLease && selectedProperty.priceInr && (
                <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 flex items-start gap-2.5 text-xs text-slate-400">
                  <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                  <span>
                    Indicative Pune Stamp Duty &amp; Registration (~7% + ₹30,000): approx.{' '}
                    <strong className="text-slate-200">
                      {formatInrCompact(Math.round(selectedProperty.priceInr * 0.07 + 30000))}
                    </strong>
                    . Taxes/GST (if applicable) extra as per statutory norms.
                  </span>
                </div>
              )}

              {/* Modal Actions */}
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <a
                  href={buildWhatsAppUrl(selectedProperty)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg transition"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Enquire / Schedule Site Visit on WhatsApp</span>
                </a>
                <button
                  onClick={() => toggleShortlist(selectedProperty.id)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm border border-slate-700 transition"
                >
                  {shortlistIds.includes(selectedProperty.id) ? (
                    <>
                      <BookmarkCheck className="w-4 h-4 text-[#D4AF37]" />
                      <span>Shortlisted</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-4 h-4 text-[#D4AF37]" />
                      <span>Add to Shortlist</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shortlist Drawer */}
      {isShortlistOpen && (
        <div
          onClick={() => setIsShortlistOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#0F172A] border-l border-slate-800 h-full flex flex-col justify-between p-6 overflow-y-auto"
          >
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <BookmarkCheck className="w-5 h-5 text-[#D4AF37]" />
                  <h3 className="text-lg font-bold text-white">
                    Shortlisted Properties ({shortlistedItems.length})
                  </h3>
                </div>
                <button
                  onClick={() => setIsShortlistOpen(false)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {shortlistedItems.length === 0 ? (
                <p className="text-sm text-slate-400 mt-8 text-center">
                  Tap the bookmark icon on any property card to compare options and send a single
                  consolidated WhatsApp enquiry.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {shortlistedItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-3"
                    >
                      <div>
                        <span className="text-[10px] font-mono text-[#D4AF37]">{item.unitId}</span>
                        <h4 className="text-sm font-bold text-white">{item.projectName}</h4>
                        <p className="text-xs text-slate-400">
                          {item.location} • {item.assetType} •{' '}
                          {item.carpetArea ? `${item.carpetArea} Sq Ft` : ''}
                        </p>
                        <p className="text-xs font-bold text-emerald-400 mt-1">
                          {formatInrCompact(item.priceInr, item.isLease)}
                        </p>
                      </div>
                      <button
                        onClick={() => toggleShortlist(item.id)}
                        className="text-xs text-slate-400 hover:text-rose-400 p-1"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {shortlistedItems.length > 0 && (
              <div className="pt-4 border-t border-slate-800 space-y-2.5">
                <a
                  href={buildBulkWhatsAppUrl(shortlistedItems)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Send All {shortlistedItems.length} on WhatsApp</span>
                </a>
                <button
                  onClick={() => setShortlistIds([])}
                  className="w-full py-2 text-xs text-slate-400 hover:text-white"
                >
                  Clear Shortlist
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Data Source / Feed URL Settings Modal */}
      {isSettingsOpen && (
        <div
          onClick={() => setIsSettingsOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[#0F172A] border border-slate-700 p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#D4AF37]" />
                <h3 className="text-lg font-bold text-white">TLC Master Sheet Live Sync URL</h3>
              </div>
              <button
                onClick={() => setIsSettingsOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveFeedUrl} className="mt-4 space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                Google Apps Script <code className="text-[#D4AF37]">googleusercontent.com/macros/echo</code>{' '}
                URLs are temporary redirect tokens. For permanent 24/7 live syncing and Phase 2
                Sheet write-back, paste your deployed Web App URL ending in{' '}
                <code className="text-emerald-400">/exec?public=1</code> below:
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Apps Script Web App Endpoint URL
                </label>
                <textarea
                  rows={3}
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec?public=1"
                  className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleResetDefaultUrl}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition"
                >
                  Reset Default URL
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070D1F] text-xs font-bold transition"
                  >
                    Save &amp; Sync Now
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PHASE 2 MODAL 1: ADD / EDIT PROPERTY MODAL                            */}
      {/* ===================================================================== */}
      {editorModalOpen && (
        <div
          onClick={() => setEditorModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl bg-[#0F172A] border border-slate-700 shadow-2xl overflow-hidden my-8"
          >
            <div className="px-6 py-4 bg-[#0A1128] border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-white">
                  {editingOriginalId
                    ? `Edit Property — ${formState.unitId}`
                    : 'Add New Verified Property'}
                </h3>
                <p className="text-xs text-slate-400">
                  Changes update the Public Portal immediately and push to Google Sheets when
                  connected.
                </p>
              </div>
              <button
                onClick={() => setEditorModalOpen(false)}
                className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePropertyForm} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Row 1: Target Sheet Tab & Unit ID */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    TLC Master Sheet Tab *
                  </label>
                  <select
                    value={formState.tab}
                    disabled={Boolean(editingOriginalId)}
                    onChange={(e) => handleTabSelectionChange(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-[#D4AF37] disabled:opacity-60"
                  >
                    {SHEET_TABS.map((tab) => (
                      <option key={tab} value={tab}>
                        {tab}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Unit ID *
                  </label>
                  <input
                    type="text"
                    value={formState.unitId}
                    onChange={(e) => setFormState({ ...formState, unitId: e.target.value })}
                    placeholder="e.g., CL-101"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm font-mono text-[#D4AF37] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>

              {/* Row 2: Project Name, Locality & Zone */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Project / Building / Society Name *
                  </label>
                  <input
                    type="text"
                    value={formState.projectName}
                    onChange={(e) => setFormState({ ...formState, projectName: e.target.value })}
                    placeholder="e.g., World Trade Center Tower 2"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Pune Locality *
                  </label>
                  <select
                    value={formState.location}
                    onChange={(e) => setFormState({ ...formState, location: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  >
                    {PUNE_LOCALITIES.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                    <option value="__custom__">+ Custom Locality...</option>
                  </select>
                  {formState.location === '__custom__' && (
                    <input
                      type="text"
                      value={formState.customLocation}
                      onChange={(e) =>
                        setFormState({ ...formState, customLocation: e.target.value })
                      }
                      placeholder="Enter locality name"
                      className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                  )}
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Pune Zone
                  </label>
                  <select
                    value={formState.zone}
                    onChange={(e) => setFormState({ ...formState, zone: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  >
                    {PUNE_ZONES.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 3: Asset Type, Carpet Area, Built-Up Area */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Asset Type / Configuration *
                  </label>
                  <input
                    type="text"
                    value={formState.assetType}
                    onChange={(e) => setFormState({ ...formState, assetType: e.target.value })}
                    placeholder="Office Space / Retail / 3 BHK"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Carpet Area (Sq Ft) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={formState.carpetArea}
                    onChange={(e) => setFormState({ ...formState, carpetArea: e.target.value })}
                    placeholder="e.g., 2500"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Built-Up Area (Sq Ft)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formState.builtUpArea}
                    onChange={(e) => setFormState({ ...formState, builtUpArea: e.target.value })}
                    placeholder="Optional"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>

              {/* Row 4: Quoting Price / Rent + Condition */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-300">
                      {formState.tab === 'Commercial Lease Inventory' ||
                      formState.tab === 'Residential Rentals'
                        ? 'Asking Rent / Month (₹) *'
                        : 'Quoting Agreement / Sale Value (₹) *'}
                    </label>
                    {parseNumeric(formState.priceInr) && (
                      <span className="text-xs font-bold text-[#D4AF37]">
                        {formatInrCompact(
                          parseNumeric(formState.priceInr),
                          formState.tab === 'Commercial Lease Inventory' ||
                            formState.tab === 'Residential Rentals'
                        )}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={formState.priceInr}
                    onChange={(e) => setFormState({ ...formState, priceInr: e.target.value })}
                    placeholder="e.g., 175000 or 2.5 Cr"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Condition / Fit-out / Furnishing
                  </label>
                  <input
                    type="text"
                    value={formState.condition}
                    onChange={(e) => setFormState({ ...formState, condition: e.target.value })}
                    placeholder="Warm Shell / Bare Shell / Fully Furnished"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>

              {/* Conditional Fields for Commercial Resale (Pre-Leased) */}
              {formState.tab === 'Commercial Resale Inventory' && (
                <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer text-sm text-slate-200 font-medium">
                    <input
                      type="checkbox"
                      checked={formState.isPreLeased}
                      onChange={(e) =>
                        setFormState({
                          ...formState,
                          isPreLeased: e.target.checked,
                          inventoryStatus: e.target.checked
                            ? 'Available - Pre-Leased'
                            : 'Available'
                        })
                      }
                      className="w-4 h-4 accent-[#D4AF37] rounded"
                    />
                    <span>Pre-Leased Investment Asset</span>
                  </label>

                  {formState.isPreLeased && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1">
                        Current Monthly Rent (₹)
                      </label>
                      <input
                        type="text"
                        value={formState.currentMonthlyRent}
                        onChange={(e) =>
                          setFormState({ ...formState, currentMonthlyRent: e.target.value })
                        }
                        placeholder="e.g., 270000"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Conditional Fields for Residential Under Construction */}
              {formState.tab === 'Residential Under Construction' && (
                <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1">
                      Construction Stage
                    </label>
                    <input
                      type="text"
                      value={formState.constructionStage}
                      onChange={(e) =>
                        setFormState({ ...formState, constructionStage: e.target.value })
                      }
                      placeholder="RCC Superstructure / Finishing"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1">
                      Target Possession Date
                    </label>
                    <input
                      type="date"
                      value={formState.targetPossessionDate}
                      onChange={(e) =>
                        setFormState({ ...formState, targetPossessionDate: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                </div>
              )}

              {/* Public Visibility Gate Controls */}
              <div className="p-4 rounded-xl bg-[#0A1128] border border-[#D4AF37]/30 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                    Public Visibility Gate Controls
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Requires Available + Confirmed / Verified + Clear to show publicly
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Inventory Status
                    </label>
                    <select
                      value={formState.inventoryStatus}
                      onChange={(e) =>
                        setFormState({ ...formState, inventoryStatus: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    >
                      <option value="Available">Available</option>
                      <option value="Available - Verified">Available - Verified</option>
                      <option value="Available - Pre-Leased">Available - Pre-Leased</option>
                      <option value="Leased">Leased (Archive)</option>
                      <option value="Sold">Sold (Archive)</option>
                      <option value="On Hold">On Hold (Hide)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Verification Status
                    </label>
                    <select
                      value={formState.verificationStatus}
                      onChange={(e) =>
                        setFormState({ ...formState, verificationStatus: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    >
                      <option value="Confirmed / Verified">Confirmed / Verified</option>
                      <option value="Availability to Confirm">Availability to Confirm</option>
                      <option value="Ringing / Unreachable">Ringing / Unreachable</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Duplicate Check</label>
                    <select
                      value={formState.duplicateCheck}
                      onChange={(e) =>
                        setFormState({ ...formState, duplicateCheck: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    >
                      <option value="Clear">Clear</option>
                      <option value="Pending Review">Pending Review</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Internal Private Fields (Hidden from Public Portal) */}
              <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Internal CRM Notes (Private — Hidden from Public Portal)
                  </span>
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={formState.ownerName}
                    onChange={(e) => setFormState({ ...formState, ownerName: e.target.value })}
                    placeholder="Owner / Developer Contact Name (Private)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={formState.ownerPhone}
                    onChange={(e) => setFormState({ ...formState, ownerPhone: e.target.value })}
                    placeholder="Owner Phone Number (Private)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                </div>
                <input
                  type="text"
                  value={formState.internalRemarks}
                  onChange={(e) => setFormState({ ...formState, internalRemarks: e.target.value })}
                  placeholder="Internal remarks, floor, lock-in, or brokerage terms (Private)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditorModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 text-xs sm:text-sm font-semibold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingRecord}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] hover:from-[#E5C158] hover:to-[#C9971A] text-[#070D1F] font-bold text-xs sm:text-sm shadow-lg transition disabled:opacity-50"
                >
                  {isSavingRecord
                    ? 'Saving...'
                    : editingOriginalId
                    ? 'Save Property Changes'
                    : 'Publish Property'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PHASE 2 MODAL 2: DELETE CONFIRMATION DIALOG                           */}
      {/* ===================================================================== */}
      {deleteConfirmItem && (
        <div
          onClick={() => setDeleteConfirmItem(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#0F172A] border border-slate-700 p-6 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-white">Delete Property Permanently?</h3>
            <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <strong className="text-[#D4AF37]">
                {deleteConfirmItem.unitId} ({deleteConfirmItem.projectName})
              </strong>
              ? If you only want to hide it from the Public Portal, use{' '}
              <strong className="text-amber-300">Archive</strong> instead.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                onClick={() => setDeleteConfirmItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Yes, Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PHASE 2 MODAL 3: APPS SCRIPT WRITE-BACK SNIPPET                       */}
      {/* ===================================================================== */}
      {isScriptModalOpen && (
        <div
          onClick={() => setIsScriptModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-[#0F172A] border border-slate-700 p-6 shadow-2xl my-8"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Code2 className="w-5 h-5 text-[#D4AF37]" />
                <h3 className="text-lg font-bold text-white">
                  Phase 2 Apps Script Write-Back Setup
                </h3>
              </div>
              <button
                onClick={() => setIsScriptModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-300">
              <p>
                1. Open your <strong>TLC Master sheet → Extensions → Apps Script → PublicWebsiteFeed.gs</strong>{' '}
                and paste the handler below at the bottom.
              </p>
              <p>
                2. In <strong>Code.gs</strong> at the top of <code className="text-[#D4AF37]">doPost(e)</code>,
                add: <code className="text-emerald-400">const adminRes = handleAdminWebsitePost(e); if (adminRes) return adminRes;</code>
              </p>
              <p>
                3. Re-deploy as a <strong>New version</strong>, paste your permanent{' '}
                <code className="text-[#D4AF37]">/exec?public=1</code> URL in{' '}
                <strong>Feed URL</strong>, and enter your <code className="text-[#D4AF37]">API_KEY</code>{' '}
                under <strong>PIN &amp; API Key</strong>.
              </p>

              <div className="relative">
                <button
                  onClick={handleCopyScriptSnippet}
                  className="absolute right-3 top-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#070D1F] font-bold text-xs shadow"
                >
                  {copiedScript ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedScript ? 'Copied!' : 'Copy Code'}</span>
                </button>
                <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-200 overflow-x-auto max-h-72">
                  {PHASE2_APPS_SCRIPT_SNIPPET}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PHASE 2 MODAL 4: ADMIN PIN & APPS SCRIPT API KEY SETTINGS             */}
      {/* ===================================================================== */}
      {isPinSettingsOpen && (
        <div
          onClick={() => setIsPinSettingsOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#0F172A] border border-slate-700 p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-lg font-bold text-white">Admin PIN &amp; Write-Back Key</h3>
              <button
                onClick={() => setIsPinSettingsOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSecuritySettings} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Custom Admin Unlock PIN (min 4 characters)
                </label>
                <input
                  type="text"
                  value={newPinInput}
                  onChange={(e) => setNewPinInput(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Apps Script <code className="text-[#D4AF37]">API_KEY</code> (for direct Sheet
                  POST write-back)
                </label>
                <input
                  type="password"
                  value={adminKeyInput}
                  onChange={(e) => setAdminKeyInput(e.target.value)}
                  placeholder="Matches Script Properties API_KEY"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPinSettingsOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#D4AF37] text-[#070D1F] text-xs font-bold"
                >
                  Save Security Settings
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PHASE 3 MODAL: GOOGLE ACCOUNT SIGN-IN & ROLE ACCESS CONTROL           */}
      {/* ===================================================================== */}
      {isAuthModalOpen && (
        <div
          onClick={() => setIsAuthModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[#0F172A] border border-slate-700 p-6 shadow-2xl my-8 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-[#D4AF37]" />
                <h3 className="text-lg font-bold text-white">Sign in with Google Account</h3>
              </div>
              <button
                onClick={() => setIsAuthModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live Google OAuth Button if Client ID is configured */}
            {googleClientId ? (
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col items-center gap-2">
                <span className="text-xs text-slate-300 font-medium">
                  Live Google Identity Services OAuth Connected
                </span>
                <div id="tlc-google-signin-btn" className="min-h-[42px] flex items-center justify-center" />
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-[#0A1128] border border-[#D4AF37]/30 text-xs text-slate-300 leading-relaxed">
                <strong>Quick Account Switcher (Ready Now):</strong> Choose an account below to
                test Role-Based Access immediately, or paste your Google Cloud{' '}
                <code className="text-[#D4AF37]">OAuth 2.0 Client ID</code> below for live Google
                pop-up sign-in.
              </div>
            )}

            {/* One-Click Role Accounts for Instant Testing */}
            <div className="space-y-2.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                One-Click Google Session Accounts
              </span>

              <button
                type="button"
                onClick={() =>
                  handleInstantGoogleAccountSelect(
                    'Pawan@theleasingcompany.in',
                    'Pawan S. Thorat Patil'
                  )
                }
                className="w-full p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 flex items-center justify-between transition text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#D4AF37] text-[#070D1F] font-extrabold flex items-center justify-center text-sm">
                    P
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Pawan S. Thorat Patil</p>
                    <p className="text-xs text-slate-400">Pawan@theleasingcompany.in</p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  TLC Admin
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleInstantGoogleAccountSelect(
                    'partner.pune@gmail.com',
                    'Pune Channel Partner'
                  )
                }
                className="w-full p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 flex items-center justify-between transition text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/40 font-extrabold flex items-center justify-center text-sm">
                    B
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Pune Channel Partner / Owner</p>
                    <p className="text-xs text-slate-400">partner.pune@gmail.com</p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  Partner / Owner
                </span>
              </button>

              <div className="flex gap-2 pt-1">
                <input
                  type="email"
                  value={customDemoEmail}
                  onChange={(e) => setCustomDemoEmail(e.target.value)}
                  placeholder="Or sign in with any Google email..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="button"
                  onClick={() => handleInstantGoogleAccountSelect(customDemoEmail)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-[#D4AF37] border border-slate-700"
                >
                  Continue
                </button>
              </div>
            </div>

            {/* Live Google Cloud OAuth Client ID & Admin Allowlist Settings */}
            <form
              onSubmit={handleSaveGoogleOAuthConfig}
              className="pt-4 border-t border-slate-800 space-y-3"
            >
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                Google Cloud OAuth &amp; Admin Allowlist Configuration
              </span>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Google OAuth 2.0 Client ID (from console.cloud.google.com)
                </label>
                <input
                  type="text"
                  value={googleClientIdInput}
                  onChange={(e) => setGoogleClientIdInput(e.target.value)}
                  placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Authorized TLC Admin Emails (comma-separated; all @theleasingcompany.in included)
                </label>
                <input
                  type="text"
                  value={allowedEmailsInput}
                  onChange={(e) => setAllowedEmailsInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAuthModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#D4AF37] text-[#070D1F] text-xs font-bold"
                >
                  Save OAuth Settings
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PHASE 4 MODAL: BROKER & OWNER PROPERTY SUBMISSION PORTAL              */}
      {/* ===================================================================== */}
      {isSubmitModalOpen && (
        <div
          onClick={() => setIsSubmitModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl bg-[#0F172A] border border-slate-700 shadow-2xl overflow-hidden my-8"
          >
            {/* Header */}
            <div className="px-6 py-4 bg-[#0A1128] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    Owner &amp; Partner Desk
                  </span>
                  <span className="text-xs text-slate-400">
                    Moderated Verification • Private Contact Protection
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-white mt-1">
                  Submit a Property to The Leasing Company
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitModalTab('form');
                      setSubmitSuccessId(null);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                      submitModalTab === 'form'
                        ? 'bg-[#D4AF37] text-[#070D1F]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    New Listing
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubmitModalTab('my-submissions')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                      submitModalTab === 'my-submissions'
                        ? 'bg-[#D4AF37] text-[#070D1F]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    My Submissions ({myPartnerSubmissions.length})
                  </button>
                </div>
                <button
                  onClick={() => setIsSubmitModalOpen(false)}
                  className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {submitModalTab === 'my-submissions' ? (
              <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-slate-300">
                    {currentUser
                      ? `Showing submissions linked to ${currentUser.email}`
                      : 'Sign in with your Google Account to track all your submitted mandates across devices.'}
                  </p>
                  {!currentUser && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsSubmitModalOpen(false);
                        setIsAuthModalOpen(true);
                      }}
                      className="text-xs text-[#D4AF37] font-bold hover:underline"
                    >
                      Sign in with Google →
                    </button>
                  )}
                </div>

                {myPartnerSubmissions.length === 0 ? (
                  <div className="p-10 rounded-2xl bg-slate-900/80 border border-slate-800 text-center">
                    <FileCheck2 className="w-8 h-8 text-[#D4AF37] mx-auto mb-2" />
                    <p className="text-sm font-bold text-white">No partner submissions yet</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Submit an available commercial or residential unit to have our Pune advisory
                      team verify and publish it.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSubmitModalTab('form')}
                      className="mt-4 px-4 py-2 rounded-xl bg-[#D4AF37] text-[#070D1F] text-xs font-bold"
                    >
                      Submit First Property
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {myPartnerSubmissions.map((sub) => {
                      const live = isListingPublicEligible(sub);
                      return (
                        <div
                          key={sub.id}
                          className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#D4AF37]">
                                {sub.unitId}
                              </span>
                              <span className="text-xs text-slate-400">• {sub.tab}</span>
                            </div>
                            <h4 className="text-sm font-bold text-white mt-0.5">
                              {sub.projectName} ({sub.location})
                            </h4>
                            <p className="text-xs text-slate-400">
                              {sub.assetType} • {sub.carpetArea} Sq Ft •{' '}
                              {formatInrCompact(sub.priceInr, sub.isLease)}
                            </p>
                          </div>

                          <span
                            className={`px-3 py-1 rounded-full text-xs font-bold ${
                              live
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            {live ? 'Approved & Live' : sub.verificationStatus}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : submitSuccessId ? (
              <div className="p-8 text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h4 className="text-xl font-extrabold text-white">
                  Property Submitted for Verification!
                </h4>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                  Your reference ID is{' '}
                  <strong className="font-mono text-[#D4AF37]">{submitSuccessId}</strong>. Your
                  contact details remain strictly confidential with TLC&apos;s advisory desk. Once
                  verified by our admin team, the unit goes live on{' '}
                  <span className="text-white font-semibold">theleasingcompany.in</span>.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSubmitModalTab('my-submissions')}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white border border-slate-700"
                  >
                    View Approval Status
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitSuccessId(null);
                      setPartnerForm((prev) => ({
                        ...prev,
                        projectName: '',
                        carpetArea: '',
                        priceInr: '',
                        notes: ''
                      }));
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#D4AF37] text-[#070D1F] text-xs font-bold"
                  >
                    Submit Another Property
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handlePartnerSubmitProperty}
                className="p-6 space-y-5 max-h-[78vh] overflow-y-auto"
              >
                {partnerFormError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{partnerFormError}</span>
                  </div>
                )}

                {/* Step 1: Submitter Identity (Confidential) */}
                <div className="p-4 rounded-xl bg-[#0A1128] border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                      1. Owner / Channel Partner Details (Never Published Publicly)
                    </span>
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">I am a *</label>
                      <select
                        value={partnerForm.submitterRole}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, submitterRole: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                      >
                        <option value="Owner">Direct Property Owner</option>
                        <option value="Channel Partner / Broker">Channel Partner / Broker</option>
                        <option value="Developer Representative">Developer Representative</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Full Name *</label>
                      <input
                        type="text"
                        value={partnerForm.submitterName}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, submitterName: e.target.value })
                        }
                        placeholder="Your full name"
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Mobile / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        value={partnerForm.submitterPhone}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, submitterPhone: e.target.value })
                        }
                        placeholder="e.g., 98220XXXXX"
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Email (for tracking status)
                      </label>
                      <input
                        type="email"
                        value={partnerForm.submitterEmail}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, submitterEmail: e.target.value })
                        }
                        placeholder="name@example.com"
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        MahaRERA / Firm Name (Optional)
                      </label>
                      <input
                        type="text"
                        value={partnerForm.reraOrFirm}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, reraOrFirm: e.target.value })
                        }
                        placeholder="e.g., A521000XXXXX or Firm Name"
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Step 2: Property Details */}
                <div className="space-y-4">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                    2. Property Mandate Specifications
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Transaction Category *
                      </label>
                      <select
                        value={partnerForm.tab}
                        onChange={(e) => {
                          const nextTab = e.target.value;
                          setPartnerForm((prev) => ({
                            ...prev,
                            tab: nextTab,
                            assetType:
                              nextTab === 'Commercial Lease Inventory' ||
                              nextTab === 'Commercial Resale Inventory'
                                ? 'Office Space'
                                : '3 BHK'
                          }));
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                      >
                        {SHEET_TABS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Project / Building / Society Name *
                      </label>
                      <input
                        type="text"
                        value={partnerForm.projectName}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, projectName: e.target.value })
                        }
                        placeholder="e.g., EON Free Zone / Panchshil Towers"
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Pune Locality *
                      </label>
                      <select
                        value={partnerForm.location}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, location: e.target.value })
                        }
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                      >
                        {PUNE_LOCALITIES.map((loc) => (
                          <option key={loc} value={loc}>
                            {loc}
                          </option>
                        ))}
                        <option value="__custom__">+ Other Pune Locality...</option>
                      </select>
                      {partnerForm.location === '__custom__' && (
                        <input
                          type="text"
                          value={partnerForm.customLocation}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, customLocation: e.target.value })
                          }
                          placeholder="Locality name"
                          className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Asset Type / Configuration *
                      </label>
                      <input
                        type="text"
                        value={partnerForm.assetType}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, assetType: e.target.value })
                        }
                        placeholder="Office Space / Retail / 3 BHK"
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Carpet Area (Sq Ft) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={partnerForm.carpetArea}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, carpetArea: e.target.value })
                        }
                        placeholder="e.g., 2000"
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-300">
                          {partnerForm.tab === 'Commercial Lease Inventory' ||
                          partnerForm.tab === 'Residential Rentals'
                            ? 'Expected Monthly Rent (₹) *'
                            : 'Expected Sale / Agreement Value (₹) *'}
                        </label>
                        {parseNumeric(partnerForm.priceInr) && (
                          <span className="text-xs font-bold text-[#D4AF37]">
                            {formatInrCompact(
                              parseNumeric(partnerForm.priceInr),
                              partnerForm.tab === 'Commercial Lease Inventory' ||
                                partnerForm.tab === 'Residential Rentals'
                            )}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        value={partnerForm.priceInr}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, priceInr: e.target.value })
                        }
                        placeholder="e.g., 150000 or 2.2 Cr"
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Condition / Fit-out / Furnishing
                      </label>
                      <input
                        type="text"
                        value={partnerForm.condition}
                        onChange={(e) =>
                          setPartnerForm({ ...partnerForm, condition: e.target.value })
                        }
                        placeholder="Warm Shell / Fully Furnished / Bare Shell"
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                      />
                    </div>
                  </div>

                  {partnerForm.tab === 'Commercial Resale Inventory' && (
                    <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-200 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={partnerForm.isPreLeased}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, isPreLeased: e.target.checked })
                          }
                          className="w-4 h-4 accent-[#D4AF37]"
                        />
                        <span>This is a Pre-Leased Income Asset</span>
                      </label>
                      {partnerForm.isPreLeased && (
                        <input
                          type="text"
                          value={partnerForm.currentMonthlyRent}
                          onChange={(e) =>
                            setPartnerForm({ ...partnerForm, currentMonthlyRent: e.target.value })
                          }
                          placeholder="Current Monthly Rent (₹)"
                          className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        />
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Additional Mandate Notes (Floor, Parking, Lock-in, Side-by-Side Terms)
                    </label>
                    <textarea
                      rows={2}
                      value={partnerForm.notes}
                      onChange={(e) => setPartnerForm({ ...partnerForm, notes: e.target.value })}
                      placeholder="Optional details for TLC verification team..."
                      className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsSubmitModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 text-xs sm:text-sm font-semibold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingPartner}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] hover:from-[#E5C158] hover:to-[#C9971A] text-[#070D1F] font-bold text-xs sm:text-sm shadow-lg transition disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>{isSubmittingPartner ? 'Submitting...' : 'Submit for Verification'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

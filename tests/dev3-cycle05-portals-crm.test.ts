import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWhatsAppUrl } from '../src/utils/whatsapp.js';
import { matchPropertiesForLead } from '../src/utils/matching.js';
import type { CrmLead, PropertyItem } from '../src/types/tlc.js';

test('WhatsApp share URL encodes commercial property message safely', () => {
  const url = buildWhatsAppUrl('Office in Baner 2500 sq ft', '919876543210');
  assert.match(url, /^https:\/\/wa\.me\/919876543210\?text=/);
  assert.ok(url.includes(encodeURIComponent('Office in Baner 2500 sq ft')));
});

test('verified commercial inventory matching filters out residential or unapproved listings', () => {
  const lead: CrmLead = {
    id: 'lead_c5_1',
    name: 'Test Client',
    phone: '9876543210',
    clientType: 'Corporate',
    transaction: 'Lease',
    propertyType: 'Office Space',
    location: 'Baner',
    requirementSummary: 'Office Space in Baner',
    preferredLocations: ['Baner'],
    budgetMin: 100000,
    budgetMax: 300000,
    areaMin: 1500,
    areaMax: 3000,
    stage: 'New',
    priority: 'Hot',
    source: 'WhatsApp',
    notes: 'Need office in Baner',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-18',
  };

  const inventory: PropertyItem[] = [
    {
      id: 'p_ok',
      propertyCode: 'TLC-501',
      tab: 'Rent',
      category: 'Commercial',
      propertyType: 'Office Space',
      projectName: 'Baner Biz Park',
      location: 'Baner',
      carpetAreaSqFt: 2000,
      builtUpAreaSqFt: 2500,
      rentPerMonth: 200000,
      monthlyRent: 200000,
      status: 'Available',
      availability: 'Available',
      approvalStatus: 'Approved',
      isVerified: true,
    } as PropertyItem,
    {
      id: 'p_unapproved',
      propertyCode: 'TLC-502',
      tab: 'Rent',
      category: 'Commercial',
      propertyType: 'Office Space',
      projectName: 'Draft Tower',
      location: 'Baner',
      carpetAreaSqFt: 2000,
      builtUpAreaSqFt: 2500,
      rentPerMonth: 200000,
      monthlyRent: 200000,
      status: 'Available',
      availability: 'Available',
      approvalStatus: 'Pending Review',
      isVerified: false,
    } as PropertyItem,
  ];

  const matches = matchPropertiesForLead(inventory, lead);
  assert.ok(!matches.some((m) => m.property.id === 'p_unapproved'));
});

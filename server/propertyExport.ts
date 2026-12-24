import { ArchiveStatus, type PropertyItem } from '../src/types/tlc.js';

/**
 * Neutralizes spreadsheet formula-injection prefixes and escapes CSV cells cleanly.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let text = String(value).replace(/\r?\n/g, ' ').trim();
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * P1-05 (Rule 40): Strictly selects only commercial properties submitted by the caller's own account.
 * Never returns other brokers' or TLC confidential listings.
 */
export function selectOwnExportableProperties(
  allProperties: readonly PropertyItem[],
  accountId: string,
): PropertyItem[] {
  const cleanId = accountId.trim();
  if (!cleanId) return [];
  return allProperties.filter(
    (item) =>
      item.portfolio === 'Commercial' &&
      item.archiveStatus !== ArchiveStatus.ARCHIVED &&
      item.submittedById === cleanId,
  );
}

export function buildOwnPropertiesCsv(items: readonly PropertyItem[]): string {
  const headers = [
    'Property Code',
    'Project Name',
    'Location',
    'Property Type',
    'Sub Type',
    'Transaction Type',
    'Tab',
    'Unit Number',
    'Carpet Area (sq.ft)',
    'Built-up Area (sq.ft)',
    'Asking Amount (INR)',
    'Price Mode',
    'Furnishing',
    'Availability Status',
    'Verification Status',
    'Approval Status',
    'Updated At',
  ];

  const rows = items.map((item) => {
    const amount = item.priceOrRent || item.rent || item.priceSale || '';
    const cells = [
      item.propertyCode,
      item.projectName,
      item.location,
      item.propertyType,
      item.subType || '',
      item.transactionType,
      item.tab,
      item.unitNumber || '',
      item.carpetAreaSqFt || '',
      item.builtUpAreaSqFt || '',
      amount,
      item.priceMode || 'public',
      item.furnishing,
      item.availabilityStatus,
      item.verificationStatus,
      item.approvalStatus || '',
      item.lastUpdated || item.dateAdded || '',
    ];
    return cells.map(sanitizeCsvCell).join(',');
  });

  return [headers.map(sanitizeCsvCell).join(','), ...rows].join('\r\n');
}

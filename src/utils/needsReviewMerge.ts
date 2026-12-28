import { VerificationStatus, type DirectoryProject, type PropertyItem } from '../types/tlc.js';

export type ReviewSourceBucket = 'WhatsApp' | 'Owner' | 'Broker' | 'Developer' | 'Reverification';

export function classifyReviewSourceBucket(item: PropertyItem): ReviewSourceBucket {
  const src = String(item.source || '').toLowerCase();
  const role = String(item.submittedByRole || '').toLowerCase();
  const code = String(item.propertyCode || '').toLowerCase();

  if (code.startsWith('wa-') || src.includes('whatsapp') || src.includes('wa dump') || src.includes('wa-intake')) {
    return 'WhatsApp';
  }
  if (role === 'property owner' || src.includes('direct owner') || src.includes('owner')) {
    return 'Owner';
  }
  if (role === 'developer' || src.includes('developer')) {
    return 'Developer';
  }
  if (role === 'broker' || src.includes('broker') || src.includes('channel partner')) {
    return 'Broker';
  }
  if (item.approvalStatus === 'Pending Review') {
    return 'Broker';
  }
  return 'Reverification';
}

export interface EnrichMergeResult {
  patch: Partial<PropertyItem>;
  addedContactNote: string | null;
  mergedPhotoCount: number;
}

/**
 * Pure helper for 1-click "Enrich & Merge into 1 Live Listing":
 * - Keeps the existing live listing as the single canonical record.
 * - Merges non-empty fields and new photos WITHOUT overwriting verified non-empty values.
 * - Auto-enriches missing building specs from the linked project.
 * - Logs any additional broker/owner source contact privately inside internal remarks (Contact Vault trail).
 */
export function buildEnrichAndMergePatch(
  existingLive: PropertyItem,
  incomingDraft: PropertyItem,
  linkedProject?: DirectoryProject | null
): EnrichMergeResult {
  const patch: Partial<PropertyItem> = {};
  const isVerified = existingLive.verificationStatus === VerificationStatus.VERIFIED;

  const fillIfEmpty = <K extends keyof PropertyItem>(key: K, candidate: PropertyItem[K]) => {
    const current = existingLive[key];
    const currentEmpty =
      current === undefined ||
      current === null ||
      current === '' ||
      current === 0;
    const candidatePresent =
      candidate !== undefined &&
      candidate !== null &&
      candidate !== '' &&
      candidate !== 0;
    if (currentEmpty && candidatePresent) {
      patch[key] = candidate;
    } else if (!isVerified && currentEmpty && candidatePresent) {
      patch[key] = candidate;
    }
  };

  fillIfEmpty('projectId', incomingDraft.projectId || linkedProject?.id);
  fillIfEmpty('developerName', incomingDraft.developerName || linkedProject?.developerName);
  fillIfEmpty('carpetAreaSqFt', incomingDraft.carpetAreaSqFt);
  fillIfEmpty('builtUpAreaSqFt', incomingDraft.builtUpAreaSqFt);
  fillIfEmpty('saleableAreaSqFt', incomingDraft.saleableAreaSqFt);
  fillIfEmpty('floor', incomingDraft.floor);
  fillIfEmpty('unitNumber', incomingDraft.unitNumber);
  fillIfEmpty('deposit', incomingDraft.deposit);
  fillIfEmpty('googleMapsUrl', incomingDraft.googleMapsUrl);
  fillIfEmpty('parking', incomingDraft.parking);
  fillIfEmpty('workstations', incomingDraft.workstations);
  fillIfEmpty('cabins', incomingDraft.cabins);
  fillIfEmpty('conferenceRooms', incomingDraft.conferenceRooms);
  fillIfEmpty('tenantName', incomingDraft.tenantName);
  fillIfEmpty('escalationText', incomingDraft.escalationText);
  fillIfEmpty('maintenanceText', incomingDraft.maintenanceText);
  fillIfEmpty('powerBackupStatus', incomingDraft.powerBackupStatus || linkedProject?.powerBackupDetails);
  if (!existingLive.buildingGrade && linkedProject?.buildingGrade) {
    const grade = linkedProject.buildingGrade;
    if (grade === 'Grade A+' || grade === 'Grade A' || grade === 'Grade B' || grade === 'Boutique') {
      patch.buildingGrade = grade;
    }
  }

  // Merge new photos without duplicating URLs
  const existingMedia = Array.isArray(existingLive.mediaItems) ? existingLive.mediaItems : [];
  const existingUrls = new Set(existingMedia.map((m) => m.url));
  const incomingMedia = Array.isArray(incomingDraft.mediaItems) ? incomingDraft.mediaItems : [];
  const newMedia = incomingMedia.filter((m) => m?.url && !existingUrls.has(m.url));
  if (newMedia.length > 0) {
    patch.mediaItems = [
      ...existingMedia,
      ...newMedia.map((m, idx) => ({
        ...m,
        propertyId: existingLive.id,
        propertyCode: existingLive.propertyCode,
        displayOrder: existingMedia.length + idx,
        isCover: existingMedia.length === 0 && idx === 0,
      })),
    ];
  }

  // Log extra broker/owner source contact privately inside internal remarks (never public)
  const extraParts: string[] = [];
  const incomingOwner = (incomingDraft.ownerName || '').trim();
  const incomingOwnerPhone = (incomingDraft.ownerPhone || '').trim();
  const incomingBroker = (incomingDraft.brokerName || '').trim();
  const incomingBrokerPhone = (incomingDraft.brokerPhone || '').trim();
  const existingPhones = new Set(
    [existingLive.ownerPhone, existingLive.brokerPhone]
      .filter(Boolean)
      .map((ph) => String(ph).replace(/\D/g, '').slice(-10))
  );

  if (incomingOwnerPhone && !existingPhones.has(incomingOwnerPhone.replace(/\D/g, '').slice(-10))) {
    extraParts.push(`Alt Contact: ${incomingOwner || 'Source'} (${incomingOwnerPhone})`);
  }
  if (incomingBrokerPhone && !existingPhones.has(incomingBrokerPhone.replace(/\D/g, '').slice(-10))) {
    extraParts.push(`Alt Broker: ${incomingBroker || 'Broker'} (${incomingBrokerPhone})`);
  }

  const addedContactNote =
    extraParts.length > 0
      ? `[Contact Vault] Merged from ${incomingDraft.propertyCode}: ${extraParts.join(' · ')}`
      : null;

  const remarkBits = [
    existingLive.remarks?.trim() || '',
    addedContactNote || '',
    incomingDraft.remarks?.trim() ? `Merged note (${incomingDraft.propertyCode}): ${incomingDraft.remarks.trim()}` : '',
  ].filter(Boolean);

  if (addedContactNote || incomingDraft.remarks?.trim()) {
    patch.remarks = remarkBits.join(' | ');
  }

  return {
    patch,
    addedContactNote,
    mergedPhotoCount: newMedia.length,
  };
}

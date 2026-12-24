import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  MediaCategory as TlcMediaCategory,
  MediaScope as TlcMediaScope,
  PropertyItem,
  VerificationStatus,
} from '../types/tlc';
import {
  TAB_METADATA,
  generateNextPropertyCode,
  isRentalTab,
} from '../utils/calculations';
import { CANONICAL_PUNE_LOCATIONS } from '../utils/matching';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi } from '../lib/apiClient';
import { FullScreenEditorShell } from './ui/FullScreenEditorShell';
import { SegmentedButtons } from './ui/MobileFormControls';
import {
  calculatePsfFromAmount,
  evaluatePropertyDataQuality,
} from '../utils/propertyDataQuality';
import {
  SharedMediaManager,
  type ManagedMediaItem,
  type MediaCategory,
  type MediaScope,
} from './ui/SharedMediaManager';

interface AddEditPropertyModalProps {
  open: boolean;
  editing: PropertyItem | null;
  onClose: () => void;
}

export const AddEditPropertyModal: React.FC<AddEditPropertyModalProps> = ({
  open,
  editing,
  onClose,
}) => {
  const { properties, centralMediaLibrary = [], upsertProperty, currentEmployee } = useTlcStore();

  const [tab, setTab] = useState<InventoryTab>(InventoryTab.OFFICE_LEASE);
  const [propertyCode, setPropertyCode] = useState('');
  const [projectName, setProjectName] = useState('');
  const [location, setLocation] = useState('Kharadi');
  const [unitNumber, setUnitNumber] = useState('');
  const [floor, setFloor] = useState('');
  const [propertyType, setPropertyType] = useState('Office');
  const [bhk, setBhk] = useState('');
  const [carpetArea, setCarpetArea] = useState('');
  const [builtUpArea, setBuiltUpArea] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [depositText, setDepositText] = useState('3 Months Rent');
  const [roiStr, setRoiStr] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [possession, setPossession] = useState('Immediate');
  const [furnishing, setFurnishing] = useState<FurnishingType>(FurnishingType.BARE_SHELL);
  const [availability, setAvailability] = useState<AvailabilityStatus>(
    AvailabilityStatus.AVAILABLE
  );
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [source, setSource] = useState('Direct Owner');
  const [parking, setParking] = useState('');
  const [remarks, setRemarks] = useState('');
  const [mediaItems, setMediaItems] = useState<ManagedMediaItem[]>([]);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTab(editing.tab);
      setPropertyCode(editing.propertyCode);
      setProjectName(editing.projectName);
      setLocation(editing.location || 'Kharadi');
      setUnitNumber(editing.unitNumber);
      setFloor(editing.floor);
      setPropertyType(editing.propertyType);
      setBhk(editing.bhk || '');
      setCarpetArea(editing.carpetAreaSqFt ? String(editing.carpetAreaSqFt) : '');
      setBuiltUpArea(editing.builtUpAreaSqFt ? String(editing.builtUpAreaSqFt) : '');
      const amt = isRentalTab(editing.tab)
        ? editing.rent ?? editing.priceOrRent
        : editing.priceSale ?? editing.priceOrRent;
      setAmountStr(amt ? String(amt) : '');
      setDepositText(editing.depositText || '');
      setRoiStr(editing.roiPercent ? String(editing.roiPercent) : '');
      setTenantName(editing.tenantName || '');
      setPossession(editing.possession || 'Immediate');
      setFurnishing(editing.furnishing);
      setAvailability(editing.availabilityStatus);
      setOwnerName(editing.ownerName);
      setOwnerPhone(editing.ownerPhone);
      setSource(editing.source || 'Direct Owner');
      setParking(editing.parking || '');
      setRemarks(editing.remarks || '');
      const linkedMedia = centralMediaLibrary
        .filter(
          (m) =>
            (m.propertyId && m.propertyId === editing.id) ||
            (m.propertyCode &&
              m.propertyCode.toLowerCase() === editing.propertyCode.toLowerCase())
        )
        .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));

      if (linkedMedia.length > 0) {
        setMediaItems(
          linkedMedia.map((m, idx) => ({
            id: m.id,
            url: m.url,
            category: (m.category as MediaCategory) || 'Unit Interior',
            scope:
              m.scope === 'PROJECT'
                ? 'Project'
                : m.scope === 'TOWER'
                  ? 'Tower'
                  : ('Unit' as MediaScope),
            caption: m.caption || '',
            isCover: Boolean(m.isCover || m.isProjectCover || idx === 0),
            verificationStatus:
              m.approvalStatus === 'Approved'
                ? 'Verified'
                : m.approvalStatus === 'Rejected'
                  ? 'Rejected'
                  : 'Pending',
          }))
        );
      } else {
        setMediaItems(
          (editing.images ?? []).map((url, idx) => ({
            id: `existing-${idx}`,
            url,
            category: 'Unit Interior',
            scope: 'Unit',
            isCover: idx === 0,
            verificationStatus:
              editing.verificationStatus === VerificationStatus.VERIFIED ? 'Verified' : 'Pending',
          }))
        );
      }
    } else {
      const defaultTab = InventoryTab.OFFICE_LEASE;
      setTab(defaultTab);
      setPropertyCode(generateNextPropertyCode(defaultTab, properties));
      setProjectName('');
      setLocation('Kharadi');
      setUnitNumber('');
      setFloor('');
      setPropertyType('Office');
      setBhk('');
      setCarpetArea('');
      setBuiltUpArea('');
      setAmountStr('');
      setDepositText('3 Months Rent');
      setRoiStr('');
      setTenantName('');
      setPossession('Immediate');
      setFurnishing(FurnishingType.BARE_SHELL);
      setAvailability(AvailabilityStatus.AVAILABLE);
      setOwnerName('');
      setOwnerPhone('');
      setSource('Direct Owner');
      setParking('');
      setRemarks('');
      setMediaItems([]);
    }
  }, [open, editing, properties]);

  if (!open) return null;

  const isRental = isRentalTab(tab);
  const meta = TAB_METADATA[tab];

  const handleTabChange = (nextTab: InventoryTab) => {
    setTab(nextTab);
    if (!editing) {
      setPropertyCode(generateNextPropertyCode(nextTab, properties));
    }
    if (nextTab === InventoryTab.SHOP_LEASE || nextTab === InventoryTab.SHOP_OUTRIGHT) {
      setPropertyType('Showroom / Retail Shop');
    } else if (TAB_METADATA[nextTab].portfolio === 'Residential') {
      setPropertyType('Apartment');
    } else {
      setPropertyType('Office');
    }
  };

  const duplicateCode = properties.some(
    (p) =>
      p.propertyCode.trim().toLowerCase() === propertyCode.trim().toLowerCase() &&
      p.id !== editing?.id
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectName.trim() || !propertyCode.trim() || duplicateCode) return;

    const amt = Number(amountStr) || 0;
    const carpet = Number(carpetArea) || 0;
    const bua = builtUpArea ? Number(builtUpArea) || null : null;
    const roi = roiStr ? Number(roiStr) || null : null;
    const today = new Date().toISOString().slice(0, 10);

    const nextItem: PropertyItem = {
      id: editing?.id ?? `prop-${Date.now()}`,
      propertyCode: propertyCode.trim().toUpperCase(),
      dateAdded: editing?.dateAdded ?? today,
      tab,
      portfolio: meta.portfolio,
      transactionType:
        tab === InventoryTab.PRE_LEASED
          ? 'Pre-Leased Sale'
          : isRental
            ? 'Lease'
            : 'Sale',
      projectName: projectName.trim(),
      location: location.trim(),
      unitNumber: unitNumber.trim(),
      floor: floor.trim(),
      propertyType: propertyType.trim(),
      subType: tab,
      bhk: meta.portfolio === 'Residential' ? bhk.trim() : undefined,
      carpetAreaSqFt: carpet,
      builtUpAreaSqFt: bua,
      priceOrRent: amt,
      priceSale: isRental ? null : amt,
      rent: isRental ? amt : editing?.rent ?? null,
      deposit: isRental && amt > 0 ? amt * 3 : null,
      depositText: depositText.trim() || undefined,
      roiPercent: roi,
      tenantName: tenantName.trim() || undefined,
      possession: possession.trim() || 'Immediate',
      furnishing,
      availabilityStatus: availability,
      verificationStatus: editing?.verificationStatus ?? VerificationStatus.PENDING,
      archiveStatus: editing?.archiveStatus ?? ArchiveStatus.ACTIVE,
      lastVerifiedDate: editing?.lastVerifiedDate ?? '',
      verifiedBy: editing?.verifiedBy ?? currentEmployee.name,
      ownerName: ownerName.trim(),
      ownerPhone: ownerPhone.trim(),
      source: source.trim(),
      parking: parking.trim() || undefined,
      remarks: remarks.trim(),
      images: [...mediaItems]
        .sort((a, b) => (a.isCover ? -1 : b.isCover ? 1 : 0))
        .map((m) => m.url),
      lastUpdated: today,
      isFavorite: editing?.isFavorite ?? false,
    };

    const saved = await upsertProperty(nextItem, !!editing);
    if (saved) {
      const ordered = [...mediaItems].sort((a, b) =>
        a.isCover ? -1 : b.isCover ? 1 : 0
      );
      const persistedItems = ordered.filter(
        (m) => !m.id.startsWith('local-') && !m.id.startsWith('existing-')
      );
      await Promise.allSettled(
        persistedItems.map((m, idx) =>
          tlcApi.patchCentralMedia(m.id, {
            category: m.category as unknown as TlcMediaCategory,
            scope: (m.scope ? m.scope.toUpperCase() : 'UNIT') as unknown as TlcMediaScope,
            caption: m.caption ?? '',
            isCover: Boolean(m.isCover || idx === 0),
            displayOrder: idx,
          })
        )
      );
      if (persistedItems.length > 1) {
        await tlcApi
          .reorderCentralMedia(persistedItems.map((m) => m.id))
          .catch(() => {});
      }
      onClose();
    }
  };

  const carpetNum = Number(carpetArea) || 0;
  const builtUpNum = Number(builtUpArea) || 0;
  const amtNum = Number(amountStr) || 0;
  const builtUpPsf = calculatePsfFromAmount(amtNum, builtUpNum || carpetNum);
  const quality = evaluatePropertyDataQuality({
    projectName,
    location,
    propertyType,
    carpetAreaSqFt: carpetNum || null,
    builtUpAreaSqFt: builtUpNum || null,
    amountInr: amtNum || null,
    psfRate: builtUpPsf || null,
    lastUpdatedAt: editing?.lastUpdated ?? null,
    ownerName,
    ownerPhone,
  });

  const submitForm = async () => {
    const fakeEvent = { preventDefault: () => {} } as React.FormEvent;
    await handleSubmit(fakeEvent);
  };

  return (
    <FullScreenEditorShell
      title={editing ? `Edit ${editing.propertyCode}` : 'Add New Property'}
      subtitle={`${meta.label}${builtUpPsf > 0 ? ` · ₹${builtUpPsf}/sq.ft` : ''}`}
      completionPercent={quality.completionPercent}
      publicationEligible={quality.publicationEligible && !duplicateCode}
      missingFields={quality.missingFields}
      onBack={onClose}
      onSaveChanges={() => { void submitForm(); }}
      primaryActionLabel={editing ? 'Save Changes' : 'Create Property'}
    >
      {quality.warnings.length > 0 && (
        <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] dark:bg-[#2A2112] p-3 space-y-1">
          {quality.warnings.map((w) => (
            <p key={w.id} className="text-[11px] text-[#92400E] dark:text-[#FCD34D]">
              {w.message}
            </p>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        {/* Category Picker */}
        <SegmentedButtons
          label="Inventory Category"
          value={tab}
          onChange={(t) => handleTabChange(t)}
          options={Object.values(InventoryTab)
            .filter(
              (t) =>
                ![
                  InventoryTab.RESIDENTIAL_RENT,
                  InventoryTab.RESIDENTIAL_RESALE,
                  InventoryTab.UNDER_CONSTRUCTION,
                ].includes(t)
            )
            .map((t) => ({ value: t, label: t }))}
        />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Property Code *</label>
              <input
                type="text"
                required
                value={propertyCode}
                onChange={(e) => setPropertyCode(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs font-mono-num"
              />
              {duplicateCode && (
                <p className="mt-1 text-[11px] text-[#DC2626]">
                  Property code already exists in inventory.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Location (Micro-Market) *</label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
              >
                {CANONICAL_PUNE_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Project / Building Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. World Trade Centre"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Unit / Office No.</label>
                <input
                  type="text"
                  placeholder="e.g. 402"
                  value={unitNumber}
                  onChange={(e) => setUnitNumber(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Floor</label>
                <input
                  type="text"
                  placeholder="e.g. 4th"
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Carpet Area (Sq.Ft) *</label>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={carpetArea}
                onChange={(e) => setCarpetArea(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Built-up Area (Sq.Ft)</label>
              <input
                type="number"
                min="0"
                step="any"
                value={builtUpArea}
                onChange={(e) => setBuiltUpArea(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                {isRental ? 'Expected Monthly Rent (INR) *' : 'Asking Sale Price (INR) *'}
              </label>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Furnishing</label>
              <select
                value={furnishing}
                onChange={(e) => setFurnishing(e.target.value as FurnishingType)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
              >
                {Object.values(FurnishingType).map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Availability Status</label>
              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value as AvailabilityStatus)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
              >
                {Object.values(AvailabilityStatus).map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Possession</label>
              <input
                type="text"
                value={possession}
                onChange={(e) => setPossession(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
              />
            </div>

            {meta.portfolio === 'Residential' && (
              <div>
                <label className="block text-xs font-medium mb-1">BHK Configuration</label>
                <input
                  type="text"
                  placeholder="e.g. 3 BHK"
                  value={bhk}
                  onChange={(e) => setBhk(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
                />
              </div>
            )}

            {tab === InventoryTab.PRE_LEASED && (
              <>
                <div>
                  <label className="block text-xs font-medium mb-1">ROI %</label>
                  <input
                    type="number"
                    step="0.01"
                    value={roiStr}
                    onChange={(e) => setRoiStr(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Sitting Tenant</label>
                  <input
                    type="text"
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">Owner / Contact Person</label>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Contact Phone</label>
              <input
                type="tel"
                placeholder="10-digit mobile"
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Source</label>
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Parking</label>
              <input
                type="text"
                placeholder="e.g. 2 Covered Car Parks"
                value={parking}
                onChange={(e) => setParking(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Internal Remarks</label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs"
            />
          </div>

          <SharedMediaManager
            items={mediaItems}
            onChange={setMediaItems}
            allowScope={true}
            defaultCategory="Unit Interior"
            defaultScope="Unit"
          />

      </form>
    </FullScreenEditorShell>
  );
};

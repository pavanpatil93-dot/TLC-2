import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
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
  const { properties, upsertProperty, currentEmployee } = useTlcStore();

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
      images: editing?.images ?? [],
      lastUpdated: today,
      isFavorite: editing?.isFavorite ?? false,
    };

    if (await upsertProperty(nextItem, !!editing)) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6">
        <div className="flex items-center justify-between pb-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <h2 className="text-lg font-bold">
            {editing ? `Edit ${editing.propertyCode}` : 'Add New Property'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-sm">
          {/* Category Picker */}
          <div>
            <label className="block text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8] mb-1.5">
              Inventory Category
            </label>
            <div className="flex flex-wrap gap-1.5">
              {Object.values(InventoryTab).filter(t => ![InventoryTab.RESIDENTIAL_RENT, InventoryTab.RESIDENTIAL_RESALE, InventoryTab.UNDER_CONSTRUCTION].includes(t)).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTabChange(t)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium border ${
                    tab === t
                      ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                      : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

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

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Location (Micro-Market) *</label>
              <div className="flex flex-wrap gap-1.5 max-h-[38vh] overflow-y-auto p-1.5 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
                {CANONICAL_PUNE_LOCATIONS.map((loc) => {
                  const active = location === loc;
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setLocation(loc)}
                      className={`px-2.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#E96932] text-[#121619] font-semibold'
                          : 'bg-white dark:bg-[#181D21] border border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
                      }`}
                    >
                      {loc}
                    </button>
                  );
                })}
              </div>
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
                inputMode="decimal"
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
                inputMode="decimal"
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
                inputMode="decimal"
                required
                min="1"
                step="any"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs font-mono-num"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Furnishing</label>
              <div className="flex flex-wrap gap-1.5">
                {Object.values(FurnishingType).map((f) => {
                  const active = furnishing === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFurnishing(f)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#E96932] text-[#121619] font-semibold'
                          : 'bg-[#F8F7F4] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
                      }`}
                    >
                      {f}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Availability Status</label>
              <div className="flex flex-wrap gap-1.5">
                {Object.values(AvailabilityStatus).map((a) => {
                  const active = availability === a;
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setAvailability(a)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#E96932] text-[#121619] font-semibold'
                          : 'bg-[#F8F7F4] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
                      }`}
                    >
                      {a}
                    </button>
                  );
                })}
              </div>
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
                    inputMode="decimal"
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
                inputMode="tel"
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

          <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2 py-3 bg-white dark:bg-[#181D21] border-t border-[#ECE9E3] dark:border-[#252C32]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={duplicateCode}
              className="px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold disabled:opacity-50"
            >
              {editing ? 'Save Changes' : 'Create Property'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

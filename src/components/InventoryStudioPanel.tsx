import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../types/tlc';
import {
  CAM_MODE_OPTIONS,
  COWORKING_DEFAULT_INCLUSIONS,
  ESCALATION_PRESETS,
  type StudioSegment,
  type StudioUnitDraft,
  applyTenantBrandPrivacySplit,
  buildStandardCommercialDefaults,
  computeBuiltUpFromCarpet,
  computeLoadingFromAreas,
  computePreLeasedMetrics,
  createEmptyStudioUnit,
  formatReadableInrHint,
  validateStudioUnitDraft,
} from '../utils/inventoryStudio';
import {
  type AiPropertyParsePayload,
  findIntakeDuplicateUnitMatches,
  groundParsedProjectAgainstDirectory,
  parseIndianMoney,
} from '../utils/aiPropertyParser';
import { tlcApi } from '../lib/apiClient';

interface InventoryStudioPanelProps {
  parsed: AiPropertyParsePayload | null;
  projects: DirectoryProject[];
  properties: PropertyItem[];
  publicMediaUrls: string[];
  brochureUrls: string[];
  isAdmin: boolean;
  onNotify?: (msg: string, type: 'success' | 'warning') => void;
  onPublished?: () => void;
  onCopyQuickAskBack?: (missingLabels: string[]) => void;
}

const SEGMENTS: ReadonlyArray<{ id: StudioSegment; label: string }> = [
  { id: 'lease', label: 'Lease' },
  { id: 'sale', label: 'Sale' },
  { id: 'pre_leased', label: 'Pre-Leased' },
  { id: 'coworking', label: 'Coworking / Managed' },
  { id: 'project', label: 'Add / Update Project' },
];

const ASSET_TYPES = [
  'Office',
  'Retail',
  'Showroom',
  'Warehouse / Logistics',
  'Industrial',
  'Food & Beverage',
  'Healthcare / Wellness',
  'Education / Institutional',
  'Commercial Land',
];

function AutoBadge({ field, autoFields, editedFields }: { field: string; autoFields: string[]; editedFields: string[] }) {
  if (editedFields.includes(field)) {
    return (
      <span className="ml-1 inline-flex items-center rounded bg-emerald-100 dark:bg-emerald-950/60 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-800 dark:text-emerald-300">
        ✓ Edited
      </span>
    );
  }
  if (autoFields.includes(field)) {
    return (
      <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-[#FFF1EB] dark:bg-[#2B201B] px-1.5 py-0.5 text-[9.5px] font-bold text-[#B84514] dark:text-[#F48A5D]">
        <Zap className="w-2.5 h-2.5" />
        Auto-Standard
      </span>
    );
  }
  return null;
}

export const InventoryStudioPanel: React.FC<InventoryStudioPanelProps> = ({
  parsed,
  projects,
  properties,
  publicMediaUrls,
  brochureUrls,
  isAdmin,
  onNotify,
  onPublished,
  onCopyQuickAskBack,
}) => {
  const [segment, setSegment] = useState<StudioSegment>('lease');
  const [batchMode, setBatchMode] = useState<'single' | 'multi'>('single');
  const [activeUnitIdx, setActiveUnitIdx] = useState(0);

  // Shared Project & Vault Contact context
  const [projectId, setProjectId] = useState('');
  const [projectName, setProjectName] = useState('');
  const [locality, setLocality] = useState('');
  const [microMarket, setMicroMarket] = useState('');
  const [mahareraNo, setMahareraNo] = useState('');
  const [sourceRole, setSourceRole] = useState<'Direct Owner' | 'Broker Partner' | 'Developer'>('Direct Owner');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');

  // Add / Update Project specific fields
  const [developerName, setDeveloperName] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [constructionStatus, setConstructionStatus] = useState('Ready to Move');
  const [possessionDate, setPossessionDate] = useState('');
  const [buildingGrade, setBuildingGrade] = useState('Grade A');
  const [totalFloors, setTotalFloors] = useState('');
  const [totalUnits, setTotalUnits] = useState('');
  const [floorPlate, setFloorPlate] = useState('');
  const [standardLoadingPct, setStandardLoadingPct] = useState('45');
  const [amenitiesText, setAmenitiesText] = useState('');

  const [units, setUnits] = useState<StudioUnitDraft[]>(() => [createEmptyStudioUnit('lease', 'Office', 1)]);
  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Sync AI-extracted payload into fully editable inputs
  useEffect(() => {
    if (!parsed) return;
    const grounded = groundParsedProjectAgainstDirectory(
      {
        projectName: parsed.project.name,
        microMarket: parsed.project.micro_market,
        maharera: parsed.project.maharera,
      },
      projects
    );
    if (grounded.projectId) setProjectId(grounded.projectId);
    if (grounded.officialName || parsed.project.name) setProjectName(grounded.officialName || parsed.project.name || '');
    if (grounded.locality || parsed.project.micro_market) setLocality(grounded.locality || parsed.project.micro_market || '');
    if (grounded.microMarket || parsed.project.micro_market) setMicroMarket(grounded.microMarket || parsed.project.micro_market || '');
    if (grounded.mahareraNo || parsed.project.maharera) setMahareraNo(grounded.mahareraNo || parsed.project.maharera || '');
    if (parsed.project.developer) setDeveloperName(parsed.project.developer);

    const primaryContact = parsed.contacts_vault[0];
    if (primaryContact?.phone) setContactPhone(primaryContact.phone);
    if (primaryContact?.name) setContactName(primaryContact.name);

    if (parsed.units.length > 0) {
      const firstTx = parsed.units[0].transaction_type;
      const detectedSeg: StudioSegment =
        parsed.units[0].record_type === 'COWORKING_MANAGED'
          ? 'coworking'
          : firstTx === 'pre_leased'
            ? 'pre_leased'
            : firstTx === 'sale'
              ? 'sale'
              : parsed.kind === 'project_proposal' && parsed.units.length === 0
                ? 'project'
                : 'lease';
      setSegment(detectedSeg);
      if (parsed.units.length > 1) setBatchMode('multi');

      const mappedUnits: StudioUnitDraft[] = parsed.units.map((u, idx) => {
        const base = createEmptyStudioUnit(detectedSeg, u.asset_type || 'Office', idx + 1);
        const rawArea = u.carpet_sqft || u.area_sqft || null;
        const std = buildStandardCommercialDefaults(detectedSeg, u.asset_type || 'Office', rawArea, null, null);
        const builtUp = u.built_up_sqft || (u.area_basis === 'carpet' && rawArea ? std.builtUpAreaSqFt : null);
        let next: StudioUnitDraft = {
          ...base,
          unitNumber: u.unit_number || '',
          wing: u.wing || '',
          floor: u.floor || '',
          assetType: u.asset_type || 'Office',
          areaBasis: u.area_basis || 'unknown',
          carpetAreaSqFt: u.carpet_sqft ?? (u.area_basis === 'carpet' ? u.area_sqft : null),
          builtUpAreaSqFt: builtUp,
          loadingPct: std.loadingPct,
          askingSalePrice: u.asking_price ?? null,
          monthlyRent: u.rent_monthly ?? null,
          depositMonths: u.deposit_months ?? std.depositMonths,
          depositAmount: u.deposit ?? (u.rent_monthly ? Math.round(u.rent_monthly * std.depositMonths) : null),
          leaseTenureMonths: u.lease_years ? u.lease_years * 12 : std.leaseTenureMonths,
          lockInMonths: u.lock_in_years ? u.lock_in_years * 12 : std.lockInMonths,
          escalation: u.escalation || std.escalation,
          autoFields: std.autoFields,
          editedFields: [],
        };
        if (u.privateNotes) {
          setPrivateNotes((prev) => prev || u.privateNotes || '');
        }
        if (u.preleasedTenantCategory) {
          next.tenantCategory = u.preleasedTenantCategory;
        }
        if (u.tenant_name) {
          next = applyTenantBrandPrivacySplit(next, u.tenant_name);
        }
        return next;
      });
      setUnits(mappedUnits);
      setActiveUnitIdx(0);
    }
  }, [parsed, projects]);

  const activeUnit = units[activeUnitIdx] ?? units[0];

  const updateUnit = (idx: number, patch: Partial<StudioUnitDraft>, editedKey?: string) => {
    setUnits((prev) =>
      prev.map((u, i) => {
        if (i !== idx) return u;
        const nextEdited = editedKey && !u.editedFields.includes(editedKey)
          ? [...u.editedFields, editedKey]
          : u.editedFields;
        return { ...u, ...patch, editedFields: nextEdited };
      })
    );
  };

  const handleSegmentSwitch = (nextSeg: StudioSegment) => {
    setSegment(nextSeg);
    if (nextSeg !== 'project') {
      const std = buildStandardCommercialDefaults(
        nextSeg,
        activeUnit.assetType,
        activeUnit.carpetAreaSqFt,
        Number(standardLoadingPct) || null,
        constructionStatus
      );
      setUnits((prev) =>
        prev.map((u) => ({
          ...u,
          depositMonths: u.editedFields.includes('depositMonths') ? u.depositMonths : std.depositMonths,
          lockInMonths: u.editedFields.includes('lockInMonths') ? u.lockInMonths : std.lockInMonths,
          escalation: u.editedFields.includes('escalation') ? u.escalation : std.escalation,
          camMode: u.editedFields.includes('camMode') ? u.camMode : std.camMode,
          coworkingInclusions:
            nextSeg === 'coworking' && u.coworkingInclusions.length === 0
              ? [...COWORKING_DEFAULT_INCLUSIONS]
              : u.coworkingInclusions,
        }))
      );
    }
  };

  const fieldErrors = useMemo(
    () =>
      segment === 'project'
        ? []
        : validateStudioUnitDraft(segment, activeUnit, { projectName, locality, contactPhone }),
    [segment, activeUnit, projectName, locality, contactPhone]
  );

  const errorByField = useMemo(() => {
    const map: Record<string, string> = {};
    for (const err of fieldErrors) map[err.field] = err.message;
    return map;
  }, [fieldErrors]);

  const duplicateMatches = useMemo(() => {
    if (segment === 'project') return [];
    return findIntakeDuplicateUnitMatches(
      {
        projectId: projectId || undefined,
        projectName: projectName || undefined,
        unitNumber: activeUnit.unitNumber || undefined,
        ownerPhone: contactPhone || undefined,
        carpetAreaSqFt: activeUnit.carpetAreaSqFt || activeUnit.builtUpAreaSqFt || null,
      },
      properties
    );
  }, [segment, projectId, projectName, activeUnit.unitNumber, activeUnit.carpetAreaSqFt, activeUnit.builtUpAreaSqFt, contactPhone, properties]);

  const preLeasedMetrics = useMemo(
    () => computePreLeasedMetrics(activeUnit.askingSalePrice, activeUnit.monthlyRent),
    [activeUnit.askingSalePrice, activeUnit.monthlyRent]
  );

  const rentPsfCarpet =
    activeUnit.monthlyRent && activeUnit.carpetAreaSqFt
      ? Math.round(activeUnit.monthlyRent / activeUnit.carpetAreaSqFt)
      : null;
  const rentPsfBuiltUp =
    activeUnit.monthlyRent && activeUnit.builtUpAreaSqFt
      ? Math.round(activeUnit.monthlyRent / activeUnit.builtUpAreaSqFt)
      : null;
  const salePsfCarpet =
    activeUnit.askingSalePrice && activeUnit.carpetAreaSqFt
      ? Math.round(activeUnit.askingSalePrice / activeUnit.carpetAreaSqFt)
      : null;
  const salePsfBuiltUp =
    activeUnit.askingSalePrice && activeUnit.builtUpAreaSqFt
      ? Math.round(activeUnit.askingSalePrice / activeUnit.builtUpAreaSqFt)
      : null;

  const focusField = (field: string) => {
    if (typeof document === 'undefined') return;
    const el = document.querySelector<HTMLElement>(`[data-studio-field="${field}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus?.();
    }
  };

  const buildPropertyPayloadFromUnit = (u: StudioUnitDraft, publishLive: boolean): PropertyItem => {
    const today = new Date().toISOString().slice(0, 10);
    const id = `studio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const code = `TLC-${Date.now().toString().slice(-5)}`;
    const isSale = segment === 'sale';
    const isPreLeased = segment === 'pre_leased';
    const txType = isPreLeased ? 'Pre-Leased' : isSale ? 'Sale' : 'Lease';
    const tab = isPreLeased
      ? InventoryTab.PRE_LEASED
      : isSale
        ? InventoryTab.OFFICE_OUTRIGHT
        : InventoryTab.OFFICE_LEASE;
    const primaryAmount = isSale
      ? u.askingSalePrice || 0
      : u.monthlyRent || u.askingSalePrice || 0;
    const notesParts = [
      privateNotes.trim(),
      u.tenantBrandPrivate ? `Pre-leased tenant brand (vault): ${u.tenantBrandPrivate}` : '',
      secondaryPhone.trim() ? `Secondary phone: ${secondaryPhone.trim()}` : '',
      brochureUrls.length > 0 ? `Brochure PDFs: ${brochureUrls.length}` : '',
    ].filter(Boolean);

    return {
      id,
      propertyCode: code,
      dateAdded: today,
      tab,
      portfolio: 'Commercial',
      transactionType: txType,
      projectId: projectId || undefined,
      projectName: projectName.trim() || 'Unlisted Building',
      location: locality.trim() || microMarket.trim() || 'Pune',
      unitNumber: u.unitNumber.trim(),
      floor: u.floor.trim(),
      propertyType: u.assetType || 'Office',
      subType: u.assetType || 'Office',
      carpetAreaSqFt: u.carpetAreaSqFt || 0,
      builtUpAreaSqFt: u.builtUpAreaSqFt || 0,
      priceOrRent: primaryAmount,
      priceSale: u.askingSalePrice ?? null,
      rent: u.monthlyRent ?? null,
      deposit: u.depositAmount ?? (u.monthlyRent && u.depositMonths ? Math.round(u.monthlyRent * u.depositMonths) : null),
      roiPercent: isPreLeased ? preLeasedMetrics.grossRoiPct : null,
      possession: u.possession || 'Immediate',
      furnishing: u.furnishing as PropertyItem['furnishing'],
      workstations: u.workstations ?? undefined,
      cabins: u.cabins ?? undefined,
      conferenceRooms: u.conferenceRooms ?? undefined,
      bathrooms: u.washrooms ?? undefined,
      frontageFt: u.frontageFt ?? undefined,
      ceilingHeightFt: u.ceilingHeightFt ?? undefined,
      powerLoadKw: u.powerLoadKw ?? undefined,
      carParkingCount: u.parkingCount ?? undefined,
      escalationText: u.escalation || undefined,
      lockInMonths: u.lockInMonths ?? undefined,
      leaseTenureMonths: u.leaseTenureMonths ?? undefined,
      maintenanceText: u.camMode === 'Fixed ₹/mo' || u.camMode === '₹/sq.ft.' ? `${u.camMode} ${u.camValue}`.trim() : u.camMode,
      lastVerifiedDate: today,
      verifiedBy: publishLive ? 'TLC Admin' : '',
      ownerName: contactName.trim() || 'TLC Vault Contact',
      ownerPhone: contactPhone.trim(),
      source: sourceRole,
      remarks: notesParts.join('\n'),
      images: [...publicMediaUrls],
      availabilityStatus: AvailabilityStatus.AVAILABLE,
      verificationStatus: publishLive ? VerificationStatus.VERIFIED : VerificationStatus.PENDING,
      archiveStatus: ArchiveStatus.ACTIVE,
      approvalStatus: publishLive ? 'Approved' : 'Pending Review',
      lastUpdated: new Date().toISOString(),
    };
  };

  const handleSave = async (publishLive: boolean) => {
    setSaving(true);
    setStatusBanner(null);
    try {
      if (segment === 'project') {
        if (!projectName.trim() || !locality.trim()) {
          setStatusBanner({ ok: false, text: 'Enter Project Name and Locality before saving.' });
          return;
        }
        const res = await tlcApi.submitNewProjectRequest({
          officialName: projectName.trim(),
          locality: locality.trim(),
          developerName: developerName.trim() || 'Developer',
          reraNumber: mahareraNo.trim() || undefined,
          category: 'Commercial',
          note: `Address: ${fullAddress}; Grade: ${buildingGrade}; Towers/Floors: ${totalFloors}; Units: ${totalUnits}; FloorPlate: ${floorPlate}; Loading%: ${standardLoadingPct}; Amenities: ${amenitiesText}; VaultRep: ${contactName} ${contactPhone}`,
        });
        setStatusBanner({
          ok: Boolean(res.ok),
          text: res.ok ? `Project "${projectName}" saved successfully.` : res.message || 'Could not save project.',
        });
        if (res.ok) {
          onNotify?.(`Saved project ${projectName}.`, 'success');
          onPublished?.();
        }
        return;
      }

      const targets = batchMode === 'multi' ? units : [activeUnit];
      if (publishLive) {
        const firstErr = targets
          .map((u) => validateStudioUnitDraft(segment, u, { projectName, locality, contactPhone }))
          .find((errs) => errs.length > 0);
        if (firstErr && firstErr.length > 0) {
          setStatusBanner({ ok: false, text: firstErr[0].message });
          focusField(firstErr[0].field);
          return;
        }
      }

      let successCount = 0;
      for (const u of targets) {
        const payload = buildPropertyPayloadFromUnit(u, publishLive && isAdmin);
        const res = await tlcApi.createProperty(payload, publishLive && isAdmin);
        if (res.ok) successCount += 1;
      }

      if (successCount > 0) {
        const modeLabel = publishLive && isAdmin ? 'Published LIVE' : 'Saved Draft';
        setStatusBanner({
          ok: true,
          text: `${modeLabel}: ${successCount}/${targets.length} unit${targets.length === 1 ? '' : 's'}.`,
        });
        onNotify?.(`${modeLabel} (${successCount} unit${successCount === 1 ? '' : 's'}).`, 'success');
        onPublished?.();
      } else {
        setStatusBanner({ ok: false, text: 'Could not save listing(s). Check required fields and retry.' });
      }
    } catch (err) {
      setStatusBanner({ ok: false, text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const inputCls = (hasErr = false) =>
    `w-full min-h-10 px-2.5 rounded-lg border bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2] ${
      hasErr ? 'border-red-500 ring-1 ring-red-400' : 'border-[#DCD8D0] dark:border-[#2F373D]'
    }`;

  return (
    <section
      aria-label="Zone 2: Full Editable Inventory Studio Form"
      data-inventory-studio="true"
      className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-4 space-y-4 text-xs"
    >
      {/* Master Segment Switcher */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Zone 2 — Full Editable Form
          </h2>
          {segment !== 'project' && (
            <div className="inline-flex rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-0.5 bg-[#FAF9F6] dark:bg-[#121619]">
              <button
                type="button"
                aria-pressed={batchMode === 'single'}
                onClick={() => setBatchMode('single')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                  batchMode === 'single' ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]' : 'text-[#646D72]'
                }`}
              >
                Single Property
              </button>
              <button
                type="button"
                aria-pressed={batchMode === 'multi'}
                onClick={() => setBatchMode('multi')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                  batchMode === 'multi' ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]' : 'text-[#646D72]'
                }`}
              >
                Multiple Properties ({units.length})
              </button>
            </div>
          )}
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Commercial segment">
          {SEGMENTS.map((seg) => {
            const active = segment === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-segment-tab={seg.id}
                onClick={() => handleSegmentSwitch(seg.id)}
                className={`min-h-10 px-3 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-[#525A5F] dark:text-[#9AA3A8]'
                }`}
              >
                {seg.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Click-to-Focus Missing Fields Bar */}
      {segment !== 'project' && fieldErrors.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-[#2C200B] p-2.5">
          <span className="font-bold text-amber-950 dark:text-amber-200">
            Missing ({fieldErrors.length}):
          </span>
          {fieldErrors.map((err) => (
            <button
              key={err.field}
              type="button"
              onClick={() => focusField(err.field)}
              className="rounded-full bg-white dark:bg-[#171C20] border border-amber-400 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950 dark:text-amber-200"
            >
              {err.label}
            </button>
          ))}
          {onCopyQuickAskBack && (
            <button
              type="button"
              onClick={() => onCopyQuickAskBack(fieldErrors.map((e) => e.label))}
              className="ml-auto rounded-full bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] px-2.5 py-0.5 text-[11px] font-bold"
            >
              Copy Quick Ask-Back
            </button>
          )}
        </div>
      )}

      {/* Shared Project & Private Vault Contact */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 p-3 rounded-xl border border-[#ECE9E3] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#121619]">
        <label className="space-y-1">
          <span className="font-semibold">Project / Building *</span>
          <input
            data-studio-field="projectName"
            list="tlc-studio-projects"
            value={projectName}
            onChange={(e) => {
              const val = e.target.value;
              setProjectName(val);
              const hit = projects.find((p) => p.officialName.toLowerCase() === val.trim().toLowerCase());
              if (hit) {
                setProjectId(hit.id);
                if (hit.locality) setLocality(hit.locality);
                if (hit.reraNumber) setMahareraNo(hit.reraNumber);
              } else {
                setProjectId('');
              }
            }}
            placeholder="Search or enter unlisted building"
            className={inputCls(Boolean(errorByField.projectName))}
          />
          <datalist id="tlc-studio-projects">
            {projects.slice(0, 200).map((p) => (
              <option key={p.id} value={p.officialName} />
            ))}
          </datalist>
          {errorByField.projectName && (
            <p className="text-[11px] text-red-600 font-semibold">{errorByField.projectName}</p>
          )}
        </label>

        <label className="space-y-1">
          <span className="font-semibold">Locality / Micro-Market *</span>
          <input
            data-studio-field="locality"
            value={locality}
            onChange={(e) => setLocality(e.target.value)}
            placeholder="e.g. Kharadi"
            className={inputCls(Boolean(errorByField.locality))}
          />
        </label>

        <label className="space-y-1">
          <span className="font-semibold">MahaRERA No. (Optional)</span>
          <input
            value={mahareraNo}
            onChange={(e) => setMahareraNo(e.target.value)}
            placeholder="e.g. P521000..."
            className={inputCls()}
          />
        </label>

        <label className="space-y-1">
          <span className="font-semibold">Source Role</span>
          <select
            value={sourceRole}
            onChange={(e) => setSourceRole(e.target.value as typeof sourceRole)}
            className={inputCls()}
          >
            <option value="Direct Owner">Direct Owner</option>
            <option value="Broker Partner">Broker Partner</option>
            <option value="Developer">Developer</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-semibold">Owner / CP Name (Vault)</span>
          <input
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Private — never shown publicly"
            className={inputCls()}
          />
        </label>

        <label className="space-y-1">
          <span className="font-semibold">10-Digit Contact Phone (Vault) *</span>
          <input
            data-studio-field="contactPhone"
            type="tel"
            inputMode="tel"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder="e.g. 9822001122"
            className={inputCls(Boolean(errorByField.contactPhone))}
          />
          {errorByField.contactPhone && (
            <p className="text-[11px] text-red-600 font-semibold">{errorByField.contactPhone}</p>
          )}
        </label>
      </div>

      {/* Add / Update Project Segment */}
      {segment === 'project' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          <label className="space-y-1">
            <span className="font-semibold">Developer Name</span>
            <input value={developerName} onChange={(e) => setDeveloperName(e.target.value)} className={inputCls()} />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Full Address</span>
            <input value={fullAddress} onChange={(e) => setFullAddress(e.target.value)} className={inputCls()} />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Construction Status</span>
            <select value={constructionStatus} onChange={(e) => setConstructionStatus(e.target.value)} className={inputCls()}>
              <option>Ready to Move</option>
              <option>Under Construction</option>
              <option>Nearing Completion</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Possession Date</span>
            <input value={possessionDate} onChange={(e) => setPossessionDate(e.target.value)} placeholder="e.g. Dec 2027" className={inputCls()} />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Building Grade</span>
            <select value={buildingGrade} onChange={(e) => setBuildingGrade(e.target.value)} className={inputCls()}>
              <option>Grade A+</option>
              <option>Grade A</option>
              <option>Grade B</option>
              <option>Boutique Commercial</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Towers / Floors</span>
            <input value={totalFloors} onChange={(e) => setTotalFloors(e.target.value)} placeholder="e.g. 2 Towers, G+12" className={inputCls()} />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Total Units</span>
            <input inputMode="numeric" value={totalUnits} onChange={(e) => setTotalUnits(e.target.value)} className={inputCls()} />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Typical Floor Plate (sq.ft.)</span>
            <input value={floorPlate} onChange={(e) => setFloorPlate(e.target.value)} className={inputCls()} />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Standard Loading %</span>
            <input inputMode="decimal" value={standardLoadingPct} onChange={(e) => setStandardLoadingPct(e.target.value)} className={inputCls()} />
          </label>
          <label className="space-y-1 sm:col-span-2 lg:col-span-3">
            <span className="font-semibold">Amenities (comma-separated)</span>
            <input value={amenitiesText} onChange={(e) => setAmenitiesText(e.target.value)} placeholder="Power Backup, Lifts, Visitor Parking, Food Court" className={inputCls()} />
          </label>
        </div>
      ) : (
        <>
          {/* Multi-Unit Tabs */}
          {batchMode === 'multi' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {units.map((u, idx) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setActiveUnitIdx(idx)}
                  className={`min-h-9 px-3 rounded-lg text-xs font-bold border ${
                    idx === activeUnitIdx
                      ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619]'
                      : 'border-[#DCD8D0] dark:border-[#2F373D]'
                  }`}
                >
                  Unit {idx + 1}{u.unitNumber ? ` (${u.unitNumber})` : ''}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const next = createEmptyStudioUnit(segment, activeUnit.assetType, units.length + 1);
                  setUnits((prev) => [...prev, next]);
                  setActiveUnitIdx(units.length);
                }}
                className="min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] font-bold"
              >
                <Plus className="w-3.5 h-3.5" /> Add Unit
              </button>
              <button
                type="button"
                onClick={() => {
                  const copy: StudioUnitDraft = {
                    ...structuredClone(activeUnit),
                    id: `unit-${Date.now()}-dup`,
                    unitNumber: '',
                  };
                  setUnits((prev) => [...prev, copy]);
                  setActiveUnitIdx(units.length);
                }}
                className="min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicate
              </button>
              {units.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setUnits((prev) => prev.filter((_, i) => i !== activeUnitIdx));
                    setActiveUnitIdx((prev) => Math.max(0, prev - 1));
                  }}
                  className="min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-red-300 text-red-700 dark:text-red-300 font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>
          )}

          {/* Unit Core Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <label className="space-y-1">
              <span className="font-semibold">Asset Type</span>
              <select
                value={activeUnit.assetType}
                onChange={(e) => {
                  const nextType = e.target.value;
                  const std = buildStandardCommercialDefaults(segment, nextType, activeUnit.carpetAreaSqFt, null, constructionStatus);
                  updateUnit(
                    activeUnitIdx,
                    {
                      assetType: nextType,
                      loadingPct: std.loadingPct,
                      ...(activeUnit.carpetAreaSqFt ? { builtUpAreaSqFt: std.builtUpAreaSqFt } : {}),
                    },
                    'assetType'
                  );
                }}
                className={inputCls()}
              >
                {ASSET_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Unit No. (Private Vault)</span>
              <input
                value={activeUnit.unitNumber}
                onChange={(e) => updateUnit(activeUnitIdx, { unitNumber: e.target.value }, 'unitNumber')}
                placeholder="e.g. 412"
                className={inputCls()}
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Wing / Tower</span>
              <input
                value={activeUnit.wing}
                onChange={(e) => updateUnit(activeUnitIdx, { wing: e.target.value }, 'wing')}
                className={inputCls()}
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Floor</span>
              <input
                value={activeUnit.floor}
                onChange={(e) => updateUnit(activeUnitIdx, { floor: e.target.value }, 'floor')}
                placeholder="e.g. GF, 4th"
                className={inputCls()}
              />
            </label>
          </div>

          {/* Coworking Specifics */}
          {segment === 'coworking' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <label className="space-y-1">
                <span className="font-semibold">Operator Brand *</span>
                <input
                  data-studio-field="operatorBrand"
                  value={activeUnit.operatorBrand}
                  onChange={(e) => updateUnit(activeUnitIdx, { operatorBrand: e.target.value }, 'operatorBrand')}
                  placeholder="e.g. Awfis, WeWork, Smartworks"
                  className={inputCls(Boolean(errorByField.operatorBrand))}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Flex Model</span>
                <select
                  value={activeUnit.flexModel}
                  onChange={(e) => updateUnit(activeUnitIdx, { flexModel: e.target.value as StudioUnitDraft['flexModel'] })}
                  className={inputCls()}
                >
                  <option>Dedicated Desks</option>
                  <option>Private Cabin</option>
                  <option>Enterprise Managed Suite</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Operating Hours</span>
                <select
                  value={activeUnit.operatingHours}
                  onChange={(e) => updateUnit(activeUnitIdx, { operatingHours: e.target.value as '24x7' | 'Business Hours' })}
                  className={inputCls()}
                >
                  <option value="24x7">24x7</option>
                  <option value="Business Hours">Business Hours</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Total Seats *</span>
                <input
                  data-studio-field="totalSeats"
                  inputMode="numeric"
                  value={activeUnit.totalSeats ?? ''}
                  onChange={(e) => updateUnit(activeUnitIdx, { totalSeats: parseIndianMoney(e.target.value) })}
                  className={inputCls(Boolean(errorByField.totalSeats))}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Min Seats</span>
                <input
                  inputMode="numeric"
                  value={activeUnit.minSeats ?? ''}
                  onChange={(e) => updateUnit(activeUnitIdx, { minSeats: parseIndianMoney(e.target.value) })}
                  className={inputCls()}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Price Per Seat (₹/mo) *</span>
                <input
                  data-studio-field="pricePerSeat"
                  inputMode="decimal"
                  value={activeUnit.pricePerSeat ?? ''}
                  onChange={(e) => updateUnit(activeUnitIdx, { pricePerSeat: parseIndianMoney(e.target.value) })}
                  className={inputCls(Boolean(errorByField.pricePerSeat))}
                />
              </label>
              <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
                <span className="font-semibold">
                  Inclusions
                  <AutoBadge field="coworkingInclusions" autoFields={activeUnit.autoFields} editedFields={activeUnit.editedFields} />
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {COWORKING_DEFAULT_INCLUSIONS.map((inc) => {
                    const selected = activeUnit.coworkingInclusions.includes(inc);
                    return (
                      <button
                        key={inc}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          const next = selected
                            ? activeUnit.coworkingInclusions.filter((x) => x !== inc)
                            : [...activeUnit.coworkingInclusions, inc];
                          updateUnit(activeUnitIdx, { coworkingInclusions: next }, 'coworkingInclusions');
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                          selected
                            ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                            : 'border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        {inc}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Area, Explicit Basis & Auto-Standard Loading */}
              <div className="space-y-2 p-3 rounded-xl border border-[#ECE9E3] dark:border-[#272E34]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">Area Basis Confirmation:</span>
                  {(['carpet', 'built_up', 'saleable'] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      data-studio-field={b === 'carpet' ? 'areaBasis' : undefined}
                      aria-pressed={activeUnit.areaBasis === b}
                      onClick={() => updateUnit(activeUnitIdx, { areaBasis: b }, 'areaBasis')}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                        activeUnit.areaBasis === b
                          ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                          : errorByField.areaBasis
                            ? 'border-red-400 text-red-700'
                            : 'border-[#DCD8D0] dark:border-[#2F373D]'
                      }`}
                    >
                      {b === 'carpet' ? 'This is Carpet' : b === 'built_up' ? 'This is Built-up' : 'This is Saleable'}
                    </button>
                  ))}
                </div>
                {errorByField.areaBasis && (
                  <p className="text-[11px] text-red-600 font-semibold">{errorByField.areaBasis}</p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="space-y-1">
                    <span className="font-semibold">Carpet Area (sq.ft.) *</span>
                    <input
                      data-studio-field="carpetAreaSqFt"
                      inputMode="decimal"
                      value={activeUnit.carpetAreaSqFt ?? ''}
                      onChange={(e) => {
                        const carpet = parseIndianMoney(e.target.value);
                        const built = carpet ? computeBuiltUpFromCarpet(carpet, activeUnit.loadingPct) : null;
                        updateUnit(
                          activeUnitIdx,
                          {
                            carpetAreaSqFt: carpet,
                            ...(activeUnit.editedFields.includes('builtUpAreaSqFt') ? {} : { builtUpAreaSqFt: built }),
                          },
                          'carpetAreaSqFt'
                        );
                      }}
                      className={inputCls(Boolean(errorByField.carpetAreaSqFt))}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">
                      Built-up / Chargeable (sq.ft.)
                      <AutoBadge field="builtUpAreaSqFt" autoFields={activeUnit.autoFields} editedFields={activeUnit.editedFields} />
                    </span>
                    <input
                      inputMode="decimal"
                      value={activeUnit.builtUpAreaSqFt ?? ''}
                      onChange={(e) => {
                        const built = parseIndianMoney(e.target.value);
                        const nextLoad =
                          built && activeUnit.carpetAreaSqFt
                            ? computeLoadingFromAreas(activeUnit.carpetAreaSqFt, built) ?? activeUnit.loadingPct
                            : activeUnit.loadingPct;
                        updateUnit(activeUnitIdx, { builtUpAreaSqFt: built, loadingPct: nextLoad }, 'builtUpAreaSqFt');
                      }}
                      className={inputCls()}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">
                      Loading %
                      <AutoBadge field="loadingPct" autoFields={activeUnit.autoFields} editedFields={activeUnit.editedFields} />
                    </span>
                    <input
                      inputMode="decimal"
                      value={activeUnit.loadingPct}
                      onChange={(e) => {
                        const pct = Number(e.target.value) || 0;
                        const built = activeUnit.carpetAreaSqFt
                          ? computeBuiltUpFromCarpet(activeUnit.carpetAreaSqFt, pct)
                          : activeUnit.builtUpAreaSqFt;
                        updateUnit(activeUnitIdx, { loadingPct: pct, builtUpAreaSqFt: built }, 'loadingPct');
                      }}
                      className={inputCls()}
                    />
                  </label>
                </div>
              </div>

              {/* Pricing, Pre-Leased Split & ROI */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(segment === 'sale' || segment === 'pre_leased') && (
                  <label className="space-y-1">
                    <span className="font-semibold flex items-center justify-between">
                      <span>Asking Sale Price (INR) *</span>
                      <span className="text-[#B84514] dark:text-[#F48A5D] font-mono-num">
                        {formatReadableInrHint(activeUnit.askingSalePrice)}
                      </span>
                    </span>
                    <input
                      data-studio-field="askingSalePrice"
                      inputMode="decimal"
                      value={activeUnit.askingSalePrice ?? ''}
                      onChange={(e) => updateUnit(activeUnitIdx, { askingSalePrice: parseIndianMoney(e.target.value) }, 'askingSalePrice')}
                      placeholder="e.g. 2.45 Cr or 24500000"
                      className={inputCls(Boolean(errorByField.askingSalePrice))}
                    />
                    {errorByField.askingSalePrice && (
                      <p className="text-[11px] text-red-600 font-semibold">{errorByField.askingSalePrice}</p>
                    )}
                    {(salePsfCarpet || salePsfBuiltUp) && (
                      <p className="text-[10.5px] text-[#646D72]">
                        {salePsfCarpet ? `₹${salePsfCarpet.toLocaleString('en-IN')}/sq.ft. carpet` : ''}
                        {salePsfCarpet && salePsfBuiltUp ? ' · ' : ''}
                        {salePsfBuiltUp ? `₹${salePsfBuiltUp.toLocaleString('en-IN')}/sq.ft. BUA` : ''}
                      </p>
                    )}
                  </label>
                )}

                {(segment === 'lease' || segment === 'pre_leased') && (
                  <label className="space-y-1">
                    <span className="font-semibold flex items-center justify-between">
                      <span>{segment === 'pre_leased' ? 'Current Monthly Rent (INR) *' : 'Monthly Rent (INR) *'}</span>
                      <span className="text-[#B84514] dark:text-[#F48A5D] font-mono-num">
                        {formatReadableInrHint(activeUnit.monthlyRent)}
                      </span>
                    </span>
                    <input
                      data-studio-field="monthlyRent"
                      inputMode="decimal"
                      value={activeUnit.monthlyRent ?? ''}
                      onChange={(e) => {
                        const rent = parseIndianMoney(e.target.value);
                        const dep = rent && activeUnit.depositMonths ? Math.round(rent * activeUnit.depositMonths) : activeUnit.depositAmount;
                        updateUnit(activeUnitIdx, { monthlyRent: rent, depositAmount: dep }, 'monthlyRent');
                      }}
                      placeholder="e.g. 55k or 1.77 Lac"
                      className={inputCls(Boolean(errorByField.monthlyRent))}
                    />
                    {errorByField.monthlyRent && (
                      <p className="text-[11px] text-red-600 font-semibold">{errorByField.monthlyRent}</p>
                    )}
                    {(rentPsfCarpet || rentPsfBuiltUp) && (
                      <p className="text-[10.5px] text-[#646D72]">
                        {rentPsfCarpet ? `₹${rentPsfCarpet.toLocaleString('en-IN')}/sq.ft. carpet` : ''}
                        {rentPsfCarpet && rentPsfBuiltUp ? ' · ' : ''}
                        {rentPsfBuiltUp ? `₹${rentPsfBuiltUp.toLocaleString('en-IN')}/sq.ft. BUA` : ''}
                      </p>
                    )}
                  </label>
                )}

                {segment === 'pre_leased' && (
                  <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 flex flex-col justify-center">
                    <span className="text-[10.5px] font-semibold text-emerald-900 dark:text-emerald-200">
                      Live Pre-Leased Metrics
                    </span>
                    <span className="text-sm font-bold text-emerald-800 dark:text-emerald-300 font-mono-num">
                      Gross ROI: {preLeasedMetrics.grossRoiPct !== null ? `${preLeasedMetrics.grossRoiPct}%` : '—'}
                    </span>
                    <span className="text-[11px] text-emerald-800 dark:text-emerald-300">
                      Payback: {preLeasedMetrics.paybackYears !== null ? `${preLeasedMetrics.paybackYears} yrs` : '—'}
                    </span>
                  </div>
                )}
              </div>

              {/* Pre-Leased Tenant Brand Privacy Split */}
              {segment === 'pre_leased' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl border border-[#E96932]/40 bg-[#FFF8F4] dark:bg-[#1E1916]">
                  <label className="space-y-1">
                    <span className="font-semibold">Tenant Brand (Private Vault)</span>
                    <input
                      value={activeUnit.tenantBrandPrivate}
                      onChange={(e) => {
                        const split = applyTenantBrandPrivacySplit(activeUnit, e.target.value);
                        updateUnit(activeUnitIdx, split, 'tenantBrandPrivate');
                      }}
                      placeholder="Stored privately — never leaked publicly"
                      className={inputCls()}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Public Tenant Category</span>
                    <input
                      value={activeUnit.tenantCategory}
                      onChange={(e) => updateUnit(activeUnitIdx, { tenantCategory: e.target.value }, 'tenantCategory')}
                      placeholder="e.g. Banking & Financial Services"
                      className={inputCls()}
                    />
                  </label>
                  <label className="sm:col-span-2 inline-flex items-center gap-2 font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    <input
                      type="checkbox"
                      checked={activeUnit.approveExactTenantBrandPublic}
                      onChange={(e) =>
                        updateUnit(activeUnitIdx, { approveExactTenantBrandPublic: e.target.checked })
                      }
                    />
                    <span>Approve exact tenant brand for public display</span>
                  </label>
                </div>
              )}

              {/* Lease / Pre-Leased Standard Commercial Terms */}
              {(segment === 'lease' || segment === 'pre_leased') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <label className="space-y-1">
                    <span className="font-semibold">
                      Deposit (Months)
                      <AutoBadge field="depositMonths" autoFields={activeUnit.autoFields} editedFields={activeUnit.editedFields} />
                    </span>
                    <input
                      inputMode="decimal"
                      value={activeUnit.depositMonths ?? ''}
                      onChange={(e) => {
                        const months = Number(e.target.value) || null;
                        const amt = months && activeUnit.monthlyRent ? Math.round(activeUnit.monthlyRent * months) : null;
                        updateUnit(activeUnitIdx, { depositMonths: months, depositAmount: amt }, 'depositMonths');
                      }}
                      className={inputCls()}
                    />
                    {activeUnit.depositAmount ? (
                      <span className="text-[10.5px] text-[#646D72]">{formatReadableInrHint(activeUnit.depositAmount)}</span>
                    ) : null}
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">
                      Tenure / Lock-in (Mo)
                      <AutoBadge field="leaseTenureMonths" autoFields={activeUnit.autoFields} editedFields={activeUnit.editedFields} />
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        inputMode="numeric"
                        value={activeUnit.leaseTenureMonths ?? ''}
                        onChange={(e) => updateUnit(activeUnitIdx, { leaseTenureMonths: Number(e.target.value) || null }, 'leaseTenureMonths')}
                        placeholder="60"
                        className={inputCls()}
                      />
                      <input
                        inputMode="numeric"
                        value={activeUnit.lockInMonths ?? ''}
                        onChange={(e) => updateUnit(activeUnitIdx, { lockInMonths: Number(e.target.value) || null }, 'lockInMonths')}
                        placeholder="36"
                        className={inputCls()}
                      />
                    </div>
                  </label>
                  <div className="space-y-1">
                    <span className="font-semibold block">
                      Escalation
                      <AutoBadge field="escalation" autoFields={activeUnit.autoFields} editedFields={activeUnit.editedFields} />
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {ESCALATION_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => updateUnit(activeUnitIdx, { escalation: preset }, 'escalation')}
                          className={`px-2 py-1 rounded-md text-[10.5px] font-bold border ${
                            activeUnit.escalation === preset
                              ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                              : 'border-[#DCD8D0] dark:border-[#2F373D]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="space-y-1">
                    <span className="font-semibold">
                      CAM / Maintenance
                      <AutoBadge field="camMode" autoFields={activeUnit.autoFields} editedFields={activeUnit.editedFields} />
                    </span>
                    <select
                      value={activeUnit.camMode}
                      onChange={(e) => updateUnit(activeUnitIdx, { camMode: e.target.value }, 'camMode')}
                      className={inputCls()}
                    >
                      {CAM_MODE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Duplicate Unit Warning */}
      {duplicateMatches.length > 0 && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2C200B] p-2.5 text-amber-950 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>
            <strong>Possible Duplicate Unit:</strong>{' '}
            {duplicateMatches.slice(0, 2).map((m) => `${m.item.propertyCode} (${m.reasons.join(', ')})`).join(' · ')}
          </span>
        </div>
      )}

      {statusBanner && (
        <p
          role="status"
          className={`flex items-center gap-1.5 font-semibold ${
            statusBanner.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
          }`}
        >
          {statusBanner.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{statusBanner.text}</span>
        </p>
      )}

      {/* Actions: Save Draft always enabled, Publish gated cleanly */}
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave(false)}
          className="min-h-11 rounded-xl border border-[#202629] dark:border-[#E6E3DD] text-[#202629] dark:text-[#F5F5F2] font-bold text-xs disabled:opacity-45"
        >
          {saving ? 'Saving…' : 'Save Draft'}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave(true)}
          className="min-h-11 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-bold text-xs disabled:opacity-45"
        >
          {segment === 'project' ? (
            <span className="inline-flex items-center gap-1"><Building2 className="w-3.5 h-3.5" /> Save Project</span>
          ) : batchMode === 'multi' ? (
            `Publish All Valid Units (${units.length})`
          ) : isAdmin ? (
            'Publish Live'
          ) : (
            'Submit for Review'
          )}
        </button>
      </div>
    </section>
  );
};

import React, { useMemo, useState } from 'react';
import { Building2, Edit3, Plus, Search, Share2 } from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  PropertyItem,
  VerificationStatus,
} from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { getPrimaryRoleCategory } from '../utils/permissions';
import {
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import { getListingsForAccount } from './RoleDashboardScreen';

interface MyListingsScreenProps {
  onOpenProperty: (property: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

export const MyListingsScreen: React.FC<MyListingsScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    activeAccount,
    properties,
    startUploadProperty,
    updatePropertyAvailability,
    inventoryLoadError,
    refreshLiveWorkspace,
  } = useTlcStore();

  const roleCategory = getPrimaryRoleCategory(activeAccount.role);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Verified' | 'Pending'>('All');

  const accountListings = useMemo(() => {
    const active = properties.filter((p) => p.archiveStatus === ArchiveStatus.ACTIVE);
    return roleCategory === 'admin'
      ? active
      : getListingsForAccount(active, activeAccount.id, activeAccount.name);
  }, [properties, roleCategory, activeAccount.id, activeAccount.name]);
  const verifiedCount = accountListings.filter(p => p.verificationStatus === VerificationStatus.VERIFIED).length;
  const counts = { All: accountListings.length, Verified: verifiedCount, Pending: accountListings.length - verifiedCount };
  const availabilityOptions = [AvailabilityStatus.AVAILABLE, AvailabilityStatus.ON_HOLD, AvailabilityStatus.UNDER_NEGOTIATION, AvailabilityStatus.LEASED, AvailabilityStatus.SOLD];
  const myListings = useMemo(() => {
    return accountListings.filter((p) => {
      if (
        statusFilter === 'Verified' &&
        p.verificationStatus !== VerificationStatus.VERIFIED
      ) {
        return false;
      }
      if (
        statusFilter === 'Pending' &&
        p.verificationStatus === VerificationStatus.VERIFIED
      ) {
        return false;
      }
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${p.propertyCode} ${p.projectName} ${p.location} ${p.propertyType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accountListings, statusFilter, query]);

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
            My Property Listings
          </h2>
          <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Manage pricing, availability, photos, and verification status for your submitted units
          </p>
        </div>

        <button
          type="button"
          onClick={() => startUploadProperty(null)}
          className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Post New Property</span>
        </button>
      </div>

      {inventoryLoadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]"><span>Inventory refresh failed. Displayed listings may be out of date.</span><button type="button" onClick={() => void refreshLiveWorkspace()} className="min-h-11 rounded-lg border border-current px-3 font-semibold">Retry refresh</button></div>}
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE6] dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34]">
          {(['All', 'Verified', 'Pending'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              aria-pressed={statusFilter === tab}
              className={`min-h-11 px-3 rounded-md focus-visible:outline-2 focus-visible:outline-[#E96932] text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === tab
                  ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              {tab === 'Pending' ? 'Not verified' : tab} ({counts[tab]})
            </button>
          ))}
        </div>

        <div className="relative min-w-0 w-full sm:w-72">
          <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search my listings"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Project, code or location"
            className="w-full min-h-11 pl-9 pr-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span role="status" aria-live="polite">{myListings.length} of {accountListings.length} listings</span>
        {(query || statusFilter !== 'All') && <button type="button" onClick={() => { setQuery(''); setStatusFilter('All'); }} className="min-h-11 px-3 font-semibold text-[#B84514] dark:text-[#F48A5D]">Clear filters</button>}
      </div>
      {/* Listings Table / Cards */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
        {myListings.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <Building2 className="w-6 h-6 text-[#737C82] mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                {inventoryLoadError && accountListings.length === 0 ? 'Listings temporarily unavailable' : accountListings.length > 0 ? 'No matching listings' : 'No listings posted under this account yet'}
              </p>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                {inventoryLoadError && accountListings.length === 0 ? 'Retry the inventory refresh above.' : accountListings.length > 0 ? 'Try another project, location or verification filter.' : 'Post a property with carpet area, asking price, and interior photos to start receiving enquiries.'}
              </p>
            </div>
            {accountListings.length > 0 ? <button type="button" onClick={() => { setQuery(''); setStatusFilter('All'); }} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-4 text-xs font-semibold">Reset filters</button> : !inventoryLoadError && <button
              type="button"
              onClick={() => startUploadProperty(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Post Your First Property</span>
            </button>}
          </div>
        ) : (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {myListings.map((item) => {
              const amount = primaryAmountForProperty(item);
              const priceText = amount > 0 ? formatIndianCurrency(amount, isRentalTab(item.tab)) : 'On request';
              const photoCount = item.mediaItems?.length || item.images?.length || 0;

              return (
                <div
                  key={item.id}
                  className="p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProperty(item)}
                    className="text-left min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {item.projectName}
                      </span>
                      <span className="font-mono-num text-xs text-[#646D72] dark:text-[#9AA3A8]">
                        · {item.propertyCode}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {item.location} · {item.carpetAreaSqFt > 0 ? `${formatNumber(item.carpetAreaSqFt)} sq.ft carpet` : 'Carpet not provided'} · {item.builtUpAreaSqFt && item.builtUpAreaSqFt > 0 ? `${formatNumber(item.builtUpAreaSqFt)} sq.ft built-up` : 'Built-up not provided'} · {item.furnishing || 'Fit-out not provided'} ·{' '}
                      {photoCount} photo{photoCount === 1 ? '' : 's'} ·{' '}
                      <span
                        className={
                          item.verificationStatus === VerificationStatus.VERIFIED
                            ? 'text-[#16A34A] font-medium'
                            : 'text-[#D97706] font-medium'
                        }
                      >
                        {item.verificationStatus}
                      </span>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="w-full sm:w-auto text-base font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2] sm:mr-2">
                      {priceText}
                    </span>

                    <select
                      aria-label={`Availability for ${item.propertyCode}`}
                      value={item.availabilityStatus}
                      onChange={(e) =>
                        updatePropertyAvailability(item.id, e.target.value as AvailabilityStatus)
                      }
                      className="min-h-11 max-w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-sm"
                    >
                      {!availabilityOptions.includes(item.availabilityStatus) && <option value={item.availabilityStatus} disabled>{item.availabilityStatus}</option>}
                      <option value={AvailabilityStatus.AVAILABLE}>Available</option>
                      <option value={AvailabilityStatus.ON_HOLD}>On Hold</option>
                      <option value={AvailabilityStatus.UNDER_NEGOTIATION}>Under Negotiation</option>
                      <option value={AvailabilityStatus.LEASED}>Leased</option>
                      <option value={AvailabilityStatus.SOLD}>Sold</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => startUploadProperty(item)}
                      className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit &amp; Photos</span>
                    </button>

                    {(roleCategory === 'broker' || roleCategory === 'admin') && (
                      <button
                        type="button"
                        onClick={() => onShareProperties([item])}
                        className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                      >
                        <Share2 className="w-3.5 h-3.5 text-[#E96932]" />
                        <span>Share</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

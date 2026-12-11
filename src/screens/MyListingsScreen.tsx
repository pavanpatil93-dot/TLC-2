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
  } = useTlcStore();

  const roleCategory = getPrimaryRoleCategory(activeAccount.role);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Verified' | 'Pending'>('All');

  const myListings = useMemo(() => {
    const active = properties.filter((p) => p.archiveStatus === ArchiveStatus.ACTIVE);
    const mine =
      roleCategory === 'admin'
        ? active
        : getListingsForAccount(active, activeAccount.id, activeAccount.name);

    return mine.filter((p) => {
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
  }, [properties, roleCategory, activeAccount.id, activeAccount.name, statusFilter, query]);

  return (
    <div className="space-y-5">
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
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Post New Property</span>
        </button>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFECE6] dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34]">
          {(['All', 'Verified', 'Pending'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === tab
                  ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative min-w-[220px] flex-1 sm:flex-initial">
          <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by project or code..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs"
          />
        </div>
      </div>

      {/* Listings Table / Cards */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
        {myListings.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <Building2 className="w-6 h-6 text-[#737C82] mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                No listings posted under this account yet
              </p>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Post a property with carpet area, asking price, and interior photos to start receiving enquiries.
              </p>
            </div>
            <button
              type="button"
              onClick={() => startUploadProperty(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Post Your First Property</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {myListings.map((item) => {
              const priceText = formatIndianCurrency(
                primaryAmountForProperty(item),
                isRentalTab(item.tab)
              );
              const photoCount = item.mediaItems?.length || item.images.length || 0;

              return (
                <div
                  key={item.id}
                  className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProperty(item)}
                    className="text-left min-w-0 flex-1"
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
                      {item.location} · {formatNumber(item.carpetAreaSqFt)} sq.ft Carpet · {item.furnishing} ·{' '}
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

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="text-sm font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2] mr-2">
                      {priceText}
                    </span>

                    <select
                      aria-label={`Availability for ${item.propertyCode}`}
                      value={item.availabilityStatus}
                      onChange={(e) =>
                        updatePropertyAvailability(item.id, e.target.value as AvailabilityStatus)
                      }
                      className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-xs"
                    >
                      <option value={AvailabilityStatus.AVAILABLE}>Available</option>
                      <option value={AvailabilityStatus.ON_HOLD}>On Hold</option>
                      <option value={AvailabilityStatus.UNDER_NEGOTIATION}>Under Negotiation</option>
                      <option value={AvailabilityStatus.LEASED}>Leased</option>
                      <option value={AvailabilityStatus.SOLD}>Sold</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => startUploadProperty(item)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit &amp; Photos</span>
                    </button>

                    {(roleCategory === 'broker' || roleCategory === 'admin') && (
                      <button
                        type="button"
                        onClick={() => onShareProperties([item])}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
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

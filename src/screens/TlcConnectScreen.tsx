import React, { useMemo, useState } from 'react';
import { Building2, MessageSquare, Search, Share2, Users } from 'lucide-react';
import { ArchiveStatus, AvailabilityStatus, PropertyItem, VerificationStatus } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import {
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';

interface TlcConnectScreenProps {
  onOpenProperty: (property: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

export const TlcConnectScreen: React.FC<TlcConnectScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const { brokersVendors, properties, setRoute } = useTlcStore();
  const [query, setQuery] = useState('');

  const brokers = useMemo(() => {
    const partners = brokersVendors.filter((b) => b.type === 'Channel Partner');
    if (!query.trim()) return partners;
    const q = query.trim().toLowerCase();
    return partners.filter((b) =>
      `${b.name} ${b.company} ${b.focusAreas.join(' ')} ${b.notes}`.toLowerCase().includes(q)
    );
  }, [brokersVendors, query]);

  const featuredCoBrokerInventory = useMemo(
    () =>
      properties
        .filter(
          (p) =>
            p.archiveStatus === ArchiveStatus.ACTIVE &&
            p.verificationStatus === VerificationStatus.VERIFIED &&
            p.availabilityStatus === AvailabilityStatus.AVAILABLE
        )
        .slice(0, 6),
    [properties]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
        <div>
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Registered Broker Network · Pune
          </div>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
            TLC Connect
          </h2>
          <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Verified channel partner network for co-brokerage inventory sharing and collaborative closures
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRoute('enquiries')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#E96932]" />
            <span>Submit Co-Broker Enquiry</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Browse Full Inventory</span>
          </button>
        </div>
      </div>

      {/* Verified Partner Directory */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#E96932]" />
            <h3 className="text-sm font-semibold">Active Channel Partners</h3>
          </div>
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search broker, firm, micro-market..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-xs"
            />
          </div>
        </div>

        <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
          {brokers.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
              No matching channel partners found.
            </div>
          ) : (
            brokers.map((partner) => (
              <div
                key={partner.id}
                className="px-5 py-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {partner.name} · {partner.company}
                  </div>
                  <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                    Focus: {partner.focusAreas.join(', ')} · {partner.dealsClosed} deals closed
                  </div>
                  <p className="mt-1 text-xs text-[#444D52] dark:text-[#B4BDC2]">{partner.notes}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setRoute('enquiries')}
                  className="px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap shrink-0"
                >
                  Connect via TLC Desk
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Co-Brokerage Ready Inventory */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
        <div className="px-5 py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <h3 className="text-sm font-semibold">Verified Inventory Ready for Co-Brokerage</h3>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Share verified commercial options directly with clients through TLC
          </p>
        </div>

        <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
          {featuredCoBrokerInventory.map((item) => (
            <div
              key={item.id}
              className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
            >
              <button
                type="button"
                onClick={() => onOpenProperty(item)}
                className="text-left min-w-0 flex-1"
              >
                <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                  {item.projectName}
                </div>
                <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  {item.propertyCode} · {item.location} · {formatNumber(item.carpetAreaSqFt)} sq.ft ·{' '}
                  {formatIndianCurrency(primaryAmountForProperty(item), isRentalTab(item.tab))}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onShareProperties([item])}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap shrink-0"
              >
                <Share2 className="w-3.5 h-3.5 text-[#E96932]" />
                <span>Share</span>
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

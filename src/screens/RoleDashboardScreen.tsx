import React, { useMemo } from 'react';
import {
  ArrowRight,
  Bookmark,
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  Edit3,
  MessageSquare,
  Plus,
  Share2,
  ShieldCheck,
  Upload,
  Users,
} from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  PropertyItem,
  VerificationStatus,
} from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import {
  canApprovePublish,
  getPrimaryRoleCategory,
} from '../utils/permissions';
import {
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import {
  isConfirmedAvailableProperty,
  isReverificationRequiredProperty,
} from '../utils/masterSheetSync';

interface RoleDashboardScreenProps {
  onOpenProperty: (property: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

export function getListingsForAccount(
  properties: PropertyItem[],
  accountId: string,
  accountName: string
): PropertyItem[] {
  const lowerName = accountName.trim().toLowerCase();
  return properties.filter((p) => {
    if (p.submittedById && p.submittedById === accountId) return true;
    if (lowerName && p.ownerName?.toLowerCase().includes(lowerName)) return true;
    if (lowerName && p.brokerName?.toLowerCase().includes(lowerName)) return true;
    if (lowerName && p.source?.toLowerCase().includes(lowerName)) return true;
    return false;
  });
}

export const RoleDashboardScreen: React.FC<RoleDashboardScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    activeAccount,
    properties,
    projects,
    accounts,
    enquiries,
    shortlistIds,
    setRoute,
    startUploadProperty,
    reviewPropertySubmission,
    updatePropertyAvailability,
    toggleShortlist,
  } = useTlcStore();

  const roleCategory = getPrimaryRoleCategory(activeAccount.role);

  const activeInventory = useMemo(
    () => properties.filter((p) => p.archiveStatus === ArchiveStatus.ACTIVE),
    [properties]
  );

  const verifiedInventory = useMemo(
    () => properties.filter(isConfirmedAvailableProperty),
    [properties]
  );

  const reverificationRequiredList = useMemo(
    () => properties.filter(isReverificationRequiredProperty),
    [properties]
  );

  const pendingVerificationList = useMemo(
    () =>
      activeInventory.filter(
        (p) =>
          p.verificationStatus === VerificationStatus.PENDING ||
          p.approvalStatus === 'Pending Review'
      ),
    [activeInventory]
  );

  const myListings = useMemo(
    () => getListingsForAccount(activeInventory, activeAccount.id, activeAccount.name),
    [activeInventory, activeAccount.id, activeAccount.name]
  );

  const myListingIds = useMemo(() => new Set(myListings.map((p) => p.id)), [myListings]);

  const roleEnquiries = useMemo(() => {
    if (roleCategory === 'admin') return enquiries;
    if (roleCategory === 'owner') {
      return enquiries.filter(
        (e) =>
          e.ownerAccountId === activeAccount.id ||
          (e.propertyId && myListingIds.has(e.propertyId))
      );
    }
    return enquiries.filter((e) => e.requesterId === activeAccount.id);
  }, [enquiries, roleCategory, activeAccount.id, myListingIds]);

  const shortlistedProperties = useMemo(
    () =>
      activeInventory.filter(
        (p) => shortlistIds.includes(p.id) || Boolean(p.isFavorite)
      ),
    [activeInventory, shortlistIds]
  );

  const formatPrice = (p: PropertyItem) =>
    formatIndianCurrency(primaryAmountForProperty(p), isRentalTab(p.tab));

  // CLIENT DASHBOARD
  if (roleCategory === 'client') {
    const scheduledVisits = roleEnquiries.filter(
      (e) => e.kind === 'Site Visit' || e.status === 'Site Visit Scheduled'
    );

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Client Workspace · {activeAccount.company || 'theleasingcompany.in'}
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              Welcome back, {activeAccount.name}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRoute('enquiries')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Calendar className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Schedule Site Visit</span>
            </button>
            <button
              type="button"
              onClick={() => setRoute('explore')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Explore Properties</span>
            </button>
          </div>
        </div>

        {/* 4-column KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: 'Verified Properties', value: verifiedInventory.length, action: () => setRoute('explore') },
            { label: 'Shortlisted Units', value: shortlistedProperties.length, action: () => setRoute('saved') },
            { label: 'Scheduled Visits', value: scheduledVisits.length, action: () => setRoute('enquiries') },
            { label: 'Pune Projects', value: projects.length, action: () => setRoute('projects') },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={stat.action}
              className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#E96932]/50 transition-colors"
            >
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{stat.label}</div>
              <div className="mt-1.5 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                {stat.value}
              </div>
            </button>
          ))}
        </div>

        {/* Two operational panels */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Shortlisted Properties */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">Shortlisted Properties</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Units saved for review and site visits
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('saved')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {shortlistedProperties.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
                  No properties shortlisted yet.
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('explore')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Browse Verified Inventory</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {shortlistedProperties.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProperty(item)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {item.projectName}
                      </div>
                      <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] truncate">
                        {item.location} · {formatNumber(item.carpetAreaSqFt)} sq.ft Carpet · {item.furnishing}
                      </div>
                    </button>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                        {formatPrice(item)}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleShortlist(item.id)}
                        className="mt-0.5 text-[11px] text-[#646D72] hover:text-[#DC2626]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Enquiries & Site Visits */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">My Enquiries &amp; Site Visits</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Track enquiry responses and upcoming inspections
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('enquiries')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>Manage All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {roleEnquiries.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
                  You have not submitted any enquiries or visit requests yet.
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('enquiries')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Send an Enquiry</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {roleEnquiries.slice(0, 5).map((enq) => (
                  <div key={enq.id} className="px-5 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {enq.projectName}
                      </span>
                      <span className="text-xs font-medium text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap shrink-0">
                        {enq.status}
                      </span>
                    </div>
                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {enq.kind} · {enq.location}
                      {enq.preferredDate ? ` · Visit ${enq.preferredDate}` : ''}
                      {enq.preferredTime ? ` at ${enq.preferredTime}` : ''}
                    </div>
                    <p className="text-xs text-[#444D52] dark:text-[#B4BDC2] line-clamp-2">
                      {enq.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // BROKER DASHBOARD
  if (roleCategory === 'broker') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Broker Workspace · {activeAccount.company || 'Channel Partner'}
              {activeAccount.reraNumber ? ` · RERA ${activeAccount.reraNumber}` : ''}
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              {activeAccount.name}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRoute('tlc-connect')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5 text-[#E96932]" />
              <span>TLC Connect</span>
            </button>
            <button
              type="button"
              onClick={() => startUploadProperty(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Post Property</span>
            </button>
          </div>
        </div>

        {/* 4-column KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: 'Confirmed Inventory', value: verifiedInventory.length, action: () => setRoute('explore') },
            {
              label: 'Reverification Required',
              value: reverificationRequiredList.length,
              action: () => setRoute('reverification'),
            },
            { label: 'My Posted Listings', value: myListings.length, action: () => setRoute('my-listings') },
            { label: 'Active Enquiries', value: roleEnquiries.length, action: () => setRoute('enquiries') },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={stat.action}
              className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#E96932]/50 transition-colors"
            >
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{stat.label}</div>
              <div className="mt-1.5 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                {stat.value}
              </div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Ready-to-Share Inventory */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">Shareable Verified Inventory</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Share clean, client-ready specifications via WhatsApp
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('explore')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>All Inventory</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {verifiedInventory.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProperty(item)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                      {item.projectName}
                    </div>
                    <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] truncate">
                      {item.propertyCode} · {item.location} · {formatNumber(item.carpetAreaSqFt)} sq.ft · {formatPrice(item)}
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

          {/* My Enquiries & Posted Properties */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">Broker Enquiries &amp; Co-Brokerage</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Client requirements and shared deal requests
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('enquiries')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>Manage Enquiries</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {roleEnquiries.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
                  No broker enquiries logged yet.
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('enquiries')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Log Client Enquiry</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {roleEnquiries.slice(0, 5).map((enq) => (
                  <div key={enq.id} className="px-5 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {enq.projectName}
                      </span>
                      <span className="text-xs font-medium text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap shrink-0">
                        {enq.status}
                      </span>
                    </div>
                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {enq.kind} · {enq.location} · Updated {enq.updatedAt}
                    </div>
                    <p className="text-xs text-[#444D52] dark:text-[#B4BDC2] line-clamp-2">
                      {enq.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // OWNER / DEVELOPER DASHBOARD
  if (roleCategory === 'owner') {
    const liveCount = myListings.filter(
      (p) => p.verificationStatus === VerificationStatus.VERIFIED
    ).length;
    const pendingCount = myListings.length - liveCount;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Owner Workspace · {activeAccount.company || activeAccount.role}
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              {activeAccount.name}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRoute('my-listings')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Building2 className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Manage Listings</span>
            </button>
            <button
              type="button"
              onClick={() => startUploadProperty(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Post Property</span>
            </button>
          </div>
        </div>

        {/* 4-column KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: 'My Posted Listings', value: myListings.length, action: () => setRoute('my-listings') },
            { label: 'Verified & Live', value: liveCount, action: () => setRoute('my-listings') },
            { label: 'Pending Review', value: pendingCount, action: () => setRoute('my-listings') },
            { label: 'Enquiries Received', value: roleEnquiries.length, action: () => setRoute('enquiries') },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={stat.action}
              className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#E96932]/50 transition-colors"
            >
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{stat.label}</div>
              <div className="mt-1.5 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                {stat.value}
              </div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Owner Listings */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">My Property Listings</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Update availability, pricing, and property photos
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('my-listings')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>All Listings</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {myListings.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
                  You have not posted any properties yet.
                </p>
                <button
                  type="button"
                  onClick={() => startUploadProperty(null)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Post Your First Property</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {myListings.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProperty(item)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {item.projectName}
                      </div>
                      <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] truncate">
                        {item.location} · {formatNumber(item.carpetAreaSqFt)} sq.ft · {formatPrice(item)} ·{' '}
                        {item.verificationStatus}
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Availability for ${item.projectName}`}
                        value={item.availabilityStatus}
                        onChange={(e) =>
                          updatePropertyAvailability(item.id, e.target.value as AvailabilityStatus)
                        }
                        className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-xs"
                      >
                        <option value={AvailabilityStatus.AVAILABLE}>Available</option>
                        <option value={AvailabilityStatus.ON_HOLD}>On Hold</option>
                        <option value={AvailabilityStatus.LEASED}>Leased</option>
                        <option value={AvailabilityStatus.SOLD}>Sold</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => startUploadProperty(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Enquiries Received */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">Enquiries Received</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Qualified client and broker requests on your properties
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('enquiries')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {roleEnquiries.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#646D72] dark:text-[#9AA3A8]">
                No enquiries received yet. Verified listings with photos receive priority visibility.
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {roleEnquiries.slice(0, 5).map((enq) => (
                  <div key={enq.id} className="px-5 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {enq.projectName}
                      </span>
                      <span className="text-xs font-medium text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap shrink-0">
                        {enq.status}
                      </span>
                    </div>
                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {enq.kind} · From {enq.requesterRole}
                      {enq.preferredDate ? ` · Requested ${enq.preferredDate}` : ''}
                    </div>
                    <p className="text-xs text-[#444D52] dark:text-[#B4BDC2] line-clamp-2">
                      {enq.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // ADMIN DASHBOARD
  const openEnquiries = enquiries.filter((e) => e.status !== 'Closed');
  const canApprove = canApprovePublish(activeAccount.role);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
        <div>
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Admin Console · {activeAccount.role}
          </div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
            Operations Overview
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRoute('settings')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Users className="w-3.5 h-3.5 text-[#E96932]" />
            <span>Manage Users</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('upload')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Verification &amp; Publish</span>
          </button>
        </div>
      </div>

      {/* 4-column Admin KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Confirmed Inventory', value: verifiedInventory.length, action: () => setRoute('explore') },
          {
            label: 'Reverification Required',
            value: reverificationRequiredList.length,
            action: () => setRoute('reverification'),
          },
          { label: 'Projects / Accounts', value: `${projects.length} / ${accounts.length}`, action: () => setRoute('projects') },
          { label: 'Open Enquiries', value: openEnquiries.length, action: () => setRoute('enquiries') },
        ].map((stat) => (
          <button
            key={stat.label}
            type="button"
            onClick={stat.action}
            className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#E96932]/50 transition-colors"
          >
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{stat.label}</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
              {stat.value}
            </div>
          </button>
        ))}
      </div>

      {/* Two Actionable Admin Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Verification & Publication Queue */}
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
            <div>
              <h3 className="text-sm font-semibold">Verification &amp; Publication Queue</h3>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Listings awaiting review before going live
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRoute('upload')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open Queue</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {pendingVerificationList.length === 0 ? (
            <div className="p-6 text-center space-y-1.5">
              <CheckCircle2 className="w-5 h-5 text-[#16A34A] mx-auto" />
              <p className="text-sm font-medium text-[#202629] dark:text-[#F5F5F2]">
                All active listings are verified
              </p>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                New broker and owner submissions will appear here for publication approval.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {pendingVerificationList.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProperty(item)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                      {item.propertyCode} · {item.projectName}
                    </div>
                    <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] truncate">
                      {item.location} · {formatNumber(item.carpetAreaSqFt)} sq.ft · {formatPrice(item)}
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startUploadProperty(item)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                    >
                      Review
                    </button>
                    {canApprove && (
                      <button
                        type="button"
                        onClick={() => reviewPropertySubmission(item.id, 'Approved')}
                        className="px-2.5 py-1.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold hover:opacity-90"
                      >
                        Approve
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Enquiries Across Roles */}
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
            <div>
              <h3 className="text-sm font-semibold">Recent Enquiries</h3>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Incoming client visits and broker deal requests
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRoute('enquiries')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
            >
              <span>All Enquiries</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {enquiries.slice(0, 6).map((enq) => (
              <div key={enq.id} className="px-5 py-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                    {enq.requesterName} · {enq.projectName}
                  </span>
                  <span className="text-xs font-medium text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap shrink-0">
                    {enq.status}
                  </span>
                </div>
                <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  {enq.requesterRole} · {enq.kind} · {enq.location}
                  {enq.preferredDate ? ` · ${enq.preferredDate}` : ''}
                </div>
                <p className="text-xs text-[#444D52] dark:text-[#B4BDC2] line-clamp-1">
                  {enq.message}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Direct Admin Module Shortcuts */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5">
        <h3 className="text-sm font-semibold mb-3">Quick Management Actions</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {(
            [
              ['explore', 'Inventory', Compass],
              ['projects', 'Projects & Media', Building2],
              ['upload', 'Verify & Publish', ShieldCheck],
              ['enquiries', 'Enquiries', MessageSquare],
              ['settings', 'Users & Roles', Users],
              ['saved', 'Shortlists', Bookmark],
            ] as const
          ).map(([targetRoute, label, Icon]) => (
            <button
              key={targetRoute}
              type="button"
              onClick={() => setRoute(targetRoute)}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] hover:bg-[#F8F7F4] dark:hover:bg-[#20272C] text-xs font-medium text-left"
            >
              <Icon className="w-4 h-4 text-[#E96932] shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};

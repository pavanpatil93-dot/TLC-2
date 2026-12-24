import React, { useMemo, useState } from 'react';
import { ArchiveStatus, AvailabilityStatus, PropertyItem, StandardTransactionType, UserRole, VerificationStatus } from '../types/tlc';
import {
  calculateEscalatedRent,
  calculateGrossYield,
  calculateNetRoi,
  formatIndianCurrency,
  formatIndianCurrencyFull,
  primaryAmountForProperty,
  resolveStandardTransactionType,
} from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';
import { TlcMarketingGeneratorPanel } from '../components/TlcMarketingGeneratorPanel';
import { isPricePrivate } from '../utils/publicPrice';
import { uniqueShortlistInventory } from '../utils/publicShortlist';
import {
  summarizeCategoryBenchmarks,
  summarizeLocalityBenchmarks,
  summarizeSupplyDemand,
  summarizeVerifiedAskingMarkets,
} from '../../server/market/verifiedAskingBenchmarks';

type MarketTransaction = 'All' | StandardTransactionType;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function eligibleInventory(property: PropertyItem): boolean {
  return property.portfolio === 'Commercial' &&
    property.approvalStatus === 'Approved' &&
    property.verificationStatus === VerificationStatus.VERIFIED &&
    property.availabilityStatus === AvailabilityStatus.AVAILABLE &&
    property.archiveStatus === ArchiveStatus.ACTIVE &&
    !property.sourceMissingFromMasterSheet &&
    !isPricePrivate(property);
}

function askingRate(property: PropertyItem): number | null {
  const amount = primaryAmountForProperty(property);
  const area = property.builtUpAreaSqFt;
  if (area == null || !Number.isFinite(area) || area <= 0 || !Number.isFinite(amount) || amount <= 0) return null;
  const rate = amount / area;
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

function summarizeMarkets(properties: PropertyItem[], transaction: MarketTransaction) {
  const groups = new Map<string, { name: string; count: number; leaseCount: number; saleCount: number; preLeasedCount: number; leaseRates: number[]; saleRates: number[]; preLeasedRates: number[] }>();
  const seen = new Set<string>();
  for (const property of properties) {
    if (!eligibleInventory(property) || seen.has(property.id)) continue;
    const tx = resolveStandardTransactionType(property.transactionType, property.tab);
    if (transaction !== 'All' && tx !== transaction) continue;
    seen.add(property.id);
    const name = property.location.trim().replace(/\s+/g, ' ') || 'Location not specified';
    const key = name.toLowerCase();
    const group = groups.get(key) ?? { name, count: 0, leaseCount: 0, saleCount: 0, preLeasedCount: 0, leaseRates: [], saleRates: [], preLeasedRates: [] };
    group.count++;
    const rate = askingRate(property);
    if (tx === StandardTransactionType.LEASE) {
      group.leaseCount++;
      if (rate !== null) group.leaseRates.push(rate);
    } else if (tx === StandardTransactionType.PRE_LEASED_SALE) {
      group.preLeasedCount++;
      if (rate !== null) group.preLeasedRates.push(rate);
    } else {
      group.saleCount++;
      if (rate !== null) group.saleRates.push(rate);
    }
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export const PuneIntelligenceScreen: React.FC = () => {
  const { properties, metroStations, inventoryLoadError, isStaffSession, isAuthenticated, activeAccount, portalView } = useTlcStore();
  const canUseMarketingGenerator =
    (isStaffSession && portalView === 'admin') ||
    (isAuthenticated && activeAccount.role === UserRole.BROKER && activeAccount.status === 'Active');

  const [tab, setTab] = useState<'markets' | 'metro' | 'roi'>('markets');
  const [marketSearch, setMarketSearch] = useState('');
  const [transaction, setTransaction] = useState<MarketTransaction>('All');

  // ROI Calculator state
  const [purchasePrice, setPurchasePrice] = useState('');
  const [monthlyRent, setMonthlyRent] = useState('');
  const [monthlyMaint, setMonthlyMaint] = useState('');
  const [escalationPct, setEscalationPct] = useState('');

  const priceNum = Number(purchasePrice) || 0;
  const rentNum = Number(monthlyRent) || 0;
  const maintNum = Number(monthlyMaint) || 0;
  const escNum = Number(escalationPct) || 0;

  const grossYield = calculateGrossYield(rentNum, priceNum);
  const netRoi = calculateNetRoi(rentNum, maintNum, 0, priceNum);
  const year4Rent = calculateEscalatedRent(rentNum, escNum, 1);
  const year7Rent = calculateEscalatedRent(rentNum, escNum, 2);

  const roiReady = [purchasePrice, monthlyRent, monthlyMaint, escalationPct].every((value) => value.trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0) && priceNum > 0 && rentNum > 0;
  const evidenceInventory = useMemo(() => inventoryLoadError ? [] : uniqueShortlistInventory(properties).filter(eligibleInventory), [properties, inventoryLoadError]);
  const markets = useMemo(() => summarizeMarkets(evidenceInventory, transaction), [evidenceInventory, transaction]);
  const visibleMarkets = inventoryLoadError ? [] : markets.filter((m) => m.name.toLowerCase().includes(marketSearch.trim().toLowerCase()));
  const total = visibleMarkets.reduce((sum, market) => sum + market.count, 0);
  const priceLabel = (rates: number[]) => { const value = rates.length >= 3 ? median(rates) : null; return value === null ? 'Not enough data' : '₹' + value.toLocaleString('en-IN', { maximumFractionDigits: 2 }); };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
          <button
            type="button"
            onClick={() => setTab('markets')}
            aria-pressed={tab === 'markets'}
            className={`min-h-11 px-3 rounded-md text-xs font-medium ${
              tab === 'markets'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Commercial Inventory Insights
          </button>
          <button
            type="button"
            onClick={() => setTab('metro')}
            aria-pressed={tab === 'metro'}
            className={`min-h-11 px-3 rounded-md text-xs font-medium ${
              tab === 'metro'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Metro reference
          </button>
          <button
            type="button"
            onClick={() => setTab('roi')}
            aria-pressed={tab === 'roi'}
            className={`min-h-11 px-3 rounded-md text-xs font-medium ${
              tab === 'roi'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Investment Yield &amp; ROI
          </button>
        </div>

      </div>

      {tab === 'markets' && (
        <section className="space-y-4">
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
            <h2 className="text-base font-semibold">Pune commercial asking-price snapshot</h2>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Based only on approved, verified, available commercial listings in this workspace. Asking rates use recorded built-up area only; missing or invalid prices and areas are excluded. These are inventory medians, not market-wide transaction prices, occupancy, or investment forecasts.</p>
            <div className="flex flex-wrap gap-2">
              <input type="search" aria-label="Search micro-market" placeholder="Search locality" value={marketSearch} onChange={(e) => setMarketSearch(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm" />
              <select aria-label="Transaction type" value={transaction} onChange={(e) => setTransaction(e.target.value as MarketTransaction)} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm">
                <option value="All">All transactions</option>
                <option value={StandardTransactionType.LEASE}>Lease</option>
                <option value={StandardTransactionType.SALE}>Sale</option>
                <option value={StandardTransactionType.PRE_LEASED_SALE}>Pre-leased sale</option>
              </select>
            </div>
            {inventoryLoadError ? <p role="status" className="text-sm text-[#B84514] dark:text-[#F48A5D]">Inventory refresh unavailable. Insights withheld until a successful load.</p> : <p role="status" className="text-sm font-medium">{total} eligible listings · {visibleMarkets.length} locality groups</p>}
          </div>
          {!inventoryLoadError && visibleMarkets.length === 0 && <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] p-6 text-sm">No eligible listings for these filters. No rates estimated.</div>}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {visibleMarkets.map((m) => (
              <article key={m.name.toLowerCase()} className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold">{m.name}</h3>
                  <span className="font-medium text-[#646D72] dark:text-[#9AA3A8]">{m.count} listings</span>
                </div>
                {([
                  { label: 'Lease', count: m.leaseCount, rates: m.leaseRates, unit: '/sq.ft/month' },
                  { label: 'Sale', count: m.saleCount, rates: m.saleRates, unit: '/sq.ft' },
                  { label: 'Pre-leased sale', count: m.preLeasedCount, rates: m.preLeasedRates, unit: '/sq.ft' },
                ]).filter((row) => row.count > 0).map((row) => (
                  <div key={row.label} className="pt-2 border-t border-[#F0EDE7] dark:border-[#232A30]">
                    <div className="flex flex-wrap justify-between gap-1 text-[#646D72] dark:text-[#9AA3A8]"><span>{row.label} · {row.count} listings</span><span>{row.rates.length}/{row.count} priced with built-up area</span></div>
                    <div className="mt-1 font-semibold text-sm font-mono-num">{priceLabel(row.rates)}{row.rates.length >= 3 ? row.unit : ''}</div>
                    <p className="mt-1 text-[#646D72] dark:text-[#9AA3A8]">{row.rates.length >= 3 ? 'Median asking rate · built-up basis' : 'Insufficient observations for a benchmark'}</p>
                  </div>
                ))}
              </article>
            ))}
          </div>
        </section>
      )}

      {tab === 'metro' && (
        <div className="space-y-2"><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Static reference data; station status is not live-verified. Confirm with the official metro operator before relying on it.</p><div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#ECE9E3] dark:border-[#252C32] text-[#646D72] dark:text-[#9AA3A8]">
                <th className="py-3 px-4 font-medium">Station ID</th>
                <th className="py-3 px-4 font-medium">Station Name</th>
                <th className="py-3 px-4 font-medium">Corridor</th>
                <th className="py-3 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
              {metroStations.map((st) => (
                <tr key={st.id} className="hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429]">
                  <td className="py-2.5 px-4 font-mono-num">{st.id}</td>
                  <td className="py-2.5 px-4 font-semibold">{st.name}</td>
                  <td className="py-2.5 px-4">{st.line}</td>
                  <td className="py-2.5 px-4 text-[#16A34A] font-medium">{st.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div></div>
      )}

      {tab === 'roi' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4 text-xs">
            <h3 className="text-base font-semibold">Pre-Leased Yield &amp; ROI Simulator</h3>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Enter your own assumptions, including 0 for no expenses or escalation. Illustrative calculations, not inventory statistics or guaranteed returns.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pune-intel-roi-price" className="block font-medium mb-1">Acquisition Price (INR)</label>
                <input
                  id="pune-intel-roi-price"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-base sm:text-sm font-mono-num focus-visible:outline-2 focus-visible:outline-[#E96932]"
                />
                <div className="mt-1 text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
                  {purchasePrice.trim() && priceNum > 0 ? formatIndianCurrency(priceNum) : 'Enter price'}
                </div>
              </div>
              <div>
                <label htmlFor="pune-intel-roi-rent" className="block font-medium mb-1">Monthly Rent (INR)</label>
                <input
                  id="pune-intel-roi-rent"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={monthlyRent}
                  onChange={(e) => setMonthlyRent(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-base sm:text-sm font-mono-num focus-visible:outline-2 focus-visible:outline-[#E96932]"
                />
                <div className="mt-1 text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
                  {monthlyRent.trim() && rentNum > 0 ? formatIndianCurrency(rentNum, true) : 'Enter rent'}
                </div>
              </div>
              <div>
                <label htmlFor="pune-intel-roi-maint" className="block font-medium mb-1">Owner Monthly Expenses (INR)</label>
                <input
                  id="pune-intel-roi-maint"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={monthlyMaint}
                  onChange={(e) => setMonthlyMaint(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-base sm:text-sm font-mono-num focus-visible:outline-2 focus-visible:outline-[#E96932]"
                />
              </div>
              <div>
                <label htmlFor="pune-intel-roi-esc" className="block font-medium mb-1">Escalation % (per 3-yr block)</label>
                <input
                  id="pune-intel-roi-esc"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={escalationPct}
                  onChange={(e) => setEscalationPct(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-base sm:text-sm font-mono-num focus-visible:outline-2 focus-visible:outline-[#E96932]"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4 text-xs">
            <h3 className="text-base font-semibold">Projected Yield Summary</h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="p-3.5 rounded-lg bg-[#F8F7F4] dark:bg-[#121619]">
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Gross Annual Yield</div>
                <div className="mt-1 text-2xl font-bold font-mono-num text-[#16A34A]">
                  {roiReady && grossYield !== null ? `${grossYield.toFixed(2)}%` : '—'}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F8F7F4] dark:bg-[#121619]">
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Net ROI (Post-Maint)</div>
                <div className="mt-1 text-2xl font-bold font-mono-num">
                  {roiReady && netRoi !== null ? `${netRoi.toFixed(2)}%` : '—'}
                </div>
              </div>
            </div>

            <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
              <div className="flex justify-between py-2">
                <span className="text-[#646D72] dark:text-[#9AA3A8]">Annual Gross Rental</span>
                <span className="font-mono-num font-semibold">
                  {roiReady ? formatIndianCurrencyFull(rentNum * 12) : '—'}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-[#646D72] dark:text-[#9AA3A8]">
                  Escalated Rent (Period 2, +{escNum}%)
                </span>
                <span className="font-mono-num font-semibold">
                  {roiReady ? formatIndianCurrency(year4Rent, true) : '—'}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-[#646D72] dark:text-[#9AA3A8]">
                  Escalated Rent (Period 3, +{escNum}%)
                </span>
                <span className="font-mono-num font-semibold">
                  {roiReady ? formatIndianCurrency(year7Rent, true) : '—'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {!inventoryLoadError && <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#F0EDE7] dark:border-[#232A30]">
          <div>
            <h3 className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
              Verified Asking-Price Benchmarks & Supply
            </h3>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Based on verified commercial asking inventory only (not completed transaction prices). Samples &lt; 3 and confidential/conflicting records are suppressed. CRM demand is not connected; no demand estimate is shown.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
            <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Locality-Wise Benchmarks</div>
            {(() => {
              const q = marketSearch.trim().toLowerCase();
              const rows = summarizeLocalityBenchmarks(evidenceInventory)
                .filter((row) => (transaction === 'All' || row.transaction === transaction) && (!q || row.location.toLowerCase().includes(q)))
                .slice(0, 6);
              if (rows.length === 0) {
                return <p className="text-[#646D72] dark:text-[#9AA3A8]">No verified locality benchmarks with public built-up rates match the current filters.</p>;
              }
              return rows.map((row) => (
                <div key={`${row.location}-${row.transaction}`} className="flex justify-between gap-2 py-1 border-b border-[#F4F2EE] dark:border-[#232A30] last:border-0">
                  <span className="truncate">{row.location} · {row.transaction}</span>
                  <span className="font-mono-num font-medium shrink-0">
                    {row.suppressed || row.medianAskingBuiltUpPsf == null
                      ? `Insufficient data (${row.sampleSize})`
                      : `₹${Math.round(row.medianAskingBuiltUpPsf).toLocaleString('en-IN')}/sf (${row.sampleSize})`}
                  </span>
                </div>
              ));
            })()}
          </div>

          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
            <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Building-Wise Benchmarks</div>
            {(() => {
              const q = marketSearch.trim().toLowerCase();
              const rows = summarizeVerifiedAskingMarkets(evidenceInventory)
                .filter((row) => (transaction === 'All' || row.transaction === transaction) && (!q || row.location.toLowerCase().includes(q) || row.projectName.toLowerCase().includes(q)))
                .slice(0, 5);
              if (rows.length === 0) {
                return <p className="text-[#646D72] dark:text-[#9AA3A8]">No verified building benchmarks with public built-up rates match the current filters.</p>;
              }
              return rows.map((row) => (
                <div key={`${row.location}-${row.projectName}-${row.transaction}`} className="flex justify-between gap-2 py-1 border-b border-[#F4F2EE] dark:border-[#232A30] last:border-0">
                  <span className="truncate">{row.projectName} ({row.location})</span>
                  <span className="font-mono-num font-medium shrink-0">
                    {row.suppressed || row.medianAskingBuiltUpPsf == null
                      ? `Insufficient data (${row.sampleSize})`
                      : `₹${Math.round(row.medianAskingBuiltUpPsf).toLocaleString('en-IN')}/sf (${row.sampleSize})`}
                  </span>
                </div>
              ));
            })()}
          </div>

          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
            <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Category-Wise Benchmarks</div>
            {(() => {
              const q = marketSearch.trim().toLowerCase();
              const filtered = evidenceInventory.filter((item) => !q || item.location.toLowerCase().includes(q) || item.projectName.toLowerCase().includes(q));
              const rows = summarizeCategoryBenchmarks(filtered)
                .filter((row) => transaction === 'All' || row.transaction === transaction)
                .slice(0, 5);
              if (rows.length === 0) {
                return <p className="text-[#646D72] dark:text-[#9AA3A8]">No verified category benchmarks with public built-up rates match the current filters.</p>;
              }
              return rows.map((row) => (
                <div key={`${row.category}-${row.transaction}`} className="flex justify-between gap-2 py-1 border-b border-[#F4F2EE] dark:border-[#232A30] last:border-0">
                  <span className="truncate">{row.category} · {row.transaction}</span>
                  <span className="font-mono-num font-medium shrink-0">
                    {row.suppressed || row.medianAskingBuiltUpPsf == null
                      ? `Insufficient data (${row.sampleSize})`
                      : `₹${Math.round(row.medianAskingBuiltUpPsf).toLocaleString('en-IN')}/sf (${row.sampleSize})`}
                  </span>
                </div>
              ));
            })()}
          </div>

          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
            <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Locality Supply</div>
            {(() => {
              const q = marketSearch.trim().toLowerCase();
              const rows = summarizeSupplyDemand(evidenceInventory, [])
                .filter((row) => (transaction === 'All' || row.transaction === transaction) && (!q || row.location.toLowerCase().includes(q)))
                .slice(0, 5);
              if (rows.length === 0) {
                return <p className="text-[#646D72] dark:text-[#9AA3A8]">No verified commercial supply groups match the current filters.</p>;
              }
              return rows.map((row) => (
                <div key={`${row.location}-${row.transaction}`} className="flex justify-between gap-2 py-1 border-b border-[#F4F2EE] dark:border-[#232A30] last:border-0">
                  <span className="truncate">{row.location} · {row.transaction}</span>
                  <span className="font-mono-num font-medium shrink-0">
                    {row.verifiedSupplyCount} supply · demand unavailable
                  </span>
                </div>
              ));
            })()}
          </div>
        </div>
      </section>}
      {canUseMarketingGenerator && <TlcMarketingGeneratorPanel />}
    </div>
  );
};

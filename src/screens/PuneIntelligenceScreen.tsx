import React, { useState } from 'react';
import {
  calculateEscalatedRent,
  calculateGrossYield,
  calculateNetRoi,
  formatIndianCurrency,
  formatIndianCurrencyFull,
} from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';

export const PuneIntelligenceScreen: React.FC = () => {
  const { microMarkets, metroStations } = useTlcStore();

  const [tab, setTab] = useState<'markets' | 'metro' | 'roi'>('markets');
  const [regionFilter, setRegionFilter] = useState<'All' | 'East' | 'West' | 'North' | 'Central'>(
    'All'
  );

  // ROI Calculator state
  const [purchasePrice, setPurchasePrice] = useState('50000000'); // 5 Cr
  const [monthlyRent, setMonthlyRent] = useState('295000');
  const [monthlyMaint, setMonthlyMaint] = useState('12000');
  const [escalationPct, setEscalationPct] = useState('15');

  const priceNum = Number(purchasePrice) || 0;
  const rentNum = Number(monthlyRent) || 0;
  const maintNum = Number(monthlyMaint) || 0;
  const escNum = Number(escalationPct) || 0;

  const grossYield = calculateGrossYield(rentNum, priceNum);
  const netRoi = calculateNetRoi(rentNum, maintNum, 0, priceNum);
  const year4Rent = calculateEscalatedRent(rentNum, escNum, 1);
  const year7Rent = calculateEscalatedRent(rentNum, escNum, 2);

  const visibleMarkets = microMarkets.filter(
    (m) => regionFilter === 'All' || m.region === regionFilter
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
          <button
            type="button"
            onClick={() => setTab('markets')}
            className={`px-3 py-1 rounded-md text-xs font-medium ${
              tab === 'markets'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Micro-Market Benchmarks ({microMarkets.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('metro')}
            className={`px-3 py-1 rounded-md text-xs font-medium ${
              tab === 'metro'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Pune Metro Network ({metroStations.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('roi')}
            className={`px-3 py-1 rounded-md text-xs font-medium ${
              tab === 'roi'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Investment Yield &amp; ROI
          </button>
        </div>

        {tab === 'markets' && (
          <div className="flex items-center gap-1 text-xs">
            {(['All', 'East', 'West', 'North', 'Central'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRegionFilter(r)}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  regionFilter === r
                    ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                    : 'text-[#646D72] dark:text-[#9AA3A8] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'markets' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleMarkets.map((m) => (
            <article
              key={m.id}
              className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between text-[#646D72] dark:text-[#9AA3A8]">
                <span>{m.region} Pune</span>
                <span className="font-mono-num font-semibold text-[#16A34A]">
                  Yield {m.yieldRange}
                </span>
              </div>
              <h3 className="text-base font-bold">{m.name}</h3>
              <p className="text-[#525A5F] dark:text-[#A5AEB4] leading-relaxed">
                {m.growthDriver}
              </p>
              <div className="grid grid-cols-2 gap-2 py-2.5 border-y border-[#F0EDE7] dark:border-[#232A30]">
                <div>
                  <div className="text-[#646D72] dark:text-[#9AA3A8]">Commercial Rent / Sale</div>
                  <div className="font-mono-num font-semibold mt-0.5">
                    ₹{m.avgCommercialRentPsf}/sf · ₹{m.avgCommercialSalePsf.toLocaleString('en-IN')}/sf
                  </div>
                </div>
                <div>
                  <div className="text-[#646D72] dark:text-[#9AA3A8]">Residential Rent / Sale</div>
                  <div className="font-mono-num font-semibold mt-0.5">
                    ₹{m.avgResidentialRentPsf}/sf · ₹{m.avgResidentialSalePsf.toLocaleString('en-IN')}/sf
                  </div>
                </div>
              </div>
              <div className="text-[#646D72] dark:text-[#9AA3A8]">
                <strong className="text-[#202629] dark:text-[#F5F5F2]">Key Hubs:</strong>{' '}
                {m.keyHubs.join(' · ')}
              </div>
            </article>
          ))}
        </div>
      )}

      {tab === 'metro' && (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-x-auto">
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
        </div>
      )}

      {tab === 'roi' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4 text-xs">
            <h3 className="text-base font-semibold">Pre-Leased Yield &amp; ROI Simulator</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Acquisition Price (INR)</label>
                <input
                  type="number"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
                <div className="mt-1 text-[#646D72] font-mono-num">
                  {formatIndianCurrency(priceNum)}
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Monthly Rent (INR)</label>
                <input
                  type="number"
                  value={monthlyRent}
                  onChange={(e) => setMonthlyRent(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
                <div className="mt-1 text-[#646D72] font-mono-num">
                  {formatIndianCurrency(rentNum, true)}
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Owner Monthly Expenses (INR)</label>
                <input
                  type="number"
                  value={monthlyMaint}
                  onChange={(e) => setMonthlyMaint(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Escalation % (per 3-yr block)</label>
                <input
                  type="number"
                  value={escalationPct}
                  onChange={(e) => setEscalationPct(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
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
                  {grossYield ? `${grossYield.toFixed(2)}%` : '0.00%'}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F8F7F4] dark:bg-[#121619]">
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Net ROI (Post-Maint)</div>
                <div className="mt-1 text-2xl font-bold font-mono-num">
                  {netRoi ? `${netRoi.toFixed(2)}%` : '0.00%'}
                </div>
              </div>
            </div>

            <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
              <div className="flex justify-between py-2">
                <span className="text-[#646D72] dark:text-[#9AA3A8]">Annual Gross Rental</span>
                <span className="font-mono-num font-semibold">
                  {formatIndianCurrencyFull(rentNum * 12)}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-[#646D72] dark:text-[#9AA3A8]">
                  Escalated Rent (Period 2, +{escNum}%)
                </span>
                <span className="font-mono-num font-semibold">
                  {formatIndianCurrency(year4Rent, true)}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-[#646D72] dark:text-[#9AA3A8]">
                  Escalated Rent (Period 3, +{escNum}%)
                </span>
                <span className="font-mono-num font-semibold">
                  {formatIndianCurrency(year7Rent, true)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

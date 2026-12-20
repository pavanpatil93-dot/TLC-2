import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { AreaRateBasis, InventoryTab, PropertyItem } from '../types/tlc';
import {
  calculateGrossYield,
  calculateLoadingPercentage,
  calculateRateForBasis,
  formatIndianCurrency,
  formatIndianCurrencyFull,
  formatNumber,
  formatRateValue,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';

interface FinancialYieldBreakdownProps {
  property: PropertyItem;
  initialAreaBasis?: AreaRateBasis;
  isStaff?: boolean;
}

export const FinancialYieldBreakdown: React.FC<FinancialYieldBreakdownProps> = ({
  property,
  initialAreaBasis = AreaRateBasis.CARPET,
  isStaff = false,
}) => {
  const isRental = isRentalTab(property.tab);
  const lockCommercialToBuiltUp = property.portfolio === 'Commercial';
  const hasBuiltUp =
    property.builtUpAreaSqFt != null &&
    Number.isFinite(property.builtUpAreaSqFt) &&
    property.builtUpAreaSqFt > 0;
  const hasCarpet = Number.isFinite(property.carpetAreaSqFt) && property.carpetAreaSqFt > 0;

  const [selectedBasis, setSelectedBasis] = useState<AreaRateBasis>(
    lockCommercialToBuiltUp ? AreaRateBasis.BUILT_UP : initialAreaBasis
  );

  const effectiveBasis = lockCommercialToBuiltUp
    ? AreaRateBasis.BUILT_UP
    : !hasBuiltUp && selectedBasis === AreaRateBasis.BUILT_UP
      ? AreaRateBasis.CARPET
      : selectedBasis;

  const amount = primaryAmountForProperty(property);
  const rate = calculateRateForBasis(property, effectiveBasis);
  const loadingPct = calculateLoadingPercentage(property.carpetAreaSqFt, property.builtUpAreaSqFt);
  const calculatedYield = property.tab === InventoryTab.PRE_LEASED && property.rent && property.priceSale
    ? calculateGrossYield(property.rent, property.priceSale) : null;
  const computedYield = property.tab === InventoryTab.PRE_LEASED ? calculatedYield ?? property.roiPercent : null;

  const annualRent =
    property.rent && property.rent > 0
      ? property.rent * 12
      : isRental && amount > 0
        ? amount * 12
        : null;

  const commercialBreakdownRows: { label: string; value: string; highlight?: boolean }[] = [];
  if (annualRent && annualRent > 0) {
    commercialBreakdownRows.push({
      label: property.tab === InventoryTab.PRE_LEASED ? 'Annual Rental Income' : 'Annualized Rent Outflow',
      value: formatIndianCurrency(annualRent, false),
    });
  }
  if (computedYield != null && computedYield > 0) {
    commercialBreakdownRows.push({
      label: calculatedYield != null ? 'Indicative gross rental yield' : 'Reported yield (unverified basis)',
      value: `${computedYield.toFixed(2)}% p.a.`,
      highlight: true,
    });
  }
  if (property.depositText || (property.deposit != null && property.deposit > 0)) {
    commercialBreakdownRows.push({
      label: 'Security Deposit',
      value: property.depositText?.trim() || formatIndianCurrency(property.deposit || 0, false),
    });
  }
  if (property.escalationText) {
    commercialBreakdownRows.push({ label: 'Escalation', value: property.escalationText });
  }
  if (property.lockInMonths != null && property.lockInMonths > 0) {
    commercialBreakdownRows.push({ label: 'Lock-in Period', value: `${property.lockInMonths} Months` });
  }
  if (property.leaseTenureMonths != null && property.leaseTenureMonths > 0) {
    commercialBreakdownRows.push({
      label: 'Lease Tenure',
      value: `${property.leaseTenureMonths} Months`,
    });
  }
  if (property.maintenanceText) {
    commercialBreakdownRows.push({ label: 'CAM / Maintenance', value: property.maintenanceText });
  }
  if (property.tenantName) {
    commercialBreakdownRows.push({ label: 'Sitting Tenant', value: property.tenantName });
  }
  if (property.agreementValue != null && property.agreementValue > 0) {
    commercialBreakdownRows.push({
      label: 'Agreement Value',
      value: formatIndianCurrency(property.agreementValue, false),
    });
  }
  if (property.stampDutyPercent != null && property.stampDutyPercent > 0) {
    commercialBreakdownRows.push({
      label: 'Stamp Duty',
      value: `${property.stampDutyPercent}%`,
    });
  }
  if (property.gstApplicable != null) {
    commercialBreakdownRows.push({
      label: 'GST',
      value: !property.gstApplicable
        ? 'Not Applicable'
        : property.gstIncluded === true
          ? 'Applicable (Included in Asking Amount)'
          : property.gstIncluded === false
            ? 'Applicable (Extra / Plus GST)'
            : 'Applicable (Inclusion Not Confirmed)',
    });
  }

  return (
    <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECE9E3] dark:border-[#252C32] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Pricing, Rate Per Sq.Ft. &amp; Yield Breakdown
          </h2>
          <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            Indicative calculations using recorded asking amounts and areas
          </p>
        </div>

        {/* Rate Basis Toggle */}
        {lockCommercialToBuiltUp || hasBuiltUp ? (
          lockCommercialToBuiltUp ? (
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
              <Lock className="w-3 h-3 text-[#E96932]" />
              <span>Commercial rates use built-up area only</span>
            </div>
          ) : (
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] text-[11px]">
              {([AreaRateBasis.CARPET, AreaRateBasis.BUILT_UP] as const).map((basis) => (
                <button
                  key={basis}
                  type="button"
                  onClick={() => setSelectedBasis(basis)}
                  aria-pressed={effectiveBasis === basis}
                  className={`min-h-11 px-2.5 rounded-md font-semibold transition-colors ${
                    effectiveBasis === basis
                      ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {basis} Rate
                </button>
              ))}
            </div>
          )
        ) : null}
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#ECE9E3] dark:divide-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]">
        <div className="min-w-0 p-3 sm:p-4 break-words">
          <div className="text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
            {isRental ? 'Expected Monthly Rent' : 'Asking Price'}
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
            {amount > 0 ? formatIndianCurrency(amount, isRental) : 'On Request'}
          </div>
          {amount > 0 && (
            <div className="mt-0.5 text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
              {formatIndianCurrencyFull(amount)}
            </div>
          )}
        </div>

        <div className="min-w-0 p-3 sm:p-4 break-words">
          <div className="text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
            Rate ({effectiveBasis})
          </div>
          <div className="mt-1 text-lg font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
            {rate != null ? formatRateValue(rate) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            {rate != null ? (isRental ? 'per sq.ft. / month' : 'per sq.ft.') : 'Area or price unavailable'}
          </div>
        </div>

        <div className="min-w-0 p-3 sm:p-4 break-words">
          <div className="text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
            Carpet Area
          </div>
          <div className="mt-1 text-lg font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
            {hasCarpet ? `${formatNumber(property.carpetAreaSqFt)} sq.ft.` : '—'}
          </div>
          {isStaff && loadingPct != null && (
            <div className="mt-0.5 text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
              +{loadingPct.toFixed(1)}% internal loading
            </div>
          )}
        </div>

        <div className="min-w-0 p-3 sm:p-4 break-words">
          <div className="text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
            {property.saleableAreaSqFt ? 'Built-up / Saleable' : 'Built-up Area'}
          </div>
          <div className="mt-1 text-lg font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
            {hasBuiltUp ? `${formatNumber(property.builtUpAreaSqFt)} sq.ft.` : '—'}
          </div>
          {property.saleableAreaSqFt != null && property.saleableAreaSqFt > 0 && (
            <div className="mt-0.5 text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
              Saleable: {formatNumber(property.saleableAreaSqFt)} sq.ft.
            </div>
          )}
        </div>
      </div>

      {/* Commercial Terms & Yield Breakdown */}
      {commercialBreakdownRows.length > 0 && (
        <div className="px-4 sm:px-5 py-3.5 border-t border-[#ECE9E3] dark:border-[#252C32] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
          {commercialBreakdownRows.map((item) => (
            <div key={item.label} className="min-w-0 break-words space-y-0.5">
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{item.label}</div>
              <div
                className={`font-mono-num font-semibold ${
                  item.highlight
                    ? 'text-[#15803D] dark:text-[#4ADE80]'
                    : 'text-[#202629] dark:text-[#F5F5F2]'
                }`}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>
      )}
      {computedYield != null && computedYield > 0 && <p className="px-3 sm:px-5 py-3 border-t border-[#ECE9E3] dark:border-[#252C32] text-xs text-[#646D72] dark:text-[#9AA3A8]">Yield is indicative, not guaranteed. Calculated gross yield uses annual rent divided by asking sale price, excluding acquisition costs, vacancy, tax and maintenance.</p>}
    </section>
  );
};

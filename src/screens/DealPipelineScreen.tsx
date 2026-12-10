import React, { useState } from 'react';
import { FileText, Plus, Printer, X } from 'lucide-react';
import { CrmDealItem, CrmDealStage } from '../types/tlc';
import { BrokerageMath, formatIndianCurrency, formatIndianCurrencyFull } from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';

const STAGES: CrmDealStage[] = [
  'LOI / Token',
  'Draft Agreement',
  'Registration',
  'Brokerage Billed',
  'Commission Collected',
];

export const DealPipelineScreen: React.FC = () => {
  const { deals, updateDealStage, upsertDeal, currentEmployee } = useTlcStore();

  const [loiDeal, setLoiDeal] = useState<CrmDealItem | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const [clientName, setClientName] = useState('');
  const [propertyCode, setPropertyCode] = useState('');
  const [projectName, setProjectName] = useState('');
  const [location, setLocation] = useState('Kharadi');
  const [transaction, setTransaction] = useState<'Lease' | 'Sale'>('Lease');
  const [dealValue, setDealValue] = useState('');
  const [brokerageAmount, setBrokerageAmount] = useState('');

  const totalBrokerage = deals.reduce((sum, d) => sum + d.brokerageAmount, 0);
  const collected = deals
    .filter((d) => d.stage === 'Commission Collected')
    .reduce((sum, d) => sum + d.brokerageAmount, 0);

  const handleCreateDeal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !projectName.trim()) return;
    const val = Number(dealValue) || 0;
    const brok = Number(brokerageAmount) || (transaction === 'Lease' ? val : val * 0.02);
    upsertDeal({
      id: `DEAL-${Date.now().toString().slice(-4)}`,
      clientName: clientName.trim(),
      propertyCode: propertyCode.trim().toUpperCase() || 'TLC-NEW',
      projectName: projectName.trim(),
      location: location.trim(),
      transaction,
      dealValue: val,
      brokerageAmount: Math.round(brok),
      gstIncluded: true,
      stage: 'LOI / Token',
      expectedCloseDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      ownerName: 'Owner Desk',
      assignedTo: currentEmployee.name,
      notes: 'Created from Deal Pipeline board.',
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    setClientName('');
    setPropertyCode('');
    setProjectName('');
    setDealValue('');
    setBrokerageAmount('');
    setAddOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Header Metrics */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-6 text-xs">
          <div>
            <div className="text-[#646D72] dark:text-[#9AA3A8]">Active Deals</div>
            <div className="text-lg font-bold font-mono-num">{deals.length}</div>
          </div>
          <div>
            <div className="text-[#646D72] dark:text-[#9AA3A8]">Pipeline Brokerage</div>
            <div className="text-lg font-bold font-mono-num">
              {formatIndianCurrency(totalBrokerage)}
            </div>
          </div>
          <div>
            <div className="text-[#646D72] dark:text-[#9AA3A8]">Collected Commission</div>
            <div className="text-lg font-bold font-mono-num text-[#16A34A]">
              {formatIndianCurrency(collected)}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Deal</span>
        </button>
      </div>

      {/* 5-Stage Pipeline Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-3 no-print">
        {STAGES.map((stage) => {
          const stageDeals = deals.filter((d) => d.stage === stage);
          return (
            <div
              key={stage}
              className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE]/60 dark:bg-[#14191D] p-3 space-y-2.5 min-h-[320px]"
            >
              <div className="flex items-center justify-between text-xs pb-2 border-b border-[#E6E3DD] dark:border-[#272E34]">
                <span className="font-semibold">{stage}</span>
                <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                  {stageDeals.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {stageDeals.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      <span>{d.propertyCode}</span>
                      <span>{d.transaction}</span>
                    </div>
                    <div>
                      <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {d.clientName}
                      </div>
                      <div className="text-[#525A5F] dark:text-[#A5AEB4]">
                        {d.projectName} · {d.location}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-[#F0EDE7] dark:border-[#232A30] flex items-center justify-between">
                      <span className="text-[#646D72] dark:text-[#9AA3A8]">Brokerage</span>
                      <span className="font-mono-num font-semibold">
                        {formatIndianCurrency(d.brokerageAmount)}
                      </span>
                    </div>

                    <select
                      value={d.stage}
                      onChange={(e) => updateDealStage(d.id, e.target.value as CrmDealStage)}
                      aria-label={`Change stage for ${d.clientName}`}
                      className="w-full rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1 text-[11px]"
                    >
                      {STAGES.map((s) => (
                        <option key={s} value={s}>
                          Move to: {s}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setLoiDeal(d)}
                      className="w-full inline-flex items-center justify-center gap-1 py-1.5 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-[11px] font-medium"
                    >
                      <FileText className="w-3 h-3" />
                      <span>LOI / Deal Sheet</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Printable LOI Preview Modal */}
      {loiDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 no-print"
            onClick={() => setLoiDeal(null)}
          />
          <div className="relative z-10 w-full max-w-2xl rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 sm:p-8 space-y-5 text-xs">
            <div className="flex items-start justify-between pb-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <div className="text-sm font-bold">THE LEASING COMPANY — LETTER OF INTENT SUMMARY</div>
                <div className="text-[#646D72] dark:text-[#9AA3A8] font-mono-num mt-0.5">
                  Ref: {loiDeal.id} · Date: {loiDeal.updatedAt}
                </div>
              </div>
              <div className="flex items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLoiDeal(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 leading-relaxed">
              <div>
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Lessee / Buyer</div>
                <div className="font-semibold text-sm">{loiDeal.clientName}</div>
              </div>
              <div>
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Lessor / Seller</div>
                <div className="font-semibold text-sm">{loiDeal.ownerName}</div>
              </div>
              <div>
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Premises</div>
                <div className="font-semibold">
                  {loiDeal.projectName} ({loiDeal.propertyCode}) · {loiDeal.location}, Pune
                </div>
              </div>
              <div>
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Transaction Type</div>
                <div className="font-semibold">{loiDeal.transaction}</div>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] space-y-2">
              <div className="flex justify-between">
                <span>
                  {loiDeal.transaction === 'Lease' ? 'Agreed Monthly Rent' : 'Agreed Consideration'}
                </span>
                <span className="font-mono-num font-bold">
                  {formatIndianCurrencyFull(loiDeal.dealValue)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Advisory Brokerage (excl. GST)</span>
                <span className="font-mono-num font-semibold">
                  {formatIndianCurrencyFull(loiDeal.brokerageAmount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>GST @ 18%</span>
                <span className="font-mono-num">
                  {formatIndianCurrencyFull(
                    BrokerageMath.gstOnBrokerage(loiDeal.brokerageAmount, loiDeal.gstIncluded)
                  )}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E6E3DD] dark:border-[#272E34] font-bold">
                <span>Total Brokerage Payable</span>
                <span className="font-mono-num">
                  {formatIndianCurrencyFull(
                    BrokerageMath.totalWithGst(loiDeal.brokerageAmount, loiDeal.gstIncluded)
                  )}
                </span>
              </div>
            </div>

            <div className="text-[#525A5F] dark:text-[#A5AEB4]">
              <strong>Commercial Terms &amp; Notes:</strong> {loiDeal.notes}
            </div>
          </div>
        </div>
      )}

      {/* New Deal Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="fixed inset-0 bg-black/45" onClick={() => setAddOpen(false)} />
          <form
            onSubmit={handleCreateDeal}
            className="relative z-10 w-full max-w-md rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h3 className="text-base font-bold">Add Deal to Pipeline</h3>
              <button type="button" onClick={() => setAddOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-medium mb-1">Client Name *</label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Property Code</label>
                <input
                  type="text"
                  placeholder="e.g. LO-028"
                  value={propertyCode}
                  onChange={(e) => setPropertyCode(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Transaction</label>
                <select
                  value={transaction}
                  onChange={(e) => setTransaction(e.target.value as 'Lease' | 'Sale')}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="Lease">Lease</option>
                  <option value="Sale">Sale</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Project / Building *</label>
                <input
                  type="text"
                  required
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Location</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">
                  {transaction === 'Lease' ? 'Monthly Rent (INR)' : 'Sale Value (INR)'}
                </label>
                <input
                  type="number"
                  required
                  value={dealValue}
                  onChange={(e) => setDealValue(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Brokerage (INR)</label>
                <input
                  type="number"
                  placeholder="Auto if blank"
                  value={brokerageAmount}
                  onChange={(e) => setBrokerageAmount(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
              >
                Create Deal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

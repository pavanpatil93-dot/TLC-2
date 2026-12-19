import React, { useEffect, useState } from 'react';
import { FileText, Plus, Printer, X } from 'lucide-react';
import { CrmDealItem, CrmDealStage } from '../types/tlc';
import { BrokerageMath, formatIndianCurrency, formatIndianCurrencyFull } from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';
import { calculateJointBrokerSplit, summarizeBrokerageLedger, validateBrokerageReceipt } from '../utils/brokerageLedger';
import { tlcApi } from '../lib/apiClient';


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
  const [receiptDealId, setReceiptDealId] = useState<string | null>(null);
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptReference, setReceiptReference] = useState('');
  const [receiptDate, setReceiptDate] = useState('');
  const [receiptError, setReceiptError] = useState('');
  const [ledgerError, setLedgerError] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const [clientName, setClientName] = useState('');
  const [propertyCode, setPropertyCode] = useState('');
  const [projectName, setProjectName] = useState('');
  const [location, setLocation] = useState('Kharadi');
  const [transaction, setTransaction] = useState<'Lease' | 'Sale'>('Lease');
  const [dealValue, setDealValue] = useState('');
  const [brokerageAmount, setBrokerageAmount] = useState('');
  const [applyGst, setApplyGst] = useState(false);
  const [isJointDeal, setIsJointDeal] = useState(false);
  const [coBrokerName, setCoBrokerName] = useState('');
  const [approvedExpenses, setApprovedExpenses] = useState('');
  const [hasExternalReferral, setHasExternalReferral] = useState(false);
  const [closeDate, setCloseDate] = useState('');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<CrmDealStage | 'All'>('All');
  const visibleDeals = deals.filter((d) => (stageFilter === 'All' || d.stage === stageFilter) && `${d.clientName} ${d.projectName} ${d.propertyCode} ${d.assignedTo}`.toLowerCase().includes(search.trim().toLowerCase()));
  const activeDeals = deals.filter((d) => d.stage !== 'Commission Collected');

  useEffect(() => {
    let active = true;
    tlcApi.listCrmDeals().then((res) => {
      if (!active) return;
      if (res.ok && Array.isArray(res.data?.deals)) {
        setLedgerError('');
        for (const d of res.data.deals) upsertDeal(d);
      } else if (res.status === 503) {
        setLedgerError(res.message || 'Persistent brokerage ledger database table is pending migration.');
      }
    }).catch(() => {
      // Offline or unauthenticated session; keep local store state
    });
    return () => { active = false; };
  }, [upsertDeal]);

  const ledger = summarizeBrokerageLedger(deals);
  const receiptDeal = deals.find((deal) => deal.id === receiptDealId) ?? null;
  const recordReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptDeal) return;
    const validation = validateBrokerageReceipt(receiptDeal, { amount: Number(receiptAmount), receivedAt: receiptDate, reference: receiptReference });
    if (!validation.ok) { setReceiptError(validation.error); return; }
    try {
      const res = await tlcApi.recordCrmDealReceipt(receiptDeal.id, {
        amount: Number(receiptAmount),
        receivedAt: receiptDate,
        reference: receiptReference.trim(),
      });
      if (!res.ok || !res.data?.deal) {
        setReceiptError(res.message || 'Failed to save receipt on server.');
        return;
      }
      upsertDeal(res.data.deal);
    } catch {
      setReceiptError('Network error: receipt was not saved.');
      return;
    }
    setReceiptDealId(null);
    setReceiptError(''); setReceiptAmount(''); setReceiptReference(''); setReceiptDate('');
  };

  const handleCreateDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !projectName.trim()) return;
    const val = Number(dealValue);
    const brok = Number(brokerageAmount);
    if (!dealValue.trim() || !brokerageAmount.trim() || !Number.isFinite(val) || val <= 0 || !Number.isFinite(brok) || brok <= 0 || !closeDate) return;
    setLedgerError('');
    const expensesNum = approvedExpenses.trim() ? Number(approvedExpenses) : 0;
    if (!Number.isFinite(expensesNum) || expensesNum < 0 || expensesNum > brok) {
      setLedgerError('Approved expenses must be between 0 and agreed brokerage.');
      return;
    }
    const payload = {
      clientName: clientName.trim(),
      propertyCode: propertyCode.trim().toUpperCase() || 'TLC-NEW',
      projectName: projectName.trim(),
      location: location.trim(),
      transaction,
      dealValue: val,
      brokerageAmount: brok,
      gstIncluded: applyGst,
      isJointDeal,
      coBrokerName: isJointDeal ? coBrokerName.trim() || undefined : undefined,
      approvedExpenses: expensesNum,
      hasExternalReferral,
      stage: 'LOI / Token' as CrmDealStage,
      expectedCloseDate: closeDate,
      ownerName: 'Owner Desk',
      assignedTo: currentEmployee.name,
      notes: 'Created from Deal Pipeline board.',
    };
    try {
      const res = await tlcApi.createCrmDeal(payload);
      if (!res.ok || !res.data?.deal) {
        setLedgerError(res.message || 'Deal was not saved: persistent ledger storage unavailable.');
        return;
      }
      upsertDeal(res.data.deal);
    } catch {
      setLedgerError('Network error: deal was not saved.');
      return;
    }
    setClientName('');
    setPropertyCode('');
    setProjectName('');
    setDealValue('');
    setBrokerageAmount('');
    setApplyGst(false);
    setIsJointDeal(false);
    setCoBrokerName('');
    setApprovedExpenses('');
    setHasExternalReferral(false);
    setCloseDate('');
    setAddOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Header Metrics */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-6 text-xs">
          <div>
            <div className="text-[#646D72] dark:text-[#9AA3A8]">Active Deals</div>
            <div className="text-lg font-bold font-mono-num">{activeDeals.length}</div>
          </div>
          <div>
            <div className="text-[#646D72] dark:text-[#9AA3A8]">Total agreed brokerage payable</div>
            <div className="text-lg font-bold font-mono-num">
              {formatIndianCurrency(ledger.totalDue)}
            </div>
          </div>
          <div>
            <div className="text-[#646D72] dark:text-[#9AA3A8]">Recorded receipts (incl. applicable GST)</div>
            <div className="text-lg font-bold font-mono-num text-[#16A34A]">
              {formatIndianCurrency(ledger.received)}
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

      {ledgerError && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3.5 py-2.5 text-xs text-[#92400E] dark:text-[#FCD34D] no-print">
          {ledgerError}
        </div>
      )}
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] no-print">Receipts are manually entered records, not independently bank-verified. Outstanding: {formatIndianCurrency(ledger.outstanding)}. Unreconciled legacy deals: {ledger.unreconciledDeals}. Stage changes do not record receipts.</p>
      <div className="flex flex-wrap gap-2 no-print"><input aria-label="Search deals" type="search" placeholder="Client, project, property code, assignee" value={search} onChange={(e) => setSearch(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm" /><select aria-label="Filter deal stage" value={stageFilter} onChange={(e) => setStageFilter(e.target.value as typeof stageFilter)} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2 text-xs"><option value="All">All stages</option>{STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}</select><span role="status" className="self-center text-xs">{visibleDeals.length} deals</span></div>
      {/* 5-Stage Pipeline Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-5 gap-3 no-print">
        {STAGES.filter((stage) => stageFilter === 'All' || stage === stageFilter).map((stage) => {
          const stageDeals = visibleDeals.filter((d) => d.stage === stage);
          return (
            <div
              key={stage}
              className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE]/60 dark:bg-[#14191D] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between text-xs pb-2 border-b border-[#E6E3DD] dark:border-[#272E34]">
                <span className="font-semibold">{stage}</span>
                <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                  {stageDeals.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {stageDeals.length === 0 && <p className="py-3 text-xs text-[#646D72] dark:text-[#9AA3A8]">No deals in this stage.</p>}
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
                      <div className="mt-1 text-[#646D72] dark:text-[#9AA3A8]">Assigned: {d.assignedTo || 'Unassigned'} · Close: {d.expectedCloseDate || 'Not set'}</div>
                      <div className="mt-1 font-medium">{d.transaction === 'Lease' ? 'Monthly rent' : 'Sale value'}: {formatIndianCurrencyFull(d.dealValue)}</div>
                    </div>
                    <div className="pt-2 border-t border-[#F0EDE7] dark:border-[#232A30] flex items-center justify-between">
                      <span className="text-[#646D72] dark:text-[#9AA3A8]">Brokerage</span>
                      <span className="font-mono-num font-semibold">
                        {formatIndianCurrency(d.brokerageAmount)}
                      </span>
                    </div>

                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Recorded receipts: {formatIndianCurrency(summarizeBrokerageLedger([d]).received)} · Outstanding: {formatIndianCurrency(summarizeBrokerageLedger([d]).outstanding)}</div>
                    {(() => {
                      const split = d.commissionSplit ?? calculateJointBrokerSplit(d);
                      if (!split.isJointDeal && !split.hasExternalReferral && split.approvedExpenses <= 0) return null;
                      return (
                        <div className="rounded-md bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1.5 text-[11px] space-y-0.5 text-[#525A5F] dark:text-[#A5AEB4]">
                          {split.isJointDeal && (
                            <div>50:50 Net Split{d.coBrokerName ? ` (${d.coBrokerName})` : ''}: TLC {formatIndianCurrency(split.tlcShare)} · Co-Broker {formatIndianCurrency(split.coBrokerShare)}</div>
                          )}
                          {split.hasExternalReferral && (
                            <div>External Referral (20% TLC): {formatIndianCurrency(split.externalReferralShare)} · TLC Net: {formatIndianCurrency(split.tlcNetRetained)}</div>
                          )}
                          <div>{split.settlementEligible ? 'Settlement eligible (7 working days)' : 'Settlement pending full collection & closure'}</div>
                        </div>
                      );
                    })()}
                    <button type="button" onClick={() => { setReceiptDealId(d.id); setReceiptError(''); }} className="min-h-11 w-full rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-semibold">Record brokerage receipt</button>
                    <select
                      value={d.stage}
                      onChange={async (e) => {
                        const nextStage = e.target.value as CrmDealStage;
                        try {
                          const res = await tlcApi.updateCrmDealStage(d.id, nextStage);
                          if (res.ok && res.data?.deal) {
                            setLedgerError('');
                            upsertDeal(res.data.deal);
                          } else {
                            setLedgerError(res.message || 'Stage update was not saved on server.');
                          }
                        } catch {
                          setLedgerError('Network error: stage update was not saved.');
                        }
                      }}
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

      {receiptDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 no-print">
          <form onSubmit={recordReceipt} className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5 text-[#202629] shadow-xl">
            <h3 className="text-base font-bold">Record brokerage receipt</h3>
            <p className="text-xs">Enter only confirmed receipt details. Outstanding: {formatIndianCurrency(summarizeBrokerageLedger([receiptDeal]).outstanding)}</p>
            <label className="block text-xs">Received amount (INR)<input required type="number" min="0.01" step="0.01" className="mt-1 min-h-11 w-full rounded-md border p-2" value={receiptAmount} onChange={(e) => setReceiptAmount(e.target.value)} /></label>
            <label className="block text-xs">Receipt date<input required type="date" className="mt-1 min-h-11 w-full rounded-md border p-2" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} /></label>
            <label className="block text-xs">Payment reference<input required maxLength={120} className="mt-1 min-h-11 w-full rounded-md border p-2" value={receiptReference} onChange={(e) => setReceiptReference(e.target.value)} /></label>
            {receiptError && <p role="alert" className="text-xs text-red-700">{receiptError}</p>}
            <div className="flex gap-2"><button type="submit" className="min-h-11 flex-1 rounded-md bg-[#E96932] font-semibold">Save receipt</button><button type="button" onClick={() => setReceiptDealId(null)} className="min-h-11 flex-1 rounded-md border">Cancel</button></div>
          </form>
        </div>
      )}
      {/* Printable LOI Preview Modal */}
      {loiDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 no-print"
            onClick={() => setLoiDeal(null)}
          />
          <div className="relative z-10 w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 sm:p-8 space-y-5 text-xs">
            <div className="flex items-start justify-between pb-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <div className="text-sm font-bold">THE LEASING COMPANY — DRAFT DEAL SUMMARY</div>
                <div className="text-[#646D72] dark:text-[#9AA3A8] font-mono-num mt-0.5">
                  Ref: {loiDeal.id} · Date: {loiDeal.updatedAt}
                </div>
              </div>
              <div className="flex items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 min-h-11 px-3 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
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
                <span>{loiDeal.gstIncluded ? 'GST @ 18% (recorded setting)' : 'GST not added (recorded setting)'}</span>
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
              {(() => {
                const split = loiDeal.commissionSplit ?? calculateJointBrokerSplit(loiDeal);
                if (!split.isJointDeal && !split.hasExternalReferral && split.approvedExpenses <= 0) return null;
                return (
                  <div className="pt-2 border-t border-[#E6E3DD] dark:border-[#272E34] space-y-1 text-[11px]">
                    <div className="flex justify-between"><span>Approved Expenses</span><span className="font-mono-num">{formatIndianCurrencyFull(split.approvedExpenses)}</span></div>
                    <div className="flex justify-between"><span>Net Commission</span><span className="font-mono-num">{formatIndianCurrencyFull(split.netCommission)}</span></div>
                    {split.isJointDeal && <div className="flex justify-between"><span>Joint Split (50:50 Net)</span><span className="font-mono-num">TLC {formatIndianCurrencyFull(split.tlcShare)} / Co-Broker {formatIndianCurrencyFull(split.coBrokerShare)}</span></div>}
                    {split.hasExternalReferral && <div className="flex justify-between"><span>External Referral (20% of TLC)</span><span className="font-mono-num">{formatIndianCurrencyFull(split.externalReferralShare)}</span></div>}
                  </div>
                );
              })()}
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
            className="relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-3 text-xs"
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
                  min="0.01"
                  step="0.01"
                  value={dealValue}
                  onChange={(e) => setDealValue(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Brokerage (INR)</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  placeholder="Enter agreed fee, including 0"
                  value={brokerageAmount}
                  onChange={(e) => setBrokerageAmount(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
            </div>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Enter agreed brokerage before tax. No automatic fee or GST assumption.</p>
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={applyGst} onChange={(e) => setApplyGst(e.target.checked)} /> Add GST at the existing calculator rate (18%)</label>
            <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-2.5 space-y-2">
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={isJointDeal} onChange={(e) => setIsJointDeal(e.target.checked)} /> Joint broker deal (50:50 net split)</label>
              {isJointDeal && (
                <input
                  type="text"
                  placeholder="Co-broker / Partner name"
                  value={coBrokerName}
                  onChange={(e) => setCoBrokerName(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-1.5"
                />
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Approved expenses (INR)"
                  value={approvedExpenses}
                  onChange={(e) => setApprovedExpenses(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-1.5 font-mono-num"
                />
                <label className="flex items-center gap-2"><input type="checkbox" checked={hasExternalReferral} onChange={(e) => setHasExternalReferral(e.target.checked)} /> External referral (20% TLC)</label>
              </div>
            </div>
            <label className="block font-medium">Expected close date *<input type="date" required value={closeDate} onChange={(e) => setCloseDate(e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3" /></label>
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

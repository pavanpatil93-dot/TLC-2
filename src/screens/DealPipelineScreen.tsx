import React, { useEffect, useState } from 'react';
import { FileText, Plus, Printer, X } from 'lucide-react';
import {
  BrokerageCommissionModel,
  ConnectorCommissionSummary,
  CrmDealItem,
  CrmDealStage,
} from '../types/tlc';
import { BrokerageMath, formatIndianCurrency, formatIndianCurrencyFull } from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';
import { summarizeBrokerageLedger, validateBrokerageReceipt } from '../utils/brokerageLedger';
import { tlcApi } from '../lib/apiClient';

interface DealSplitSummary {
  grossBrokerageInr: number;
  approvedExpensesInr: number;
  netDistributableInr: number;
  tlcShareInr: number;
  partnerBrokerShareInr: number;
  externalReferralInr: number;
  tlcNetAfterReferralInr: number;
  eligibleForSettlement: boolean;
  isJointDeal: boolean;
  hasExternalReferral: boolean;
}

type PipelineDeal = CrmDealItem & {
  brokerageSide?: 'Owner' | 'Client' | 'Split';
  isJointDeal?: boolean;
  coBrokerName?: string;
  approvedExpenses?: number;
  hasExternalReferral?: boolean;
  commissionSplit?: DealSplitSummary;
};

const toPaise = (inr: number): number => Math.round((inr + Number.EPSILON) * 100);
const toRupees = (paise: number): number => Math.round(paise) / 100;

function resolveDealSplit(deal: PipelineDeal): DealSplitSummary {
  const isJointDeal = Boolean(deal.isJointDeal) || deal.brokerageSide === 'Split';
  const hasExternalReferral = Boolean(deal.hasExternalReferral);
  if (deal.commissionSplit) {
    return {
      ...deal.commissionSplit,
      isJointDeal,
      hasExternalReferral,
    };
  }
  const grossPaise = toPaise(Math.max(0, Number.isFinite(deal.brokerageAmount) ? deal.brokerageAmount : 0));
  const rawExp = toPaise(Math.max(0, Number.isFinite(deal.approvedExpenses) ? Number(deal.approvedExpenses) : 0));
  const expPaise = Math.min(grossPaise, rawExp);
  const netPaise = grossPaise - expPaise;
  const partnerPaise = isJointDeal ? Math.floor(netPaise / 2) : 0;
  const tlcPaise = netPaise - partnerPaise;
  const extRefPaise = hasExternalReferral ? Math.round(tlcPaise * 0.2) : 0;
  const totalPayablePaise = toPaise(BrokerageMath.totalWithGst(deal.brokerageAmount, deal.gstIncluded));
  const receivedPaise = Array.isArray(deal.payments)
    ? deal.payments.reduce((sum, p) => sum + (Number.isFinite(p.amount) && p.amount > 0 ? toPaise(p.amount) : 0), 0)
    : 0;
  const stageStr = String(deal.stage);
  const eligibleForSettlement =
    (stageStr === 'Commission Collected' || stageStr === 'Closed Won') &&
    Array.isArray(deal.payments) &&
    totalPayablePaise > 0 &&
    receivedPaise >= totalPayablePaise;

  if (stageStr === 'Closed Lost') {
    return {
      grossBrokerageInr: 0,
      approvedExpensesInr: 0,
      netDistributableInr: 0,
      tlcShareInr: 0,
      partnerBrokerShareInr: 0,
      externalReferralInr: 0,
      tlcNetAfterReferralInr: 0,
      eligibleForSettlement: false,
      isJointDeal,
      hasExternalReferral,
    };
  }

  return {
    grossBrokerageInr: toRupees(grossPaise),
    approvedExpensesInr: toRupees(expPaise),
    netDistributableInr: toRupees(netPaise),
    tlcShareInr: toRupees(tlcPaise),
    partnerBrokerShareInr: toRupees(partnerPaise),
    externalReferralInr: toRupees(extRefPaise),
    tlcNetAfterReferralInr: toRupees(tlcPaise - extRefPaise),
    eligibleForSettlement,
    isJointDeal,
    hasExternalReferral,
  };
}

const STAGES: CrmDealStage[] = [
  'LOI / Token',
  'Draft Agreement',
  'Registration',
  'Brokerage Billed',
  'Commission Collected',
];
const ALL_STAGES: CrmDealStage[] = [...STAGES, 'Closed Won', 'Closed Lost'];

export const DealPipelineScreen: React.FC = () => {
  const { deals, upsertDeal, currentEmployee, isStaffSession } = useTlcStore();
  const canViewTlcNetRevenue = Boolean(isStaffSession);
  const canManageDeals = Boolean(isStaffSession);

  const [loiDeal, setLoiDeal] = useState<PipelineDeal | null>(null);
  const [receiptDealId, setReceiptDealId] = useState<string | null>(null);
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptReference, setReceiptReference] = useState('');
  const [receiptDate, setReceiptDate] = useState('');
  const [receiptSide, setReceiptSide] = useState<'Owner' | 'Client'>('Owner');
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
  const [brokerageSide, setBrokerageSide] = useState<'Owner' | 'Client' | 'Split'>('Owner');
  const [commissionModel, setCommissionModel] = useState<BrokerageCommissionModel>('STANDARD');
  const [connectorPercent, setConnectorPercent] = useState('15');
  const [connectorCollectionMode, setConnectorCollectionMode] = useState<'INDIVIDUAL_BROKER' | 'TLC_CENTRALIZED'>('INDIVIDUAL_BROKER');
  const [listingBrokerBrokerage, setListingBrokerBrokerage] = useState('');
  const [cooperatingBrokerBrokerage, setCooperatingBrokerBrokerage] = useState('');
  const [coBrokerName, setCoBrokerName] = useState('');
  const [approvedExpenses, setApprovedExpenses] = useState('');
  const [hasExternalReferral, setHasExternalReferral] = useState(false);
  const [applyGst, setApplyGst] = useState(false);
  const [closeDate, setCloseDate] = useState('');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<CrmDealStage | 'All'>('All');
  const [brokerDeals, setBrokerDeals] = useState<PipelineDeal[] | null>(null);
  const typedDeals = canManageDeals ? (deals as PipelineDeal[]) : (brokerDeals ?? []);
  const visibleDeals = typedDeals.filter((d) => (stageFilter === 'All' || d.stage === stageFilter) && `${d.clientName} ${d.projectName} ${d.propertyCode} ${d.assignedTo}`.toLowerCase().includes(search.trim().toLowerCase()));
  const activeDeals = typedDeals.filter((d) => !['Commission Collected', 'Closed Won', 'Closed Lost'].includes(String(d.stage)));

  useEffect(() => {
    let active = true;
    if (canManageDeals) {
      setBrokerDeals(null);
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
    } else {
      tlcApi.listMyBrokerDeals().then((res) => {
        if (!active) return;
        if (res.ok && Array.isArray(res.data?.deals)) {
          setLedgerError('');
          setBrokerDeals(res.data.deals as PipelineDeal[]);
        } else if (res.status === 503) {
          setBrokerDeals([]);
          setLedgerError(res.message || 'Persistent brokerage ledger database table is pending migration.');
        } else {
          setBrokerDeals([]);
        }
      }).catch(() => {
        if (active) setBrokerDeals([]);
      });
    }
    return () => { active = false; };
  }, [upsertDeal, canManageDeals]);

  const ledger = summarizeBrokerageLedger(typedDeals);
  const receiptDeal = typedDeals.find((deal) => deal.id === receiptDealId) ?? null;
  const openReceiptModal = (deal: PipelineDeal) => {
    setReceiptDealId(deal.id);
    setReceiptSide(deal.brokerageSide === 'Client' ? 'Client' : 'Owner');
    setReceiptError('');
  };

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
        side: receiptSide,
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
    setReceiptError(''); setReceiptAmount(''); setReceiptReference(''); setReceiptDate(''); setReceiptSide('Owner');
  };

  const handleCreateDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !projectName.trim()) {
      setLedgerError('Client name and project / building are required.');
      return;
    }
    const val = Number(dealValue);
    let brok = Number(brokerageAmount);
    if (!dealValue.trim() || !Number.isFinite(val) || val <= 0) {
      setLedgerError('Enter a positive deal value.');
      return;
    }
    const agreedPct = Number(connectorPercent);
    const listingBrok = Number(listingBrokerBrokerage || 0);
    const coopBrok = Number(cooperatingBrokerBrokerage || 0);
    if (commissionModel === 'CONNECTOR_FLEX') {
      if (!Number.isFinite(agreedPct) || agreedPct < 10 || agreedPct > 25) {
        setLedgerError('Agreed TLC Connector % must be between 10% and 25%.');
        return;
      }
      if (!Number.isFinite(listingBrok) || listingBrok < 0 || !Number.isFinite(coopBrok) || coopBrok < 0 || listingBrok + coopBrok <= 0) {
        setLedgerError('Enter valid non-negative listing and cooperating broker brokerage amounts.');
        return;
      }
      if (!brokerageAmount.trim() || !Number.isFinite(brok) || brok <= 0) {
        brok = Math.round(((listingBrok + coopBrok) * agreedPct) / 100);
      }
    }
    if (!Number.isFinite(brok) || brok <= 0) {
      setLedgerError('Enter a positive agreed brokerage amount.');
      return;
    }
    if (!closeDate) {
      setLedgerError('Select an expected close date.');
      return;
    }
    const expensesNum = approvedExpenses.trim() ? Number(approvedExpenses) : 0;
    if (!Number.isFinite(expensesNum) || expensesNum < 0 || expensesNum > brok) {
      setLedgerError('Approved expenses must be between 0 and agreed brokerage.');
      return;
    }
    setLedgerError('');
    const isJointDeal = commissionModel === 'JOINT_50_50' || brokerageSide === 'Split';
    const payload: Record<string, unknown> = {
      clientName: clientName.trim(),
      propertyCode: propertyCode.trim().toUpperCase() || 'TLC-NEW',
      projectName: projectName.trim(),
      location: location.trim(),
      transaction,
      dealValue: val,
      brokerageAmount: brok,
      brokerageSide,
      commissionModel: isJointDeal && commissionModel !== 'CONNECTOR_FLEX' ? 'JOINT_50_50' : commissionModel,
      ...(commissionModel === 'CONNECTOR_FLEX'
        ? {
            connectorTerms: {
              agreedTlcPercent: agreedPct,
              collectionMode: connectorCollectionMode,
              listingBrokerBrokerageInr: listingBrok,
              cooperatingBrokerBrokerageInr: coopBrok,
            },
          }
        : {}),
      isJointDeal,
      coBrokerName: (isJointDeal || commissionModel === 'CONNECTOR_FLEX') ? coBrokerName.trim() || undefined : undefined,
      approvedExpenses: expensesNum,
      hasExternalReferral,
      gstIncluded: applyGst,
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
    setBrokerageSide('Owner');
    setCommissionModel('STANDARD');
    setConnectorPercent('15');
    setConnectorCollectionMode('INDIVIDUAL_BROKER');
    setListingBrokerBrokerage('');
    setCooperatingBrokerBrokerage('');
    setCoBrokerName('');
    setApprovedExpenses('');
    setHasExternalReferral(false);
    setApplyGst(false);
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

        {canManageDeals && (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex min-h-11 items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Deal</span>
          </button>
        )}
      </div>

      {ledgerError && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3.5 py-2.5 text-xs text-[#92400E] dark:text-[#FCD34D] no-print">
          {ledgerError}
        </div>
      )}
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] no-print">Receipts are manually entered records, not independently bank-verified. Outstanding: {formatIndianCurrency(ledger.outstanding)}. Unreconciled legacy deals: {ledger.unreconciledDeals}. Stage changes do not record receipts.</p>
      {!canManageDeals && brokerDeals !== null && typedDeals.length === 0 && !ledgerError && (
        <div role="status" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-4 py-3 text-xs text-[#646D72] dark:text-[#9AA3A8] no-print">
          No deals linked to your broker account yet. Completed or active TLC-attributed transactions appear here with your brokerage split summary.
        </div>
      )}
      <div className="flex flex-wrap gap-2 no-print"><input aria-label="Search deals" type="search" placeholder="Client, project, property code, assignee" value={search} onChange={(e) => setSearch(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]" /><select aria-label="Filter deal stage" value={stageFilter} onChange={(e) => setStageFilter(e.target.value as typeof stageFilter)} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2 text-xs focus-visible:outline-2 focus-visible:outline-[#E96932]"><option value="All">All stages</option>{ALL_STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}</select><span role="status" className="self-center text-xs">{visibleDeals.length} deals</span></div>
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
                {stageDeals.map((d) => {
                  const split = resolveDealSplit(d);
                  return (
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
                      <span className="text-[#646D72] dark:text-[#9AA3A8]">
                        Brokerage{split.isJointDeal ? ' (50:50 Joint Split)' : ''}
                      </span>
                      <span className="font-mono-num font-semibold">
                        {formatIndianCurrency(d.brokerageAmount)}
                      </span>
                    </div>

                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Recorded receipts: {formatIndianCurrency(summarizeBrokerageLedger([d]).received)} · Outstanding: {formatIndianCurrency(summarizeBrokerageLedger([d]).outstanding)}</div>
                    {(split.isJointDeal || split.hasExternalReferral || split.approvedExpensesInr > 0 || Boolean(d.connectorSplit)) && (
                      <div className="rounded-md bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1.5 text-[11px] space-y-1 text-[#525A5F] dark:text-[#A5AEB4]">
                        {d.connectorSplit && (
                          <div className="space-y-1">
                            <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                              TLC Connector ({d.connectorSplit.agreedTlcPercent}% · {d.connectorSplit.collectionMode === 'TLC_CENTRALIZED' ? 'TLC Centralized' : 'Individual Broker'})
                            </div>
                            <div>
                              Listing Receivable: {formatIndianCurrency(d.connectorSplit.listingBrokerReceivableInr)} ({d.connectorSplit.listingBrokerDue ? 'Due now' : d.connectorSplit.listingBrokerCollected ? 'Collected' : 'Pending broker receipt'})
                            </div>
                            <div>
                              Cooperating Receivable: {formatIndianCurrency(d.connectorSplit.cooperatingBrokerReceivableInr)} ({d.connectorSplit.cooperatingBrokerDue ? 'Due now' : d.connectorSplit.cooperatingBrokerCollected ? 'Collected' : 'Pending broker receipt'})
                            </div>
                            {canViewTlcNetRevenue && String(d.stage) !== 'Closed Lost' && (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await tlcApi.updateCrmDealConnectorCollection(d.id, {
                                      listingBrokerCollected: !d.connectorSplit!.listingBrokerCollected,
                                    });
                                    if (res.ok && res.data?.deal) upsertDeal(res.data.deal);
                                    else setLedgerError(res.message || 'Unable to update listing broker collection.');
                                  }}
                                  className="min-h-8 rounded border border-[#DCD8D0] dark:border-[#2F373D] px-2 py-0.5 text-[10px] font-semibold"
                                >
                                  {d.connectorSplit.listingBrokerCollected ? 'Listing Collected ✓' : 'Mark Listing Collected'}
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await tlcApi.updateCrmDealConnectorCollection(d.id, {
                                      cooperatingBrokerCollected: !d.connectorSplit!.cooperatingBrokerCollected,
                                    });
                                    if (res.ok && res.data?.deal) upsertDeal(res.data.deal);
                                    else setLedgerError(res.message || 'Unable to update cooperating broker collection.');
                                  }}
                                  className="min-h-8 rounded border border-[#DCD8D0] dark:border-[#2F373D] px-2 py-0.5 text-[10px] font-semibold"
                                >
                                  {d.connectorSplit.cooperatingBrokerCollected ? 'Co-op Collected ✓' : 'Mark Co-op Collected'}
                                </button>
                              </div>
                            )}
                            <div>Settlement window: {d.connectorSplit.settlementWindowWorkingDays} working days (zero penalties)</div>
                          </div>
                        )}
                        {split.isJointDeal && (
                          <div>50:50 Net Split{d.coBrokerName ? ` (${d.coBrokerName})` : ''}: TLC {formatIndianCurrency(split.tlcShareInr)} · Partner {formatIndianCurrency(split.partnerBrokerShareInr)}</div>
                        )}
                        {split.hasExternalReferral && (
                          <div>
                            External Referral (20% TLC): {formatIndianCurrency(split.externalReferralInr)}
                            {canViewTlcNetRevenue ? ` · TLC Net: ${formatIndianCurrency(split.tlcNetAfterReferralInr)}` : ''}
                          </div>
                        )}
                        {!d.connectorSplit && (
                          <div>{split.eligibleForSettlement ? 'Settlement eligible (7 working days)' : 'Settlement pending full collection & closure'}</div>
                        )}
                      </div>
                    )}
                    {canManageDeals && (
                      <>
                        <button type="button" disabled={String(d.stage) === 'Closed Lost'} onClick={() => openReceiptModal(d)} className="min-h-11 w-full rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-semibold focus-visible:outline-2 focus-visible:outline-[#E96932] disabled:opacity-50">{String(d.stage) === 'Closed Lost' ? 'Receipts locked (Closed Lost)' : 'Record brokerage receipt'}</button>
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
                          className="w-full min-h-11 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1 text-[11px] focus-visible:outline-2 focus-visible:outline-[#E96932]"
                        >
                          {ALL_STAGES.map((s) => (
                            <option key={s} value={s}>
                              Move to: {s}
                            </option>
                          ))}
                        </select>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => setLoiDeal(d)}
                      className="w-full min-h-11 inline-flex items-center justify-center gap-1 py-1.5 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-[11px] font-medium focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    >
                      <FileText className="w-3 h-3" />
                      <span>LOI / Deal Sheet</span>
                    </button>
                  </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Closed Deal Outcomes (Closed Won & Closed Lost) */}
      {visibleDeals.some((d) => d.stage === 'Closed Won' || d.stage === 'Closed Lost') && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE]/60 dark:bg-[#14191D] p-3 space-y-2.5 no-print">
          <div className="flex items-center justify-between text-xs pb-2 border-b border-[#E6E3DD] dark:border-[#272E34]">
            <span className="font-semibold">Closed Deal Outcomes (Closed Won / Closed Lost)</span>
            <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
              {visibleDeals.filter((d) => d.stage === 'Closed Won' || d.stage === 'Closed Lost').length}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {visibleDeals
              .filter((d) => d.stage === 'Closed Won' || d.stage === 'Closed Lost')
              .map((d) => {
                const split = resolveDealSplit(d);
                const isLost = d.stage === 'Closed Lost';
                return (
                  <div
                    key={d.id}
                    className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      <span>{d.propertyCode} · {d.transaction}</span>
                      <span className={`font-semibold ${isLost ? 'text-[#B84514] dark:text-[#F48A5D]' : 'text-[#16A34A]'}`}>
                        {isLost ? 'Closed Lost · No Commission' : 'Closed Won'}
                      </span>
                    </div>
                    <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{d.clientName}</div>
                    <div className="text-[#525A5F] dark:text-[#A5AEB4]">{d.projectName} · {d.location}</div>
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      {isLost
                        ? 'Unsuccessful closure — zero commission and receipts locked.'
                        : `Net: ${formatIndianCurrency(split.netDistributableInr)} · ${split.eligibleForSettlement ? 'Settlement eligible (7 working days)' : 'Settlement pending full collection'}`}
                    </div>
                    {canManageDeals && (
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
                        className="w-full min-h-11 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1 text-[11px]"
                      >
                        {ALL_STAGES.map((s) => (
                          <option key={s} value={s}>Move to: {s}</option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => setLoiDeal(d)}
                      className="w-full min-h-11 inline-flex items-center justify-center gap-1 py-1.5 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-medium"
                    >
                      <FileText className="w-3 h-3" />
                      <span>LOI / Deal Sheet</span>
                    </button>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {receiptDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 no-print">
          <form onSubmit={recordReceipt} className="w-full max-w-sm space-y-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 text-[#202629] dark:text-[#F5F5F2] shadow-xl">
            <h3 className="text-base font-bold">Record brokerage receipt</h3>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Enter only confirmed receipt details. Outstanding: {formatIndianCurrency(summarizeBrokerageLedger([receiptDeal]).outstanding)}</p>
            <label className="block text-xs">Received amount (INR)<input required type="number" min="0.01" step="0.01" className="mt-1 min-h-11 w-full rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2" value={receiptAmount} onChange={(e) => setReceiptAmount(e.target.value)} /></label>
            <label className="block text-xs">Receipt date<input required type="date" className="mt-1 min-h-11 w-full rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} /></label>
            <label className="block text-xs">Payment reference<input required maxLength={120} className="mt-1 min-h-11 w-full rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2" value={receiptReference} onChange={(e) => setReceiptReference(e.target.value)} /></label>
            <label className="block text-xs">Receipt side
              <select value={receiptSide} onChange={(e) => setReceiptSide(e.target.value as 'Owner' | 'Client')} className="mt-1 min-h-11 w-full rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2">
                <option value="Owner">Owner</option>
                <option value="Client">Client</option>
              </select>
            </label>
            {receiptError && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{receiptError}</p>}
            <div className="flex gap-2"><button type="submit" className="min-h-11 flex-1 rounded-md bg-[#E96932] text-[#121619] font-semibold">Save receipt</button><button type="button" onClick={() => setReceiptDealId(null)} className="min-h-11 flex-1 rounded-md border border-[#DCD8D0] dark:border-[#2F373D]">Cancel</button></div>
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
                  aria-label="Close deal sheet"
                  onClick={() => setLoiDeal(null)}
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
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
                const split = resolveDealSplit(loiDeal);
                const conn: ConnectorCommissionSummary | undefined = loiDeal.connectorSplit;
                if (!split.isJointDeal && !split.hasExternalReferral && split.approvedExpensesInr <= 0 && !conn) return null;
                return (
                  <div className="pt-2 border-t border-[#E6E3DD] dark:border-[#272E34] space-y-1 text-[11px] text-[#525A5F] dark:text-[#A5AEB4]">
                    {conn && (
                      <>
                        <div className="flex justify-between font-semibold text-[#202629] dark:text-[#F5F5F2]">
                          <span>TLC Connector Terms ({conn.agreedTlcPercent}%)</span>
                          <span>{conn.collectionMode === 'TLC_CENTRALIZED' ? 'TLC Centralized' : 'Individual Broker'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Listing Broker Receivable</span>
                          <span className="font-mono-num">{formatIndianCurrencyFull(conn.listingBrokerReceivableInr)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Cooperating Broker Receivable</span>
                          <span className="font-mono-num">{formatIndianCurrencyFull(conn.cooperatingBrokerReceivableInr)}</span>
                        </div>
                        <div className="flex justify-between font-semibold">
                          <span>Total TLC Connector Receivable</span>
                          <span className="font-mono-num">{formatIndianCurrencyFull(conn.totalTlcReceivableInr)}</span>
                        </div>
                      </>
                    )}
                    {split.approvedExpensesInr > 0 && (
                      <div className="flex justify-between"><span>Approved Expenses</span><span className="font-mono-num">{formatIndianCurrencyFull(split.approvedExpensesInr)}</span></div>
                    )}
                    {!conn && (
                      <div className="flex justify-between"><span>Net Distributable Commission</span><span className="font-mono-num">{formatIndianCurrencyFull(split.netDistributableInr)}</span></div>
                    )}
                    {split.isJointDeal && (
                      <div className="flex justify-between">
                        <span>Joint Broker Split (50:50 net{loiDeal.coBrokerName ? ` · ${loiDeal.coBrokerName}` : ''})</span>
                        <span className="font-mono-num">TLC {formatIndianCurrencyFull(split.tlcShareInr)} · Partner {formatIndianCurrencyFull(split.partnerBrokerShareInr)}</span>
                      </div>
                    )}
                    {split.hasExternalReferral && (
                      <div className="flex justify-between"><span>External Referral (20% of TLC share)</span><span className="font-mono-num">{formatIndianCurrencyFull(split.externalReferralInr)}</span></div>
                    )}
                    {canViewTlcNetRevenue && (
                      <div className="flex justify-between font-semibold"><span>TLC Net Retained</span><span className="font-mono-num">{formatIndianCurrencyFull(split.tlcNetAfterReferralInr)}</span></div>
                    )}
                    <div className="flex justify-between"><span>Settlement Gate</span><span>{conn ? `${conn.settlementWindowWorkingDays} working days after broker receipt` : split.eligibleForSettlement ? 'Eligible (within 7 working days)' : 'Pending full collection & closure'}</span></div>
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
              <button type="button" aria-label="Close new deal modal" onClick={() => setAddOpen(false)} className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg">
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
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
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
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Transaction</label>
                <select
                  value={transaction}
                  onChange={(e) => setTransaction(e.target.value as 'Lease' | 'Sale')}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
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
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Location</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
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
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Brokerage (INR)</label>
                <input
                  type="number"
                  required={commissionModel !== 'CONNECTOR_FLEX'}
                  min="0"
                  step="0.01"
                  placeholder="Enter agreed fee, including 0"
                  value={brokerageAmount}
                  onChange={(e) => setBrokerageAmount(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
            </div>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Enter agreed brokerage before tax. No automatic fee or GST assumption.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Commission Model</label>
                <select
                  aria-label="Commission model"
                  value={commissionModel}
                  onChange={(e) => {
                    const next = e.target.value as BrokerageCommissionModel;
                    setCommissionModel(next);
                    if (next === 'JOINT_50_50') setBrokerageSide('Split');
                    else if (next === 'STANDARD' && brokerageSide === 'Split') setBrokerageSide('Owner');
                  }}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="STANDARD">Standard TLC Brokerage</option>
                  <option value="JOINT_50_50">Joint Deal (50:50 Net Split)</option>
                  <option value="CONNECTOR_FLEX">TLC Connector (10–25% Flexible)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Brokerage Side / Split</label>
                <select
                  value={brokerageSide}
                  onChange={(e) => {
                    const side = e.target.value as 'Owner' | 'Client' | 'Split';
                    setBrokerageSide(side);
                    if (side === 'Split' && commissionModel === 'STANDARD') setCommissionModel('JOINT_50_50');
                  }}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="Owner">Owner</option>
                  <option value="Client">Client</option>
                  <option value="Split">Split (50:50 Joint Broker)</option>
                </select>
              </div>
            </div>
            {commissionModel === 'CONNECTOR_FLEX' && (
              <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium mb-1">Agreed TLC % (10–25%)</label>
                    <input
                      type="number"
                      min="10"
                      max="25"
                      step="0.5"
                      value={connectorPercent}
                      onChange={(e) => setConnectorPercent(e.target.value)}
                      className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 py-1.5 font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Collection Mode</label>
                    <select
                      aria-label="Connector collection mode"
                      value={connectorCollectionMode}
                      onChange={(e) => setConnectorCollectionMode(e.target.value as 'INDIVIDUAL_BROKER' | 'TLC_CENTRALIZED')}
                      className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 py-1.5"
                    >
                      <option value="INDIVIDUAL_BROKER">Individual Broker</option>
                      <option value="TLC_CENTRALIZED">TLC Centralized</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Listing broker brokerage (INR)"
                    value={listingBrokerBrokerage}
                    onChange={(e) => setListingBrokerBrokerage(e.target.value)}
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 py-1.5 font-mono-num"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Cooperating broker brokerage (INR)"
                    value={cooperatingBrokerBrokerage}
                    onChange={(e) => setCooperatingBrokerBrokerage(e.target.value)}
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 py-1.5 font-mono-num"
                  />
                </div>
              </div>
            )}
            <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-2.5 space-y-2">
              {(brokerageSide === 'Split' || commissionModel === 'CONNECTOR_FLEX') && (
                <input
                  type="text"
                  placeholder="Co-broker / Partner name"
                  value={coBrokerName}
                  onChange={(e) => setCoBrokerName(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-1.5"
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
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-1.5 font-mono-num"
                />
                <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={hasExternalReferral} onChange={(e) => setHasExternalReferral(e.target.checked)} /> External referral (20% TLC)</label>
              </div>
            </div>
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={applyGst} onChange={(e) => setApplyGst(e.target.checked)} /> Add GST at the existing calculator rate (18%)</label>
            <label className="block font-medium">Expected close date *<input type="date" required value={closeDate} onChange={(e) => setCloseDate(e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3" /></label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="min-h-11 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-11 px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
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

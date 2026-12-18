import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CrmDealItem } from '../src/types/tlc';
import { summarizeBrokerageLedger, validateBrokerageReceipt } from '../src/utils/brokerageLedger';
const deal: CrmDealItem = { id:'TEST-1', clientName:'Synthetic', propertyCode:'TEST', projectName:'Synthetic building', location:'Kharadi', transaction:'Lease', dealValue:100000, brokerageAmount:10000, gstIncluded:false, stage:'Commission Collected', expectedCloseDate:'2026-12-20', ownerName:'Synthetic', assignedTo:'Test', notes:'', updatedAt:'2026-12-18' };
test('stage labelled collected does not create fictitious receipt', () => {
  assert.deepEqual(summarizeBrokerageLedger([deal]), { totalDue:10000, received:0, outstanding:10000, unreconciledDeals:1 });
});
test('recorded partial receipt reduces outstanding without stage dependence', () => {
  const d = { ...deal, stage:'LOI / Token' as const, payments:[{id:'P1',receivedAt:'2026-12-18',amount:2500,reference:'TEST-REF',recordedBy:'Test'}] };
  assert.deepEqual(summarizeBrokerageLedger([d]), { totalDue:10000, received:2500, outstanding:7500, unreconciledDeals:0 });
  assert.deepEqual(validateBrokerageReceipt(d, {amount:7501,receivedAt:'2026-12-18',reference:'OTHER'}), {ok:false,error:'Receipt exceeds agreed outstanding brokerage. Reconcile the deal first.'});
  assert.equal(validateBrokerageReceipt(d, {amount:7500,receivedAt:'2026-12-18',reference:'OTHER'}).ok,true);
  assert.equal(validateBrokerageReceipt(d, {amount:100,receivedAt:'2026-12-18',reference:'test-ref'}).ok,false);
});
test('GST payable included, invalid receipts rejected', () => {
  const d = { ...deal, gstIncluded:true, payments:[] };
  assert.equal(summarizeBrokerageLedger([d]).totalDue,11800);
  for (const amount of [0,-1,Number.NaN,Infinity]) assert.equal(validateBrokerageReceipt(d,{amount,receivedAt:'2026-12-18',reference:'ABC'}).ok,false);
  assert.equal(validateBrokerageReceipt(d,{amount:100,receivedAt:'2026-02-30',reference:'ABC'}).ok,false);
  assert.equal(validateBrokerageReceipt(d,{amount:100,receivedAt:'2026-12-18',reference:' '}).ok,false);
});

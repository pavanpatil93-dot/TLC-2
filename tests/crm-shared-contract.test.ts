import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decodeCrmCreate,decodeCrmUpdate,projectCrmReceipt,projectCrmRead} from '../server/crmFoundationHttpContract';
import {assertUniqueJsonMembers} from '../server/crmStrictJson';
const f=JSON.parse(readFileSync(new URL('./fixtures/crm-foundation-contract-v1.json',import.meta.url),'utf8'));
test('shared Android/web fixture commands and receipts match server contract',()=>{
  const id=f.createReceipt.body.receipt.requirementId;
  assert.deepEqual(decodeCrmCreate(f.create.body),f.create.body);
  assert.deepEqual(decodeCrmUpdate(id,f.update.body),{requirementId:id,...f.update.body});
  assert.deepEqual(projectCrmReceipt(f.createReceipt.body.receipt),f.createReceipt.body.receipt);
  assert.deepEqual(projectCrmReceipt(f.updateReceipt.body.receipt,id),f.updateReceipt.body.receipt);
  const {ok,...read}=f.read.body;assert.equal(ok,true);assert.deepEqual(projectCrmRead(read,id),read);
  assert.throws(()=>assertUniqueJsonMembers(f.duplicateRaw),/DUPLICATE_JSON_KEY/);
});

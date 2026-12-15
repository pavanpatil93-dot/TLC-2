import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateSyncSnapshot,recoverSync,beginSync} from '../src/utils/crmSyncOutbox';
const f=JSON.parse(readFileSync(new URL('./fixtures/crm-sync-recovery-v1.json',import.meta.url),'utf8'));
test('portable recovery vectors preserve acknowledged receipt and original operation across epoch',()=>{
  const s=validateSyncSnapshot(f.persisted,f.oldSession.accountId);
  const recovered=recoverSync(s,f.newSession);
  assert.deepEqual(recovered,f.recovered);
  assert.deepEqual(beginSync(recovered,f.newSession,'pending-op').dispatch,f.expectedDispatch);
  assert.deepEqual(recovered.entries[0].receipt,s.entries[0].receipt);
  assert.throws(()=>validateSyncSnapshot(s,f.foreignSession.accountId));
});

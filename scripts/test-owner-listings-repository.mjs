import test from 'node:test';
import assert from 'node:assert/strict';
import { createOwnerListingsRepository } from '../server/ownerListingsRepository.ts';
const commercialTabs = ['Off Lease', 'Off Out', 'Shop Lease', 'Shop Out', 'Pre - Leased'];
test('query has exact account, portfolio and tab predicates; bound arguments only', async () => {
  const input = "A' OR 1=1 --";
  const repo = createOwnerListingsRepository(async (sql, params) => {
    assert.match(sql, /WHERE payload->>'submittedById' = \$1/);
    assert.match(sql, /AND payload->>'portfolio' = 'Commercial'/);
    assert.match(sql, /AND payload->>'tab' = ANY\(\$2::text\[\]\)/);
    assert.ok(!sql.includes(input)); assert.deepEqual(params,[input,commercialTabs]);
    assert.match(sql,/^SELECT\b/); return [];
  });
  assert.deepEqual(await repo.listOwnerProperties(input),[]);
});
test('blank ID does not query', async () => {
  let reads=0; const repo=createOwnerListingsRepository(async()=>{reads++;return [];});
  for (const id of ['', ' ', null, undefined]) await assert.rejects(repo.listOwnerProperties(id),TypeError);
  assert.equal(reads,0);
});
test('different exact account IDs use independent parameters; rows returned unchanged', async () => {
  const calls=[]; const repo=createOwnerListingsRepository(async(_sql,params)=>{calls.push(params[0]);return [{payload:{id:params[0],approvalStatus:'Draft'}}];});
  assert.deepEqual(await repo.listOwnerProperties('A'),[{id:'A',approvalStatus:'Draft'}]);
  assert.deepEqual(await repo.listOwnerProperties('B'),[{id:'B',approvalStatus:'Draft'}]);
  assert.deepEqual(calls,['A','B']);
});
test('query failures propagate rather than returning misleading empty results', async () => {
  const repo=createOwnerListingsRepository(async()=>{throw Error('offline');});
  await assert.rejects(repo.listOwnerProperties('A'),/offline/);
});

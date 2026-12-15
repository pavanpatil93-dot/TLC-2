import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMappingContract, strictGiaPublication } from './segment-04-gia-transaction-contract.mjs';

// Temporary local SQLite only. No credentials, external network or production adapter.
const rev='2026-12-15T16:54:58.638Z';
const old='2026-12-14T11:36:42.763879Z';
const next='2026-12-14T11:36:42.763880Z';
const sheetId='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
const canonical='prj-cp-0197';
const rows=[1,2].map(i=>({id:'fixture-'+i,propertyCode:'WA-'+i,sourceRef:'Commercial Lease Inventory!R'+(i+1),projectId:null,updatedAt:old,portfolio:'Commercial',tab:'Off Lease',sourceMissingFromMasterSheet:false,verificationStatus:i===1?'Verified':'Pending',approvalStatus:'Approved',availabilityStatus:'Available',archiveStatus:'Active',nonDummy:true,projectName:'Gera Imperium Alpha',location:'Kharadi',priceOrRent:40000,builtUpAreaSqFt:800,ownerPhone:'PRIVATE_PHONE',remarks:'PRIVATE_NOTE'}));
const source=rows.map(d=>({code:d.propertyCode,ref:d.sourceRef,projectId:'CP-0197',verification:'Confirmed / Verified',approval:'Approved for Publication',availability:'Available'}));
const batch={sheetId,environment:'TLC2-Staging',revision:rev,proposals:rows.map(d=>({propertyId:d.id,propertyCode:d.propertyCode,sourceRef:d.sourceRef,expectedProjectId:null,expectedUpdatedAt:old,expectedSheetRevision:rev,proposedProjectId:canonical}))};

function fixture(t,options={}){
 const dir=mkdtempSync(join(tmpdir(),'tlc-seg04-'));
 const path=join(dir,'fixture.sqlite');
 const db=new DatabaseSync(path);
 const peer=new DatabaseSync(path);
 t.after(()=>{peer.close();db.close();rmSync(dir,{recursive:true,force:true});});
 db.exec('PRAGMA busy_timeout=0; CREATE TABLE props(id TEXT PRIMARY KEY, code TEXT NOT NULL COLLATE NOCASE UNIQUE, ref TEXT NOT NULL UNIQUE, project_id TEXT, version TEXT NOT NULL, payload TEXT NOT NULL); CREATE TABLE projects(id TEXT PRIMARY KEY, division TEXT NOT NULL);');
 peer.exec('PRAGMA busy_timeout=0');
 db.prepare('INSERT INTO projects VALUES (?,?)').run(canonical,'Commercial');
 const insert=db.prepare('INSERT INTO props VALUES (?,?,?,?,?,?)');
 for(const r of rows)insert.run(r.id,r.propertyCode,r.sourceRef,r.projectId,r.updatedAt,JSON.stringify(r));
 const decode=r=>({...JSON.parse(r.payload),projectId:r.project_id,updatedAt:r.version});
 const all=()=>db.prepare('SELECT * FROM props ORDER BY id').all().map(decode);
 const adapter={
  assertAuthorizedAndStrictVisibilityInstalled:async()=>{if(options.denied)throw Error('denied');},
  transaction:async work=>{
   db.exec('BEGIN IMMEDIATE');
   try{
    const tx={
     readFreshSource:async()=>({sheetId,revision:rev,complete:true,canonicalProjectCount:1,rows:source}),
     lockCanonicalProject:async()=>db.prepare('SELECT * FROM projects WHERE id=?').get(canonical),
     lockIdentity:async p=>db.prepare('SELECT * FROM props WHERE id=? OR code=? OR ref=?').all(p.propertyId,p.propertyCode,p.sourceRef).map(decode),
     compareAndSetProjectId:async p=>{
      if(options.beforeCas)options.beforeCas({db,peer,p,insert});
      if(options.failSecond&&p.propertyId==='fixture-2')return {affected:0};
      const result=db.prepare('UPDATE props SET project_id=?,version=? WHERE id=? AND code COLLATE BINARY=? AND ref=? AND version=? AND project_id IS ?').run(p.proposedProjectId,next,p.propertyId,p.propertyCode,p.sourceRef,p.expectedUpdatedAt,p.expectedProjectId);
      return {affected:Number(result.changes),row:decode(db.prepare('SELECT * FROM props WHERE id=?').get(p.propertyId))};
     },
     readCurrentSourceRevision:async()=>options.drift?'changed':rev
    };
    const result=await work(tx);db.exec('COMMIT');return result;
   }catch(e){db.exec('ROLLBACK');throw e;}
  }
 };
 return {db,peer,adapter,all,insert};
}

test('database mapping preserves payload and exact submillisecond version',async t=>{
 const f=fixture(t);assert.equal(Date.parse(old),Date.parse(next));
 const result=await applyMappingContract(batch,f.adapter);
 assert.deepEqual(result,{mapped:2,strictStatusCandidates:1,publicationChanged:false});
 assert.deepEqual(f.all(),rows.map(r=>({...r,projectId:canonical,updatedAt:next})));
 assert.deepEqual(f.peer.prepare('SELECT project_id,version FROM props ORDER BY id').all().map(r=>[r.project_id,r.version]),[[canonical,next],[canonical,next]]);
});
test('stale microsecond version blocks entire batch',async t=>{
 const f=fixture(t);f.db.prepare('UPDATE props SET version=? WHERE id=?').run(next,'fixture-2');
 await assert.rejects(applyMappingContract(batch,f.adapter),/stale-or-conflicting-row/);
 assert.ok(f.all().every(r=>r.projectId===null));
});
test('second compare-and-set failure rolls back persisted first update',async t=>{
 const f=fixture(t,{failSecond:true});await assert.rejects(applyMappingContract(batch,f.adapter),/cas-or-payload-mismatch/);
 assert.deepEqual(f.all(),rows);
});
test('source revision drift rolls back persisted batch',async t=>{
 const f=fixture(t,{drift:true});await assert.rejects(applyMappingContract(batch,f.adapter),/source-changed-before-commit/);
 assert.deepEqual(f.all(),rows);
});
test('concurrent connection cannot insert a phantom identity or update locked row',async t=>{
 let attempts=0;
 const f=fixture(t,{beforeCas:({peer})=>{
  assert.throws(()=>peer.prepare('UPDATE props SET version=? WHERE id=?').run(next,'fixture-1'),/locked|busy/i);
  assert.throws(()=>peer.prepare('INSERT INTO props VALUES (?,?,?,?,?,?)').run('phantom','WA-1','Commercial Lease Inventory!R9',null,old,'{}'),/locked|busy/i);
  attempts+=2;
 }});
 await applyMappingContract(batch,f.adapter);assert.equal(attempts,4);
 assert.throws(()=>f.peer.prepare('INSERT INTO props VALUES (?,?,?,?,?,?)').run('phantom','wa-1','Commercial Lease Inventory!R9',null,old,'{}'),/unique/i);
});
test('same proposal from a second client cannot replay after commit',async t=>{
 const f=fixture(t);await applyMappingContract(batch,f.adapter);
 const changed=f.peer.prepare('UPDATE props SET project_id=?,version=? WHERE id=? AND version=? AND project_id IS NULL').run(canonical,next,'fixture-1',old);
 assert.equal(Number(changed.changes),0);
 await assert.rejects(applyMappingContract(batch,f.adapter),/stale-or-conflicting-row/);
});
test('database unique source reference blocks conflicting import',t=>{
 const f=fixture(t);assert.throws(()=>f.insert.run('phantom','different',rows[0].sourceRef,null,old,'{}'),/unique/i);
});
test('authorization gate denies before transaction',async t=>{
 const f=fixture(t,{denied:true});await assert.rejects(applyMappingContract(batch,f.adapter),/denied/);assert.deepEqual(f.all(),rows);
});

// Route contract fixtures, NOT Express/Next/Vercel runtime tests. All aliases use
// identical eligibility logic, full-population uniqueness and an explicit DTO.
function routeFixture(path,inventory,evidence,revision,currentRevision){
 const aliases=new Set([canonical,'gera-imperium-alpha','gera-imperium-alpha-kharadi']);
 const match=/^\/(?:api\/public\/)?projects\/([^/?#]+)$/.exec(path);
 if(!match||!aliases.has(match[1]))return {status:404,body:{ok:false}};
 if(!evidence||!revision||revision!==currentRevision)return {status:503,body:{ok:false}};
 const count=(all,field,val,normalize=x=>x)=>all.filter(x=>normalize(x[field])===normalize(val)).length;
 const code=x=>String(x??'').trim().toLowerCase();
 const properties=inventory.filter(row=>{
  if(!row.id||!row.propertyCode||!row.sourceRef||count(inventory,'id',row.id)!==1||count(inventory,'propertyCode',row.propertyCode,code)!==1||count(inventory,'sourceRef',row.sourceRef)!==1)return false;
  const candidates=evidence.filter(s=>s.code===row.propertyCode&&s.ref===row.sourceRef);
  return candidates.length===1&&count(evidence,'code',row.propertyCode,code)===1&&count(evidence,'ref',row.sourceRef)===1&&strictGiaPublication(row,candidates[0],revision,currentRevision);
 }).map(({id,propertyCode,projectId,projectName,location,priceOrRent,builtUpAreaSqFt})=>({id,propertyCode,projectId,projectName,location,priceOrRent,builtUpAreaSqFt}));
 return {status:200,body:{ok:true,projectId:canonical,properties}};
}
const mapped=rows.map(r=>({...r,projectId:canonical}));
for(const alias of [canonical,'gera-imperium-alpha','gera-imperium-alpha-kharadi']){
 test('strict project page and API parity: '+alias,()=>{
  const page=routeFixture('/projects/'+alias,mapped,source,rev,rev);
  const api=routeFixture('/api/public/projects/'+alias,mapped,source,rev,rev);
  assert.deepEqual(page,api);assert.equal(api.status,200);
  assert.deepEqual(api.body.properties.map(p=>p.id),['fixture-1']);
  assert.doesNotMatch(JSON.stringify(api),/PRIVATE_|sourceRef|ownerPhone|remarks/);
 });
}
test('cross-project ineligible duplicate blocks otherwise eligible code',()=>{
 const result=routeFixture('/api/public/projects/'+canonical,[...mapped,{...mapped[0],id:'other',propertyCode:'wa-1',projectId:'other',verificationStatus:'Pending'}],source,rev,rev);
 assert.equal(result.body.properties.length,0);
});
test('duplicate source evidence blocks otherwise eligible row',()=>{
 assert.equal(routeFixture('/projects/'+canonical,mapped,[...source,{...source[0]}],rev,rev).body.properties.length,0);
});
test('missing or stale evidence fails closed for all aliases',()=>{
 for(const alias of [canonical,'gera-imperium-alpha','gera-imperium-alpha-kharadi']){
  assert.equal(routeFixture('/projects/'+alias,mapped,null,rev,rev).status,503);
  assert.equal(routeFixture('/api/public/projects/'+alias,mapped,source,rev,'changed').status,503);
 }
});
test('unapproved source, hold and withdrawn remain invisible across aliases',()=>{
 for(const alias of [canonical,'gera-imperium-alpha','gera-imperium-alpha-kharadi']){
  for(const availabilityStatus of ['On Hold','Under Negotiation','Token Received','Withdrawn']){
   assert.equal(routeFixture('/projects/'+alias,[{...mapped[0],availabilityStatus}],source,rev,rev).body.properties.length,0);
  }
  assert.equal(routeFixture('/projects/'+alias,mapped,[{...source[0],approval:''},source[1]],rev,rev).body.properties.length,0);
 }
});
test('unknown aliases cannot fall through to name matching',()=>{
 assert.equal(routeFixture('/projects/CP-0197-extra',mapped,source,rev,rev).status,404);
});

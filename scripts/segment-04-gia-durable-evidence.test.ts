import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import {createGiaDurableRuntime} from '../server/giaDurableRuntime.js';
import {createTlcApiApp,type TlcServerDeps} from '../server/app.js';
import { createGiaPostgresVersionLedger,createGiaPostgresSnapshotReader } from '../server/giaPostgresEvidence.js';
import { createGiaMasterSheetEvidenceProvider } from '../server/giaMasterSheetEvidence.js';
import { GIA_SOURCE_SHEET,createGiaPublicReadRepository } from '../server/giaStrictEligibility.js';

// Fixed disposable service only. No live database connection strings accepted.
const config={host:'127.0.0.1',port:55432,user:'segment04',password:'fixture-only',database:'segment04_fixture',connectionTimeoutMillis:2000};
const revision='2026-12-15T16:54:58.638Z',old='2026-12-14T11:36:42.763879Z',next='2026-12-14T11:36:42.763880Z';
const signal=()=>new AbortController().signal;
const obs=(version:string,rev=revision)=>({sheetId:GIA_SOURCE_SHEET,version,revision:rev});
const row:any={id:'fixture-1',propertyCode:'WA-1',sourceRef:'Commercial Lease Inventory!R2',projectId:'prj-cp-0197',portfolio:'Commercial',tab:'Off Lease',transactionType:'Lease',propertyType:'Office Space',sourceMissingFromMasterSheet:false,verificationStatus:'Verified',approvalStatus:'Approved',availabilityStatus:'Available',archiveStatus:'Active',projectName:'Gera Imperium Alpha',location:'Kharadi',priceOrRent:40000,rent:40000,carpetAreaSqFt:560,builtUpAreaSqFt:800,images:[]};
let serial=0;
async function fixture(t:any){
 const admin=new Pool(config),schema='seg04_floor_'+process.pid+'_'+(++serial);
 await admin.query('CREATE SCHEMA '+schema);
 const options={...config,options:'-c search_path='+schema};
 const a=new Pool(options),b=new Pool(options);
 t.after(async()=>{await a.end();await b.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});
 await a.query('CREATE TABLE tlc_gia_source_version_floor(sheet_id text PRIMARY KEY,version numeric(40,0) NOT NULL CHECK(version>0),modified_at timestamptz NOT NULL); CREATE TABLE tlc_properties(id text PRIMARY KEY,property_code text NOT NULL,verification_status text NOT NULL,availability_status text NOT NULL,payload jsonb NOT NULL,updated_at timestamptz NOT NULL);');
 const put=async(p:any,version=old)=>a.query('INSERT INTO tlc_properties VALUES($1,$2,$3,$4,$5,$6)',[p.id,p.propertyCode,p.verificationStatus,p.availabilityStatus,p,version]);
 await put(row);await put({...row,id:'fixture-2',propertyCode:'OTHER',projectId:'other',projectName:'Other Commercial',sourceRef:'Commercial Lease Inventory!R5'},next);
 return {a,b,put,ledger:()=>createGiaPostgresVersionLedger(a),floor:async()=>(await b.query('SELECT version::text FROM tlc_gia_source_version_floor')).rows[0]?.version};
}
test('durable version floor survives new instance and rejects old approval replay',async t=>{
 const f=await fixture(t);await f.ledger().observe(obs('9007199254740993'),signal());
 const restarted=createGiaPostgresVersionLedger(f.b);
 await assert.rejects(restarted.observe(obs('9007199254740992'),signal()),/unavailable/);
 await restarted.observe(obs('9007199254740993'),signal());await restarted.observe(obs('9007199254740994'),signal());
 assert.equal(await f.floor(),'9007199254740994');
});
test('concurrent instances cannot lower durable version floor',async t=>{
 const f=await fixture(t);const ledgers=[f.ledger(),createGiaPostgresVersionLedger(f.b)];
 await Promise.allSettled(Array.from({length:24},(_,i)=>ledgers[i%2].observe(obs(String(100+i)),signal())));
 assert.equal(await f.floor(),'123');
 await assert.rejects(ledgers[0].observe(obs('122'),signal()),/unavailable/);
});
test('timestamp rollback, wrong source and invalid versions never modify floor',async t=>{
 const f=await fixture(t);await f.ledger().observe(obs('5'),signal());
 for(const o of [obs('6','2026-12-14T00:00:00Z'),{...obs('6'),sheetId:'other'},obs('5.1'),obs('0')])await assert.rejects(f.ledger().observe(o,signal()),/unavailable/);
 assert.equal(await f.floor(),'5');
});
test('ledger failure and rollback leave original committed version intact',async t=>{
 const f=await fixture(t);await f.ledger().observe(obs('5'),signal());
 await f.a.query("CREATE FUNCTION fixture_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.version=6 THEN RAISE EXCEPTION 'PRIVATE_FIXTURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER fixture_reject AFTER UPDATE ON tlc_gia_source_version_floor FOR EACH ROW EXECUTE FUNCTION fixture_fail();");
 await assert.rejects(f.ledger().observe(obs('6'),signal()),e=>e instanceof Error&&e.message==='GIA PostgreSQL evidence unavailable');
 assert.equal(await f.floor(),'5');await f.ledger().observe(obs('7'),signal());assert.equal(await f.floor(),'7');
});
test('locked ledger acquisition is bounded and late write cannot advance floor',async t=>{
 const f=await fixture(t);await f.ledger().observe(obs('5'),signal());
 const lock=await f.b.connect();await lock.query('BEGIN');await lock.query('SELECT * FROM tlc_gia_source_version_floor FOR UPDATE');
 try{await assert.rejects(createGiaPostgresVersionLedger(f.a,{timeoutMs:40}).observe(obs('6'),signal()),/unavailable/);}
 finally{await lock.query('ROLLBACK');lock.release();}
 await new Promise(resolve=>setTimeout(resolve,60));assert.equal(await f.floor(),'5');
});
test('snapshot preserves full population, database timestamps and microsecond versions',async t=>{
 const f=await fixture(t);const snapshot=await createGiaPostgresSnapshotReader(f.a)(signal());
 assert.equal(snapshot.complete,true);assert.equal(snapshot.items.length,2);assert.equal(snapshot.rowVersions['fixture-1'],old);assert.equal(snapshot.rowVersions['fixture-2'],next);
 assert.ok(Date.parse(snapshot.readAt)<=Date.now());assert.equal(snapshot.items[1].projectId,'other');
});
test('snapshot reader refuses oversize population and conflicting payload identity',async t=>{
 const f=await fixture(t);await assert.rejects(createGiaPostgresSnapshotReader(f.a,{maxRows:1})(signal()),/unavailable/);
 await f.a.query("UPDATE tlc_properties SET payload=jsonb_set(payload,'{propertyCode}','\"WRONG\"') WHERE id='fixture-1'");
 await assert.rejects(createGiaPostgresSnapshotReader(f.a)(signal()),/unavailable/);
});
test('snapshot rejects conflicting status and future row version',async t=>{
 const f=await fixture(t);await f.a.query("UPDATE tlc_properties SET verification_status='Pending' WHERE id='fixture-1'");
 await assert.rejects(createGiaPostgresSnapshotReader(f.a)(signal()),/unavailable/);
 await f.a.query("UPDATE tlc_properties SET verification_status='Verified',updated_at=NOW()+interval '1 day' WHERE id='fixture-1'");
 await assert.rejects(createGiaPostgresSnapshotReader(f.a)(signal()),/unavailable/);
});
test('repeatable-read snapshot adapter returns committed data, not uncommitted mutation',async t=>{
 const f=await fixture(t),peer=await f.b.connect();await peer.query('BEGIN');
 try{
  await peer.query("UPDATE tlc_properties SET payload=jsonb_set(payload,'{priceOrRent}','99999') WHERE id='fixture-1'");
  const snapshot=await createGiaPostgresSnapshotReader(f.a)(signal());assert.equal(snapshot.items[0].priceOrRent,40000);
 }finally{await peer.query('ROLLBACK');peer.release();}
});
test('snapshot timeout under table lock releases transaction and future reads recover',async t=>{
 const f=await fixture(t),peer=await f.b.connect();await peer.query('BEGIN');await peer.query('LOCK TABLE tlc_properties IN ACCESS EXCLUSIVE MODE');
 try{await assert.rejects(createGiaPostgresSnapshotReader(f.a,{timeoutMs:40})(signal()),/unavailable/);}
 finally{await peer.query('ROLLBACK');peer.release();}
 assert.equal((await createGiaPostgresSnapshotReader(f.a)(signal())).items.length,2);
});
test('authoritative DB snapshot feeds existing strict gate and expired view denies access',async t=>{
 const f=await fixture(t);let clock=Date.now()+1000;
 const evidence:any={sheetId:GIA_SOURCE_SHEET,revision,currentRevision:revision,fetchedAt:new Date().toISOString(),complete:true,canonicalProjectCount:1,rows:[{code:'WA-1',ref:row.sourceRef,projectId:'CP-0197',verification:'Confirmed / Verified',approval:'Approved for Publication',availability:'Available'}]};
 const db:any={listProperties:async()=>{throw Error('legacy fallback not allowed');},listCentralMedia:async()=>[]};
 const view=await createGiaPublicReadRepository(db,async()=>evidence,{readSnapshot:createGiaPostgresSnapshotReader(f.a),now:()=>clock,maxAgeMs:2000});
 assert.equal((await view.listProperties()).length,2);assert.ok(await view.getPropertyByIdOrCode(row.id));clock+=3000;await assert.rejects(view.listProperties(),/snapshot unavailable/);
});
function transport(version:string){
 const names=['Commercial Lease Inventory','Commercial Resale Inventory','Commercial Projects'];
 const header=['Unit ID','Project ID','Verification Status','Publication Approval','Inventory Status'];
 return {authenticate:async()=>({metadata:async()=>({sheetId:GIA_SOURCE_SHEET,revision,version,grids:names.map(title=>({title,rowCount:10,columnCount:5}))}),readFullGrid:async(g:any)=>({sheetId:GIA_SOURCE_SHEET,title:g.title,startRow:1,startColumn:1,endRow:10,endColumn:5,complete:true,values:g.title===names[2]?[['Project ID','Project Name','Location'],['CP-0197','Gera Imperium Alpha','Kharadi']]:g.title===names[0]?[header,['WA-1','CP-0197','Confirmed / Verified','Approved for Publication','Available']]:[header]})})};
}
test('actual evidence providers share durable floor across restart and cache hit',async t=>{
 const f=await fixture(t);
 const first=createGiaMasterSheetEvidenceProvider(transport('10') as any,{ledger:f.ledger()});
 assert.ok(await first());const newer=createGiaMasterSheetEvidenceProvider(transport('11') as any,{ledger:createGiaPostgresVersionLedger(f.b)});assert.ok(await newer());
 assert.equal(await first(),null);const restarted=createGiaMasterSheetEvidenceProvider(transport('10') as any,{ledger:createGiaPostgresVersionLedger(f.b)});assert.equal(await restarted(),null);
 assert.equal(await f.floor(),'11');
});

test('read-only durable floor assertion rejects old and unobserved versions without changing floor',async t=>{
 const f=await fixture(t),ledger=f.ledger();await ledger.observe(obs('10'),signal());
 await ledger.assertCurrent(obs('10'),signal());
 for(const v of ['9','11'])await assert.rejects(ledger.assertCurrent(obs(v),signal()),/unavailable/);
 assert.equal(await f.floor(),'10');
});
test('acquired repository view rejects GIA after another instance advances floor',async t=>{
 const f=await fixture(t),rt=createGiaDurableRuntime({transport:transport('10') as any,ledgerPool:f.a,inventoryPool:f.a});
 const db:any={listProperties:async()=>{throw Error('legacy fallback');},listCentralMedia:async()=>[]};
 const view=await createGiaPublicReadRepository(db,rt.giaSourceEvidence,rt.giaSnapshotOptions);
 assert.equal((await view.listProperties()).length,2);
 await createGiaPostgresVersionLedger(f.b).observe(obs('11'),signal());
 assert.equal(await view.getPropertyByIdOrCode(row.id),null);
 assert.deepEqual((await view.listProperties()).map(p=>p.id),['fixture-2']);
});
async function runtimeApp(t:any,f:Awaited<ReturnType<typeof fixture>>,version:string){
 const rt=createGiaDurableRuntime({transport:transport(version) as any,ledgerPool:f.a,inventoryPool:f.b});
 const project={id:'prj-cp-0197',officialName:'Gera Imperium Alpha',locality:'Kharadi',division:'Commercial'};
 const enquiries:any[]=[];
 const deps={...rt,config:{isProduction:true,isVercel:false,resolvedAllowedOrigins:[]},authService:{},db:{
 isConfigured:()=>true,listProperties:async()=>{throw Error('legacy fallback forbidden');},
 getPropertyByIdOrCode:async()=>{throw Error('legacy fallback forbidden');},
 listProjects:async()=>[project],applyProjectEdits:async(p:any)=>p,listCentralMedia:async()=>[],
 createEnquiry:async(e:any)=>{enquiries.push(e);return e;},recordAuditLog:async()=>{}
 },masterSheet:{isConfigured:()=>false,isAuthorizedSheet:()=>false}} as unknown as TlcServerDeps;
 const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
 await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
 t.after(async()=>{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));});
 const addr=server.address();if(!addr||typeof addr==='string')throw Error('listener');
 return {enquiries,rt,request:async(path:string,body?:any)=>{const res=await fetch('http://127.0.0.1:'+addr.port+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);return {status:res.status,body:res.headers.get('content-type')?.includes('json')?await res.json():await res.text()};}};
}
const direct='/api/public/properties/fixture-1',feed='/api/properties/public',project='/api/public/projects/prj-cp-0197',enquiry='/api/enquiries/public';
const enquiryBody={contactConsent:true,requesterName:'Synthetic Visitor',requesterPhone:'0000000000',kind:'Site Visit',propertyId:'fixture-1'};
test('actual Express uses opt-in durable source and database snapshot instead of legacy fallback',async t=>{
 const f=await fixture(t),app=await runtimeApp(t,f,'10');
 for(const path of [project,'/api/public/projects/gera-imperium-alpha']){const p=await app.request(path);assert.equal(p.status,200);assert.equal(p.body.properties.length,1);}
 assert.equal((await app.request(direct)).status,200);assert.equal((await app.request(feed)).body.items.length,2);
 assert.equal((await app.request(enquiry,enquiryBody)).status,201);assert.equal(app.enquiries.length,1);
});
test('actual Express old instance fails closed after newer instance advances durable version',async t=>{
 const f=await fixture(t),a=await runtimeApp(t,f,'10'),b=await runtimeApp(t,f,'11');
 assert.equal((await a.request(direct)).status,200);assert.equal((await b.request(direct)).status,200);
 assert.equal((await a.request(direct)).status,404);assert.equal((await a.request(project)).body.properties.length,0);
 assert.equal((await a.request(feed)).body.items.length,1);
 assert.equal((await a.request(enquiry,enquiryBody)).status,404);assert.equal(a.enquiries.length,0);
});
test('actual Express repository rejects column payload mismatch without legacy fallback',async t=>{
 const f=await fixture(t),app=await runtimeApp(t,f,'10');assert.equal((await app.request(direct)).status,200);
 await f.a.query("UPDATE tlc_properties SET verification_status='Pending' WHERE id='fixture-1'");
 const response=await app.request(direct);assert.ok(response.status>=400);assert.doesNotMatch(JSON.stringify(response.body),/fixture-only|SELECT |PRIVATE_FIXTURE/);
});
test('actual Express missing ledger table cannot grant GIA publication',async t=>{
 const f=await fixture(t),app=await runtimeApp(t,f,'10');
 await f.a.query('DROP TABLE tlc_gia_source_version_floor');
 assert.equal((await app.request(direct)).status,404);assert.equal((await app.request(project)).body.properties.length,0);
 assert.equal((await app.request(enquiry,enquiryBody)).status,404);assert.equal(app.enquiries.length,0);
});

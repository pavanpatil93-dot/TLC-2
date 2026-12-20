import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { Pool } from 'pg';
import { createPostgresRepository } from '../server/db.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { loadServerConfig } from '../server/config.js';

// Never accept an external database URL. This is the dedicated, loopback CI service.
const fixtureUrl='postgresql://tlc_fixture:fixture-only-password@127.0.0.1:55433/tlc_inventory_fixture';
test('real PostgreSQL repository: one property draft, photo approval, publication, edit, replacement and unpublication', async t => {
  if (process.env.TLC_SYNTHETIC_INVENTORY_DB!=='1') {t.skip('Requires isolated loopback CI PostgreSQL');return;}
  const schema='core_fixture_'+randomUUID().replace(/-/g,'');
  const pool=new Pool({connectionString:fixtureUrl,ssl:false});
  const original=process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY='1';
  const url=fixtureUrl+'?options='+encodeURIComponent('-c search_path='+schema);
  const config={...loadServerConfig(),databaseUrl:url,isProduction:true,resolvedAllowedOrigins:[]};
  const db=createPostgresRepository(config);
  let appServer:ReturnType<ReturnType<typeof createTlcApiApp>['listen']>|undefined;
  try {
    await pool.query('CREATE SCHEMA '+schema);
    await pool.query(`CREATE TABLE ${schema}.tlc_properties(id text primary key,property_code text unique not null,
      verification_status text not null,availability_status text not null,payload jsonb not null,
      created_at timestamptz default now(),updated_at timestamptz default now());
      CREATE TABLE ${schema}.tlc_projects(id text primary key,official_name text not null,location text not null,
      payload jsonb not null,created_at timestamptz default now(),updated_at timestamptz default now());
      CREATE TABLE ${schema}.tlc_central_media(id text primary key,project_id text,scope text,approval_status text,
      payload jsonb not null,created_at timestamptz default now(),updated_at timestamptz default now());
      CREATE TABLE ${schema}.tlc_audit_logs(id bigserial primary key,actor_id text,actor_email text,actor_role text,
      action text,resource_type text,resource_id text,metadata jsonb,created_at timestamptz default now());`);
    const project={id:'project-fixture',officialName:'Fixture office building',locality:'Kharadi',division:'Commercial',developerName:'Canonical Developer'};
    await pool.query('INSERT INTO '+schema+'.tlc_projects(id,official_name,location,payload) VALUES ($1,$2,$3,$4)',
      [project.id,project.officialName,project.locality,JSON.stringify(project)]);
    const app=createTlcApiApp({config,db,authService:{verifyAccessToken:async(token:string)=>token==='fixture-staff'?
      {id:'fixture-staff',email:'staff@example.invalid',name:'Fixture staff',role:'Super Administrator',status:'Active',tokenVerified:true}:null},
      masterSheet:{confirmedInventoryCodes:async()=>{throw Error('Sheet must not be read');}}} as unknown as TlcServerDeps);
    appServer=app.listen(0,'127.0.0.1');await once(appServer,'listening');
    const address=appServer.address();assert.ok(address&&typeof address!=='string');
    const base='http://127.0.0.1:'+address.port;
    const write=(path:string,method:string,data:unknown,publish=false)=>fetch(base+path,{method,headers:{
      Authorization:'Bearer fixture-staff','Content-Type':'application/json',...(publish?{'X-TLC-Publish':'1'}:{})},body:JSON.stringify(data)});
    const media={id:'first-photo',url:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8+eXLfwAJqwP1P6W4nAAAAABJRU5ErkJggg==',
      category:'Cover',scope:'UNIT',approvedForPublic:true,approvalStatus:'Approved',watermarked:false,addedAt:'2026-12-20'};
    const input={propertyCode:'CORE-FIXTURE',projectId:project.id,projectName:project.officialName,location:project.locality,
      portfolio:'Commercial',tab:'Off Lease',transactionType:'Lease',propertyType:'Office',furnishing:'Furnished',
      builtUpAreaSqFt:800,priceOrRent:40000,priceMode:'public',ownerName:'Private fixture',ownerPhone:'9999900000',
      unitNumber:'PRIVATE-UNIT',approvalStatus:'Draft',mediaItems:[media],developerName:'Untrusted Developer',
      gstApplicable:true,gstIncluded:false,maintenanceBasis:'Per sq.ft.',maintenanceAmount:8.5,
      carParkingCount:2,twoWheelerParkingCount:3,parkingCharges:'Included'};
    const create=await write('/api/properties','POST',input);assert.equal(create.status,201);
    const {item}=await create.json();const path='/api/properties/'+item.id;
    const stored=await db.getPropertyByIdOrCode(item.id);assert.equal(stored?.projectId,project.id);
    assert.equal(stored?.mediaItems?.[0].propertyId,item.id);
    assert.equal(stored?.developerName,'Canonical Developer');
    assert.equal(stored?.gstApplicable,true);assert.equal(stored?.gstIncluded,false);
    assert.equal(stored?.maintenanceAmount,8.5);assert.equal(stored?.twoWheelerParkingCount,3);
    assert.equal((await write('/api/properties','POST',{...input,propertyCode:'DUPLICATE-UNIT'})).status,409);
    assert.equal((await write(path,'PATCH',{maintenanceAmount:-1})).status,422);
    assert.equal((await write(path,'PATCH',{carParkingCount:51})).status,422);
    const states={verificationStatus:'Verified',availabilityStatus:'Available',approvalStatus:'Approved'};
    assert.equal((await write(path,'PATCH',{...states,mediaItems:[]},true)).status,422);
    assert.equal((await write(path,'PATCH',states,true)).status,200);
    const publicData=await fetch(base+'/api/properties/public').then(r=>r.json());
    assert.equal(publicData.count,1);assert.equal(publicData.items[0].ownerPhone,'');assert.equal(publicData.items[0].unitNumber,'');
    const firstPhoto=publicData.items[0].images[0];assert.equal((await fetch(base+firstPhoto)).status,200);
    assert.equal((await write(path,'PATCH',{priceOrRent:48000,gstIncluded:true,maintenanceBasis:'Fixed monthly amount',maintenanceAmount:2000,twoWheelerParkingCount:4})).status,200);
    const edited=await db.getPropertyByIdOrCode(item.id);assert.equal(edited?.gstIncluded,true);assert.equal(edited?.maintenanceAmount,2000);assert.equal(edited?.twoWheelerParkingCount,4);
    assert.equal((await db.getPropertyByIdOrCode(item.id))?.rent,48000);
    assert.equal((await write(path,'PATCH',{mediaItems:[{...media,id:'second-photo'}]})).status,200);
    assert.equal((await fetch(base+firstPhoto)).status,404);
    assert.equal((await write(path,'PATCH',{archiveStatus:'Archived'})).status,200);
    assert.equal((await fetch(base+'/api/properties/public').then(r=>r.json())).count,0);
    assert.equal((await db.getPropertyByIdOrCode(item.id))?.archiveStatus,'Archived');
    assert.equal((await db.getPropertyByIdOrCode(item.id))?.databasePublicationApprovedAt,undefined);
    assert.equal((await write(path,'PATCH',{archiveStatus:'Active'})).status,409);
    await assert.rejects(()=>db.bulkUpsertProperties([stored!]),/Legacy property import is disabled/);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM '+schema+'.tlc_properties')).rows[0].n,1);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM '+schema+'.tlc_audit_logs WHERE resource_id=$1',[item.id])).rows[0].n,5);
  } finally {
    if(appServer){appServer.closeAllConnections();await new Promise<void>(resolve=>appServer!.close(()=>resolve()));}
    await db.close();
    await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');
    await pool.end();
    if(original===undefined)delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;else process.env.TLC_DATABASE_PROPERTY_AUTHORITY=original;
  }
});

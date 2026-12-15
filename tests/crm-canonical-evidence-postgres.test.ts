import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, CRM_PG_ENABLED } from './fixtures/crmFoundationPostgresFixture';
import { createCrmFoundationPostgresRepository } from '../server/crmFoundationPostgres';
import { createCrmFoundationService, CrmFoundationError } from '../server/crmFoundationRepository';
import { createCanonicalEvidencePostgresReader } from '../server/crmCanonicalEvidencePostgres';
import { resolveCanonicalCrmEvidence, resolveCanonicalAssignee, revalidateCanonicalActor } from '../server/crmCanonicalEvidence';
import { InventoryTab, UserRole, TLC_ENQUIRY_CONTACT_CONSENT_VERSION as version } from '../src/types/tlc';
import type { AuthenticatedPrincipal } from '../server/roles';
const opts={skip:!CRM_PG_ENABLED,timeout:45000};
const admin:AuthenticatedPrincipal={id:'admin-1',role:UserRole.ADMIN,status:'Active',division:'Commercial',
  name:'Synthetic',email:'admin@example.invalid',phone:'',authProvider:'staff',tokenVerified:true};
const consentAt='2026-12-15T10:00:00.000Z';
const command={operationId:'op-1',sourceId:'enq-1',transaction:'Lease' as const,description:'Synthetic office',assignedToId:'staff-1'};
const code=(value:string)=>(e:unknown)=>e instanceof CrmFoundationError&&e.code===value;
async function canonicalFixture(){
  const f=await fixture();
  try{
    await f.pool.query(`
      CREATE TABLE ${f.t('canonical_enquiries')} (id text PRIMARY KEY,property_id text,requester_id text NOT NULL,status text NOT NULL,payload jsonb NOT NULL);
      CREATE TABLE ${f.t('canonical_properties')} (id text PRIMARY KEY,property_code text NOT NULL,payload jsonb NOT NULL);
      CREATE TABLE ${f.t('canonical_projects')} (id text PRIMARY KEY,payload jsonb NOT NULL);
      CREATE TABLE ${f.t('canonical_accounts')} (id text PRIMARY KEY,role text NOT NULL,status text NOT NULL,division text);
      CREATE TABLE ${f.t('canonical_intake')} (source_id text PRIMARY KEY,requester_id text NOT NULL,channel text NOT NULL,property_id text,project_id text,
        consent_version text NOT NULL,consent_at text NOT NULL,revoked boolean NOT NULL,authenticated_client_id text);
    `);
    await f.pool.query('INSERT INTO '+f.t('canonical_properties')+' VALUES ($1,$2,$3::jsonb)',['p1','P-1',JSON.stringify({id:'p1',propertyCode:'P-1',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,projectId:'pr1'})]);
    await f.pool.query('INSERT INTO '+f.t('canonical_projects')+' VALUES ($1,$2::jsonb)',['pr1',JSON.stringify({id:'pr1',division:'Commercial'})]);
    await f.pool.query('INSERT INTO '+f.t('canonical_accounts')+' VALUES ($1,$2,$3,$4),($5,$6,$7,$8),($9,$10,$11,$12)',
      ['client-1',UserRole.CLIENT,'Active','External Portal','staff-1',UserRole.SALES_EXECUTIVE,'Active','Commercial','admin-1',UserRole.ADMIN,'Active','Commercial']);
    for(const id of ['enq-1','enq-2']){
      await f.pool.query('INSERT INTO '+f.t('canonical_enquiries')+' VALUES ($1,$2,$3,$4,$5::jsonb)',[id,'p1','client-1','New',JSON.stringify({
        id,propertyId:'p1',propertyCode:'P-1',projectId:'pr1',requesterId:'client-1',requesterRole:UserRole.CLIENT,status:'New',
        submissionChannel:'Authenticated Portal',contactConsent:true,contactConsentAt:consentAt,contactConsentVersion:version})]);
      await f.pool.query('INSERT INTO '+f.t('canonical_intake')+' VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,'client-1','Authenticated Portal','p1','pr1',version,consentAt,false,'client-1']);
    }
    return {...f,service:createCrmFoundationService(createCrmFoundationPostgresRepository(f.pool,f.schema,{canonicalEvidence:true}))};
  }catch(e){await f.close();throw e;}
}
test('canonical postgres resolver is used by actual synthetic requirement creation',opts,async()=>{
  const f=await canonicalFixture();try{
    // The previous flat source fixture is deliberately false; canonical rows govern.
    await f.pool.query('UPDATE '+f.t('source_evidence')+' SET consent_verified=false WHERE source_id=$1',['enq-1']);
    const a=await f.service.create(admin,command);
    const b=await f.service.create(admin,{...command,operationId:'op-2',sourceId:'enq-2'});
    assert.equal(a.clientId,b.clientId);assert.notEqual(a.requirementId,b.requirementId);
    assert.deepEqual(await f.counts(),{clients:1,requirements:2,activities:2,operations:2});
  }finally{await f.close();}
});
test('canonical postgres revocation, column mismatch and invalid staff prevent all writes',opts,async()=>{
  const f=await canonicalFixture();try{
    await f.pool.query('UPDATE '+f.t('canonical_enquiries')+' SET requester_id=$1 WHERE id=$2',['other','enq-1']);
    await assert.rejects(f.service.create(admin,command),code('UNVERIFIED_SOURCE'));
    await f.pool.query('UPDATE '+f.t('canonical_enquiries')+' SET requester_id=$1 WHERE id=$2',['client-1','enq-1']);
    await f.pool.query('UPDATE '+f.t('canonical_intake')+' SET revoked=true WHERE source_id=$1',['enq-1']);
    await assert.rejects(f.service.create(admin,command),code('UNVERIFIED_SOURCE'));
    await f.pool.query('UPDATE '+f.t('canonical_accounts')+' SET status=$1 WHERE id=$2',['Suspended','staff-1']);
    await assert.rejects(f.service.create(admin,{...command,sourceId:'enq-2'}),code('INVALID_ASSIGNEE'));
    assert.deepEqual(await f.counts(),{clients:0,requirements:0,activities:0,operations:0});
  }finally{await f.close();}
});
test('canonical postgres locks protect enquiry, property, project, intake and account rows',opts,async()=>{
  const f=await canonicalFixture();const readerConn=await f.pool.connect();const writer=await f.pool.connect();
  try{
    await readerConn.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    const reader=createCanonicalEvidencePostgresReader(readerConn,f.schema);
    assert.equal((await resolveCanonicalCrmEvidence(reader,'enq-1')).ok,true);
    assert.equal(await resolveCanonicalAssignee(reader,'staff-1'),true);
    assert.equal(await revalidateCanonicalActor(reader,admin),true);
    for(const [table,column,key] of [['canonical_enquiries','id','enq-1'],['canonical_properties','id','p1'],
      ['canonical_projects','id','pr1'],['canonical_intake','source_id','enq-1'],['canonical_accounts','id','client-1'],
      ['canonical_accounts','id','staff-1'],['canonical_accounts','id','admin-1']]){
      await writer.query('BEGIN');await writer.query("SET LOCAL lock_timeout='200ms'");
      try{
        await assert.rejects(writer.query('UPDATE '+f.t(table)+' SET '+column+'='+column+' WHERE '+column+'=$1',[key]),(e:unknown)=>(e as {code?:string}).code==='55P03');
      }finally{await writer.query('ROLLBACK');}
    }
    await readerConn.query('COMMIT');
    await writer.query('UPDATE '+f.t('canonical_intake')+' SET revoked=true WHERE source_id=$1',['enq-1']);
    await assert.rejects(f.service.create(admin,command),code('UNVERIFIED_SOURCE'));
  }finally{await readerConn.query('ROLLBACK').catch(()=>{});readerConn.release();writer.release();await f.close();}
});

test('persisted actor role and division changes deny create, read, update and replay',opts,async()=>{
  const f=await canonicalFixture();try{
    const a=await f.service.create(admin,command);
    const update={operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'Changed',assignedToId:null};
    for(const [role,status,division] of [[UserRole.ADMIN,'Suspended','Commercial'],[UserRole.SALES_EXECUTIVE,'Active','Commercial'],[UserRole.ADMIN,'Active','Residential'],[UserRole.SUPER_ADMIN,'Active','Commercial']]){
      await f.pool.query('UPDATE '+f.t('canonical_accounts')+' SET role=$1,status=$2,division=$3 WHERE id=$4',[role,status,division,'admin-1']);
      await assert.rejects(f.service.create(admin,command),code('FORBIDDEN'));
      await assert.rejects(f.service.create(admin,{...command,sourceId:'enq-2',operationId:'new'}),code('FORBIDDEN'));
      await assert.rejects(f.service.read(admin,a.requirementId),code('FORBIDDEN'));
      await assert.rejects(f.service.update(admin,update),code('FORBIDDEN'));
    }
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
    await f.pool.query('UPDATE '+f.t('canonical_accounts')+' SET role=$1,status=$2,division=$3 WHERE id=$4',[UserRole.ADMIN,'Active','Commercial','admin-1']);
    assert.deepEqual(await f.service.create(admin,command),a);
  }finally{await f.close();}
});
test('revoked consent blocks historical read, update and original receipt replay without deletion',opts,async()=>{
  const f=await canonicalFixture();try{
    const a=await f.service.create(admin,command);
    const update={operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'Changed',assignedToId:null};
    const b=await f.service.update(admin,update);
    await f.pool.query('UPDATE '+f.t('canonical_intake')+' SET revoked=true WHERE source_id=$1',['enq-1']);
    await assert.rejects(f.service.create(admin,command),code('UNVERIFIED_SOURCE'));
    await assert.rejects(f.service.update(admin,update),code('UNVERIFIED_SOURCE'));
    await assert.rejects(f.service.update(admin,{...update,operationId:'op-3',expectedVersion:2}),code('UNVERIFIED_SOURCE'));
    await assert.rejects(f.service.read(admin,a.requirementId),code('UNVERIFIED_SOURCE'));
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:2,operations:2});
    // Test-only restoration of the fixture; not a production re-consent workflow.
    await f.pool.query('UPDATE '+f.t('canonical_intake')+' SET revoked=false WHERE source_id=$1',['enq-1']);
    assert.deepEqual(await f.service.create(admin,command),a);
    assert.deepEqual(await f.service.update(admin,update),b);
    assert.equal((await f.service.read(admin,a.requirementId)).activities.length,2);
  }finally{await f.close();}
});
test('changed or revoked client identity cannot disclose existing linked records',opts,async()=>{
  const f=await canonicalFixture();try{
    const a=await f.service.create(admin,command);
    await f.pool.query('UPDATE '+f.t('canonical_accounts')+' SET status=$1 WHERE id=$2',['Suspended','client-1']);
    await assert.rejects(f.service.read(admin,a.requirementId),code('UNVERIFIED_SOURCE'));
    await assert.rejects(f.service.create(admin,command),code('UNVERIFIED_SOURCE'));
    await f.pool.query('UPDATE '+f.t('canonical_accounts')+' SET status=$1 WHERE id=$2',['Active','client-1']);
    await f.pool.query('UPDATE '+f.t('canonical_intake')+' SET authenticated_client_id=NULL WHERE source_id=$1',['enq-1']);
    await assert.rejects(f.service.read(admin,a.requirementId),code('UNVERIFIED_SOURCE'));
    await assert.rejects(f.service.create(admin,command),code('UNVERIFIED_SOURCE'));
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await f.close();}
});
test('concurrent actor revocation committed before locked read denies stale principal after retry',opts,async()=>{
  const f=await canonicalFixture();const writer=await f.pool.connect();
  try{
    await writer.query('BEGIN');
    await writer.query('UPDATE '+f.t('canonical_accounts')+' SET status=$1 WHERE id=$2',['Suspended','admin-1']);
    const pending=f.service.create(admin,command);
    const assertion=assert.rejects(pending,code('FORBIDDEN'));void assertion.catch(()=>{});
    let blocked=false;
    for(let i=0;i<100;i++){
      const rows=await f.pool.query("SELECT 1 FROM pg_stat_activity WHERE application_name='tlc_crm_foundation_test' AND wait_event_type='Lock' AND query LIKE $1",['%'+f.schema+'%canonical_accounts%FOR SHARE%']);
      if(rows.rowCount){blocked=true;break;}await new Promise(r=>setTimeout(r,25));
    }
    await writer.query('COMMIT');await assertion;assert.equal(blocked,true);
    assert.deepEqual(await f.counts(),{clients:0,requirements:0,activities:0,operations:0});
  }finally{await writer.query('ROLLBACK').catch(()=>{});writer.release();await f.close();}
});
test('concurrent consent revocation committed before evidence lock denies replay after retry',opts,async()=>{
  const f=await canonicalFixture();const writer=await f.pool.connect();
  try{
    await f.service.create(admin,command);
    await writer.query('BEGIN');
    await writer.query('UPDATE '+f.t('canonical_intake')+' SET revoked=true WHERE source_id=$1',['enq-1']);
    const pending=f.service.create(admin,command);
    const assertion=assert.rejects(pending,code('UNVERIFIED_SOURCE'));void assertion.catch(()=>{});
    let blocked=false;
    for(let i=0;i<100;i++){
      const rows=await f.pool.query("SELECT 1 FROM pg_stat_activity WHERE application_name='tlc_crm_foundation_test' AND wait_event_type='Lock' AND query LIKE $1",['%'+f.schema+'%canonical_intake%FOR SHARE%']);
      if(rows.rowCount){blocked=true;break;}await new Promise(r=>setTimeout(r,25));
    }
    await writer.query('COMMIT');await assertion;assert.equal(blocked,true);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await writer.query('ROLLBACK').catch(()=>{});writer.release();await f.close();}
});
test('revoked assignee cannot be used for new writes; authorized original receipt stays immutable',opts,async()=>{
  const f=await canonicalFixture();try{
    const a=await f.service.create(admin,command);
    await f.pool.query('UPDATE '+f.t('canonical_accounts')+' SET status=$1 WHERE id=$2',['Suspended','staff-1']);
    await assert.rejects(f.service.update(admin,{operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'Changed',assignedToId:'staff-1'}),code('INVALID_ASSIGNEE'));
    assert.deepEqual(await f.service.create(admin,command),a);
    const b=await f.service.update(admin,{operationId:'op-3',requirementId:a.requirementId,expectedVersion:1,description:'Unassigned',assignedToId:null});
    assert.equal(b.version,2);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:2,operations:2});
  }finally{await f.close();}
});

test('canonical actor-authorized transaction rolls back when activity persistence fails and safely retries',opts,async()=>{
  const f=await canonicalFixture();try{
    const a=await f.service.create(admin,command);
    const before=await f.service.read(admin,a.requirementId);
    const update={operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'Changed',assignedToId:null};
    await f.pool.query('ALTER TABLE '+f.t('activities')+" ADD CONSTRAINT synthetic_reject_version CHECK(version=1)");
    await assert.rejects(f.service.update(admin,update),(e:unknown)=>(e as {code?:string}).code==='23514');
    assert.deepEqual(await f.service.read(admin,a.requirementId),before);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
    await f.pool.query('ALTER TABLE '+f.t('activities')+' DROP CONSTRAINT synthetic_reject_version');
    const receipt=await f.service.update(admin,update);
    assert.equal(receipt.version,2);assert.deepEqual(await f.service.update(admin,update),receipt);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:2,operations:2});
  }finally{await f.close();}
});

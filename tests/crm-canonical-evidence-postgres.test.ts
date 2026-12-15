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

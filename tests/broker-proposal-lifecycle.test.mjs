import test from 'node:test';
import assert from 'node:assert/strict';
import { lifecycleFixture } from './fixtures/brokerProposalLifecycleFixture.mjs';
import { newPool } from './fixtures/brokerProposalPostgresFixture.mjs';
import { createProposalLifecycleService } from '../server/brokerProposalLifecycle.ts';
import { createProposalLifecyclePostgresRepository } from '../server/brokerProposalLifecyclePostgres.ts';
async function setup(t){const f=await lifecycleFixture();t.after(()=>f.close());return f;}
const command=(f,status='Reviewed',expectedRevision=1)=>({proposalId:f.proposalId,status,expectedRevision});
test('review requires verified current CRM linkage and records immutable audit without changing proposal base',async t=>{
 const f=await setup(t);const e=await f.service.transition('staff-a',command(f));
 assert.equal(e.revision,2);assert.equal(e.status,'Reviewed');assert.equal(e.crmRequirementId,'crm-req-a');assert.equal(e.crmRequirementVersion,1);assert.equal(e.consentSourceId,'enq-a');
 const base=(await f.pool.query(`SELECT status FROM ${f.t('proposals')} WHERE id=$1`,[f.proposalId])).rows[0];
 assert.equal(base.status,'Prepared for review');assert.deepEqual(await f.counts(),[1,1,1]);assert.equal((await f.history()).length,1);
});
test('missing, unverified and revision-stale CRM linkage cannot authorize review',async t=>{
 const f=await setup(t);
 for(const sql of [`UPDATE ${f.t('crm_links')} SET verified=false`,`UPDATE ${f.t('crm_links')} SET verified=true,crm_version=2`,`UPDATE ${f.t('crm_links')} SET crm_version=1,broker_version=2`,`DELETE FROM ${f.t('crm_links')}`]){
  await f.pool.query(sql);await assert.rejects(f.service.transition('staff-a',command(f)),{code:'CONSENT_OR_LINKAGE_UNVERIFIED'});assert.equal((await f.history()).length,0);
 }
});
test('revoked, outdated, public-channel and future-dated consent fails closed',async t=>{
 const f=await setup(t);
 for(const sql of [`UPDATE ${f.t('crm_consents')} SET revoked=true`,`UPDATE ${f.t('crm_consents')} SET revoked=false,version='old'`,`UPDATE ${f.t('crm_consents')} SET version='tlc-enquiry-contact-v1',channel='Public Share Link'`,`UPDATE ${f.t('crm_consents')} SET channel='Authenticated Portal',consented_at=now()+interval '1 day'`]){
  await f.pool.query(sql);await assert.rejects(f.service.transition('staff-a',command(f)),{code:'CONSENT_OR_LINKAGE_UNVERIFIED'});assert.equal((await f.history()).length,0);
 }
});
test('verified client account and exact source consent identity are mandatory; broker is not client',async t=>{
 const f=await setup(t);
 await f.pool.query(`UPDATE ${f.t('crm_consents')} SET client_account_id='broker-a'`);
 await assert.rejects(f.service.transition('staff-a',command(f)),{code:'CONSENT_OR_LINKAGE_UNVERIFIED'});
 await f.pool.query(`UPDATE ${f.t('crm_consents')} SET client_account_id='client-a'; UPDATE ${f.t('actors')} SET status='Suspended' WHERE id='client-a'`);
 await assert.rejects(f.service.transition('staff-a',command(f)),{code:'CONSENT_OR_LINKAGE_UNVERIFIED'});
 assert.equal((await f.history()).length,0);
});
test('CRM scope, transaction and current inventory versions are checked',async t=>{
 const f=await setup(t);
 await f.pool.query(`UPDATE ${f.t('crm_requirements')} SET segment='Residential'`);
 await assert.rejects(f.service.transition('staff-a',command(f)),{code:'CONSENT_OR_LINKAGE_UNVERIFIED'});
 await f.pool.query(`UPDATE ${f.t('crm_requirements')} SET segment='Commercial',transaction_type='Sale'`);
 await assert.rejects(f.service.transition('staff-a',command(f)),{code:'CONSENT_OR_LINKAGE_UNVERIFIED'});
 await f.pool.query(`UPDATE ${f.t('crm_requirements')} SET transaction_type='Lease'`);
 await f.put('properties',f.prop,2);
 await assert.rejects(f.service.transition('staff-a',command(f)),{code:'CONSENT_OR_LINKAGE_UNVERIFIED'});
 assert.equal((await f.history()).length,0);
});
test('reviewed proposal may be withdrawn after consent revocation; terminal states cannot reopen',async t=>{
 const f=await setup(t);await f.service.transition('staff-a',command(f));
 await f.pool.query(`UPDATE ${f.t('crm_consents')} SET revoked=true`);
 const e=await f.service.transition('staff-b',command(f,'Withdrawn',2));
 assert.equal(e.revision,3);assert.equal(e.crmRequirementId,null);
 await assert.rejects(f.service.transition('staff-a',command(f,'Reviewed',3)),{code:'INVALID_TRANSITION'});
 assert.deepEqual((await f.history()).map(x=>x.status),['Reviewed','Withdrawn']);
});
test('unauthorized actor cannot review or withdraw; authorized rejection without consent is allowed',async t=>{
 const f=await setup(t);await f.pool.query(`UPDATE ${f.t('crm_consents')} SET revoked=true`);
 for(const actor of [null,'public-web','broker-a','client-a'])await assert.rejects(f.service.transition(actor,command(f,'Withdrawn')),{code:'FORBIDDEN'});
 const e=await f.service.transition('staff-a',command(f,'Rejected'));assert.equal(e.status,'Rejected');
 await assert.rejects(f.service.transition('staff-a',command(f,'Withdrawn',2)),{code:'INVALID_TRANSITION'});
});
test('independent pools competing on revision create exactly one lifecycle event',async t=>{
 const f=await setup(t);const pool=newPool();t.after(()=>pool.end());const other=createProposalLifecycleService(createProposalLifecyclePostgresRepository(pool,f.schema));
 const outcomes=await Promise.allSettled([f.service.transition('staff-a',command(f)),other.transition('staff-b',command(f,'Rejected'))]);
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);assert.equal(outcomes.find(x=>x.status==='rejected').reason.code,'STALE_REVISION');
 assert.equal((await f.history()).length,1);
});
test('rollback after append preserves initial revision; independent pool sees committed history',async t=>{
 const f=await setup(t);const wrapped={transaction:work=>f.lifecycleRepo.transaction(tx=>work({...tx,compareAndAppend:async(...args)=>{await tx.compareAndAppend(...args);throw Error('synthetic failure');}}))};
 await assert.rejects(createProposalLifecycleService(wrapped).transition('staff-a',command(f)),/synthetic failure/);assert.equal((await f.history()).length,0);
 await f.service.transition('staff-a',command(f));const pool=newPool();t.after(()=>pool.end());const other=createProposalLifecycleService(createProposalLifecyclePostgresRepository(pool,f.schema));
 await assert.rejects(other.transition('staff-a',command(f,'Withdrawn')),{code:'STALE_REVISION'});
 await other.transition('staff-a',command(f,'Withdrawn',2));assert.equal((await f.history()).length,2);
});
test('database rejects lifecycle audit updates, deletes and duplicate revisions',async t=>{
 const f=await setup(t);await f.service.transition('staff-a',command(f));
 await assert.rejects(f.pool.query(`UPDATE ${f.t('lifecycle_events')} SET status='Rejected'`),/immutable proposal history/);
 await assert.rejects(f.pool.query(`DELETE FROM ${f.t('lifecycle_events')}`),/immutable proposal history/);
 await assert.rejects(f.pool.query(`INSERT INTO ${f.t('lifecycle_events')} SELECT gen_random_uuid(),proposal_id,revision,previous_revision,from_status,status,actor_id,occurred_at,crm_requirement_id,crm_requirement_version,consent_source_id FROM ${f.t('lifecycle_events')}`),{code:'23505'});
 assert.equal((await f.history()).length,1);
});
test('concurrent consent revocation committed before review blocks event',async t=>{
 const f=await setup(t);const c=await f.pool.connect();
 try{
  await c.query('BEGIN');await c.query(`UPDATE ${f.t('crm_consents')} SET revoked=true`);
  const pending=assert.rejects(f.service.transition('staff-a',command(f)),{code:'CONSENT_OR_LINKAGE_UNVERIFIED'});
  await c.query('COMMIT');await pending;
 }finally{await c.query('ROLLBACK').catch(()=>{});c.release();}
 assert.equal((await f.history()).length,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createShortsRepository } from '../server/tlcShortsRepository.mjs';

function registerCases(test, assert, createShortsRepository) {
  const url='https://youtube.com/shorts/AbCdEf123_-', alias='https://youtu.be/AbCdEf123_-?si=x';
  const links=[{type:'property',id:'property-1'}];
  function fixture() {
    let failAction=null, entityVersion=1, rightsVersion=1, permitted=true, eligible=true, canonical=true, portfolio='Commercial', permission=true, available=true, shortFormat=true;
    const users=new Map([
      ['owner',{id:'owner',role:'Property Owner',status:'Active',division:'External Portal',tokenVerified:true}],
      ['other',{id:'other',role:'Broker',status:'Active',division:'External Portal',tokenVerified:true}],
      ['developer',{id:'developer',role:'Developer',status:'Active',division:'External Portal',tokenVerified:true}],
      ['admin',{id:'admin',role:'Admin',status:'Active',division:'Commercial',tokenVerified:true}],
      ['super',{id:'super',role:'Super Administrator',status:'Active',division:'All Businesses',tokenVerified:true}],
      ['pending',{id:'pending',role:'Property Owner',status:'Pending Approval',division:'External Portal',tokenVerified:true}],
      ['readonly',{id:'readonly',role:'Read-Only',status:'Active',division:'Commercial',tokenVerified:true}],
      ['resi',{id:'resi',role:'Admin',status:'Active',division:'Residential',tokenVerified:true}],
      ['unverified',{id:'unverified',role:'Admin',status:'Active',division:'Commercial',tokenVerified:false}]
    ]);
    const repo=createShortsRepository({
      resolvePrincipal:id=>users.get(id),
      resolveEntity:(type,id,actorId)=>({type,id,actorId,portfolio,canonical,canAssociate:permitted&&id!=='foreign',publicEligible:eligible,version:entityVersion}),
      resolveRights:identityKey=>({identityKey,evidenceId:'rights-1',version:rightsVersion,basis:'Owner Authorized',permissionVerified:permission,sourceAvailable:available,shortFormatVerified:shortFormat}),
      beforeCommit:action=>{if(action===failAction)throw Error('synthetic-rollback')}
    });
    return {repo,users,setFail:x=>failAction=x,setEntityVersion:x=>entityVersion=x,setRightsVersion:x=>rightsVersion=x,setPermitted:x=>permitted=x,setEligible:x=>eligible=x,setCanonical:x=>canonical=x,setPortfolio:x=>portfolio=x,setPermission:x=>permission=x,setAvailable:x=>available=x,setShortFormat:x=>shortFormat=x};
  }
  const submit=f=>f.repo.submit('owner',{url,associations:links});
  const approve=(f,r)=>f.repo.moderate('admin',r.id,r.version,'approve');
  const throws=(fn,code)=>assert.throws(fn,new RegExp(code));
  test('submit assigns trusted owner, canonical identity, version and unpublished pending state',()=>{const f=fixture(),r=submit(f);assert.equal(r.submitterId,'owner');assert.equal(r.identityKey,'youtube:AbCdEf123_-');assert.equal(r.version,1);assert.equal(r.reviewStatus,'Pending Review');assert.equal(r.publicationStatus,'Unpublished');assert.equal(r.rightsEvidence,null)});
  test('canonical duplicate is rejected across accounts and aliases without leaking records',()=>{const f=fixture();submit(f);throws(()=>f.repo.submit('other',{url:alias,associations:links}),'duplicate-video');assert.equal(f.repo.audit('admin').length,1)});
  test('invalid and unresolved source cannot create records',()=>{const f=fixture();for(const u of ['https://evil.test/reel/123','https://fb.watch/opaque'])throws(()=>f.repo.submit('owner',{url:u,associations:links}),'identity-unresolved-or-invalid');assert.equal(f.repo.audit('admin').length,0)});
  test('untrusted or inactive principals fail closed',()=>{const f=fixture();for(const id of ['unknown','pending','readonly','resi','unverified'])throws(()=>f.repo.submit(id,{url,associations:links}),'forbidden')});
  test('broker and developer may submit only authorized associations',()=>{const f=fixture();const b=f.repo.submit('other',{url,associations:[{type:'broker',id:'broker-1'}]});assert.equal(b.submitterId,'other');const d=f.repo.submit('developer',{url:'https://facebook.com/reel/123',associations:[{type:'developer',id:'developer-1'},{type:'project',id:'project-1'}]});assert.equal(d.associations.length,2)});
  test('submission rejects injected approval, identity and actor fields',()=>{const f=fixture();for(const key of ['reviewStatus','publicationStatus','submitterId','rightsEvidence','identityKey'])throws(()=>f.repo.submit('owner',{url,associations:links,[key]:'spoof'}),'invalid-payload')});
  test('foreign, noncanonical and noncommercial associations rejected',()=>{const f=fixture();throws(()=>f.repo.submit('owner',{url,associations:[{type:'property',id:'foreign'}]}),'association-forbidden');f.setCanonical(false);throws(()=>submit(f),'association-forbidden');f.setCanonical(true);f.setPortfolio('Residential');throws(()=>submit(f),'association-forbidden')});
  test('association type, duplicate and missing list checked',()=>{const f=fixture();throws(()=>f.repo.submit('owner',{url,associations:[]}),'invalid-associations');throws(()=>f.repo.submit('owner',{url,associations:[...links,...links]}),'duplicate-association');throws(()=>f.repo.submit('owner',{url,associations:[{type:'unit',id:'x'}]}),'invalid-association')});
  test('cross-account get and edit fail, admin audit private',()=>{const f=fixture(),r=submit(f);throws(()=>f.repo.get('other',r.id),'not-found');throws(()=>f.repo.replaceAssociations('other',r.id,1,links),'not-found');throws(()=>f.repo.audit('owner'),'forbidden')});
  test('external and self approval prohibited',()=>{const f=fixture(),r=submit(f);throws(()=>f.repo.moderate('owner',r.id,1,'approve'),'forbidden');const own=f.repo.submit('admin',{url:'https://facebook.com/reel/123',associations:links});throws(()=>f.repo.moderate('admin',own.id,1,'approve'),'self-review-forbidden');assert.equal(f.repo.moderate('super',own.id,1,'approve').reviewStatus,'Approved')});
  test('rights, source availability and short format require evidence',()=>{const f=fixture(),r=submit(f);f.setPermission(false);throws(()=>approve(f,r),'rights-unverified');f.setPermission(true);f.setAvailable(false);throws(()=>approve(f,r),'rights-unverified');f.setAvailable(true);f.setShortFormat(false);throws(()=>approve(f,r),'rights-unverified');assert.equal(f.repo.get('owner',r.id).version,1)});
  test('approval distinct from publish, stale versions fail',()=>{const f=fixture(),r=submit(f);throws(()=>f.repo.moderate('admin',r.id,1,'publish'),'invalid-transition');const a=approve(f,r);assert.equal(a.publicationStatus,'Unpublished');assert.equal(a.version,2);throws(()=>f.repo.moderate('admin',r.id,1,'publish'),'stale-version');const p=f.repo.moderate('admin',r.id,2,'publish');assert.equal(p.publicationStatus,'Published');assert.equal(p.version,3)});
  test('stale association and rights evidence stop publication',()=>{const f=fixture(),r=approve(f,submit(f));f.setEntityVersion(2);throws(()=>f.repo.moderate('admin',r.id,r.version,'publish'),'stale-association');f.setEntityVersion(1);f.setRightsVersion(2);throws(()=>f.repo.moderate('admin',r.id,r.version,'publish'),'stale-rights');assert.equal(f.repo.get('owner',r.id).publicationStatus,'Unpublished')});
  test('revoked scope, suspended submitter or ineligible entity stops publish',()=>{const f=fixture(),r=approve(f,submit(f));f.setPermitted(false);throws(()=>f.repo.moderate('admin',r.id,2,'publish'),'association-forbidden');f.setPermitted(true);f.setEligible(false);throws(()=>f.repo.moderate('admin',r.id,2,'publish'),'association-ineligible');f.setEligible(true);f.users.get('owner').status='Suspended';throws(()=>f.repo.moderate('admin',r.id,2,'publish'),'forbidden')});
  test('submit transaction rollback leaves uniqueness and sequence intact',()=>{const f=fixture();f.setFail('submit');throws(()=>submit(f),'synthetic-rollback');assert.equal(f.repo.audit('admin').length,0);f.setFail(null);assert.equal(submit(f).id,'short-1')});
  test('approval and publish rollback leave record and audit unchanged',()=>{const f=fixture(),r=submit(f);f.setFail('approve');throws(()=>approve(f,r),'synthetic-rollback');assert.deepEqual(f.repo.get('owner',r.id),r);assert.equal(f.repo.audit('admin').length,1);f.setFail(null);const a=approve(f,r);f.setFail('publish');throws(()=>f.repo.moderate('admin',r.id,2,'publish'),'synthetic-rollback');assert.deepEqual(f.repo.get('owner',r.id),a);assert.equal(f.repo.audit('admin').length,2)});
  test('rejected submission can correct associations and requires fresh approval',()=>{const f=fixture(),r=submit(f);const j=f.repo.moderate('admin',r.id,1,'reject');assert.equal(j.reviewStatus,'Rejected');f.setEntityVersion(2);const c=f.repo.replaceAssociations('owner',r.id,2,links);assert.equal(c.reviewStatus,'Pending Review');assert.equal(c.associations[0].evidenceVersion,2);assert.equal(c.rightsEvidence,null);assert.equal(approve(f,c).reviewStatus,'Approved')});
  test('published association edit denied; withdrawal does not release identity',()=>{const f=fixture(),r=approve(f,submit(f));const p=f.repo.moderate('admin',r.id,2,'publish');throws(()=>f.repo.replaceAssociations('owner',r.id,3,links),'invalid-transition');const w=f.repo.moderate('admin',r.id,p.version,'withdraw');assert.equal(w.publicationStatus,'Withdrawn');throws(()=>f.repo.submit('other',{url:alias,associations:links}),'duplicate-video')});
  test('returned records and audit are detached from repository state',()=>{const f=fixture(),r=submit(f);r.associations[0].id='mutated';r.version=99;const a=f.repo.audit('admin');a[0].action='mutated';assert.equal(f.repo.get('owner',r.id).associations[0].id,'property-1');assert.equal(f.repo.get('owner',r.id).version,1);assert.equal(f.repo.audit('admin')[0].action,'submit')});
  test('duplicate reservation and failed edit do not alter existing associations',()=>{const f=fixture(),r=submit(f);f.setFail('replace-associations');throws(()=>f.repo.replaceAssociations('owner',r.id,1,[{type:'project',id:'project-1'}]),'synthetic-rollback');assert.deepEqual(f.repo.get('owner',r.id),r);assert.equal(f.repo.audit('admin').length,1)});
}

registerCases(test, assert, createShortsRepository);

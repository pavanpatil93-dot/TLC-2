import test from 'node:test';
import assert from 'node:assert/strict';
import {parseProjectDraft,projectDraftDuplicate,isPrivateProjectDraft} from '../server/projectDraft.ts';
import {directoryProjects} from '../server/publicDirectory.ts';
const input={officialName:'Example Business Centre',locality:'Kharadi',constructionStatus:'Completed'};
test('draft is private and no invented developer or price',()=>{const p=parseProjectDraft(input)!;assert.ok(isPrivateProjectDraft(p));assert.equal(p.verificationStatus,'Needs Review');assert.equal(p.developerName,'');assert.equal(p.priceRange,'');assert.equal(directoryProjects([p],false).length,0);assert.equal(directoryProjects([p],true).length,1);});
test('canonical duplicate, normalized retry identity',()=>{const p=parseProjectDraft(input)!;const q=parseProjectDraft({...input,officialName:' example-business centre ',locality:'KHARADI'})!;assert.equal(p.id,q.id);assert.equal(projectDraftDuplicate(q,[p]),true);});
test('reject invented status, publication, ID and residential override',()=>{for(const v of [{...input,constructionStatus:''},{...input,division:'Residential'},{...input,id:'x'},{...input,verificationStatus:'Developer Verified'},{...input,locality:''}])assert.equal(parseProjectDraft(v),null);});

test('stock status independent of construction status and stored specifications',()=>{const p=parseProjectDraft({...input,developerStockStatus:'Sold Out',floorPlateDetails:'5000 sq.ft. built-up'})!;assert.equal(p.constructionStatus,'Completed');assert.equal(p.developerStockStatus,'Sold Out');assert.equal(p.floorPlateDetails,'5000 sq.ft. built-up');assert.equal(parseProjectDraft({...input,developerStockStatus:'Published'}),null);});

test('public directory exposes recorded sold-out stock without private draft or contact leakage',()=>{const draft=parseProjectDraft({...input,developerStockStatus:'Sold Out'})!;const published={...draft,id:'prj-example',ownerPhone:'private'};const rows=directoryProjects([draft,published],false);assert.equal(rows.length,1);assert.equal(rows[0].developerStockStatus,'Sold Out');assert.equal(Object.hasOwn(rows[0],'ownerPhone'),false);});

import {projectPublicationTransition, type PublicationContext} from '../server/projectPublication.ts';
const publication:PublicationContext={state:'Draft',action:'submit',actorId:'admin-fixture',role:'SUPER_ADMIN',active:true,commercial:true,duplicate:false,evidenceConfirmed:true,reason:'Reviewed fixture',at:'2026-12-17T00:00:00Z'};
test('publication requires sequential review, approval and publish; withdrawal is recorded',()=>{
 let state=publication.state;
 for(const [action,to] of [['submit','Under Review'],['approve','Approved'],['publish','Published'],['withdraw','Withdrawn']] as const){
  const event=projectPublicationTransition({...publication,state,action});
  assert.equal(event?.to,to);assert.equal(event?.actorId,publication.actorId);state=to;
 }
});
test('publication denies bypass, unauthorized actor, duplicate and missing evidence',()=>{
 for(const patch of [{action:'publish'},{role:'BROKER'},{active:false},{commercial:false},{actorId:''},{reason:''},{state:'Under Review',action:'approve',duplicate:true},{state:'Approved',action:'publish',evidenceConfirmed:false}] as Partial<PublicationContext>[]) assert.equal(projectPublicationTransition({...publication,...patch}),null);
});

test('withdrawn drafts can reopen for editing with an audit event, but cannot bypass review',()=>{
 const event=projectPublicationTransition({...publication,state:'Withdrawn',action:'reopen'});
 assert.equal(event?.to,'Draft');assert.equal(event?.from,'Withdrawn');
 assert.equal(projectPublicationTransition({...publication,state:'Approved',action:'reopen'}),null);
 assert.equal(projectPublicationTransition({...publication,state:'Withdrawn',action:'publish'}),null);
});

test('public drafts require audited approval and release, without disclosing evidence',()=>{
 const draft=parseProjectDraft({...input,developerName:'Example developer'})!;
 const approve={from:'Under Review',to:'Approved',actorId:'admin',reason:'https://example.org/project',at:new Date().toISOString()} as const;
 const publish={...approve,from:'Approved',to:'Published',reason:'checked'} as const;
 const released={...draft,publicationState:'Published',publicationHistory:[approve,publish]};
 assert.equal(directoryProjects([released],false).length,1);
 const result=directoryProjects([released],false)[0];
 assert.equal(Reflect.get(result,'publicationState'),'Published');
 assert.equal('publicationHistory' in result,false);
 assert.equal(directoryProjects([{...released,publicationState:'Approved'}],false).length,0);
 assert.equal(JSON.stringify(directoryProjects([released],false)).includes('example.org'),false);
 for(const project of [{...released,publicationState:'Withdrawn'},{...released,publicationHistory:[publish]},{...released,publicationHistory:[{...approve,reason:'unchecked'},publish]}]){
  assert.equal(directoryProjects([project],false).length,0);
 }
});

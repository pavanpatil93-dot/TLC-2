import test from 'node:test';
import assert from 'node:assert/strict';
import {validateInventoryDraft,generateInventoryDraft,createGeminiInventoryExtractor} from '../server/aiInventoryDraft.ts';
import type {Capability} from '../server/channelSupportPolicy.ts';
const source='Office 501 Sale carpet 1200 sqft price 2.15 Cr. Office 502 sold.';
const raw={rows:[{unit:'501',unitEvidence:'Office 501',transaction:'Sale',transactionEvidence:'Sale',changes:[{field:'carpetSqFt',value:1200,evidence:'carpet 1200 sqft'},{field:'askingAmountInr',value:21500000,evidence:'price 2.15 Cr'}]},{unit:'502',unitEvidence:'Office 502',transaction:null,transactionEvidence:null,changes:[{field:'availability',value:'Sold',evidence:'Office 502 sold'}]}]};
const existing=[{id:'sale-501',projectId:'p1',unit:'501',transaction:'Sale' as const,sourceRevision:'v1'},{id:'lease-501',projectId:'p1',unit:'501',transaction:'Lease' as const,sourceRevision:'v1'},{id:'other-502',projectId:'p2',unit:'502',transaction:'Sale' as const,sourceRevision:'v1'}];
const actor={id:'r1',role:'Developer',status:'Active',tokenVerified:true};
const scope={project:{id:'p1',developerId:'d1',division:'Commercial',approved:true},membership:{accountId:'r1',developerId:'d1',projectId:'p1',active:true,capabilities:['project.propose-update'] as Capability[]}};
test('multiple units, exact transaction and project scope, unresolved status-only row',()=>{
 const draft=validateInventoryDraft('p1',source,raw,existing);
 assert.equal(draft.publication,'review_required');assert.equal(draft.rows[0].candidateId,'sale-501');assert.equal(draft.rows[1].state,'resolve_identity');assert.equal(draft.rows[1].candidateId,null);
 assert.equal(draft.rows[0].changes.some(x=>x.field==='builtUpSqFt'),false);
});
test('new and duplicate units do not auto-create or overwrite',()=>{
 assert.equal(validateInventoryDraft('p1',source,raw,[]).rows[0].state,'review_new');
 assert.equal(validateInventoryDraft('p1',source,raw,[...existing,{...existing[0],id:'second-sale'}]).rows[0].state,'resolve_identity');
 assert.throws(()=>validateInventoryDraft('p1',source,{rows:[raw.rows[0],raw.rows[0]]},existing));
});
test('reject unauthorized fields, nonexistent evidence, invalid numeric values and extra payload',()=>{
 for(const c of [{field:'ownerPhone',value:'123',evidence:'Sale'},{field:'carpetSqFt',value:-1,evidence:'Sale'},{field:'availability',value:'Available',evidence:'never in source'}]){
 assert.throws(()=>validateInventoryDraft('p1',source,{rows:[{...raw.rows[0],changes:[c]}]},existing));
 }
 assert.throws(()=>validateInventoryDraft('p1',source,{...raw,publish:true},existing));
 assert.throws(()=>validateInventoryDraft('p1',source,{rows:[{...raw.rows[0],projectId:'p2'}]},existing));
});
test('authorization before provider invocation; no AI calls for unapproved or suspended accounts',async()=>{
 let called=0;const extract=async()=>{called++;return raw};
 await assert.rejects(generateInventoryDraft({...actor,status:'Suspended'},scope,source,existing,extract,1));
 await assert.rejects(generateInventoryDraft(actor,{...scope,membership:{...scope.membership,active:false}},source,existing,extract,1));
 assert.equal(called,0);assert.equal((await generateInventoryDraft(actor,scope,source,existing,extract,1)).rows.length,2);assert.equal(called,1);
});
test('provider disabled by default and sanitized upstream errors',async()=>{
 let called=0;const request=(async()=>{called++;return new Response('private upstream message',{status:429})}) as typeof fetch;
 await assert.rejects(createGeminiInventoryExtractor({enabled:false,apiKey:'synthetic',model:'gemini-test'},request)(source),/not configured/);
 assert.equal(called,0);
 await assert.rejects(createGeminiInventoryExtractor({enabled:true,apiKey:'synthetic',model:'gemini-test'},request)(source),/extraction unavailable/);
 assert.equal(called,1);
});
test('mock Gemini response parsed, model secret not included in URL or body',async()=>{
 const request=(async(url,options)=>{assert.equal(String(url),'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');assert.equal(String(options?.body).includes('synthetic-secret'),false);return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(raw)}]}}]})}) as typeof fetch;
 const result=await createGeminiInventoryExtractor({enabled:true,apiKey:'synthetic-secret',model:'gemini-test'},request)(source);
 assert.deepEqual(result,raw);
});

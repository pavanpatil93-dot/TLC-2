import test from 'node:test';
import assert from 'node:assert/strict';
import {channelSupportAccess,type Capability} from '../server/channelSupportPolicy.ts';
const actor={id:'rep1',role:'Developer',status:'Active',tokenVerified:true};
const capabilities:Capability[]=['project.read','project.propose-update','lead.read','lead.contact','lead.register','visit.coordinate','visit.acknowledge','brokerage.status','brokerage.submit-evidence'];
const project={id:'p1',developerId:'dev1',division:'Commercial',approved:true};
const membership={accountId:'rep1',developerId:'dev1',projectId:'p1',active:true,capabilities};
const assignment={leadId:'l1',projectId:'p1',developerId:'dev1',representativeId:'rep1',active:true,brokerId:'b1'};
const consent={leadId:'l1',projectId:'p1',developerId:'dev1',recipientId:'rep1',active:true,contactAllowed:true,expiresAt:200};
const scope={project,membership,assignment,consent};
const access=(s=actor,p=scope,a:Capability='lead.read')=>channelSupportAccess(s,p,a,100);
test('verified scoped representative may propose project corrections without a lead',()=>{
 assert.equal(channelSupportAccess(actor,{project,membership},'project.propose-update',100),true);
 assert.equal(channelSupportAccess(actor,{project,membership},'lead.read',100),false);
});
test('exact active project, organization and account membership mandatory',()=>{
 for(const m of [{...membership,accountId:'rep2'},{...membership,projectId:'p2'},{...membership,developerId:'dev2'},{...membership,active:false}]){
  assert.equal(access(actor,{...scope,membership:m}),false);
 }
 assert.equal(access(actor,{...scope,project:{...project,division:'Residential'}}),false);
 assert.equal(access(actor,{...scope,project:{...project,approved:false}}),false);
});
test('suspended, unverified, unrelated role denied',()=>{
 for(const s of [{...actor,status:'Suspended'},{...actor,tokenVerified:false},{...actor,role:'Broker'},{...actor,role:'Admin'}])assert.equal(access(s),false);
});
test('every lead operation requires assignment, correct consent and unexpired authority',()=>{
 for(const a of capabilities.filter(a=>!a.startsWith('project.'))){
  assert.equal(access(actor,scope,a),true);
  assert.equal(access(actor,{...scope,assignment:{...assignment,representativeId:'rep2'}},a),false);
  assert.equal(access(actor,{...scope,assignment:{...assignment,brokerId:''}},a),false);
  assert.equal(access(actor,{...scope,consent:{...consent,recipientId:'rep2'}},a),false);
  assert.equal(access(actor,{...scope,consent:{...consent,leadId:'l2'}},a),false);
  assert.equal(access(actor,{...scope,consent:{...consent,active:false}},a),false);
  assert.equal(access(actor,{...scope,consent:{...consent,expiresAt:100}},a),false);
 }
});
test('contact disclosure requires its own permission and cannot be inferred from visit access',()=>{
 assert.equal(access(actor,{...scope,consent:{...consent,contactAllowed:false}},'lead.contact'),false);
 assert.equal(access(actor,{...scope,consent:{...consent,contactAllowed:false}},'visit.coordinate'),true);
 assert.equal(access(actor,{...scope,membership:{...membership,capabilities:['lead.read']}},'lead.contact'),false);
});
test('external representative cannot publish, retag broker, export or approve payment',()=>{
 for(const a of ['project.publish','lead.change-broker','contact.export','brokerage.mark-paid'])assert.equal(access(actor,scope,a as Capability),false);
});

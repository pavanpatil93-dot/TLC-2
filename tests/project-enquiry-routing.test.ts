import test from 'node:test';
import assert from 'node:assert/strict';
import {projectEnquiryRoute,projectDiscoveryActions,type Intent} from '../server/projectEnquiryRouting.ts';
const project={id:'p1',division:'Commercial',discoverable:true,developerStock:'available' as const};
const poc={contactId:'c1',projectId:'p1',active:true,verified:true,authorized:true,primary:true};
test('sold out remains discoverable for all secondary-market requests, even with historic POC',()=>{
 const sold={...project,developerStock:'sold_out' as const};
 for(const intent of ['developer_purchase','lease','resale','prelease','general'] as Intent[])assert.equal(projectEnquiryRoute(sold,[poc],intent).destination,'tlc');
 assert.deepEqual(projectDiscoveryActions(sold),['Find lease inventory','Find resale inventory','Find pre-leased inventory','Request property from TLC']);
});
test('available developer stock routes only to verified scoped active representative',()=>{
 assert.equal(projectEnquiryRoute(project,[poc],'developer_purchase').destination,'developer_assisted');
 for(const list of [[],[{...poc,active:false}],[{...poc,verified:false}],[{...poc,authorized:false}],[{...poc,projectId:'p2'}],[poc,{...poc,contactId:'c2'}]])assert.equal(projectEnquiryRoute(project,list,'developer_purchase').destination,'tlc');
});
test('secondary market always routes to TLC even on active developer project',()=>{
 for(const intent of ['lease','resale','prelease','general'] as Intent[])assert.equal(projectEnquiryRoute(project,[poc],intent).destination,'tlc');
});
test('unknown availability is not sold out; no assumed developer inventory',()=>{
 const unknown={...project,developerStock:'unknown' as const};
 assert.equal(projectEnquiryRoute(unknown,[poc],'developer_purchase').destination,'tlc');
 assert.ok(projectDiscoveryActions(unknown).includes('Request developer availability'));
 assert.ok(!projectDiscoveryActions(unknown).includes('Developer inventory'));
});
test('commercial publication boundaries remain intact',()=>{
 for(const p of [{...project,division:'Residential'},{...project,discoverable:false}]){
 assert.equal(projectEnquiryRoute(p,[poc],'lease').destination,'unavailable');assert.deepEqual(projectDiscoveryActions(p),[]);
 }
});

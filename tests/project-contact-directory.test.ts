import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { buildProjectContactDirectory,projectContactChange } from '../server/projectContactDirectory.js';
import { createTlcApiApp,type TlcServerDeps } from '../server/app.js';
import { parseProjectDraft } from '../server/projectDraft.js';
import { UserRole,type DirectoryProject } from '../src/types/tlc.js';

const project=(id:string,name:string,status='Available')=>({...parseProjectDraft({officialName:name,locality:'Kharadi',constructionStatus:'Completed',developerStockStatus:status})!,id});
const one=project('prj-one','Fixture One'),two=project('prj-two','Fixture Two','Sold Out');
const residential={...project('prj-res','Residence'),division:'Residential'} as DirectoryProject;
const contact={name:'Synthetic POC',phone:'9000000000',role:'Leasing'};
const sourcing={name:'Synthetic sourcing',phone:'9000000001',role:'Sourcing manager'};
const row=(p:DirectoryProject,contacts:unknown[])=>({project_id:p.id,source_name:p.officialName,source_locality:p.locality,contacts,revision:1});
const rows=[row(one,[contact,{...contact,phone:'+91 90000 00000'},sourcing]),row(two,[contact,sourcing]),row(residential,[{...contact,phone:'9000000002'}]),{...row(one,[{...contact,phone:'9000000003'}]),source_name:'Old source'}];
test('central directory groups known phone identities, rejects stale/residential sources and sold-out sourcing contacts',()=>{
  const result=buildProjectContactDirectory([one,two,residential],[{...one,officialName:'Corrected One'},two,residential],rows);
  assert.equal(result.length,2);
  assert.deepEqual(result[0].associations.map(a=>[a.projectName,a.role]),[['Corrected One','Leasing'],['Fixture Two','Leasing']]);
  assert.deepEqual(result[1].associations.map(a=>a.projectId),[one.id]);
  assert.equal(buildProjectContactDirectory([one,one],[one],[row(one,[contact])]).length,0);
});
test('contact validation normalizes numbers and rejects duplicates, malformed roles, oversized revision and unexpected fields',()=>{
  assert.deepEqual(projectContactChange({revision:1,contacts:[{...contact,phone:'+91 90000 00000'}]}),{revision:1,contacts:[contact]});
  for(const input of [{revision:2147483647,contacts:[]},{revision:1,contacts:[contact,contact]},{revision:1,contacts:[{...contact,role:'Admin'}]},{revision:0,contacts:[],actor:'forged'},{revision:1,contacts:[{...contact,name:'Invalid\u0000name'}]}])assert.equal(projectContactChange(input),null);
});
const principal=(role=UserRole.SUPER_ADMIN,status='Active',tokenVerified=true)=>({id:'fixture-admin',email:'fixture@example.invalid',role,status,tokenVerified});
async function request(opts:{actor?:unknown;path?:string;method?:string;body?:unknown;authorized?:boolean;live?:DirectoryProject[];errored?:boolean;effective?:DirectoryProject[];rows?:typeof rows}={}){
 let reads=0,writes=0;
 const app=createTlcApiApp({
  config:{isProduction:false,resolvedAllowedOrigins:[]},
  authService:{verifyAccessToken:async()=>opts.actor===undefined?principal():opts.actor},
  db:{listProjects:async()=>[residential],applyProjectEdits:async(p:DirectoryProject[])=>opts.effective??p,listPrivateProjectContactRows:async()=>{reads++;if(opts.errored)throw Error('private diagnostic');return opts.rows??rows;},createProjectDraft:async()=>{writes++;return true;},saveProjectEdit:async()=>{writes++;return {};}},
  masterSheet:{isConfigured:()=>true,isAuthorizedSheet:()=>opts.authorized!==false,fetchActiveProjects:async()=>({projects:opts.live??[one,two]})},
 } as unknown as TlcServerDeps);
 const server=app.listen(0,'127.0.0.1');
 try{await once(server,'listening');const a=server.address();assert.ok(a&&typeof a!=='string');const resp=await fetch('http://127.0.0.1:'+a.port+(opts.path??'/api/admin/project-contacts'),{method:opts.method??'GET',headers:{Authorization:'Bearer synthetic','Content-Type':'application/json'},...(opts.body===undefined?{}:{body:JSON.stringify(opts.body)})});return {status:resp.status,body:await resp.json(),cache:resp.headers.get('cache-control'),reads,writes};}
 finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
}
test('HTTP private directory requires verified active approval staff and paginates without writes',async()=>{
 for(const actor of [null,principal(UserRole.READ_ONLY),principal(UserRole.ADMIN,'Pending Approval'),principal(UserRole.DEVELOPER),principal(UserRole.SUPER_ADMIN,'Suspended'),principal(UserRole.SUPER_ADMIN,'Active',false)]){
   const r=await request({actor});assert.ok([401,403].includes(r.status));assert.equal(r.reads,0);
 }
 for(const role of [UserRole.ADMIN,UserRole.SALES_EXECUTIVE]){
   const allowed=await request({actor:principal(role)});
   assert.equal(allowed.status,200);assert.equal(allowed.writes,0);
 }
 const r=await request({path:'/api/admin/project-contacts?offset=1&limit=1'});
 assert.equal(r.status,200);assert.match(r.cache||'',/no-store/);assert.equal(r.body.total,2);assert.equal(r.body.items.length,1);assert.equal(r.body.items[0].phone,sourcing.phone);assert.equal(r.writes,0);
 for(const path of ['/api/admin/project-contacts?limit=101','/api/admin/project-contacts?offset=-1','/api/admin/project-contacts?offset=1&offset=2','/api/admin/project-contacts?phone=9000000000']){
   const r=await request({path});assert.equal(r.status,400);assert.equal(r.reads,0);
 }
});
test('directory fails closed on unavailable authority, empty source, or database failure',async()=>{
 for(const opts of [{authorized:false},{live:[]},{errored:true}]){
  const r=await request(opts);assert.equal(r.status,503);assert.equal(r.body.code,'CONTACT_DIRECTORY_UNAVAILABLE');assert.doesNotMatch(JSON.stringify(r.body),/private diagnostic|9000000000/);
 }
});
test('draft creation rejects corrected-name duplicates and empty authority; sheet edit cannot use stale fallback',async()=>{
 const body={officialName:'Corrected One',locality:'Kharadi',constructionStatus:'Completed'};
 const r=await request({path:'/api/admin/projects',method:'POST',body,effective:[{...one,officialName:'Corrected One'}]});assert.equal(r.status,409);assert.equal(r.writes,0);
 const empty=await request({path:'/api/admin/projects',method:'POST',body,live:[]});assert.equal(empty.status,503);assert.equal(empty.writes,0);
 const renamed=await request({path:'/api/admin/projects/prj-one',method:'PATCH',body:{officialName:two.officialName}});assert.equal(renamed.status,409);assert.equal(renamed.writes,0);
 const disabled=await request({path:'/api/admin/projects/prj-one',method:'PATCH',body:{developerStockStatus:'Sold Out'},authorized:false});assert.equal(disabled.status,503);assert.equal(disabled.writes,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createTlcApiApp,type TlcServerDeps} from '../server/app.js';
import {UserRole} from '../src/types/tlc.js';
const fixture=(runtime?:TlcServerDeps['shortsRuntime'])=>({
 config:{isProduction:false,resolvedAllowedOrigins:[]},
 authService:{verifyAccessToken:async(t:string)=>({id:t,role:t==='admin'?UserRole.ADMIN:t==='super'?UserRole.SUPER_ADMIN:UserRole.BROKER,status:t==='suspended'?'Suspended':'Active',tokenVerified:true,email:'fixture@example.invalid',name:'Fixture'})},
 db:{isConfigured:()=>true},masterSheet:{isConfigured:()=>false},shortsRuntime:runtime
} as unknown as TlcServerDeps);
async function withApi(runtime:TlcServerDeps['shortsRuntime']|undefined,check:(base:string)=>Promise<void>){
 const server=createTlcApiApp(fixture(runtime)).listen(0,'127.0.0.1');
 try{await once(server,'listening');const addr=server.address();assert.ok(addr&&typeof addr!=='string');await check('http://127.0.0.1:'+addr.port)}finally{server.close();server.closeAllConnections()}
}
const moderate=(base:string,token:string,body:unknown)=>fetch(base+'/api/admin/shorts/moderate',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
const command={id:'short-fixture',expectedVersion:2,action:'approve'};
test('unconfigured runtime is explicit and fail closed',()=>withApi(undefined,async base=>{
 const status=await fetch(base+'/api/public/shorts/status');assert.deepEqual(await status.json(),{ok:true,available:false});
 const feed=await fetch(base+'/api/public/shorts');assert.equal(feed.status,503);assert.match(feed.headers.get('cache-control')||'',/no-store/);
 assert.equal((await moderate(base,'admin',command)).status,503);
 assert.equal((await moderate(base,'broker',command)).status,403);
 assert.equal((await moderate(base,'',command)).status,401);
}));
test('host forwards only authenticated review commands and delegates public validation',async()=>{
 const commands:unknown[]=[];
 await withApi({publicRequest:async(method,target)=>({status:200,headers:{'cache-control':'private, no-store'},body:{method,target}}),moderate:async(actor,cmd)=>{commands.push([actor,cmd]);return {ok:true}}},async base=>{
  assert.equal((await fetch(base+'/api/public/shorts/status').then(r=>r.json())).available,true);
  const feed=await fetch(base+'/api/public/shorts?limit=12');
  assert.deepEqual(await feed.json(),{method:'GET',target:'/api/public/shorts?limit=12'});
  for(const token of ['broker','suspended',''])assert.ok([401,403].includes((await moderate(base,token,command)).status));
  assert.equal((await moderate(base,'admin',{...command,actorId:'spoof'})).status,400);
  assert.equal((await moderate(base,'admin',command)).status,200);
  assert.deepEqual(commands,[['admin',command]]);
 });
});

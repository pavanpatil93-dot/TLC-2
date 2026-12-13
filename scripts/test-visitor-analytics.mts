import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createTlcApiApp} from '../server/app.ts';
import {UserRole} from '../src/types/tlc.ts';
let writes=0;
const server=createTlcApiApp({
  config:{resolvedAllowedOrigins:[]},
  authService:{verifyAccessToken:async (token:string)=>({
    role:token==='staff'?UserRole.ADMIN:UserRole.SUPER_ADMIN,
    status:token==='inactive'?'Suspended':'Active'
  })},
  db:{recordTraffic:async(values:unknown[])=>{assert.equal(values.length,8);writes++},
    trafficReport:async(days:number)=>({days})}
} as any).listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+(server.address() as any).port+'/api/';
try{
  for(const [token,expected] of [['',401],['staff',403],['inactive',403],['super',200]] as const){
    const response=await fetch(base+'admin/traffic?days=7',{headers:token?{Authorization:'Bearer '+token}:{}});
    assert.equal(response.status,expected);
    if(expected===200)assert.equal((await response.json()).report.days,7);
  }
  for(const page of ['dashboard','crm']){
    await fetch(base+'traffic',{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},
      body:JSON.stringify({visitor:crypto.randomUUID(),page,listing:'',source:'Google',event:'view',seconds:0})});
  }
  assert.equal(writes,1);
  console.log('Visitor access and ingestion checks passed');
}finally{server.close()}

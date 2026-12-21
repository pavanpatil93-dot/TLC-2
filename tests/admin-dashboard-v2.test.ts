import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { createAdminRevenueRouter, currentBusinessMonth, monthlyReceiptSummary, validTarget, postgresRevenueTargets } from '../server/adminRevenue.js';
import { createInMemoryBrokerageLedgerStore } from '../server/brokerageLedgerRoute.js';
import { UserRole, type CrmDealItem } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';

const now = new Date('2026-12-31T19:00:00Z'); // 1 January IST
const actor: AuthenticatedPrincipal = { id: 'synthetic-admin', email: 'admin@example.invalid', name: 'Fixture', phone: '', role: UserRole.SUPER_ADMIN, status: 'Active', division: 'All Businesses', authProvider: 'staff', tokenVerified: true };
const payment = { id: 'r1', amount: 1200, receivedAt: '2027-01-01', reference: 'synthetic', recordedBy: 'fixture' };
const deal = (payments?: CrmDealItem['payments']) => ({ id: 'deal-1', payments, clientName:'PRIVATE_FIXTURE' } as CrmDealItem);
test('IST month boundary; receipts only, no stage-estimated revenue, no duplicate receipt', () => {
  assert.equal(currentBusinessMonth(now), '2027-01');
  assert.deepEqual(monthlyReceiptSummary([deal([payment,{...payment,id:'old',receivedAt:'2026-12-31'}]), {...deal(),id:'deal-2'}], '2027-01'), { collectedPaise:120000, unreconciledDeals:1 });
  assert.throws(() => monthlyReceiptSummary([deal([payment,payment])], '2027-01'));
  assert.throws(() => monthlyReceiptSummary([deal([{...payment,receivedAt:'2027-01-32'}])], '2027-01'));
  for (const invalid of [0,-1,1.01,'100',Infinity,100_000_000_001]) assert.equal(validTarget(invalid),false);
  assert.equal(validTarget(null),true);
});
test('target is append-only, parameterized and confirms actual database write', async () => {
  const records: Array<{text:string,values:unknown[]}> = [];
  const pool = {query:async(text:string,values:unknown[]) => { records.push({text,values}); return text.startsWith('SELECT') ? { rows:[{target:50000}] } : {rowCount:1,rows:[{id:1}]}; }};
  const store = postgresRevenueTargets(pool as never);
  assert.equal(await store.get('2027-01'),50000);
  await store.set('2027-01',250000,actor);
  assert.match(records[1].text,/INSERT INTO public\.tlc_audit_logs/);
  assert.deepEqual(JSON.parse(records[1].values[5] as string),{targetPaise:250000});
  const failed = postgresRevenueTargets({query:async()=>({rowCount:0})} as never);
  await assert.rejects(() => failed.set('2027-01',250000,actor),/not confirmed/);
});
test('HTTP revenue authorization, no-store, persist and reload, invalid month rejected and clear', async () => {
  let target:number|null=null, reads=0,writes=0;
  const app=express(); app.use(express.json());
  const ledger=createInMemoryBrokerageLedgerStore([{...deal([payment]),auditHistory:[]}]);
  const targets={ get:async()=>{reads++; return target;},set:async(_month:string,v:number|null)=>{writes++;target=v;} };
  app.use('/api/admin/revenue',createAdminRevenueRouter({targets,ledger,getPrincipal:req=> {
    switch(req.get('Authorization')) {
      case 'Bearer super':return actor;
      case 'Bearer admin':return {...actor,role:UserRole.ADMIN};
      case 'Bearer pending':return {...actor,status:'Pending Approval'};
      case 'Bearer broker':return {...actor,role:UserRole.BROKER};
      default:return null;
    }
  },clock:()=>now}));
  const server=app.listen(0,'127.0.0.1');
  try {
    await once(server,'listening');const address=server.address();assert.ok(address && typeof address!=='string');
    const url='http://127.0.0.1:'+address.port+'/api/admin/revenue';
    const request=(token?:string,body?:unknown)=>fetch(url+(body===undefined?'':'/target'),{method:body===undefined?'GET':'PUT',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    for (const role of ['admin','broker','pending',undefined]) {
      for (const body of [undefined,{month:'2027-01',targetPaise:50000}]) {
        const r=await request(role,body);assert.equal(r.status,role?403:401);assert.match(r.headers.get('cache-control')||'',/no-store/);
      }
    }
    assert.equal(reads,0); assert.equal(writes,0);
    assert.equal((await request('super',{month:'2026-12',targetPaise:50000})).status,400);
    assert.equal((await request('super',{month:'2027-01',targetPaise:-5})).status,400);
    assert.equal((await request('super',{month:'2027-01',targetPaise:50000})).status,200);
    const r=await request('super'); const data=await r.json(); assert.deepEqual(data,{ok:true,month:'2027-01',targetPaise:50000,collectedPaise:120000,unreconciledDeals:0});
    assert.doesNotMatch(JSON.stringify(data),/PRIVATE_FIXTURE|synthetic|reference|recordedBy/);
    assert.equal((await request('super',{month:'2027-01',targetPaise:null})).status,200);
    assert.equal((await (await request('super')).json()).targetPaise,null);
    assert.equal(writes,2);
  } finally { server.closeAllConnections(); await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve())); }
});

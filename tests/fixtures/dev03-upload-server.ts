// Disposable browser fixture. Never import from application runtime.
import express from 'express';
import { randomUUID } from 'node:crypto';
import { createTlcApiApp, type TlcServerDeps } from '../../server/app.js';
import { createPostgresRepository } from '../../server/db.js';
import { syntheticInventoryPool } from '../support/inventory-postgres-fixture.js';
import type { ServerRuntimeConfig } from '../../server/config.js';
import { UserRole } from '../../src/types/tlc.js';

if (process.env.TLC_SYNTHETIC_INVENTORY_DB !== '1') throw Error('Disposable database required');
const schema='dev03_browser_'+randomUUID().replace(/-/g,'');
const pool=syntheticInventoryPool();
const url=new URL('postgresql://tlc_fixture:fixture-only-password@localhost:55433/tlc_inventory_fixture');
url.searchParams.set('options','-c search_path='+schema);
const config={databaseUrl:url.toString(),isVercel:false,isProduction:false,resolvedAllowedOrigins:[]} as ServerRuntimeConfig;
const db=createPostgresRepository(config);
await pool.query('CREATE SCHEMA '+schema);
await pool.query('CREATE TABLE '+schema+'.tlc_properties (id text PRIMARY KEY,property_code text NOT NULL,verification_status text NOT NULL,availability_status text NOT NULL,payload jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT NOW())');
await pool.query('CREATE TABLE '+schema+'.tlc_audit_logs (actor_id text,actor_email text,actor_role text,action text,resource_type text,resource_id text,metadata jsonb,created_at timestamptz)');
const actor={id:'dev03-fixture-owner',email:'owner@example.invalid',name:'Fixture Owner',role:UserRole.OWNER,status:'Active'};
const api=createTlcApiApp({config,db,authService:{verifyAccessToken:async(token:string)=>token==='fixture-only'?actor:null},
  masterSheet:{confirmedInventoryCodes:async()=>new Set()}} as unknown as TlcServerDeps);
const app=express();
app.get('/fixture/health',(_req,res)=>res.json({ok:true}));
app.get('/fixture/properties',async(_req,res)=>{
  const rows=await db.listProperties();
  res.json(rows.filter(p=>p.submittedById===actor.id));
});
app.get('/fixture',(_req,res)=>res.type('html').send('<!doctype html><div id="root"></div><script src="/fixture/bundle.js"></script>'));
app.get('/fixture/bundle.js',(_req,res)=>res.sendFile(process.env.DEV03_BROWSER_BUNDLE!));
app.use(api);
const server=app.listen(4179,'127.0.0.1');
let stopping=false;
async function stop(){
  if(stopping)return;stopping=true;
  server.close();
  try{await db.close();await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');}finally{await pool.end();}
}
process.on('SIGTERM',()=>{void stop().finally(()=>process.exit(0));});
process.on('SIGINT',()=>{void stop().finally(()=>process.exit(0));});

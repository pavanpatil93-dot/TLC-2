import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import express from 'express';
import { syntheticInventoryPool } from './support/inventory-postgres-fixture.js';
import { createPostgresSiteVisitStore } from '../server/siteVisitsPostgres.js';
import { createSiteVisitsRouter, type SiteVisitRecord } from '../server/siteVisitsRoute.js';
import type { BrokerageLedgerPrincipal } from '../server/brokerageLedgerRoute.js';
import { UserRole } from '../src/types/tlc.js';

test('site-visit migration, real postgres persistence, RLS and broker boundary', async () => {
  // This helper refuses every non-fixture environment and uses a fixed localhost CI database.
  const pool = syntheticInventoryPool();
  const pool2 = syntheticInventoryPool();
  let server: http.Server | undefined;
  const ownerA = 'fixture-broker-a', ownerB = 'fixture-broker-b';
  const baseVisit: SiteVisitRecord = {
    id:'fixture-visit-a',createdBy:ownerA,assignedTo:ownerA,clientName:'Synthetic Client',
    propertyOrProject:'Synthetic Tower',visitDateIst:'2026-12-20',visitTimeIst:'14:30',
    meetingLocation:'Fixture Lobby',contactPerson:'Synthetic Contact',instructions:'',
    status:'Scheduled',updatedAt:'2026-12-19T10:00:00.000Z',
  };
  try {
    const db = await pool.query('SELECT current_database() AS name');
    assert.equal(db.rows[0].name, 'tlc_inventory_fixture');
    await pool.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    END $$;`);
    const migration = await readFile(new URL('../supabase/migrations/20261219090000_crm_site_visits.sql',import.meta.url),'utf8');
    await pool.query(migration);
    await pool.query(migration);
    const security = await pool.query(`SELECT c.relrowsecurity AS rls,
      has_table_privilege('anon','public.tlc_crm_site_visits','SELECT') AS anon_read,
      has_table_privilege('authenticated','public.tlc_crm_site_visits','SELECT') AS user_read,
      has_table_privilege('authenticated','public.tlc_crm_site_visits','INSERT') AS user_write
      FROM pg_class c WHERE c.oid='public.tlc_crm_site_visits'::regclass`);
    assert.deepEqual(security.rows[0],{rls:true,anon_read:false,user_read:false,user_write:false});
    const store = createPostgresSiteVisitStore(pool);
    assert.deepEqual(await store.save(baseVisit),baseVisit);
    await store.save({...baseVisit,id:'fixture-visit-b',createdBy:ownerB,assignedTo:ownerB});
    const reopened = createPostgresSiteVisitStore(pool2);
    assert.deepEqual(await reopened.list(ownerA),[baseVisit]);
    assert.equal(await reopened.get(baseVisit.id,ownerB),null);
    await assert.rejects(()=>reopened.save({...baseVisit,createdBy:ownerB,assignedTo:ownerB}),/not confirmed/);
    assert.deepEqual(await reopened.get(baseVisit.id,ownerA),baseVisit);
    let principal: BrokerageLedgerPrincipal | null = {userId:ownerB,role:UserRole.BROKER,status:'Active',tokenVerified:true};
    const app = express();
    app.use(express.json());
    app.use('/visits',createSiteVisitsRouter({store:reopened,getPrincipal:()=>principal}));
    server = http.createServer(app);
    await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+(server.address() as {port:number}).port+'/visits';
    const list=await fetch(url);
    assert.equal(list.status,200);
    assert.match(list.headers.get('cache-control')||'',/no-store/);
    assert.deepEqual((await list.json()).visits.map((v:SiteVisitRecord)=>v.id),['fixture-visit-b']);
    const patch=()=>fetch(url+'/'+baseVisit.id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({status:'Confirmed'})});
    assert.equal((await patch()).status,404);
    principal={userId:ownerA,role:UserRole.BROKER,status:'Active',tokenVerified:false};
    assert.equal((await fetch(url)).status,403);
    principal={userId:ownerA,role:UserRole.BROKER,status:'Active',tokenVerified:true};
    assert.equal((await patch()).status,200);
    assert.equal((await store.get(baseVisit.id,ownerA))?.status,'Confirmed');
    principal=null;
    assert.equal((await fetch(url)).status,401);
  } finally {
    if (server) await new Promise<void>(resolve=>server!.close(()=>resolve()));
    await pool.end();
    await pool2.end();
  }
});

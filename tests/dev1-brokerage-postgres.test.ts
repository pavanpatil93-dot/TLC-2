import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { syntheticInventoryPool } from './support/inventory-postgres-fixture.js';
import { createPostgresBrokerageLedgerStore } from '../server/brokerageLedgerPostgres.js';
import type { PersistentDealRecord } from '../server/brokerageLedgerRoute.js';
import { UserRole } from '../src/types/tlc.js';

test('brokerage schema is private, persists receipt side and prevents cross-process stale receipt writes',async()=>{
  const pool1=syntheticInventoryPool(),pool2=syntheticInventoryPool();
  try {
    assert.equal((await pool1.query('select current_database() as name')).rows[0].name,'tlc_inventory_fixture');
    await pool1.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    END $$;`);
    const sql=await readFile(new URL('../supabase/migrations/20261219100000_crm_brokerage_ledger.sql',import.meta.url),'utf8');
    await pool1.query(sql);await pool1.query(sql);
    const security=await pool1.query(`SELECT c.relrowsecurity AS rls,
      has_table_privilege('anon',c.oid,'SELECT') AS anon_read,
      has_table_privilege('authenticated',c.oid,'INSERT') AS user_write
      FROM pg_class c WHERE c.oid IN ('public.tlc_crm_deals'::regclass,'public.tlc_crm_deal_receipts'::regclass,'public.tlc_crm_deal_audit'::regclass)`);
    assert.equal(security.rows.length,3);
    assert.ok(security.rows.every(r=>r.rls && !r.anon_read && !r.user_write));
    const a=createPostgresBrokerageLedgerStore(pool1),b=createPostgresBrokerageLedgerStore(pool2);
    const base:PersistentDealRecord={id:'fixture-deal-1',clientName:'Synthetic',propertyCode:'FIX-1',projectName:'Fixture Building',location:'Pune',transaction:'Lease',dealValue:1000,brokerageAmount:1000,gstIncluded:false,stage:'LOI / Token',expectedCloseDate:'2026-12-30',ownerName:'',assignedTo:'fixture-admin',notes:'',updatedAt:'2026-12-19T00:00:00Z',payments:[],auditHistory:[{id:'fixture-audit-1',dealId:'fixture-deal-1',action:'deal.created',actorId:'fixture-admin',actorRole:UserRole.ADMIN,timestamp:'2026-12-19T00:00:00Z',details:{}}]};
    await a.saveDeal(base);
    const before1=(await a.getDeal(base.id))!,before2=(await b.getDeal(base.id))!;
    for(const [i,deal] of [before1,before2].entries()){
      deal.payments=[{id:'fixture-payment-'+i,amount:750,reference:'fixture-ref-'+i,receivedAt:'2026-12-19',recordedBy:'fixture-admin',side:'Client'}];
      deal.auditHistory.push({...base.auditHistory[0],id:'fixture-audit-receipt-'+i,action:'receipt.recorded'});
    }
    const results=await Promise.allSettled([a.saveDeal(before1),b.saveDeal(before2)]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(results.filter(r=>r.status==='rejected').length,1);
    const after=(await b.getDeal(base.id))!;
    assert.equal(after.payments?.length,1);
    assert.equal(after.payments?.[0].amount,750);
    assert.equal(after.payments?.[0].side,'Client');
    assert.equal(after.auditHistory.length,2);
  }finally{await pool1.end();await pool2.end();}
});

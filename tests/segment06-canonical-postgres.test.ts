import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {createOperationalInventoryReader} from '../server/superAdminCanonicalInventoryReader.js';
import {UserRole,InventoryTab,ArchiveStatus,AvailabilityStatus,VerificationStatus} from '../src/types/tlc.js';

// Disposable CI-only fixture. No environment DSN, remote host, or production database access.
if(process.env.SEGMENT06_DISPOSABLE_POSTGRES!=='1')throw Error('Requires explicit disposable PostgreSQL CI fixture');
const pool=new Pool({host:'127.0.0.1',port:55436,database:'segment06_fixture',user:'fixture',password:'fixture-only',max:2,connectionTimeoutMillis:2000});
const scope={actorId:'admin-a',segment:'Commercial',coverage:'commercial-management'} as const;
const p={id:'property-a',propertyCode:'CP-A',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,projectName:'Tower',
 location:'Kharadi',archiveStatus:ArchiveStatus.ACTIVE,verificationStatus:VerificationStatus.VERIFIED,
 availabilityStatus:AvailabilityStatus.AVAILABLE,approvalStatus:'Approved',lastVerifiedDate:'2026-12-01',
 builtUpAreaSqFt:800,priceOrRent:40000,rent:40000,priceSale:null,ownerPhone:'PRIVATE_CONTACT'};
test('actual disposable PostgreSQL reads canonical columns and microsecond evidence in read-only repeatable-read transaction',async()=>{
  try{
    await pool.query('CREATE TABLE tlc_user_profiles(user_id text PRIMARY KEY,email text NOT NULL,role text NOT NULL,status text NOT NULL)');
    await pool.query('CREATE TABLE tlc_properties(id text PRIMARY KEY,property_code text NOT NULL,verification_status text NOT NULL,availability_status text NOT NULL,updated_at timestamptz NOT NULL,payload jsonb NOT NULL)');
    await pool.query('INSERT INTO tlc_user_profiles VALUES($1,$2,$3,$4)',[scope.actorId,'fixture@theleasingcompany.in',UserRole.SUPER_ADMIN,'Active']);
    await pool.query('INSERT INTO tlc_properties VALUES($1,$2,$3,$4,$5,$6::jsonb)',
      [p.id,p.propertyCode,p.verificationStatus,p.availabilityStatus,'2026-01-01T00:00:00.123456Z',JSON.stringify(p)]);
    const reader=createOperationalInventoryReader(pool,{readPriceEvidence:async(client,ids)=>{
      assert.equal((await client.query('SHOW transaction_read_only')).rows[0].transaction_read_only,'on');
      assert.equal((await client.query('SHOW transaction_isolation')).rows[0].transaction_isolation,'repeatable read');
      assert.equal(ids[0].version,'2026-01-01T00:00:00.123456Z');
      return [{propertyId:p.id,propertyCode:p.propertyCode,version:ids[0].version,currency:'INR',kind:'lease',
        priceOrRent:40000,rent:40000,priceSale:null}];
    }});
    const valid=await reader(scope);assert.equal(valid.state,'complete');
    if(valid.state!=='complete')throw Error('valid snapshot unavailable');
    assert.equal(valid.records.length,1);assert.equal(valid.records[0].ownerPhone,undefined);
    const mutating=createOperationalInventoryReader(pool,{readPriceEvidence:async(client)=>{
      await client.query('UPDATE tlc_properties SET property_code=$1',['FORGED']);return [];
    }});
    assert.equal((await mutating(scope)).state,'unavailable');
    assert.equal((await pool.query('SELECT property_code FROM tlc_properties')).rows[0].property_code,p.propertyCode);
    await pool.query("UPDATE tlc_properties SET availability_status='Sold' WHERE id=$1",[p.id]);
    assert.equal((await reader(scope)).state,'unavailable');
    await pool.query("UPDATE tlc_user_profiles SET status='Suspended' WHERE user_id=$1",[scope.actorId]);
    assert.equal((await reader(scope)).state,'unavailable');
  }finally{await pool.end();}
});

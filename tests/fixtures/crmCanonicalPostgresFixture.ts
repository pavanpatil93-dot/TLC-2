import { fixture } from './crmFoundationPostgresFixture';
import { createCrmFoundationPostgresRepository } from '../../server/crmFoundationPostgres';
import { createCrmFoundationService } from '../../server/crmFoundationRepository';
import { InventoryTab, UserRole, TLC_ENQUIRY_CONTACT_CONSENT_VERSION as version } from '../../src/types/tlc';
const consentAt='2026-12-15T10:00:00.000Z';
export async function canonicalFixture(){
  const f=await fixture();
  try{
    await f.pool.query(`
      CREATE TABLE ${f.t('canonical_enquiries')} (id text PRIMARY KEY,property_id text,requester_id text NOT NULL,status text NOT NULL,payload jsonb NOT NULL);
      CREATE TABLE ${f.t('canonical_properties')} (id text PRIMARY KEY,property_code text NOT NULL,payload jsonb NOT NULL);
      CREATE TABLE ${f.t('canonical_projects')} (id text PRIMARY KEY,payload jsonb NOT NULL);
      CREATE TABLE ${f.t('canonical_accounts')} (id text PRIMARY KEY,role text NOT NULL,status text NOT NULL,division text);
      CREATE TABLE ${f.t('canonical_intake')} (source_id text PRIMARY KEY,requester_id text NOT NULL,channel text NOT NULL,property_id text,project_id text,
        consent_version text NOT NULL,consent_at text NOT NULL,revoked boolean NOT NULL,authenticated_client_id text);
    `);
    await f.pool.query('INSERT INTO '+f.t('canonical_properties')+' VALUES ($1,$2,$3::jsonb)',['p1','P-1',JSON.stringify({id:'p1',propertyCode:'P-1',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,projectId:'pr1'})]);
    await f.pool.query('INSERT INTO '+f.t('canonical_projects')+' VALUES ($1,$2::jsonb)',['pr1',JSON.stringify({id:'pr1',division:'Commercial'})]);
    await f.pool.query('INSERT INTO '+f.t('canonical_accounts')+' VALUES ($1,$2,$3,$4),($5,$6,$7,$8),($9,$10,$11,$12)',
      ['client-1',UserRole.CLIENT,'Active','External Portal','staff-1',UserRole.SALES_EXECUTIVE,'Active','Commercial','admin-1',UserRole.ADMIN,'Active','Commercial']);
    for(const id of ['enq-1','enq-2']){
      await f.pool.query('INSERT INTO '+f.t('canonical_enquiries')+' VALUES ($1,$2,$3,$4,$5::jsonb)',[id,'p1','client-1','New',JSON.stringify({
        id,propertyId:'p1',propertyCode:'P-1',projectId:'pr1',requesterId:'client-1',requesterRole:UserRole.CLIENT,status:'New',
        submissionChannel:'Authenticated Portal',contactConsent:true,contactConsentAt:consentAt,contactConsentVersion:version})]);
      await f.pool.query('INSERT INTO '+f.t('canonical_intake')+' VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,'client-1','Authenticated Portal','p1','pr1',version,consentAt,false,'client-1']);
    }
    return {...f,service:createCrmFoundationService(createCrmFoundationPostgresRepository(f.pool,f.schema,{canonicalEvidence:true}))};
  }catch(e){await f.close();throw e;}
}

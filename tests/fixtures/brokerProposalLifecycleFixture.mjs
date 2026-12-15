import { fixture } from './brokerProposalPostgresFixture.mjs';
import { createBrokerProposalService } from '../../server/brokerProposalRepository.ts';
import { createProposalLifecyclePostgresRepository } from '../../server/brokerProposalLifecyclePostgres.ts';
import { createProposalLifecycleService } from '../../server/brokerProposalLifecycle.ts';

export async function lifecycleFixture(options={}){
 const f=await fixture(),{pool,t}=f;
 try{
  await pool.query(`
   INSERT INTO ${t('actors')} VALUES ('client-a','Registered Client','Active','External Portal');
   CREATE TABLE ${t('crm_clients')} (id text PRIMARY KEY,verified_account_id text NOT NULL REFERENCES ${t('actors')}(id));
   CREATE TABLE ${t('crm_requirements')} (id text PRIMARY KEY,client_id text NOT NULL REFERENCES ${t('crm_clients')}(id),source_id text NOT NULL UNIQUE,version bigint NOT NULL CHECK(version>0),segment text NOT NULL,transaction_type text NOT NULL,active boolean NOT NULL);
   CREATE TABLE ${t('crm_links')} (broker_requirement_id text PRIMARY KEY REFERENCES ${t('requirements')}(id),broker_account_id text NOT NULL REFERENCES ${t('actors')}(id),broker_version bigint NOT NULL,crm_requirement_id text NOT NULL UNIQUE REFERENCES ${t('crm_requirements')}(id),crm_version bigint NOT NULL,verified boolean NOT NULL);
   CREATE TABLE ${t('crm_consents')} (source_id text PRIMARY KEY,client_account_id text NOT NULL REFERENCES ${t('actors')}(id),version text NOT NULL,consented_at timestamptz NOT NULL,revoked boolean NOT NULL,channel text NOT NULL);
   CREATE TABLE ${t('proposal_consent_proofs')} (
    proposal_id uuid PRIMARY KEY REFERENCES ${t('proposals')}(id),crm_requirement_id text NOT NULL,crm_requirement_version bigint NOT NULL CHECK(crm_requirement_version>0),
    consent_source_id text NOT NULL,consent_version text NOT NULL,consented_at timestamptz NOT NULL
   );
   CREATE TRIGGER immutable_consent_proof BEFORE UPDATE OR DELETE ON ${t('proposal_consent_proofs')} FOR EACH ROW EXECUTE FUNCTION "${f.schema}".deny_mutation();
   CREATE TABLE ${t('lifecycle_events')} (
    id uuid PRIMARY KEY,proposal_id uuid NOT NULL REFERENCES ${t('proposals')}(id),revision bigint NOT NULL,previous_revision bigint NOT NULL,
    from_status text NOT NULL,status text NOT NULL,actor_id text NOT NULL REFERENCES ${t('actors')}(id),occurred_at timestamptz NOT NULL,
    crm_requirement_id text,crm_requirement_version bigint,consent_source_id text,
    CONSTRAINT broker_lifecycle_revision_unique UNIQUE(proposal_id,revision),
    CHECK(revision=previous_revision+1 AND previous_revision>=1 AND revision<=9007199254740991),
    CHECK((from_status='Prepared for review' AND status IN ('Reviewed','Rejected','Withdrawn')) OR (from_status='Reviewed' AND status='Withdrawn')),
    CHECK((status='Reviewed' AND crm_requirement_id IS NOT NULL AND crm_requirement_version>0 AND consent_source_id IS NOT NULL)
      OR (status<>'Reviewed' AND crm_requirement_id IS NULL AND crm_requirement_version IS NULL AND consent_source_id IS NULL))
   );
   CREATE TRIGGER immutable_lifecycle BEFORE UPDATE OR DELETE ON ${t('lifecycle_events')} FOR EACH ROW EXECUTE FUNCTION "${f.schema}".deny_mutation();
   INSERT INTO ${t('crm_clients')} VALUES ('crm-client-a','client-a');
   INSERT INTO ${t('crm_requirements')} VALUES ('crm-req-a','crm-client-a','enq-a',1,'Commercial','Lease',true);
   INSERT INTO ${t('crm_consents')} VALUES ('enq-a','client-a','tlc-enquiry-contact-v1','2025-01-01T00:00:00Z',false,'Authenticated Portal');
  `);
  const req={id:'req-a',requirementCode:'REQ-1',segment:'Commercial',status:'Active',transactionType:'Lease',propertyType:'Office',locations:['Kharadi'],preferredProjects:[],minAreaSqFt:800,maxAreaSqFt:1200,budgetMin:50000,budgetMax:100000,postedByAccountId:'broker-a'};
  const prop={id:'prop-a',propertyCode:'PROP-1',portfolio:'Commercial',propertyType:'Office',location:'Kharadi',projectName:'Synthetic Park',transactionType:'Lease',tab:'Off Lease',archiveStatus:'Active',availabilityStatus:'Available',verificationStatus:'Verified',approvalStatus:'Approved',carpetAreaSqFt:1000,rent:75000,priceOrRent:75000,priceSale:null};
  await f.put('requirements',req);await f.put('properties',prop);
  await pool.query(`INSERT INTO ${t('crm_links')} VALUES ($1,$2,1,$3,1,true)`,[req.id,'broker-a','crm-req-a']);
  const receipt=options.skipProposal?null:await createBrokerProposalService(f.repo).submit('staff-a',{operationId:'op-a',requirementId:req.id,propertyId:prop.id,expectedRequirementVersion:1,expectedPropertyVersion:1});
  const repo=createProposalLifecyclePostgresRepository(pool,f.schema);
  return {...f,req,prop,proposalId:receipt?.proposalId??null,lifecycleRepo:repo,service:createProposalLifecycleService(repo),
   async history(){return (await pool.query(`SELECT * FROM ${t('lifecycle_events')} ORDER BY revision`)).rows;}};
 }catch(e){await f.close();throw e;}
}

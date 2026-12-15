import type { PoolClient } from 'pg';
import type { CanonicalCrmEvidenceReader, CanonicalEnquiryRow, CanonicalPropertyRow, CanonicalProjectRow,
  CanonicalAccountRow, CanonicalIntakeEvidence } from './crmCanonicalEvidence.js';

/** Test-schema only. Caller must hold one serializable transaction on connection.
 * No pool acquisition, DDL, live table names, or environment configuration. */
export function createCanonicalEvidencePostgresReader(connection:PoolClient,schema:string):CanonicalCrmEvidenceReader {
  if(!/^crm_test_[a-f0-9]{32}$/.test(schema))throw new Error('Disposable CRM schema required');
  const table=(name:string)=>'"'+schema+'"."'+name+'"';
  return {
    async lockEnquiry(id){
      return (await connection.query<CanonicalEnquiryRow>(
        `SELECT id,property_id AS "propertyId",requester_id AS "requesterId",status,payload FROM ${table('canonical_enquiries')} WHERE id=$1 FOR SHARE`,[id])).rows[0]??null;
    },
    async lockProperty(id){
      return (await connection.query<CanonicalPropertyRow>(
        `SELECT id,property_code AS "propertyCode",payload FROM ${table('canonical_properties')} WHERE id=$1 FOR SHARE`,[id])).rows[0]??null;
    },
    async lockProject(id){
      return (await connection.query<CanonicalProjectRow>(
        `SELECT id,payload FROM ${table('canonical_projects')} WHERE id=$1 FOR SHARE`,[id])).rows[0]??null;
    },
    async lockAccount(id){
      return (await connection.query<CanonicalAccountRow>(
        `SELECT id,role,status,division FROM ${table('canonical_accounts')} WHERE id=$1 FOR SHARE`,[id])).rows[0]??null;
    },
    async lockIntakeEvidence(id){
      return (await connection.query<CanonicalIntakeEvidence>(
        `SELECT source_id AS "sourceId",requester_id AS "requesterId",channel,property_id AS "propertyId",project_id AS "projectId",consent_version AS "consentVersion",consent_at AS "consentAt",revoked,authenticated_client_id AS "authenticatedClientId" FROM ${table('canonical_intake')} WHERE source_id=$1 FOR SHARE`,[id])).rows[0]??null;
    },
  };
}

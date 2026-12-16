import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { DirectoryProject, PropertyEnquiry } from '../src/types/tlc.js';
import { TLC_ENQUIRY_CONTACT_CONSENT_VERSION } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import { validAsset } from './brochurePolicy.mjs';

export interface BrochureAsset { project_id: string; object_key: string; sha256: string; enabled: boolean }
export function createBrochureRepository(pool: () => Pool) {
  return {
    async get(projectId: string): Promise<BrochureAsset | null> {
      const { rows } = await pool().query<BrochureAsset>('SELECT project_id,object_key,sha256,enabled FROM tlc_project_brochures WHERE project_id=$1',[projectId]);
      const a = rows[0]; return a && validAsset(a.project_id,a.sha256,a.object_key) ? a : null;
    },
    async review(projectId: string, objectKey: string, sha: string, actor: string) {
      // Replacement always disables previous publication; explicit separate enable required.
      await pool().query('INSERT INTO tlc_project_brochures(project_id,object_key,sha256,enabled,reviewed_by) VALUES($1,$2,$3,false,$4) ON CONFLICT(project_id) DO UPDATE SET object_key=EXCLUDED.object_key,sha256=EXCLUDED.sha256,enabled=false,reviewed_by=EXCLUDED.reviewed_by,reviewed_at=now()',[projectId,objectKey,sha,actor]);
    },
    async setEnabled(projectId: string, expectedSha: string, enabled: boolean) {
      const r=await pool().query('UPDATE tlc_project_brochures SET enabled=$3 WHERE project_id=$1 AND sha256=$2',[projectId,expectedSha,enabled]);
      return r.rowCount===1;
    },
    async counts(projectId: string) {
      const {rows} = await pool().query('SELECT (SELECT count(*)::int FROM tlc_brochure_enquiry_receipts WHERE project_id=$1) AS enquiries,(SELECT count(*)::int FROM tlc_brochure_download_events WHERE project_id=$1) AS authorizations,(SELECT count(*)::int FROM tlc_brochure_outbox o JOIN tlc_brochure_enquiry_receipts r USING(enquiry_id) WHERE r.project_id=$1 AND o.state=\'pending\') AS pending_deliveries',[projectId]);
      return rows[0];
    },
    async capture(project: DirectoryProject, expected: BrochureAsset, principal: AuthenticatedPrincipal): Promise<{enquiryId:string; repeated:boolean}|null> {
      const client=await pool().connect();
      try {
        await client.query('BEGIN');
        // Serialize rolling-window check and insertion even across serverless instances.
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify([project.id,principal.id])]);
        const asset=await client.query<BrochureAsset>('SELECT project_id,object_key,sha256,enabled FROM tlc_project_brochures WHERE project_id=$1 FOR SHARE',[project.id]);
        const current=asset.rows[0];
        if(!current?.enabled || current.sha256!==expected.sha256 || current.object_key!==expected.object_key) {
          await client.query('ROLLBACK'); return null;
        }
        // Recheck canonical persisted role/status when a profile exists; fail closed on changed authority.
        const profile=await client.query<{role:string;status:string}>('SELECT role,status FROM tlc_user_profiles WHERE user_id=$1 FOR SHARE',[principal.id]);
        if(profile.rows[0] && (profile.rows[0].role!==principal.role || profile.rows[0].status!=='Active')){
          await client.query('ROLLBACK'); return null;
        }
        const recent=await client.query<{enquiry_id:string}>("SELECT enquiry_id FROM tlc_brochure_enquiry_receipts WHERE project_id=$1 AND requester_id=$2 AND created_at > now()-interval '24 hours' ORDER BY created_at DESC LIMIT 1",[project.id,principal.id]);
        const repeated=!!recent.rows[0];
        const enquiryId=recent.rows[0]?.enquiry_id ?? 'ENQ-BR-'+randomUUID();
        if(!repeated){
          const timestamp=new Date().toISOString();
          const enquiry:PropertyEnquiry = {id:enquiryId,kind:'Property Enquiry',projectId:project.id,projectName:project.officialName,location:project.locality,requesterId:principal.id,requesterName:principal.name,requesterRole:principal.role,requesterEmail:principal.email || undefined,requesterPhone:principal.phone || undefined,requesterCompany:principal.company,message:'Website — Brochure Download',status:'New',createdAt:timestamp,updatedAt:timestamp,submissionChannel:'Authenticated Portal',contactConsent:true,contactConsentAt:timestamp,contactConsentVersion:TLC_ENQUIRY_CONTACT_CONSENT_VERSION};
          await client.query('INSERT INTO tlc_enquiries(id,property_id,requester_id,status,payload,created_at) VALUES($1,$2,$3,$4,$5::jsonb,now())',[enquiryId,project.id,principal.id,'New',JSON.stringify(enquiry)]);
          await client.query('INSERT INTO tlc_brochure_enquiry_receipts(enquiry_id,project_id,requester_id) VALUES($1,$2,$3)',[enquiryId,project.id,principal.id]);
          await client.query("INSERT INTO tlc_brochure_outbox(enquiry_id,destination) SELECT $1,d FROM unnest(ARRAY['commercial_crm_sheet','admin_email','admin_whatsapp']) d",[enquiryId]);
        }
        await client.query('INSERT INTO tlc_brochure_download_events(event_id,enquiry_id,project_id,requester_id,sha256) VALUES($1,$2,$3,$4,$5)',[randomUUID(),enquiryId,project.id,principal.id,current.sha256]);
        await client.query('COMMIT'); return {enquiryId,repeated};
      } catch(err) {await client.query('ROLLBACK').catch(()=>{}); throw err;} finally {client.release();}
    },
  };
}
export type BrochureRepository = ReturnType<typeof createBrochureRepository>;

import "server-only";
import {Pool} from "pg";
import {readPublicationPreview} from "./approved-sheets";
import type {PublicationApproval} from "./publication-approval";
import {brokerCatalog,type BrokerListing} from "./broker-catalog";
let pool:Pool|undefined;
export type BrokerCatalogResult={status:"ready"|"empty"|"unconfigured"|"unavailable";listings:BrokerListing[]};
export async function readBrokerCatalog():Promise<BrokerCatalogResult>{
 const url=process.env.TLC_PUBLICATION_READER_URL;
 if(!url||!process.env.TLC_MASTER_SHEET_ID||!process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL||!process.env.TLC_GOOGLE_PRIVATE_KEY)return {status:"unconfigured",listings:[]};
 try{
  pool??=new Pool({connectionString:url,max:2,connectionTimeoutMillis:2500,statement_timeout:4000});
  const read=async()=>(await pool!.query<PublicationApproval>("SELECT property_key,payload_sha256,expires_at::text,revoked_at::text FROM tlc.master_publication_approvals WHERE revoked_at IS NULL AND expires_at>now()")).rows;
  const initial=await read();if(!initial.length)return {status:"empty",listings:[]};
  const rows=await readPublicationPreview(new Set(initial.map(a=>a.property_key)));
  const current=await read();
  const listings=brokerCatalog(rows,current);
  return {status:listings.length?"ready":"empty",listings};
 }catch{return {status:"unavailable",listings:[]};}
}

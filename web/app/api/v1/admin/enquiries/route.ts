import {prepareVisitHandoffs} from "../../../../../lib/server/visit-handoff";
import {referralIdPattern} from "../../../../../lib/server/broker-referral";
import {NextResponse} from "next/server";
import {resolveVerifiedPrincipal,hasPermission,withSubjectTransaction,privateNoStore} from "../../../../../lib/server/authorization";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(request:Request){
 const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:privateNoStore});
 const p=await resolveVerifiedPrincipal(request);if(!p)return reply({error:"AUTHENTICATION_REQUIRED"},401);
 if(!hasPermission(p,"property:read_private"))return reply({error:"FORBIDDEN"},403);
 if(!["admin","employee"].includes(p.accountKind))return reply({error:"FORBIDDEN"},403);
 const id = new URL(request.url).searchParams.get("enquiry");
 if(id&&!referralIdPattern.test(id))return reply({error:"INVALID_ENQUIRY"},400);
 try{
  const rows=await withSubjectTransaction(p.subject,async db=>(await db.query<{property_public_ref: string | null; web_visit_requested_at: Date | null}>(
   "SELECT id,client_name AS contact_name,client_phone_e164 AS contact_phone_e164,web_property_ref AS property_public_ref,web_location AS requested_location,web_requirement AS requirement,enquiry_state AS status,created_at,web_broker_referrals,web_credited_broker,web_visit_requested_at FROM tlc.property_enquiries WHERE web_consent_at IS NOT NULL AND ($1::uuid IS NULL OR id=$1) ORDER BY created_at DESC LIMIT 100",[id])).rows);
  return reply({items:await prepareVisitHandoffs(rows),canCredit:p.permissions.has("account:manage")});
 }catch{return reply({error:"ENQUIRIES_UNAVAILABLE"},503);}
}

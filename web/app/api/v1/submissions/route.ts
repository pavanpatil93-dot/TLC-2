import {NextResponse} from "next/server";
import {resolveVerifiedPrincipal,hasPermission,privateNoStore,withSubjectTransaction} from "../../../../lib/server/authorization";
import {submissionDraft} from "../../../../lib/server/validation";
import {adminSiteUrl,sendAdminAlert} from "../../../../lib/server/admin-email";
import {staffSheetPublishingEnabled} from "../../../../lib/server/staff-sheet-publication";
export const runtime="nodejs";export const dynamic="force-dynamic";
const response=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:privateNoStore});
export async function GET(request:Request){
 const p=await resolveVerifiedPrincipal(request);
 if(!p)return response({error:"AUTHENTICATION_REQUIRED"},401);
 if(!hasPermission(p,"submission:create")&&!hasPermission(p,"submission:review"))return response({error:"FORBIDDEN"},403);
 try{
  const id = new URL(request.url).searchParams.get("submission");
  if (id && !/^[0-9a-f-]{36}$/i.test(id)) return response({error:"INVALID_ID"},400);
  const staffPublishing = p.accountKind === "employee" && staffSheetPublishingEnabled();
  const items = await withSubjectTransaction(p.subject, async db => (await db.query(
   `SELECT s.id, s.state, s.created_at, s.proposed_values - 'requestId' AS proposed_values
    ${staffPublishing ? ", CASE WHEN r.published_at IS NOT NULL THEN r.public_key END AS published_key" : ""}
    FROM tlc.property_submissions s
    ${staffPublishing ? "LEFT JOIN tlc.submission_publications r ON r.submission_id = s.id" : ""}
    WHERE ($1::uuid IS NULL OR s.id = $1) ORDER BY s.created_at DESC LIMIT 100`, [id]
  )).rows);
  return response({items,canReview:hasPermission(p,"submission:review"),canPublish:staffPublishing&&hasPermission(p,"property:publish"),canPublishResidential:hasPermission(p,"account:manage")});
 }catch{return response({error:"NOT_ACTIVATED"},503);}
}
export async function POST(request:Request){
 const p=await resolveVerifiedPrincipal(request);
 if(!p)return response({error:"AUTHENTICATION_REQUIRED"},401);
 if(!hasPermission(p,"submission:create"))return response({error:"FORBIDDEN"},403);
 let body:unknown;try{body=await request.json()}catch{return response({error:"INVALID_JSON"},400)}
 const parsed=submissionDraft(body);if(!parsed.value)return response({error:parsed.error},422);
 const draft = parsed.value;
 const requestId = (body as {requestId?:unknown}).requestId;
 if(typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) return response({error:"REQUEST_ID_REQUIRED"},422);
 try{
  const result=await withSubjectTransaction(p.subject,async db=>{
   type Saved = {id:string;state:string;proposed_values:Record<string,unknown>};
   const inserted=await db.query<Saved>(
    "INSERT INTO tlc.property_submissions(submitted_by,proposed_values,state) VALUES($1,$2::jsonb,'submitted') ON CONFLICT DO NOTHING RETURNING id,state,proposed_values",
    [p.accountId,JSON.stringify({...draft,requestId})]);
   const item = inserted.rows[0] || (await db.query<Saved>(
    "SELECT id,state,proposed_values FROM tlc.property_submissions WHERE submitted_by=$1 AND proposed_values->>'requestId'=$2",
    [p.accountId,requestId])).rows[0];
   if(!item) throw new Error("Submission could not be loaded");
   if(inserted.rowCount) await db.query("INSERT INTO tlc.audit_events(actor_account_id,action,entity_type,entity_id,diff) VALUES($1,'submit','property_submission',$2,'{}'::jsonb)",[p.accountId,item.id]);
   const profile = (await db.query<{email:string;phone_e164:string}>("SELECT email,phone_e164 FROM tlc.accounts WHERE id=$1",[p.accountId])).rows[0];
   return {item,profile,created:Boolean(inserted.rowCount)};
  },true);
  const {item,profile,created}=result;
  const labels: Record<string,string> = {carpetSqFt:"Carpet area (sq.ft.)",builtupSqFt:"Built-up area (sq.ft.)",askingRentInr:"Asking monthly rent (INR)",askingPriceInr:"Asking price (INR)",tenantRent:"Current rent (INR)",ownerContactConsent:"Authority confirmed"};
  const details=Object.entries(item.proposed_values)
    .filter(([key,value])=>key!=="requestId"&&value!==""&&value!==null)
    .map(([key,value])=>`${labels[key] || key.replace(/[A-Z]/g, match => " " + match.toLowerCase())}: ${value}`);
  const alertDelivered = created ? await sendAdminAlert("submission/"+item.id,"New TLC property · Pending Review",[
   `Submitted by: ${p.displayName} (${p.accountKind})`,`Email: ${profile?.email || "Not supplied"}`,
   `Profile mobile: ${profile?.phone_e164 || "Not supplied"}`,"",...details,"",
   "Verify & Approve: "+adminSiteUrl()+"/dashboard/submissions?submission="+item.id
  ].join("\n")) : false;
  return response({item:{id:item.id,state:item.state},published:false,alertDelivered},created?201:200);
 }catch{return response({error:"SUBMISSION_SERVICE_NOT_ACTIVATED"},503);}
}

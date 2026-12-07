import {randomUUID} from "node:crypto";
import {collectBrokerReferrals,unitCodePattern} from "../../../../lib/server/broker-referral";
import {adminSiteUrl,sendAdminAlert} from "../../../../lib/server/admin-email";
import {NextResponse} from "next/server";
import {databasePool} from "../../../../lib/server/database";
import {validateEnquiry} from "../../../../lib/enquiry-validation";
import {readApprovedPublicListings} from "../../../../lib/approved-sheets";
export const runtime="nodejs";export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
type Body={name?:unknown;phone?:unknown;propertyRef?:unknown;location?:unknown;requirement?:unknown;consent?:unknown;captchaToken?:unknown;referrals?:unknown;visitSlot?:unknown};
export async function POST(request:Request){
 const respond=(data:unknown,status=200)=>NextResponse.json(data,{status,headers});
 const secret=process.env.TLC_TURNSTILE_SECRET;
 const configuredHost=process.env.TLC_PUBLIC_HOSTNAME;
 if(!secret||!process.env.TLC_DATABASE_URL||!configuredHost)return respond({error:"ENQUIRY_SERVICE_NOT_ACTIVATED"},503);
 const length=Number(request.headers.get("content-length")||"0");
 if(length>12000)return respond({error:"PAYLOAD_TOO_LARGE"},413);
 let raw:Body;try{const input:unknown=await request.json();if(!input||typeof input!=="object"||Array.isArray(input))throw new Error("INVALID_BODY");raw=input as Body;}catch{return respond({error:"INVALID_JSON"},400)}
 const validated=validateEnquiry(raw);
 if(!validated)return respond({error:"VALIDATION_FAILED"},422);
 const {name,phone,requirement,propertyRef,location,captcha}=validated;
 let verified=false;
 try{
  const body=new URLSearchParams({secret,response:captcha});
  const result=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body,signal:AbortSignal.timeout(5000)});
  const data=await result.json() as {success?:boolean;hostname?:string};
  // A verified token is insufficient if bound to a different host.
  verified=data.success===true&&data.hostname===configuredHost;
 }catch{return respond({error:"CAPTCHA_UNAVAILABLE"},503)}
 if(!verified)return respond({error:"CAPTCHA_FAILED"},403);
 let visitAt: Date | null = null;
 if (raw.visitSlot !== undefined) {
  if (typeof raw.visitSlot !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw.visitSlot) ||
      !unitCodePattern.test(propertyRef)) return respond({error:"Choose a valid visit slot for a listed property."},422);
  visitAt = new Date(raw.visitSlot + ":00+05:30");
  if (!Number.isFinite(visitAt.valueOf()) || visitAt.valueOf() <= Date.now()) {
   return respond({error:"Choose a visit time in the future."},422);
  }
  const localTime = new Date(visitAt.getTime() + 330 * 60_000).toISOString().slice(0, 16);
  if (localTime !== raw.visitSlot) return respond({error:"Choose a valid visit date and time."},422);
  const listings = await readApprovedPublicListings().catch(() => null);
  if (!listings) return respond({error:"Live inventory could not be checked."},503);
  if (!listings.some(item => item.id.split(":").at(-1) === propertyRef)) {
   return respond({error:"This property is no longer available for a visit request."},409);
  }
 }
 const referrals = await collectBrokerReferrals(raw.referrals);
 const id = randomUUID();
 const db=await databasePool().connect().catch(()=>null);
 if(!db)return respond({error:"ENQUIRY_UNAVAILABLE"},503);
 try{
  await db.query("BEGIN");
  await db.query("SELECT set_config('tlc.public_enquiry_verified','true',true)");
  await db.query(
   "INSERT INTO tlc.property_enquiries(id,client_name,client_phone_e164,web_property_ref,web_location,web_requirement,web_consent_at,enquiry_kind,contact_consent,enquiry_state,web_broker_referrals,web_visit_requested_at) VALUES($1,$2,$3,$4,$5,$6,now(),'other',true,'new',$7::jsonb,$8)",
   [id,name,phone,propertyRef||null,location||null,requirement,JSON.stringify(referrals),visitAt]);
  await db.query("COMMIT");
 }catch{await db.query("ROLLBACK").catch(()=>{});return respond({error:"ENQUIRY_UNAVAILABLE"},503);}
 finally{db.release();}
 if (visitAt) await sendAdminAlert("site-visit/"+id,"New TLC site visit request",[
  `Property: ${propertyRef}`, `Client: ${name} · ${phone}`,
  `Preferred slot: ${visitAt.toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST`,
  `Broker referrals: ${referrals.map(item=>item.brokerName).join(", ") || "None recorded"}`,
  `Notes: ${requirement}`, "Open the private enquiry to coordinate on WhatsApp: "+adminSiteUrl()+"/dashboard/enquiries?enquiry="+id
 ].join("\n"));
 return respond({received:true,status:visitAt?"PENDING_CONFIRMATION":"PRIVATE_CRM_QUEUE"},201);
}

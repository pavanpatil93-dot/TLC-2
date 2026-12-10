import "server-only";
import { createClient } from "@supabase/supabase-js";
import { validateDraft, validateSpecifications, validateApprovedMedia } from "../../../../lib/phase3a-engine";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store, max-age=0","X-Robots-Tag":"noindex, nofollow","Vary":"Authorization","X-Content-Type-Options":"nosniff"};
const result=(value:unknown,status:number)=>Response.json(value,{status,headers});
export async function GET(request:Request){
 if(process.env.VERCEL_ENV!=="preview"||process.env.TLC_PHASE3A_ENABLED!=="true")return result({error:"Not found"},404);
 const token=request.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token||token.length>16000)return result({error:"Staff sign-in required"},401);
 const url=process.env.NEXT_PUBLIC_TLC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY;
 if(!url||!key)return result({error:"Preview identity provider unavailable"},503);
 try{
  const auth=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
  const {data,error}=await auth.auth.getUser(token);
  if(error||!data.user||!data.user.email_confirmed_at||data.user.is_anonymous)return result({error:"Verified reviewer sign-in required"},401);
  const role=data.user.app_metadata?.tlc_property_intelligence_role;
  if(!["admin","staff","analyst","internal_reviewer"].includes(role))return result({error:"Preview role not assigned"},403);
  const raw=process.env.TLC_PHASE3A_PRIVATE_FIXTURE;
  const draft=raw?validateDraft(JSON.parse(raw)):null;
  if(!draft)return result({error:"Reviewed draft unavailable"},503);
  // Only operator-curated, authenticated, branch-scoped extras; no raw drive links or free-text notes.
  const specRaw=process.env.TLC_PHASE3A_PRIVATE_SPECIFICATIONS;
  const mediaRaw=process.env.TLC_PHASE3A_APPROVED_MEDIA;
  const specifications=specRaw?validateSpecifications(JSON.parse(specRaw)):undefined;
  const approvedMedia=mediaRaw?validateApprovedMedia(JSON.parse(mediaRaw)):[];
  if(specifications===null||approvedMedia===null)return result({error:"Reviewed draft extras failed validation"},503);
  const full=validateDraft({...draft,...(specifications?{specifications}:{}),approvedMedia});
  if(!full)return result({error:"Reviewed draft unavailable"},503);
  return result(full,200);
 }catch{return result({error:"Preview unavailable"},503);}
}

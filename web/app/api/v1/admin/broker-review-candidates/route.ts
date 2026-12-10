import {NextResponse} from "next/server";
import {resolveVerifiedPrincipal,hasPermission,privateNoStore} from "../../../../../lib/server/authorization";
import {INVENTORY_TABS,type InventoryTab} from "../../../../../lib/public-inventory";
import {readBrokerReviewCandidates} from "../../../../../lib/broker-review-server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:privateNoStore});
 const p=await resolveVerifiedPrincipal(request);
 if(!p)return reply({error:"AUTHENTICATION_REQUIRED"},401);
 if(p.accountKind!=="employee"||!hasPermission(p,"account:manage")||!hasPermission(p,"property:publish"))return reply({error:"FORBIDDEN"},403);
 const params=new URL(request.url).searchParams;
 const tab=params.get("tab") as InventoryTab;
 const offset=Number(params.get("offset")??"0");
 if(!INVENTORY_TABS.includes(tab)||!Number.isSafeInteger(offset)||offset<0||offset>10000)return reply({error:"INVALID_FILTER"},422);
 try{
  const candidates=await readBrokerReviewCandidates(tab);
  return reply({total:candidates.length,items:candidates.slice(offset,offset+25),nextOffset:offset+25<candidates.length?offset+25:null,publicationChanged:false});
 }catch{return reply({error:"READ_ONLY_SOURCE_UNAVAILABLE"},503);}
}

"use client";
import {useState} from "react";
import {authClient, authenticatedFetch} from "../lib/auth-client";

export default function PropertyWhatsAppShare({unitCode,guestUrl,project}:{unitCode:string;guestUrl:string;project:string}){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [ready,setReady]=useState("");
 async function share(){
  if(busy)return;
  setBusy(true);setError("");setReady("");
  try{
   const client=authClient();
   const session=client?await client.auth.getSession():null;
   if(session?.error)throw new Error("Could not check your account. Please try again.");
   let url=guestUrl;
   if(session?.data.session){
    const profile=await authenticatedFetch("/api/v1/auth/me");
    if(!profile.ok)throw new Error("Please sign in again to share.");
    const data=await profile.json();
    if(data.account?.kind==="broker"){
     const response=await authenticatedFetch("/api/v1/referrals",{method:"POST",body:JSON.stringify({unitCode})});
     const result=await response.json();
     if(!response.ok)throw new Error(result.error||"Could not prepare broker sharing.");
     url=result.whatsappUrl;
    }
   }
   if(typeof url!=="string"||!url.startsWith("https://wa.me/?text="))throw new Error("Invalid sharing link.");
   setReady(url);
   window.location.assign(url);
  }catch(e){setError(e instanceof Error?e.message:"Could not prepare sharing.");}
  finally{setBusy(false);}
 }
 return <div>
  <button type="button" className="primary" style={{minWidth:44,minHeight:44}} disabled={busy} onClick={()=>void share()} aria-label={"Share "+project+" on WhatsApp"} title="Share on WhatsApp">
   {busy?"Preparing…":<svg aria-hidden="true" width="24" height="24" viewBox="0 0 32 32"><path fill="#25D366" d="M16 2a14 14 0 0 0-12 21L2 30l7-2A14 14 0 1 0 16 2Z"/><path fill="white" d="M10 8c-2 0-3 3-2 5 2 6 7 10 13 11 3 0 4-3 3-4l-5-2-2 2c-3-1-5-3-6-6l2-2-2-4Z"/></svg>}
  </button>
  {error&&<p role="alert">{error}</p>}
  {ready&&<a href={ready}>Open WhatsApp draft</a>}
 </div>;
}

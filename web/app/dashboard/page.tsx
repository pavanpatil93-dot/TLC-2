"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import SiteHeader from "../../components/site-header";
import SiteFooter from "../../components/site-footer";
import {authenticatedFetch,authClient} from "../../lib/auth-client";
type Profile={account:{id:string;displayName:string;kind:string;approvalState:string};permissions:string[]};
export default function Dashboard(){
 const [profile,setProfile]=useState<Profile|null>(null),[state,setState]=useState("Checking your secure session…");
 useEffect(()=>{authenticatedFetch("/api/v1/auth/me").then(async r=>{if(r.status===401){setState("Sign in required.");return;}if(!r.ok){setState("Your account is not yet approved or private services are unavailable.");return;}const v:Profile=await r.json();setProfile(v);setState("");}).catch(()=>setState("Secure identity services are not configured."));},[]);
 async function logout(){await authClient()?.auth.signOut();window.location.assign("/login")}
 const tiles = [];
 if(profile?.permissions.includes("submission:create"))tiles.push({title:"Post a property",text:"Add the details for TLC review",url:"/post-property"});
 if(profile?.permissions.includes("submission:review"))tiles.push({title:"Review submissions",text:"Check details and publish approved listings",url:"/dashboard/submissions"});
 if(profile?.permissions.includes("property:read_private"))tiles.push(
  {title:"Inventory Manager",text:"View internal inventory records",url:"/dashboard/properties"},
  {title:"Website Enquiries",text:"Review website client requirements and calls",url:"/dashboard/enquiries"}
 );
 tiles.push({title:"Public Search",text:"Browse approved property listings",url:"/properties"});
 return <><SiteHeader/><main className="container workspace"><div className="workspace-head"><div><span className="kicker">TLC WORKSPACE</span><h1>{profile?"Welcome, "+profile.account.displayName:"My Workspace"}</h1><p>{profile?"Verified "+profile.account.kind+" account":"Your secure account workspace"}</p></div>{profile?<button type="button" className="btn btn-outline" onClick={()=>void logout()}>Sign out</button>:<Link className="btn" href="/login">Sign in</Link>}</div>{!profile?<div className="empty-note">{state}</div>:<div className="workspace-grid">{tiles.map(x=><Link className="workspace-tile" key={x.title} href={x.url}><strong>{x.title} →</strong><p>{x.text}</p></Link>)}</div>}</main><SiteFooter/></>
}

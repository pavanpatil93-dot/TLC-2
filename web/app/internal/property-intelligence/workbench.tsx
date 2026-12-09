"use client";
import { useEffect,useMemo,useState,type FormEvent } from "react";
import { authClient } from "../../../lib/auth-client";
import { type Draft,SAMPLE,validateDraft,yields,targetPrice,cashflow,acquisition,addMonths,date } from "../../../lib/phase3a-engine";
import styles from "./workbench.module.css";
const money=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"Pending":"₹"+n.toLocaleString("en-IN",{maximumFractionDigits:2});
const short=(n:number|null|undefined)=>n==null?"Pending":n>=1e7?"₹"+(n/1e7).toFixed(2)+" Cr":n>=1e5?"₹"+(n/1e5).toFixed(2)+" L":money(n);
const pct=(n:number|null|undefined)=>n==null?"Pending":n.toFixed(2)+"%";
const num=(s:string)=>s.trim()===""?null:Number(s);
const displayDate=(s:string)=>date(s)?.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"})||"Pending";
export default function Workbench({today}:{today:string}){
 const [p,setP]=useState<Draft>(SAMPLE),[actual,setActual]=useState(false),[status,setStatus]=useState(""),[busy,setBusy]=useState(false);
 const [email,setEmail]=useState(""),[password,setPassword]=useState("");
 const [price,setPrice]=useState(SAMPLE.price),[target,setTarget]=useState(7),[asOf,setAsOf]=useState(today);
 const [charges,setCharges]=useState(["","","",""]),[loan,setLoan]=useState(["50","9.25","10"]);
 const initial=yields(p,p.price),scenario=yields(p,price);
 const flow=useMemo(()=>cashflow(p,asOf),[p,asOf]);
 const cost=acquisition(price,num(charges[0]),num(charges[1]),num(charges[2]),num(charges[3]),num(loan[0]),num(loan[1]),num(loan[2]));
 const lockDate=date(p.leaseStart);const lockEnd=lockDate?new Date(+addMonths(lockDate,p.lockInMonths)-86400000).toISOString().slice(0,10):"";
 const nextEsc=lockDate?addMonths(lockDate,p.escalationMonths).toISOString().slice(0,10):"";
 const reset=()=>{setPrice(p.price);setTarget(7);setAsOf(today);setCharges(["","","",""]);setLoan(["50","9.25","10"]);};
 const hide=()=>{setP(SAMPLE);setActual(false);setPrice(SAMPLE.price);setTarget(7);setAsOf(today);setCharges(["","","",""]);setLoan(["50","9.25","10"]);setStatus("");};
 useEffect(()=>{
  const client=authClient();if(!client)return;
  const {data:{subscription}}=client.auth.onAuthStateChange((event)=>{
   if(event==="SIGNED_OUT"){setP(SAMPLE);setActual(false);setPrice(SAMPLE.price);setTarget(7);setAsOf(today);setCharges(["","","",""]);setLoan(["50","9.25","10"]);setPassword("");}
  });
  return ()=>subscription.unsubscribe();
 },[today]);
 const fetchDraft=async(token:string)=>{
  const res=await fetch("/api/internal/phase3a",{headers:{"Authorization":"Bearer "+token,"Accept":"application/json"},credentials:"same-origin",cache:"no-store"});
  if(!res.headers.get("content-type")?.includes("application/json")){
   setStatus(res.status===401||res.status===403?"Vercel preview access expired or was denied. Reopen the protected preview and sign into Vercel.":"The preview returned an unexpected response. Please retry from the latest preview link.");
   return;
  }
  if(!res.ok){setStatus(res.status===403?"This staging account does not have the Property Intelligence reviewer role.":res.status===401?"Your staging session is invalid or expired. Sign in below.":"Private draft unavailable. Please contact the TLC administrator.");return;}
  const data=validateDraft(await res.json());if(!data){setStatus("Draft rejected by validation.");return;}
  setP(data);setActual(true);setPrice(data.price);setCharges(["","","",""]);setLoan(["50","9.25","10"]);setTarget(7);setAsOf(today);setStatus("Reviewer access confirmed. Private draft loaded. Not published.");
 };
 const load=async()=>{
  if(busy)return;setBusy(true);setStatus("");
  try{const client=authClient();if(!client){setStatus("Staging identity provider is not configured.");return;}
   const {data,error}=await client.auth.getSession();
   if(error||!data.session?.access_token){setStatus("Sign in below using your authorized TLC Staging account.");return;}
   await fetchDraft(data.session.access_token);
  }catch{setStatus("Could not load the private draft. Try signing in below.");}finally{setBusy(false);}
 };
 const signIn=async(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();if(busy)return;setBusy(true);setStatus("");
  try{const client=authClient();if(!client){setStatus("Staging identity provider is not configured.");return;}
   const {data,error}=await client.auth.signInWithPassword({email:email.trim(),password});
   if(error||!data.session?.access_token){setStatus("Staging sign-in failed. Check your email and password.");return;}
   await fetchDraft(data.session.access_token);
  }catch{setStatus("Reviewer sign-in or draft retrieval is temporarily unavailable.");}finally{setPassword("");setBusy(false);}
 };
 const signOut=async()=>{if(busy)return;setBusy(true);hide();setPassword("");try{const client=authClient();if(client){const {error}=await client.auth.signOut({scope:"local"});if(error){setStatus("Private draft cleared. Sign-out failed; close this tab or retry.");return;}}setStatus("Signed out of the staging reviewer session.");}catch{setStatus("Private draft cleared. Sign-out failed; close this tab or retry.");}finally{setBusy(false);}};
 const metric=(label:string,value:string,detail?:string)=><div className={styles.metric}><span>{label}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}</div>;
 return <main className={styles.root}><header className={styles.header}><div className={styles.wrap+" "+styles.headerRow}><div><strong className={styles.brand}>THE LEASING COMPANY</strong><small>PROPERTY INTELLIGENCE / PRIVATE REVIEW</small></div><span className={styles.tag}>Phase 3A</span></div></header><div className={styles.wrap}>
 <div className={styles.notice}><div><strong>{actual?"Reviewed WTC draft":"Synthetic preview — not an actual listing"}</strong><p>{actual?"Reported property terms; no publication or current availability approval.":"Illustrative data only. Load the actual WTC draft with an authorized staff account."}</p></div><button className={styles.button} disabled={busy} onClick={actual?hide:load}>{actual?"Return to sample":busy?"Checking access…":"Load private WTC draft"}</button><button type="button" className={styles.button} disabled={busy} onClick={signOut}>Sign out of reviewer session</button><p role="status" aria-live="polite">{status}</p></div>
 {!actual&&<section className={styles.panel} aria-label="Property Intelligence reviewer sign-in"><small>STAGING ACCESS ONLY</small><h2>Reviewer sign-in</h2><p className={styles.note}>Use your authorized TLC Staging account here. The general Staff sign-in is not required for this review.</p><form onSubmit={signIn}><div className={styles.inputs}><label className={styles.field}>Staging email<input name="username" type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label className={styles.field}>Staging password<input name="password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label></div><button type="submit" className={styles.button} disabled={busy}>{busy?"Checking access…":"Sign in & load private WTC draft"}</button></form></section>}
 <div className={styles.title}><small>COMMERCIAL / PRE-LEASED INVESTMENT</small><h1>{p.name}</h1><p>{p.locality} · Internal review · Not published</p></div>
 <div className={styles.layout}><div className={styles.content}>
 <section className={styles.hero}><div aria-hidden="true" className={styles.buildings}><i/><i/><i/><i/></div><div><small>PROPERTY MEDIA</small><h2>Investment overview</h2><p>Illustrative architecture, not actual property photography.</p></div></section>
 <section className={styles.metrics}>{metric("Asking price",short(p.price))}{metric("Monthly rental income",short(p.rent),money(p.rent))}{metric("Gross annual yield",pct(initial?.gross))}{metric("After property tax",pct(initial?.afterTax),"Other owner costs unconfirmed")}</section>
 <section className={styles.panel}><small>01 / PROPERTY PROFILE</small><h2>Space & specifications</h2><div className={styles.metrics}>{metric("Carpet",p.carpet.toLocaleString("en-IN")+" sq.ft.")}{metric("Saleable",p.saleable.toLocaleString("en-IN")+" sq.ft.")}{metric("Saleable rate",money(initial?.psf)+"/sq.ft.")}{metric("Car parking",String(p.parking),p.twoWheeler+" two-wheelers")}</div></section>
 <section className={styles.panel}><small>02 / COMMERCIAL TERMS</small><h2>Lease agreement</h2><div className={styles.timeline}><div><span>Start</span><b>{displayDate(p.leaseStart)}</b></div><div><span>First escalation*</span><b>{displayDate(nextEsc)}</b></div><div><span>Expiry</span><b>{displayDate(p.leaseEnd)}</b></div></div><div className={styles.metrics}>{metric("Lock-in",p.lockInMonths+" months",displayDate(lockEnd)+"*")}{metric("Escalation",p.escalationPct+"%", "Every "+p.escalationMonths+" months")}{metric("Deposit",money(p.deposit))}{metric("Notice",p.noticeMonths+" months")}{metric("Annual property tax",money(p.tax))}{metric("Annual rent",money(initial?.annual))}</div><p className={styles.note}>*Assumes lock-in and escalation start from lease commencement; confirm contractual dates. Deposit is refundable and excluded from rental income.</p></section>
 <section className={styles.panel}><small>03 / CASH FLOW</small><h2>Contractual rental projection</h2><div className={styles.chart} aria-label="Annual projected gross rental income">{flow?.years.map(y=><div key={y.year}><b>{short(y.amount)}</b><i style={{height:(Math.max(0,y.amount)/Math.max(1,...flow.years.map(v=>v.amount))*112)+"px"}}/><span>Year {y.year}</span></div>)}</div><div className={styles.metrics}>{metric("Full original lease",short(flow?.total))}{metric("Remaining from acquisition",short(flow?.remaining))}</div><label className={styles.field}>Acquisition date scenario<input type="date" value={asOf} onChange={e=>setAsOf(e.target.value)}/></label><p className={styles.note}>Calendar-day proration and continuous payment assumed. No renewal beyond expiry. Original base rent assumed to be the supplied starting rent; confirm rent commencement and escalation base.</p></section>
 <section className={styles.panel} id="simulator"><small>04 / INVESTOR WORKBENCH</small><h2>Negotiated price & rental yield</h2><label className={styles.field}>Scenario acquisition price (₹)<input type="number" min="1" max="1000000000000" value={price||""} onChange={e=>setPrice(Number(e.target.value))}/></label><input aria-label="Negotiated price slider" type="range" min={Math.round(p.price*.7)} max={Math.round(p.price*1.2)} step={100000} value={price} onChange={e=>setPrice(Number(e.target.value))}/><div className={styles.metrics}>{metric("Negotiated price",short(price))}{metric("Gross yield",pct(scenario?.gross))}{metric("After property tax",pct(scenario?.afterTax))}{metric("Saleable rate",money(scenario?.psf))}</div><label className={styles.field}>Target gross yield: {target.toFixed(1)}%<input type="range" min="3" max="12" step=".1" value={target} onChange={e=>setTarget(Number(e.target.value))}/></label>{metric("Target purchase price",short(targetPrice(p,target)))}
 <h3>Acquisition & financing assumptions</h3><div className={styles.inputs}>{["Stamp duty (%)","Registration (₹)","GST (%)","Other costs (₹)"].map((s,i)=><label key={s} className={styles.field}>{s}<input type="number" min="0" max={i%2===0?100:1e12} placeholder="Unconfirmed" value={charges[i]} onChange={e=>setCharges(old=>old.map((v,j)=>j===i?e.target.value:v))}/></label>)}{["Loan LTV (%)","Interest (% p.a.)","Tenure (years)"].map((s,i)=><label key={s} className={styles.field}>{s}<input type="number" min={i===2?1:0} max={i===2?50:100} step={i===1?".25":"1"} value={loan[i]} onChange={e=>setLoan(old=>old.map((v,j)=>j===i?e.target.value:v))}/></label>)}</div><div className={styles.metrics}>{metric("Monthly EMI",money(cost.emi))}{metric("All-in scenario",short(cost.total))}{metric("Equity required",short(cost.equity))}</div><p role="status" className={styles.note}>{cost.valid?"Unknown charges remain pending; enter explicit assumptions, including zero only when appropriate. No listing data is modified.":"Invalid inputs: use non-negative costs, percentages 0–100 and loan tenure 1–50 years."}</p><button className={styles.button} onClick={reset}>Reset scenarios</button></section>
 <section className={styles.panel}><small>05 / TLC INSIGHTS</small><h2>Investment considerations</h2><p>Assess reported rental income, lease expiry and escalation against acquisition price and total expenses. Verify title, tenant covenant, actual rent, maintenance responsibility and statutory costs before acquisition. No guaranteed returns.</p></section></div><aside className={styles.aside}><small>INVESTMENT SNAPSHOT</small><h2>{short(p.price)}</h2><p>{money(p.rent)} / month</p><p>{pct(initial?.gross)} gross annual yield</p><p>{pct(initial?.afterTax)} after property tax</p><a className={styles.gold} href="#simulator">Explore investment simulator</a><button className={styles.button} onClick={()=>window.print()}>Print review</button><p className={styles.note}>Draft only. No lead submission or live inventory changes.</p></aside></div><footer className={styles.footer}>THE LEASING COMPANY · INTERNAL REVIEW</footer></div><div className={styles.mobileBar}><div>{short(p.price)}<small>{pct(initial?.gross)} gross yield</small></div><a className={styles.gold} href="#simulator">Calculate yield</a></div></main>;
}

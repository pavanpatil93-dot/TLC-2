import React, { useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { TlcProvider, useTlcStore } from '../../src/store/useTlcStore';
import { UserRole } from '../../src/types/tlc';

type Store = ReturnType<typeof useTlcStore>;
let store: Store;
let retainedSave: Store['upsertProperty'];
let retained: Store['submitPublicEnquiry'];
const outcomes = new Map<string, unknown>();
const requests: string[] = [];
const holds: { key: string; resolve?: (response: Response) => void }[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const principal = (email: string) => {
  const id = email.split('@')[0];
  return { id, email, name:'Synthetic '+id, phone:'9999999999', role:id.startsWith('staff')?UserRole.ADMIN:UserRole.CLIENT, status:'Active', division:'Commercial', authProvider:'email', tokenVerified:true };
};
const summary = (marker: string) => ({ok:true, stats:{marker}, projectsSource:marker, masterSheetSync:null});
window.fetch = async (input, init) => {
  const url = new URL(String(input), 'https://fixture.invalid');
  const key = (init?.method ?? 'GET') + ' ' + url.pathname;
  requests.push(key);
  const slot = holds.find(h=>h.key===key && !h.resolve);
  if (slot) return new Promise<Response>(resolve => {slot.resolve=resolve;});
  if (url.pathname==='/api/auth/refresh') return json({ok:false},401);
  if (url.pathname==='/api/auth/login') {
    const p = principal(JSON.parse(String(init?.body)).email);
    return json({ok:true,data:{accessToken:'synthetic-'+p.id,principal:p}});
  }
  if (url.pathname==='/api/auth/logout') return json({ok:true});
  if (key==='GET /api/projects') return json({ok:true,projects:[],centralMediaLibrary:[]});
  if (key==='GET /api/admin/dashboard-summary') return json(summary('current'));
  if (key==='POST /api/enquiries/public') return json({ok:true,enquiryId:'CURRENT-PUBLIC'},201);
  if (key==='POST /api/enquiries') return json({ok:true,enquiry:{...JSON.parse(String(init?.body)),id:'CURRENT-AUTH'}},201);
  if (key==='GET /api/enquiries') return json({ok:true,items:[]});
  return json({ok:true,items:[]});
};
function Probe() {
  const s=useTlcStore();
  useLayoutEffect(()=>{store=s;});
  return <div id="ready">{s.activeAccount.id}</div>;
}
const publicPayload = { kind:'Site Visit' as const, contactConsent:true, projectId:'synthetic-project', projectName:'Synthetic Project', requesterName:'Synthetic Person', requesterPhone:'9999999999' };
const run = (id:string, operation:Promise<unknown>) => {operation.then(result=>outcomes.set(id,result??{completed:true}),()=>outcomes.set(id,{rejected:true}));};
Object.assign(window,{fixture:{
  rememberEditor:()=>{retainedSave=store.upsertProperty;},
  edit:(key:string,retained=false)=>{
    const save=retained ? retainedSave : store.upsertProperty;
    const item={id:'fixture-unit', propertyCode:'TEST-001', projectName:'Synthetic Project', approvalStatus:'Draft'} as Parameters<Store['upsertProperty']>[0];
    run(key,save(item,true).then(saved=>({saved:!!saved})));
  },
  propertyIds:()=>store.properties.map(p=>p.id),
  select:(id:string)=>{store.toggleShortlist(id);store.toggleCompare(id);},
  read:()=>({shortlist:store.shortlistIds,compare:store.compareIds,account:store.activeAccount.id, enquiries:store.enquiries.map(e=>e.id), toasts:store.toasts.map(t=>t.title), summary:store.adminSummary?.projectsSource??null}),
  count:(key:string)=>requests.filter(r=>r===key).length,
  hold:(key:string)=>{holds.push({key});return holds.length-1;},
  pending:(index:number)=>!!holds[index]?.resolve,
  complete:(index:number,body:unknown,status=200)=>{const slot=holds[index];if(!slot?.resolve)throw Error('Missing pending request');slot.resolve(json(body,status));},
  result:(id:string)=>outcomes.get(id)??null,
  login:(id:string)=>store.signInWithEmail(id+'@example.invalid','synthetic-only'),
  logout:()=>store.signOut(),
  public:(id:string)=>run(id,store.submitPublicEnquiry(publicPayload)),
  auth:(id:string)=>run(id,store.addEnquiry({...publicPayload,location:'Pune',requesterId:store.activeAccount.id,requesterRole:store.activeAccount.role,message:'Synthetic request'})),
  retain:()=>{retained=store.submitPublicEnquiry;},
  retained:(id:string)=>run(id,retained(publicPayload)),
  status:(id:string)=>run(id,store.updateEnquiryStatus('OLD','In Progress'))
}});
createRoot(document.getElementById('root')!).render(<TlcProvider><Probe/></TlcProvider>);

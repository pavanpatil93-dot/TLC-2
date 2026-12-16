import React,{useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {TlcProvider,useTlcStore} from '../../src/store/useTlcStore';
import {SmartIntakeScreen} from '../../src/screens/SmartIntakeScreen';
import {UserRole} from '../../src/types/tlc';
let store:ReturnType<typeof useTlcStore>;
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const fields={project:'Example',location:'Pune',unitNo:null,assetType:'Office',transaction:'Lease',rent:55000,builtUpArea:804,contactName:'Synthetic',contactPhone:'0000000000'};
const makeDraft=(unit:string|null)=>({records:[{kind:'listing',fields:{...fields,unitNo:unit},missing:unit?[]:[{key:'unitNo',question:'What is the exact unit number?'}],evidence:{},builtUpPsf:68.41}],files:[],status:'draft_only',notice:'Synthetic local draft'});
window.fetch=async(input,init)=>{
 const path=new URL(String(input),'https://fixture.invalid').pathname;
 if(path==='/api/auth/refresh')return json({ok:false},401);
 if(path==='/api/auth/login'){const id=JSON.parse(String(init?.body)).email.split('@')[0];return json({ok:true,data:{accessToken:'synthetic-'+id,principal:{id,email:id+'@example.invalid',name:'Synthetic',phone:'0000000000',role:UserRole.OWNER,status:'Active',division:'External Portal',authProvider:'email',tokenVerified:true}}});}
 if(path==='/api/auth/logout')return json({ok:true});
 if(path==='/api/intake/parse')return json({ok:true,draft:makeDraft(null),token:'synthetic-draft'});
 if(path==='/api/intake/review')return json({ok:true,draft:makeDraft(JSON.parse(String(init?.body)).edits[0].unitNo),token:'synthetic-reviewed'});
 if(path==='/api/projects')return json({ok:true,projects:[],centralMediaLibrary:[]});
 return json({ok:true,items:[]});
};
function Probe(){const s=useTlcStore();useLayoutEffect(()=>{store=s;});return <><div id="ready">{s.activeAccount.id}</div><SmartIntakeScreen/></>;}
Object.assign(window,{fixture:{login:(id:string)=>store.signInWithEmail(id+'@example.invalid','synthetic-only'),logout:()=>store.signOut()}});
createRoot(document.getElementById('root')!).render(<TlcProvider><Probe/></TlcProvider>);

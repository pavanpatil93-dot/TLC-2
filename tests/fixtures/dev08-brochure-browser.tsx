import React,{useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {TlcProvider,useTlcStore} from '../../src/store/useTlcStore';
import {ProjectBrochureButton} from '../../src/components/ProjectBrochureButton';
import {ProjectBrochureAdmin} from '../../src/components/ProjectBrochureAdmin';
import {UserRole} from '../../src/types/tlc';
type Store=ReturnType<typeof useTlcStore>;
let store:Store;
let available=true,posted=0,downloads=0,lastAuth='',lastBody:unknown,adminWrites=0,enabled=false;
const id='prj-fixture',sha='a'.repeat(64),path='/api/projects/'+id+'/brochure',adminPath='/api/admin/projects/'+id+'/brochure';
const json=(b:unknown,status=200)=>new Response(JSON.stringify(b),{status,headers:{'Content-Type':'application/json'}});
const principal=(email:string)=>({id:email.split('@')[0],email,name:'Synthetic',phone:'9999999999',role:email.startsWith('super')?UserRole.SUPER_ADMIN:UserRole.CLIENT,status:'Active',division:'Commercial',authProvider:'email',tokenVerified:true});
window.fetch=async(input,init)=>{
  const url=new URL(String(input),'https://fixture.invalid'),method=init?.method??'GET';
  if(url.pathname==='/api/auth/refresh')return json({ok:false},401);
  if(url.pathname==='/api/auth/login'){
    const p=principal(JSON.parse(String(init?.body)).email);
    return json({ok:true,data:{accessToken:'synthetic-'+p.id,principal:p}});
  }
  if(url.pathname==='/api/auth/logout')return json({ok:true});
  if(url.pathname===path)return json({ok:true,available});
  if(url.pathname===path+'/download'){
    posted++;lastAuth=new Headers(init?.headers).get('Authorization')??'';lastBody=JSON.parse(String(init?.body));
    return lastAuth?json({ok:true,downloadUrl:'https://fixture.invalid/signed.pdf'}):json({ok:false},401);
  }
  if(url.pathname===adminPath){
    if(method==='GET')return json({ok:true,brochure:{sha256:sha,enabled},counts:{enquiries:1,authorizations:2,pending_deliveries:3}});
    adminWrites++;if(method==='PATCH')enabled=JSON.parse(String(init?.body)).enabled;return json({ok:true});
  }
  if(url.pathname===adminPath+'/deliver'){adminWrites++;return json({ok:true,state:'not_configured'});}
  if(url.pathname==='/api/projects')return json({ok:true,projects:[],centralMediaLibrary:[]});
  return json({ok:true,items:[]});
};
const nativeClick=HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click=function(){if(this.href==='https://fixture.invalid/signed.pdf'){downloads++;return;}nativeClick.call(this);};
function Probe(){
  const s=useTlcStore();useLayoutEffect(()=>{store=s;});
  return <main className="p-3 max-w-full" id="ready"><div id="account">{s.activeAccount.id}</div><ProjectBrochureButton projectId={id}/>{s.activeAccount.role===UserRole.SUPER_ADMIN&&<ProjectBrochureAdmin projectId={id}/>}<div id="modal">{s.authModalOpen?'open':'closed'}</div></main>;
}
Object.assign(window,{fixture:{
  login:(name:string)=>store.signInWithEmail(name+(name.startsWith('super')?'@theleasingcompany.in':'@example.invalid'),'synthetic-only'),
  close:()=>store.closeAuthModal(),
  read:()=>({posted,downloads,lastAuth,lastBody,adminWrites,enabled,account:store.activeAccount.id}),
}});
createRoot(document.getElementById('root')!).render(<TlcProvider><Probe/></TlcProvider>);

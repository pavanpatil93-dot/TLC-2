// Synthetic owner session, using the real local API and PostgreSQL fixture.
import { useSyncExternalStore } from 'react';
import { UserRole, type PropertyItem } from '../../src/types/tlc';
const listeners=new Set<()=>void>();
let state={properties:[] as PropertyItem[],projects:[],centralMediaLibrary:[],editingUploadProperty:null,
  activeAccount:{id:'dev03-fixture-owner',name:'Fixture Owner',role:UserRole.OWNER,status:'Active',email:'owner@example.invalid'}};
function update(properties:PropertyItem[]){state={...state,properties};listeners.forEach(fn=>fn());}
export async function refresh(){
  const r=await fetch('/fixture/properties');if(!r.ok)throw Error('Fixture read failed');
  update(await r.json());
}
async function upsertProperty(item:PropertyItem,editing:boolean){
  const r=await fetch(editing?'/api/properties/'+encodeURIComponent(item.id):'/api/properties',{
    method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer fixture-only'},body:JSON.stringify(item)
  });
  const result=await r.json();
  if(!r.ok||!result.ok)return null;
  await refresh();return result.item;
}
const actions={upsertProperty,clearEditingUploadProperty:()=>{},notify:(message:string)=>window.dispatchEvent(new CustomEvent('fixture-notice',{detail:message})),setRoute:()=>{}};
export function useTlcStore(){
  const s=useSyncExternalStore(fn=>{listeners.add(fn);return ()=>{listeners.delete(fn);};},()=>state);
  return {...s,...actions};
}

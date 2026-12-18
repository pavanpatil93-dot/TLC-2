import type { DirectoryProject } from '../src/types/tlc.js';

export const projectContactRoles = ['Sales','Sourcing manager','Leasing','Other'] as const;
export type ProjectContact = { name:string; phone:string; role:typeof projectContactRoles[number] };
export type ProjectContactRow = { project_id:string; source_name:string; source_locality:string; contacts:unknown; revision:number };

export function normalizeProjectContact(raw:unknown):ProjectContact|null {
  if(!raw || typeof raw!=='object' || Array.isArray(raw)) return null;
  const item=raw as Record<string,unknown>;
  const name=typeof item.name==='string'?item.name.trim():'';
  const phone=typeof item.phone==='string'?item.phone.replace(/[\s()-]/g,'').replace(/^(?:\+91|91|0)(?=[6-9]\d{9}$)/,''):'';
  if(!name||name.length>100||/[\p{Cc}\p{Cf}]/u.test(name)||! /^[6-9]\d{9}$/.test(phone)||
      !projectContactRoles.includes(item.role as ProjectContact['role']))return null;
  return {name,phone,role:item.role as ProjectContact['role']};
}

export function projectContactChange(raw:unknown):{revision:number;contacts:ProjectContact[]}|null {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const b=raw as Record<string,unknown>;
  if(Object.keys(b).some(k=>!['revision','contacts'].includes(k)) ||
    typeof b.revision!=='number'||!Number.isSafeInteger(b.revision)||b.revision<0||b.revision>=2147483647||
    !Array.isArray(b.contacts)||b.contacts.length>20)return null;
  const seen=new Set<string>(),contacts:ProjectContact[]=[];
  for(const rawContact of b.contacts){
    const c=normalizeProjectContact(rawContact);
    if(!c||seen.has(c.phone))return null;
    seen.add(c.phone);contacts.push(c);
  }
  return {revision:b.revision,contacts};
}

type Association={projectId:string;projectName:string;locality:string;developerName:string;stockStatus:string;name:string;role:ProjectContact['role'];revision:number};
export type DirectoryContact={phone:string;associations:Association[]};

export function buildProjectContactDirectory(sources:readonly DirectoryProject[],effective:readonly DirectoryProject[],rows:readonly ProjectContactRow[]):DirectoryContact[]{
  const counts=new Map<string,number>();
  for(const p of sources)counts.set(p.id,(counts.get(p.id)||0)+1);
  const byId=new Map(sources.filter(p=>p.division==='Commercial'&&counts.get(p.id)===1).map(p=>[p.id,p]));
  const current=new Map(effective.filter(p=>p.division==='Commercial').map(p=>[p.id,p]));
  const directory=new Map<string,DirectoryContact>();
  for(const row of rows){
    const source=byId.get(row.project_id), project=current.get(row.project_id);
    if(!source||!project||source.officialName!==row.source_name||source.locality!==row.source_locality||
       !Number.isSafeInteger(row.revision)||row.revision<1||!Array.isArray(row.contacts)||row.contacts.length>20)continue;
    const seen=new Set<string>();
    for(const item of row.contacts){
      const c=normalizeProjectContact(item);
      if(!c||seen.has(c.phone)||project.developerStockStatus==='Sold Out'&&c.role==='Sourcing manager')continue;
      seen.add(c.phone);
      const entry=directory.get(c.phone)??{phone:c.phone,associations:[]};
      entry.associations.push({projectId:project.id,projectName:project.officialName,locality:project.locality,
        developerName:project.developerName||'',stockStatus:project.developerStockStatus||'Unknown',name:c.name,role:c.role,revision:row.revision});
      directory.set(c.phone,entry);
    }
  }
  return [...directory.values()].sort((a,b)=>a.phone.localeCompare(b.phone)).map(e=>({...e,associations:e.associations.sort((a,b)=>a.projectId.localeCompare(b.projectId))}));
}

export function contactDirectoryPage(query:Record<string,unknown>):{offset:number;limit:number}|null{
  if(Object.keys(query).some(k=>!['offset','limit'].includes(k)))return null;
  function parse(v:unknown,fallback:number){return v===undefined?fallback:typeof v==='string'&&/^\d{1,6}$/.test(v)?Number(v):NaN;}
  const offset=parse(query.offset,0),limit=parse(query.limit,50);
  return Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=100?{offset,limit}:null;
}

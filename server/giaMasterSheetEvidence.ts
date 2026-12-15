import type { GiaVersionLedger } from './giaPostgresEvidence.js';
import { GIA_SOURCE_SHEET, type GiaTrustedEvidence, type GiaSourceRow, type GiaEvidenceProvider } from './giaStrictEligibility.js';

// Server-owned transport boundary: authenticate must obtain a read-only service
// identity; the session must pin all reads to the supplied sheet and honor abort.
// No browser credentials, environment secret reads, Google SDK calls or writes here.
export const GIA_READ_SCOPE='https://www.googleapis.com/auth/spreadsheets.readonly';
export const GIA_REVISION_SCOPE='https://www.googleapis.com/auth/drive.metadata.readonly';
const tabs=['Commercial Lease Inventory','Commercial Resale Inventory','Commercial Projects'] as const;
type Tab=typeof tabs[number];
interface Grid { title:string; rowCount:number; columnCount:number; }
interface Metadata { sheetId:string; revision:string; version?:string; grids:readonly Grid[]; }
interface FullRange { sheetId:string; title:Tab; startRow:1; startColumn:1; endRow:number; endColumn:number; values:readonly (readonly unknown[])[]; complete:true; }
export interface GiaReadSession {
 metadata(signal:AbortSignal):Promise<Metadata>;
 // Adapter attests that the full requested grid was fetched, including trailing
 // blank cells omitted by Google Values API; never a filtered GIA-only export.
 readFullGrid(grid:Grid & {title:Tab},signal:AbortSignal):Promise<FullRange>;
}
export interface GiaAuthenticatedTransport {
 authenticate(request:{sheetId:string; scopes:readonly string[]; signal:AbortSignal}):Promise<GiaReadSession>;
}
interface Options { timeoutMs?:number; ttlMs?:number; now?:()=>number; ledger?:GiaVersionLedger; }
export type GiaInvalidatableEvidenceProvider=GiaEvidenceProvider & { invalidate():void };
const normalize=(x:unknown)=>String(x??'').trim().toLowerCase().replace(/\s+/g,' ');
const cell=(x:unknown)=>typeof x==='string'?x.trim():typeof x==='number'&&Number.isFinite(x)?String(x):'';
const bounded=(value:number|undefined,fallback:number,max:number)=>Number.isFinite(value)&&value!>0?Math.max(1,Math.min(Math.floor(value!),max)):fallback;
function validateMetadata(m:Metadata,now:number){
 if(!m||m.sheetId!==GIA_SOURCE_SHEET||typeof m.revision!=='string'||!Number.isFinite(Date.parse(m.revision))||Date.parse(m.revision)>now||!Array.isArray(m.grids))throw Error('invalid-metadata');
 if(m.version!==undefined&&(typeof m.version!=='string'||!/^[1-9]\d{0,39}$/.test(m.version)))throw Error('invalid-version');
 return tabs.map(title=>{
  const matches=m.grids.filter(g=>g.title===title);
  if(matches.length!==1)throw Error('missing-or-duplicate-tab');
  const g=matches[0];
  if(!Number.isInteger(g.rowCount)||g.rowCount<1||g.rowCount>50000||!Number.isInteger(g.columnCount)||g.columnCount<1||g.columnCount>128||g.rowCount*g.columnCount>2000000)throw Error('grid-limit');
  return {...g,title};
 });
}
function validateRange(r:FullRange,g:Grid & {title:Tab}){
 if(!r||r.sheetId!==GIA_SOURCE_SHEET||r.title!==g.title||r.startRow!==1||r.startColumn!==1||r.endRow!==g.rowCount||r.endColumn!==g.columnCount||r.complete!==true||!Array.isArray(r.values)||r.values.length<1||r.values.length>g.rowCount||r.values.some(row=>!Array.isArray(row)||row.length>g.columnCount))throw Error('incomplete-grid');
 return r.values;
}
function columns(header:readonly unknown[],required:readonly string[]){
 const names=header.map(normalize);
 return Object.fromEntries(required.map(key=>{
  const indices=names.flatMap((h,i)=>h===normalize(key)?[i]:[]);
  if(indices.length!==1)throw Error('missing-or-duplicate-header');
  return [key,indices[0]];
 }));
}
function parseInventory(values:readonly (readonly unknown[])[],tab:Tab):GiaSourceRow[]{
 const h=columns(values[0],['Unit ID','Project ID','Verification Status','Publication Approval','Inventory Status']);
 const rows:GiaSourceRow[]=[];
 for(let i=1;i<values.length;i++){
  const r=values[i],code=cell(r[h['Unit ID']]),projectId=cell(r[h['Project ID']]);
  // Retain all populated identity rows across both commercial tabs, including
  // unrelated projects, pending and duplicate records. Never infer missing IDs.
  if(!code&&!projectId&&!r.some(v=>cell(v)!==''))continue;
  rows.push({code,ref:tab+'!R'+(i+1),projectId,verification:cell(r[h['Verification Status']]),approval:cell(r[h['Publication Approval']]),availability:cell(r[h['Inventory Status']])});
 }
 return rows;
}
function canonicalCount(values:readonly (readonly unknown[])[]){
 const h=columns(values[0],['Project ID','Project Name','Location']);
 const candidates=values.slice(1).filter(r=>normalize(r[h['Project ID']])==='cp-0197');
 return candidates.length===1&&cell(candidates[0][h['Project ID']])==='CP-0197'&&normalize(candidates[0][h['Project Name']])==='gera imperium alpha'&&normalize(candidates[0][h['Location']])==='kharadi'?1:0;
}
function sameGrid(a:readonly Grid[],b:readonly Grid[]){return a.every((g,i)=>g.title===b[i]?.title&&g.rowCount===b[i]?.rowCount&&g.columnCount===b[i]?.columnCount);}
function immutable(e:GiaTrustedEvidence):GiaTrustedEvidence {
 return Object.freeze({...e,rows:Object.freeze(e.rows.map(row=>Object.freeze({...row})))});
}
// Cache is process-local, only successful immutable snapshots, revision checked
// on EVERY acquisition (including hits), never stale-if-error. Single flight
// limits concurrent fetches. Timeout covers authentication, metadata and reads.
export function createGiaMasterSheetEvidenceProvider(transport:GiaAuthenticatedTransport,options:Options={}):GiaInvalidatableEvidenceProvider {
 const now=options.now??Date.now,ttl=bounded(options.ttlMs,60000,15*60*1000),timeout=bounded(options.timeoutMs,4000,15000);
 let cached:{e:GiaTrustedEvidence; grids:readonly Grid[]; version?:string}|null=null,inflight:Promise<GiaTrustedEvidence|null>|null=null;
 let highestVersion:bigint|null=null,highestRevision=-Infinity,generation=0,active:AbortController|null=null;
 const observe=(m:Metadata)=>{
  const revision=Date.parse(m.revision);
  const version=m.version===undefined?null:BigInt(m.version);
  if((highestVersion!==null&&(version===null||version<highestVersion))||revision<highestRevision)throw Error('source-regression');
  if(version!==null)highestVersion=version;
  highestRevision=Math.max(highestRevision,revision);
 };
 const provider=()=>{
  if(inflight)return inflight;
  const epoch=generation;
  const controller=new AbortController(),signal=controller.signal;active=controller;
  let timer:ReturnType<typeof setTimeout>;
  const acquire=async()=>{
   const session=await transport.authenticate({sheetId:GIA_SOURCE_SHEET,scopes:[GIA_READ_SCOPE,GIA_REVISION_SCOPE],signal});
   if(signal.aborted)throw Error('aborted');
   const before=await session.metadata(signal);
   if(signal.aborted)throw Error('aborted');
   const grids=validateMetadata(before,now());
   if(epoch!==generation)throw Error('invalidated');observe(before);
   if(options.ledger){if(!before.version)throw Error('missing-durable-version');await options.ledger.observe({sheetId:GIA_SOURCE_SHEET,version:before.version,revision:before.revision},signal);}
   if(signal.aborted||epoch!==generation)throw Error('invalidated');
   const hit=cached;
   if(hit&&hit.e.revision===before.revision&&hit.version===before.version&&sameGrid(hit.grids,grids)&&now()-Date.parse(hit.e.fetchedAt)>=0&&now()-Date.parse(hit.e.fetchedAt)<ttl){
    return {e:hit.e,grids,version:before.version};
   }
   const ranges=await Promise.all(grids.map(g=>session.readFullGrid(g,signal)));
   const values=ranges.map((range,i)=>validateRange(range,grids[i]));
   const after=await session.metadata(signal),endGrids=validateMetadata(after,now());
   if(signal.aborted||epoch!==generation)throw Error('invalidated');observe(after);
   if(options.ledger){if(!after.version)throw Error('missing-durable-version');await options.ledger.observe({sheetId:GIA_SOURCE_SHEET,version:after.version,revision:after.revision},signal);}
   if(signal.aborted||before.revision!==after.revision||before.version!==after.version||!sameGrid(grids,endGrids))throw Error('revision-drift');
   const count=canonicalCount(values[2]);if(count!==1)throw Error('canonical-project-unconfirmed');
   const e=immutable({sheetId:GIA_SOURCE_SHEET,revision:before.revision,currentRevision:after.revision,driveVersion:after.version,fetchedAt:new Date(now()).toISOString(),complete:true,canonicalProjectCount:count,rows:[...parseInventory(values[0],tabs[0]),...parseInventory(values[1],tabs[1])]});
   return {e,grids:endGrids,version:after.version};
  };
  const limit=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('evidence-timeout'));},timeout);});
  inflight=Promise.race([acquire(),limit]).then(result=>{
   if(signal.aborted||epoch!==generation)return null;
   cached=result;return result.e;
  }).catch(()=>{if(epoch===generation)cached=null;return null;}).finally(()=>{clearTimeout(timer);if(epoch===generation){inflight=null;active=null;}});
  return inflight;
 };
 return Object.assign(provider,{invalidate(){generation++;cached=null;active?.abort();active=null;inflight=null;}});
}

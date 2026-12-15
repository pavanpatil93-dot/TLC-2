import { test } from 'node:test';
import assert from 'node:assert/strict';
// Pure dry-run, no connector credentials, SQL or write capability. Full operator snapshots required.
export function proposeGiaMapping(input) {
 const reject=reason=>({mode:"dry-run",blocked:reason,proposals:[],counts:{}});
 const clean=v=>typeof v==="string"?v.trim():"";
 const key=v=>clean(v).toUpperCase();
 const ts=v=>typeof v==="string"?Date.parse(v):NaN;
 if(input.sheetId!=="1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0"||input.environment!=="TLC2-Staging")return reject("unauthorized-snapshot");
 if(input.completeCommercialSource!==true||input.completeStaging!==true)return reject("incomplete-population");
 if(!Number.isFinite(ts(input.sheetRevision))||input.sheetRevision!==input.currentSheetRevision)return reject("stale-sheet-revision");
 const now=ts(input.asOf),read=ts(input.stagingReadAt);
 // Operator-selected 15-minute maximum snapshot age, not a listing verification expiry.
 if(!Number.isFinite(now)||!Number.isFinite(read)||read>now||now-read>900000||ts(input.sheetRevision)>now)return reject("stale-or-invalid-snapshot");
 if(input.sourceProjects.filter(x=>x.id==="CP-0197"&&x.name==="Gera Imperium Alpha"&&x.location==="Kharadi").length!==1||input.sourceProjects.filter(x=>key(x.id)==="CP-0197").length!==1||input.stagingProjects.filter(x=>key(x.id)==="PRJ-CP-0197").length!==1||!input.stagingProjects.some(x=>x.id==="prj-cp-0197"&&x.division==="Commercial"))return reject("canonical-project-unconfirmed");
 const counts={source:0,proposed:0,missing:0,duplicate:0,conflict:0,already:0,stale:0,invalid:0},proposals=[],issues=[];
 const group=(rows,fn)=>{const m=new Map();for(const x of rows){const k=fn(x);m.set(k,[...(m.get(k)||[]),x]);}return m;};
 const sc=group(input.source,x=>key(x.code)),sr=group(input.source,x=>clean(x.ref)),dc=group(input.staging,x=>key(x.code)),dr=group(input.staging,x=>clean(x.ref)),di=group(input.staging,x=>clean(x.id));
 for(const s of input.source.filter(x=>x.projectId==="CP-0197")){
   counts.source++;const code=clean(s.code),ref=clean(s.ref);
   const flag=reason=>{counts[reason]++;issues.push({ref,reason});};
   if(!code||!/^Commercial (Lease|Resale) Inventory!R(?:[2-9]|[1-9]\d+)$/.test(ref)){flag("invalid");continue;}
   const byCode=dc.get(key(code))||[],byRef=dr.get(ref)||[];
   if(sc.get(key(code))?.length!==1||sr.get(ref)?.length!==1||byCode.length>1||byRef.length>1){flag("duplicate");continue;}
   if(!byCode.length&&!byRef.length){flag("missing");continue;}
   if(byCode.length!==1||byRef.length!==1||byCode[0]!==byRef[0]||byCode[0].code!==code||byCode[0].ref!==ref){flag("conflict");continue;}
   const d=byCode[0];
   if(!clean(d.id)||di.get(clean(d.id))?.length!==1||d.portfolio!=="Commercial"||d.sourceMissing!==false){flag("invalid");continue;}
   if(!Number.isFinite(ts(d.updatedAt))||ts(d.updatedAt)>read){flag("stale");continue;}
   if(d.projectId==="prj-cp-0197"){flag("already");continue;}
   if(d.projectId!=null&&d.projectId!==""){flag("conflict");continue;}
   counts.proposed++;
   proposals.push({propertyId:d.id,sourceRef:ref,propertyCode:code,expectedProjectId:d.projectId??null,expectedUpdatedAt:d.updatedAt,expectedSheetRevision:input.sheetRevision,proposedProjectId:"prj-cp-0197"});
 }
 return {mode:"dry-run",blocked:null,counts,proposals,issues,notice:"Internal review only. Re-read full source and staging immediately before any separately authorized DEV 1 operation; compare exact revision, source row/code, target project and row version. No approval or publication changes authorized."};
}
const d={"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":null,"id":"fixture-1","portfolio":"Commercial","sourceMissing":false,"updatedAt":"2026-12-12T00:00:00Z"};
const base={"sheetId":"1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0","environment":"TLC2-Staging","completeCommercialSource":true,"completeStaging":true,"sheetRevision":"2026-12-15T15:25:00Z","currentSheetRevision":"2026-12-15T15:25:00Z","asOf":"2026-12-15T15:26:00Z","stagingReadAt":"2026-12-15T15:25:00Z","sourceProjects":[{"id":"CP-0197","name":"Gera Imperium Alpha","location":"Kharadi"}],"stagingProjects":[{"id":"prj-cp-0197","division":"Commercial"}],"source":[{"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":"CP-0197"}],"staging":[{"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":null,"id":"fixture-1","portfolio":"Commercial","sourceMissing":false,"updatedAt":"2026-12-12T00:00:00Z"}]};
test("valid proposal",()=>assert.ok((x=>x.counts.proposed===1&&x.proposals[0].expectedUpdatedAt===d.updatedAt&&Object.keys(x.proposals[0]).length===7)(proposeGiaMapping({...base,...{}}))));
test("idempotent existing mapping",()=>assert.ok((x=>x.counts.already===1&&x.proposals.length===0)(proposeGiaMapping({...base,...{"staging":[{"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":"prj-cp-0197","id":"fixture-1","portfolio":"Commercial","sourceMissing":false,"updatedAt":"2026-12-12T00:00:00Z"}]}}))));
test("conflicting project",()=>assert.ok((x=>x.counts.conflict===1)(proposeGiaMapping({...base,...{"staging":[{"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":"prj-other","id":"fixture-1","portfolio":"Commercial","sourceMissing":false,"updatedAt":"2026-12-12T00:00:00Z"}]}}))));
test("duplicate cross project code",()=>assert.ok((x=>x.counts.duplicate===1)(proposeGiaMapping({...base,...{"source":[{"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":"CP-0197"},{"code":"u1","ref":"Commercial Resale Inventory!R3","projectId":"CP-0020"}]}}))));
test("duplicate database ref",()=>assert.ok((x=>x.counts.duplicate===1)(proposeGiaMapping({...base,...{"staging":[{"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":null,"id":"fixture-1","portfolio":"Commercial","sourceMissing":false,"updatedAt":"2026-12-12T00:00:00Z"},{"code":"U2","ref":"Commercial Lease Inventory!R2","projectId":null,"id":"fixture-2","portfolio":"Commercial","sourceMissing":false,"updatedAt":"2026-12-12T00:00:00Z"}]}}))));
test("row moved",()=>assert.ok((x=>x.counts.conflict===1)(proposeGiaMapping({...base,...{"staging":[{"code":"U1","ref":"Commercial Lease Inventory!R3","projectId":null,"id":"fixture-1","portfolio":"Commercial","sourceMissing":false,"updatedAt":"2026-12-12T00:00:00Z"}]}}))));
test("missing record",()=>assert.ok((x=>x.counts.missing===1)(proposeGiaMapping({...base,...{"staging":[]}}))));
test("residential excluded",()=>assert.ok((x=>x.counts.invalid===1)(proposeGiaMapping({...base,...{"staging":[{"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":null,"id":"fixture-1","portfolio":"Residential","sourceMissing":false,"updatedAt":"2026-12-12T00:00:00Z"}]}}))));
test("missing source flag",()=>assert.ok((x=>x.counts.invalid===1)(proposeGiaMapping({...base,...{"staging":[{"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":null,"id":"fixture-1","portfolio":"Commercial","updatedAt":"2026-12-12T00:00:00Z"}]}}))));
test("changed source revision",()=>assert.ok((x=>x.blocked==="stale-sheet-revision")(proposeGiaMapping({...base,...{"currentSheetRevision":"2026-12-15T15:25:30Z"}}))));
test("expired snapshot",()=>assert.ok((x=>x.blocked==="stale-or-invalid-snapshot")(proposeGiaMapping({...base,...{"asOf":"2026-12-15T15:41:00Z"}}))));
test("row version future",()=>assert.ok((x=>x.counts.stale===1)(proposeGiaMapping({...base,...{"staging":[{"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":null,"id":"fixture-1","portfolio":"Commercial","sourceMissing":false,"updatedAt":"2026-12-15T15:26:00Z"}]}}))));
test("wrong sheet",()=>assert.ok((x=>x.blocked==="unauthorized-snapshot")(proposeGiaMapping({...base,...{"sheetId":"OTHER"}}))));
test("incomplete population",()=>assert.ok((x=>x.blocked==="incomplete-population")(proposeGiaMapping({...base,...{"completeStaging":false}}))));
test("wrong target division",()=>assert.ok((x=>x.blocked==="canonical-project-unconfirmed")(proposeGiaMapping({...base,...{"stagingProjects":[{"id":"prj-cp-0197","division":"Residential"}]}}))));
test("no private payload",()=>assert.ok((x=>!JSON.stringify(x).includes("PRIVATE")&&!JSON.stringify(x).includes("approvalStatus"))(proposeGiaMapping({...base,...{"staging":[{"code":"U1","ref":"Commercial Lease Inventory!R2","projectId":null,"id":"fixture-1","portfolio":"Commercial","sourceMissing":false,"updatedAt":"2026-12-12T00:00:00Z","ownerPhone":"PRIVATE","approvalStatus":"Approved"}]}}))));
test("invalid row reference",()=>assert.ok((x=>x.counts.invalid===1)(proposeGiaMapping({...base,...{"source":[{"code":"U1","ref":"Commercial Lease Inventory!R1","projectId":"CP-0197"}]}}))));

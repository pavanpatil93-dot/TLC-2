// Internal, read-only audit. Input is a trusted operator-supplied snapshot with headers; no network or writes.
export function auditProjectLinks(input) {
  const required = {"Commercial Projects":["Project ID","Project Name"],"Commercial Lease Inventory":["Unit ID","Project / Building Name","Project ID"],"Commercial Resale Inventory":["Unit ID","Project / Building Name","Project ID"]};
  if(input?.spreadsheetId !== "1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0") throw new Error("Unauthorized source");
  const clean = v => typeof v === "string" ? v.trim() : "";
  const norm = v => clean(v).toLowerCase().replace(/\s+/g," ");
  function rows(tab) {
    const values = input.tabs?.[tab];
    if(!Array.isArray(values)||!Array.isArray(values[0])) throw new Error("Missing tab: "+tab);
    const header=values[0].map(clean);
    const cols=required[tab].map(h=>{const index=header.indexOf(h);if(index<0||index!==header.lastIndexOf(h))throw new Error("Invalid header: "+tab+" "+h);return index;});
    return values.slice(1).map((r,i)=>{if(!Array.isArray(r))throw new Error("Invalid row");return {row:i+2,fields:cols.map(c=>clean(r[c]))};}).filter(r=>r.fields.some(Boolean));
  }
  const projects=rows("Commercial Projects"), byId=new Map(), byName=new Map(), projectIssues=[];
  for(const {row,fields:[id,name]} of projects){
    if(!/^CP-\d+$/.test(id)||!name)projectIssues.push({row,reason:"invalid-project-identity"});
    if(id){const list=byId.get(id)||[];list.push({row,name});byId.set(id,list);}
    if(name){const k=norm(name), list=byName.get(k)||[];list.push({row,id});byName.set(k,list);}
  }
  for(const list of byId.values())if(list.length>1)for(const {row} of list)projectIssues.push({row,reason:"duplicate-project-id"});
  const inventory={};
  for(const tab of ["Commercial Lease Inventory","Commercial Resale Inventory"]){
    const list=rows(tab), counts={total:list.length,linked:0,missing:0,unknown:0,ambiguous:0,invalid:0,giaLinked:0}, issues=[];
    for(const {row,fields:[unit,name,id]} of list){
      let status; const matches=byId.get(id)||[];
      if(!unit)status="invalid";
      else if(!id)status="missing";
      else if(!/^CP-\d+$/.test(id))status="invalid";
      else if(!matches.length)status="unknown";
      else if(matches.length!==1)status="ambiguous";
      else if(!matches[0].name)status="invalid";
      else status="linked";
      counts[status]++;
      if(status==="linked"&&id==="CP-0197")counts.giaLinked++;
      const nameCandidates=byName.get(norm(name))||[];
      if(status!=="linked")issues.push({row,reason:status,exactNameCandidateCount:nameCandidates.length});
      else if(!name||norm(matches[0].name)!==norm(name))issues.push({row,reason:"name-review",exactNameCandidateCount:nameCandidates.length});
    }
    inventory[tab]={counts,issues};
  }
  return {projectCount:projects.length,projectIssues,inventory,notice:"Internal source mapping only; no publication, availability, alias approval or legal verification inferred."};
}

function fixtures(){
 const spreadsheetId="1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0", h=["Unit ID","Project / Building Name","Project ID","Owner / Developer Phone"];
 const input={spreadsheetId,tabs:{"Commercial Projects":[["Project ID","Project Name"],["CP-0197","Gera Imperium Alpha"],["CP-0002","Example"],["CP-0002","Other"],["CP-0003",""],["CP-0004","Example"]],"Commercial Lease Inventory":[h,["U1"," Gera Imperium Alpha ","CP-0197","PRIVATE"],["U2","Example","","PRIVATE"],["U3","Example","CP-9999","PRIVATE"],["U4","Example","CP-0002"],["U5","Other","CP-0197"],["U6","Other","CP-0003"],["","Example","CP-0004"]],"Commercial Resale Inventory":[h,["S1","Example","CP-0004"]]}};
 const tests=[
 ["canonical ID counts",()=>{const a=auditProjectLinks(input);return a.inventory["Commercial Lease Inventory"].counts.giaLinked===2}],
 ["blank ID never guessed",()=>auditProjectLinks(input).inventory["Commercial Lease Inventory"].issues.some(x=>x.row===3&&x.reason==="missing"&&x.exactNameCandidateCount===2)],
 ["unknown ID flagged",()=>auditProjectLinks(input).inventory["Commercial Lease Inventory"].counts.unknown===1],
 ["duplicate ID fail closed",()=>auditProjectLinks(input).inventory["Commercial Lease Inventory"].counts.ambiguous===1],
 ["name mismatch review",()=>auditProjectLinks(input).inventory["Commercial Lease Inventory"].issues.some(x=>x.row===6&&x.reason==="name-review")],
 ["invalid identity and unit",()=>auditProjectLinks(input).inventory["Commercial Lease Inventory"].counts.invalid===2],
 ["no private contact or names in output",()=>!JSON.stringify(auditProjectLinks(input)).includes("PRIVATE")&&!JSON.stringify(auditProjectLinks(input)).includes("Gera Imperium Alpha")],
 ["resale independent",()=>auditProjectLinks(input).inventory["Commercial Resale Inventory"].counts.linked===1],
 ["unauthorized source rejected",()=>{try{auditProjectLinks({...input,spreadsheetId:"other"});return false}catch{return true}}],
 ["duplicate header rejected",()=>{try{auditProjectLinks({...input,tabs:{...input.tabs,"Commercial Projects":[["Project ID","Project Name","Project ID"]]}});return false}catch{return true}}],
 ["missing required tab rejected",()=>{try{auditProjectLinks({...input,tabs:{"Commercial Projects":input.tabs["Commercial Projects"]}});return false}catch{return true}}]
 ];
 return tests;
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
for (const [name, run] of fixtures()) test(name, () => assert.equal(run(), true));

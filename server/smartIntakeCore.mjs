// DEV07 isolated intake domain foundation. Never authorizes publication or persistence.
export function validateDraft(raw, sources) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.records) || raw.records.length<1 || raw.records.length>20) throw Error("Invalid intake records");
  if (!Array.isArray(sources) || sources.length>21) throw Error("Invalid sources");
  const sourceMap=new Map();
  for(const s of sources){
    if(!s || typeof s.id!=="string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(s.id) || sourceMap.has(s.id) || !["text","image","pdf","audio"].includes(s.kind)) throw Error("Invalid source identity");
    if(s.kind==="text" && (typeof s.text!=="string" || s.text.length>50000))throw Error("Invalid source text");
    sourceMap.set(s.id,s);
  }
  const enums={kind:["listing","requirement","project","contact"],assetType:["Office","Shop","Showroom","Warehouse","Industrial","Commercial Land"],transaction:["Lease","Resale","Pre-Leased"],furnishing:["Fully Furnished","Semi-Furnished","Warm Shell","Bare Shell","Unfurnished"],contactType:["Owner","Broker","Client","Developer","Other"]};
  const strings=["project","location","unitNo","floor","parking","possession","contactName","contactPhone","reraNumber","developer","notes"];
  const nums=["carpetArea","builtUpArea","minArea","maxArea","rent","salePrice","deposit","minBudget","maxBudget","workstations","cabins","conferenceRooms"];
  const fields=[...Object.keys(enums).filter(k=>k!=="kind"),...strings,...nums];
  const mediaCategories=["Cover","Cabins","Workstations","Conference Room","Reception","Pantry","Washroom","Showroom Frontage","Building Elevation","Floor Plan","Brochure","Other"];
  return raw.records.map(r=>{
    if(!r || typeof r!=="object" || !enums.kind.includes(r.kind) || r.vertical!=="Commercial")throw Error("Commercial intake only");
    if(!r.fields || typeof r.fields!=="object" || Array.isArray(r.fields))throw Error("Invalid fields");
    if(Object.keys(r.fields).some(k=>!fields.includes(k)))throw Error("Unknown or privileged field");
    const values={}, evidence={};
    for(const key of fields){
      const value=r.fields[key];
      values[key]=null;
      if(value===null || value===undefined || value==="")continue;
      if(enums[key] && !enums[key].includes(value))throw Error("Invalid enum: "+key);
      if(strings.includes(key) && (typeof value!=="string" || value.trim().length===0 || value.length>(key==="notes"?4000:250)))throw Error("Invalid text: "+key);
      if(nums.includes(key) && (typeof value!=="number" || !Number.isFinite(value) || value<0 || value>1e12 || (["workstations","cabins","conferenceRooms"].includes(key)?!Number.isInteger(value):value===0)))throw Error("Invalid number: "+key);
      const ev=r.evidence?.[key];
      if(!ev || typeof ev.sourceId!=="string" || !sourceMap.has(ev.sourceId) || typeof ev.quote!=="string" || !ev.quote.trim() || ev.quote.length>1000)continue;
      const source=sourceMap.get(ev.sourceId);
      if(source.kind==="text" && !source.text.includes(ev.quote))continue;
      if(source.kind==="pdf" && (!Number.isInteger(ev.page)||ev.page<1))continue;
      if(source.kind==="audio" && (!Number.isFinite(ev.startSeconds)||ev.startSeconds<0))continue;
      values[key]=typeof value==="string"?value.trim():value;
      evidence[key]={sourceId:ev.sourceId,quote:ev.quote,page:source.kind==="pdf"?ev.page:null,startSeconds:source.kind==="audio"?ev.startSeconds:null,verification:"unverified"};
    }
    if(values.contactPhone && !/^\+?[0-9 ()-]{8,20}$/.test(values.contactPhone))throw Error("Invalid phone");
    if(values.minArea!==null && values.maxArea!==null && values.minArea>values.maxArea)throw Error("Reversed area range");
    if(values.minBudget!==null && values.maxBudget!==null && values.minBudget>values.maxBudget)throw Error("Reversed budget range");
    const media=[];const ids=new Set();
    if(r.media!==undefined && (!Array.isArray(r.media)||r.media.length>20))throw Error("Invalid media");
    for(const m of r.media??[]){
      const source=sourceMap.get(m?.sourceId);
      if(!source || !["image","pdf"].includes(source.kind) || ids.has(m.sourceId) || !mediaCategories.includes(m.category) || typeof m.isCover!=="boolean" || (source.kind==="pdf"&&(m.isCover||!["Brochure","Floor Plan","Other"].includes(m.category))))throw Error("Invalid media association");
      ids.add(m.sourceId);media.push({sourceId:m.sourceId,category:m.category,isCover:m.isCover,approval:"pending"});
    }
    if(media.filter(m=>m.isCover).length>1)throw Error("Multiple covers");
    return {kind:r.kind,vertical:"Commercial",fields:values,evidence,media,verification:"pending",missing:missingQuestions(r.kind,values),builtUpPsf:builtUpPsf(values)};
  });
}

export function missingQuestions(kind,f) {
  const missing=[];
  const ask=(key,question,ok=typeof f[key]==="number"?f[key]>0:!!f[key])=>{if(!ok)missing.push({key,question});};
  if(kind==="listing"){
    ask("project","Which commercial building or project?");
    ask("location","Which location?");
    ask("unitNo","What is the exact unit number?");
    ask("assetType","What type of commercial property?");
    ask("transaction","Is this for lease, resale or pre-leased sale?");
    ask("carpetArea","What is the carpet or built-up area in sq.ft.?",f.carpetArea>0||f.builtUpArea>0);
    if(f.transaction==="Lease")ask("rent","What is the monthly rent in INR?");
    if(["Resale","Pre-Leased"].includes(f.transaction))ask("salePrice","What is the total sale price in INR?");
  }else if(kind==="requirement"){
    ask("location","Which location is preferred?");
    ask("assetType","What commercial property type is required?");
    ask("transaction","Is the requirement for lease or purchase?");
    ask("minArea","What area or area range is required?",f.minArea>0||f.maxArea>0||f.carpetArea>0||f.builtUpArea>0);
    ask("maxBudget","What is the budget or budget range in INR?",f.minBudget>0||f.maxBudget>0||(f.transaction==="Lease"?f.rent>0:!!f.transaction&&f.salePrice>0));
  }else if(kind==="project"){
    ask("project","What is the commercial project name?");
    ask("location","Where is the project located?");
    ask("developer","Who is the developer?");
  }else if(kind==="contact"){
    ask("contactType","Is this contact an owner, broker, client or developer?");
  }else throw Error("Unknown record kind");
  ask("contactName","What is the contact name?");
  ask("contactPhone","What is the contact mobile number?");
  return missing;
}

export function builtUpPsf(f) {
  if(!Number.isFinite(f.builtUpArea)||f.builtUpArea<=0)return null;
  const price=f.transaction==="Lease"?f.rent:["Resale","Pre-Leased"].includes(f.transaction)?f.salePrice:null;
  return Number.isFinite(price)&&price>0?Math.round(price/f.builtUpArea*100)/100:null;
}

export function freeTierInputAllowed(input) {
  // Explicitly limited to separately reviewed public/non-personal text. No raw uploads.
  return !!input && input.classification==="reviewed_public_nonpersonal" && input.reviewedByServer===true &&
    typeof input.text==="string" && input.text.trim().length>0 && input.text.length<=12000 &&
    Array.isArray(input.media) && input.media.length===0;
}

export function duplicateFingerprint(record) {
  const f=record.fields;
  const norm=v=>typeof v==="string"?v.normalize("NFKC").toLowerCase().trim().replace(/\s+/g," "):"";
  if(record.kind==="listing"){
    if(!f.project||!f.location||!f.unitNo||!f.transaction)return null;
    return JSON.stringify(["listing",norm(f.project),norm(f.location),norm(f.unitNo),norm(f.transaction)]);
  }
  if(record.kind==="project"&&f.project&&f.location)return JSON.stringify(["project",norm(f.project),norm(f.location)]);
  return null; // contacts/requirements need canonical CRM matching, not guesses
}

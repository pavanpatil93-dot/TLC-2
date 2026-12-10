// Run locally, outside CI, with an operator-provided private JSON array of current PublicListing payloads.
// Generates review candidates only. Never creates grants, edits sheets, or accesses the database.
import {readFileSync,writeFileSync,realpathSync} from "node:fs";
import {resolve,dirname} from "node:path";
import {runInNewContext} from "node:vm";
import {createHash} from "node:crypto";
import ts from "typescript";
const [input,output]=process.argv.slice(2);
if(!input||!output||process.env.CI||process.env.VERCEL)throw Error("Local operator input and output files required");
const destination=resolve(output),root=realpathSync(new URL("../../",import.meta.url));
const parent=realpathSync(dirname(destination));
if(parent===root||parent.startsWith(root+"/"))throw Error("Review output must be outside repository");
const load=(path,require)=>{const module={exports:{}};const js=ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;runInNewContext(js,{module,exports:module.exports,require});return module.exports;};
const approval=load("../lib/publication-approval.ts",id=>id==="node:crypto"?{createHash}:(()=>{throw Error("Unexpected dependency")})());
const broker=load("../lib/broker-catalog.ts",id=>id==="node:crypto"?{createHash}:id==="./publication-approval"?approval:(()=>{throw Error("Unexpected dependency")})());
const rows=JSON.parse(readFileSync(resolve(input),"utf8"));
if(!Array.isArray(rows)||rows.length>5000)throw Error("Expected a bounded array of projected inventory payloads");
const counts=new Map();for(const p of rows){if(p&&typeof p.id==="string")counts.set(p.id,(counts.get(p.id)||0)+1);}
const candidates=[];
for(const p of rows){if(!p||typeof p.id!=="string"||counts.get(p.id)!==1)continue;const c=broker.reviewBrokerCandidate(p);if(c)candidates.push(c);}
writeFileSync(destination,JSON.stringify({generatedAt:new Date().toISOString(),status:"PRIVATE_REVIEW_ONLY_NOT_PUBLICATION_APPROVAL",sourceEligibilityMustBeVerified:true,totalInput:rows.length,candidates},null,2)+"\n",{mode:0o600,flag:"wx"});
console.log("Private review packet created. Candidate count: "+candidates.length+". Publication grants created: 0.");

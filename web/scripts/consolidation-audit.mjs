import {execFileSync} from "node:child_process";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:16*1024*1024}).trim();
const branches=[
"feature/broker-launch","feature/commercial-leasing-home","feature/gera-imperium-alpha-guide","feature/listing-intake-redesign","feature/property-enquiry-redesign","feature/public-master-inventory-20261125","feature/tlc2-auto-batches-04-10-20261124","feature/tlc2-auto-batches-04-10","feature/tlc2-batch-03-10-security-gates","feature/tlc2-gemini-completion","feature/tlc2-web-mvp","feature/tlc-homepage-navy-theme","feature/tlc-inventory-first-home","feature/tlc-property-detail-design","feature/tlc-staff-publishing","fix/final-admin-inventory","fix/public-inventory-release","fix/tlc-search-indexing","feat/phase-3a-property-intelligence"];
const tree=ref=>new Map(git("ls-tree","-r",ref,"--","web").split("\n").filter(Boolean).map(l=>{const [meta,path]=l.split("\t");return [path,meta.split(" ")[2]];}));
const main="refs/remotes/origin/main", target="HEAD", m=tree(main), t=tree(target);
for(const name of branches){
 const ref="refs/remotes/origin/"+name, base=git("merge-base",main,ref), b=tree(base), s=tree(ref);
 const counts={identicalToIntegration:0,alreadyInMain:0,missingFromIntegration:0,divergent:0,sourceDeletion:0};
 const review=[];
 for(const path of new Set([...b.keys(),...s.keys()])){
  if(b.get(path)===s.get(path))continue;
  if(!s.has(path)){counts.sourceDeletion++;continue;}
  if(s.get(path)===t.get(path)){counts.identicalToIntegration++;continue;}
  if(s.get(path)===m.get(path)){counts.alreadyInMain++;continue;}
  if(!t.has(path)){counts.missingFromIntegration++;review.push({path,status:"missing"});}
  else {counts.divergent++;review.push({path,status:"different"});}
 }
 console.log(JSON.stringify({branch:name,mergeBase:base,counts,review}));
}
console.log("AUDIT COMPLETE: blob identity, not a determination that divergent code is superior. No files merged by audit.");

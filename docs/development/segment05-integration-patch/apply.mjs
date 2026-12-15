// Only run in a disposable checkout of the pinned DEV1 candidate.
import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
const [sourceArg,targetArg]=process.argv.slice(2);
if(!sourceArg||!targetArg)throw Error('Usage: node apply.mjs SOURCE TARGET');
const source=resolve(sourceArg),target=resolve(targetArg);
if(source===target)throw Error('Refuse same checkout');
const manifest=JSON.parse(readFileSync(new URL('./manifest.json',import.meta.url),'utf8'));
const git=(args)=>execFileSync('git',args,{cwd:target,encoding:'utf8'}).trim();
if(git(['rev-parse','HEAD'])!==manifest.base||git(['status','--porcelain']))throw Error('Require clean pinned DEV1 checkout');
const prepared=[];
for(const file of manifest.changes){
  if(git(['hash-object',file.path])!==file.blob)throw Error('Exact source mismatch: '+file.path);
  let text=readFileSync(resolve(target,file.path),'utf8');
  for(const edit of file.edits){
    if(text.split(edit.from).length!==2)throw Error('Anchor mismatch: '+file.path);
    text=text.replace(edit.from,edit.to);
  }
  prepared.push([file.path,text]);
}
for(const path of manifest.overlays){
  const dest=resolve(target,path);mkdirSync(dirname(dest),{recursive:true});copyFileSync(resolve(source,path),dest);
}
for(const [path,text] of prepared)writeFileSync(resolve(target,path),text);
console.log('Applied exact-source review patch to disposable '+manifest.base+' checkout; no branch modified.');

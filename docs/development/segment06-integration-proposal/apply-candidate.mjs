import {readFileSync,writeFileSync,copyFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,dirname,isAbsolute,relative} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

const [sourceArg,targetArg]=process.argv.slice(2);
assert.ok(sourceArg&&targetArg,'usage: node apply-candidate.mjs SOURCE TARGET');
const source=resolve(sourceArg),target=resolve(targetArg);
assert.notEqual(source,target,'Never patch the source checkout');
const manifest=JSON.parse(readFileSync(resolve(source,'docs/development/segment06-integration-proposal/patch.json'),'utf8'));
const git=(...args)=>execFileSync('git',['-C',target,...args],{encoding:'utf8'}).trim();
assert.equal(git('rev-parse','HEAD'),manifest.base,'Exact reviewed integration source required');
assert.equal(git('status','--porcelain'),'','Target must be a clean disposable checkout');
for(const file of manifest.files){
  assert.equal(git('hash-object',file.path),file.baseBlob,'Base blob drift: '+file.path);
}
const safePath=(root,p)=>{assert.equal(typeof p,'string');assert.ok(!isAbsolute(p)&&!p.split('/').includes('..'),'Unsafe manifest path');const result=resolve(root,p);assert.ok(relative(root,result)&&!relative(root,result).startsWith('..'));return result;};
const planned=[];
for(const file of manifest.files){
  const path=safePath(target,file.path);let text=readFileSync(path,'utf8');
  for(const edit of file.edits){
    assert.equal(text.split(edit.before).length,2,'Missing or ambiguous hunk: '+file.path);
    text=text.replace(edit.before,()=>edit.after);
  }
  planned.push({path,text});
}
assert.equal(new Set(manifest.copy).size,manifest.copy.length,'Duplicate copy path');
for(const file of manifest.copy){
  assert.ok(existsSync(safePath(source,file)),'Missing source file: '+file);
  assert.ok(!existsSync(safePath(target,file)),'Unexpected target file collision: '+file);
}
for(const {path,text} of planned)writeFileSync(path,text);
for(const file of manifest.copy){
  const dest=resolve(target,file);mkdirSync(dirname(dest),{recursive:true});
  copyFileSync(resolve(source,file),dest);
}
// Enforce, do not skip, the previously known failing unpublish assertion.
const test=resolve(target,'tests/super-admin-http.test.ts');
const before="{todo:'DEV1 shared server/app.ts: confirm returned unpublish state before success'}, ";
const original=readFileSync(test,'utf8');
assert.equal(original.split(before).length,2,'Expected unpublish TODO marker drifted');
writeFileSync(test,original.replace(before,''));
console.log('Applied '+manifest.files.reduce((n,f)=>n+f.edits.length,0)+' exact-source hunks and '+manifest.copy.length+' isolated files; unpublish assertion mandatory.');

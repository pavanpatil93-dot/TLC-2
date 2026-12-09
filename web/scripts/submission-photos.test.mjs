import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import ts from "typescript";
const source=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const module={exports:{}};
runInNewContext(ts.transpileModule(source("../lib/submission-photos.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,atob});
const {validatePhotoDraft}=module.exports;
// Synthetic 16x16 JPEG; no property photo or personal data.
const data="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ALwCRX//2Q==";
const photo={id:"photo-00000000-0000-4000-8000-000000000001",kind:"interior",cover:true,data};
const draft={photos:[photo],authorityConfirmed:true};
test("accept bounded JPEG with authority and cover",()=>{assert.equal(validatePhotoDraft(draft).photos.length,1);assert.equal(validatePhotoDraft(draft).photos[0].data,data);});
test("reject unapproved, extra metadata, missing cover and unsupported types",()=>{for(const x of [{...draft,authorityConfirmed:false},{...draft,public:true},{...draft,photos:[{...photo,ownerPhone:"PRIVATE_CANARY"}]},{...draft,photos:[{...photo,cover:false}]},{...draft,photos:[{...photo,kind:"unknown"}]},{...draft,photos:[{...photo,data:"https://example.invalid/private.jpg"}]},{...draft,photos:[{...photo,data:"data:image/svg+xml;base64,AAAA"}]}])assert.equal(validatePhotoDraft(x),null);});
test("reject malformed, oversized and duplicate image data",()=>{for(const p of [{...photo,data:"data:image/jpeg;base64,/9j/AAAA"},{...photo,data:"data:image/jpeg;base64,/9j/"+"A".repeat(160004)},{...photo,data:data.slice(0,-12)}])assert.equal(validatePhotoDraft({...draft,photos:[p]}),null);assert.equal(validatePhotoDraft({...draft,photos:[photo,{...photo,id:"photo-00000000-0000-4000-8000-000000000002",cover:false}]}),null);});
test("submission photo data not included in publication mapping or admin emails",()=>{const route=source("../app/api/v1/submissions/route.ts"),publish=source("../lib/server/staff-sheet-publication.ts");assert.ok(route.includes("key!==\"photoDraft\""));assert.ok(route.includes("- 'requestId' - 'photoDraft'"));assert.ok(route.includes("s.submitted_by=$2::uuid OR $3::boolean"));assert.ok(route.includes("length>1100000"));assert.ok(!publish.includes("photoDraft"));});

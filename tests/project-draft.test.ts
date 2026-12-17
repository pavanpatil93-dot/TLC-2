import test from 'node:test';
import assert from 'node:assert/strict';
import {parseProjectDraft,projectDraftDuplicate,isPrivateProjectDraft} from '../server/projectDraft.ts';
import {directoryProjects} from '../server/publicDirectory.ts';
const input={officialName:'Example Business Centre',locality:'Kharadi',constructionStatus:'Completed'};
test('draft is private and no invented developer or price',()=>{const p=parseProjectDraft(input)!;assert.ok(isPrivateProjectDraft(p));assert.equal(p.verificationStatus,'Needs Review');assert.equal(p.developerName,'');assert.equal(p.priceRange,'');assert.equal(directoryProjects([p],false).length,0);assert.equal(directoryProjects([p],true).length,1);});
test('canonical duplicate, normalized retry identity',()=>{const p=parseProjectDraft(input)!;const q=parseProjectDraft({...input,officialName:' example-business centre ',locality:'KHARADI'})!;assert.equal(p.id,q.id);assert.equal(projectDraftDuplicate(q,[p]),true);});
test('reject invented status, publication, ID and residential override',()=>{for(const v of [{...input,constructionStatus:''},{...input,division:'Residential'},{...input,id:'x'},{...input,verificationStatus:'Developer Verified'},{...input,locality:''}])assert.equal(parseProjectDraft(v),null);});

test('stock status independent of construction status and stored specifications',()=>{const p=parseProjectDraft({...input,developerStockStatus:'Sold Out',floorPlateDetails:'5000 sq.ft. built-up'})!;assert.equal(p.constructionStatus,'Completed');assert.equal(p.developerStockStatus,'Sold Out');assert.equal(p.floorPlateDetails,'5000 sq.ft. built-up');assert.equal(parseProjectDraft({...input,developerStockStatus:'Published'}),null);});

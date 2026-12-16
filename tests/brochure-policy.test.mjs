import test from 'node:test';
import assert from 'node:assert/strict';
import {validProjectId,eligibleProject,validAsset,validConsent,validReview} from '../server/brochurePolicy.mjs';
const sha='a'.repeat(64), id='prj-cp-0405', key=id+'/'+sha+'.pdf';
test('valid project id only',()=>{assert.equal(validProjectId(id),true);for(const x of [null,{},'','../x','https://bad','a'.repeat(129)])assert.equal(validProjectId(x),false)});
test('approved commercial project only',()=>{const p={id,division:'Commercial',verificationStatus:'Developer Verified'};assert.equal(eligibleProject(p,id),true);for(const x of [null,{...p,id:'other'},{...p,division:'Residential'},{...p,verificationStatus:'Needs Review'},{...p,verificationStatus:'Portal Listed'}])assert.equal(eligibleProject(x,id),false)});
test('immutable private path only',()=>{assert.equal(validAsset(id,sha,key),true);for(const x of ['../x.pdf','https://bad',key+'?x','other/'+sha+'.pdf',id+'/other.pdf'])assert.equal(validAsset(id,sha,x),false);assert.equal(validAsset(id,'Z'.repeat(64),key),false)});
test('explicit consent; reject spoofed authority',()=>{assert.equal(validConsent({contactConsent:true}),true);for(const x of [null,[],{}, {contactConsent:false},{contactConsent:'true'},{contactConsent:true,userId:'forged'},{contactConsent:true,brochureUrl:'bad'}])assert.equal(validConsent(x),false)});
test('both human review attestations and immutable file required',()=>{const b={objectKey:key,sha256:sha,sourceVerified:true,visualPrivacyReviewed:true};assert.equal(validReview(b,id),true);for(const x of [{...b,visualPrivacyReviewed:false},{...b,sourceVerified:false},{...b,objectKey:'https://bad'},{...b,enabled:true}])assert.equal(validReview(x,id),false)});

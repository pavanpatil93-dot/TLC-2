import test from 'node:test';
import assert from 'node:assert/strict';
import {createSafeTextIntake} from '../server/ai/safeTextIntake.js';
import type {Request,Response,NextFunction} from 'express';
import type {PropertyExtractionResult} from '../server/ai/types.js';

function response() {
 let code=200,body:unknown;
 const res={status(n:number){code=n;return this;},json(v:unknown){body=v;return this;},setHeader(){return this;}} as unknown as Response;
 return {res,read:()=>({code,body})};
}
const next=(()=>{}) as NextFunction;
test('text pilot fails closed unless configured',async()=>{
 const p=createSafeTextIntake({});
 const r=response();
 await p.handle({body:{text:'Office 1000 sqft',confirmNoConfidentialData:true}} as Request,r.res,next);
 assert.equal(r.read().code,503);
});
test('rejects unconfirmed and sensitive inputs before invoking model; returns numeric review only',async()=>{
 let calls=0;
 const mock=async()=>{calls++;return {extracted:{carpetAreaSqFt:600,builtUpAreaSqFt:850,transactionType:'Lease',priceMode:'public',rent:50000},conflicts:[],usedFallback:false} as unknown as PropertyExtractionResult;};
 const pilot=createSafeTextIntake({TLC_GEMINI_TEXT_INTAKE_ENABLED:'true',GEMINI_API_KEY:'synthetic-key'},mock);
 for(const body of [{text:'Office 600 sq ft'},{text:'Contact broker@example.com\nOffice 600 sq ft',confirmNoConfidentialData:true}]){
  const r=response();await pilot.handle({body} as Request,r.res,next);assert.equal(r.read().code,400);
 }
 assert.equal(calls,0);
 const r=response();
 await pilot.handle({body:{text:'Office 600 sq ft',confirmNoConfidentialData:true}} as Request,r.res,next);
 assert.deepEqual(r.read(),{code:200,body:{ok:true,suggestions:{carpet:'600',built:'850',rent:'50000'},usedFallback:false,hasConflicts:false}});
 assert.equal(calls,1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createShortsHttpLoader} from '../src/features/shorts/shortsHttpLoader';
const q={category:null,limit:12,cursor:null} as const;
const signal=()=>new AbortController().signal;
const reply=(body:unknown,headers:Record<string,string>={})=>new Response(JSON.stringify(body),{headers:{'content-type':'application/json','cache-control':'private, no-store, max-age=0',...headers}});
test('typed loader uses fixed same-origin route and no-store request',async()=>{
 const loader=createShortsHttpLoader(async (url,init)=>{assert.equal(url,'/api/public/shorts?limit=12&category=property-tour&cursor=opaque-1');assert.equal(init?.credentials,'omit');assert.equal(init?.redirect,'error');assert.equal(init?.cache,'no-store');return reply({items:[],nextCursor:null})});
 assert.deepEqual(await loader({...q,category:'property-tour',cursor:'opaque-1'},signal()),{items:[],nextCursor:null});
});
test('reject unsafe query before calling fetch',async()=>{let calls=0;const loader=createShortsHttpLoader(async()=>{calls++;return reply({})});await assert.rejects(loader({...q,cursor:'x&limit=20'},signal()),/shorts-load-unavailable/);assert.equal(calls,0)});
test('reject cacheable, non-json and failed responses',async()=>{for(const response of [reply({}, {'cache-control':'public,max-age=60'}),reply({}, {'content-type':'text/html'}),new Response('secret',{status:503})])await assert.rejects(createShortsHttpLoader(async()=>response)(q,signal()),/shorts-load-unavailable/)});
test('bound actual response bytes even without content-length',async()=>{const response=new Response('x'.repeat(262145),{headers:{'content-type':'application/json','cache-control':'no-store'}});await assert.rejects(createShortsHttpLoader(async()=>response)(q,signal()),/shorts-load-unavailable/)});
test('reject aborted response and malformed JSON without private errors',async()=>{const a=new AbortController();a.abort();await assert.rejects(createShortsHttpLoader(async()=>reply({}))(q,a.signal),/shorts-load-unavailable/);await assert.rejects(createShortsHttpLoader(async()=>new Response('SECRET',{headers:{'content-type':'application/json','cache-control':'no-store'}}))(q,signal()),/^Error: shorts-load-unavailable$/)});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createShortsActionLoader} from '../src/features/shorts/shortsActionLoader';
const signal=()=>new AbortController().signal;
const reply=(body:unknown,cache='no-store')=>new Response(JSON.stringify(body),{headers:{'content-type':'application/json','cache-control':cache}});
test('action loader fixed path, no credentials, cache or redirects',async()=>{const f=createShortsActionLoader(async(u,i)=>{assert.equal(u,'/api/public/shorts/s1/playback?consent=1');assert.equal(i?.credentials,'omit');assert.equal(i?.cache,'no-store');assert.equal(i?.redirect,'error');return reply({mode:'external-link'})});assert.deepEqual(await f('s1',{action:'playback',consent:true},signal()),{mode:'external-link'})});
test('action loader rejects unsafe ID/ref without fetch',async()=>{let n=0;const f=createShortsActionLoader(async()=>{n++;return reply({})});await assert.rejects(f('../s1',{action:'playback',consent:false},signal()),/shorts-action-unavailable/);await assert.rejects(f('s1',{action:'association',type:'property',publicRef:'p&x'},signal()),/shorts-action-unavailable/);assert.equal(n,0)});
test('action loader denies cacheable and oversize replies',async()=>{for(const response of [reply({},'public,max-age=60'),reply('x'.repeat(16385))])await assert.rejects(createShortsActionLoader(async()=>response)('s1',{action:'playback',consent:true},signal()),/shorts-action-unavailable/)});

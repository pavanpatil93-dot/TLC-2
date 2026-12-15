import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ShortsCollection} from '../src/features/shorts/ShortsCollection';
import {createShortsCollectionHttpLoader} from '../src/features/shorts/shortsHttpLoader';
test('four collection components render scoped headings without fetching during SSR',()=>{
 let calls=0;
 for(const [type,label] of [['property','Property videos'],['project','Project tours'],['broker','Broker video portfolio'],['developer','Developer video portfolio']] as const){
  const html=renderToStaticMarkup(<ShortsCollection association={{type,publicRef:'public-1'}} loadCollection={async()=>{calls++;return {items:[],nextCursor:null}}}/>);
  assert.ok(html.includes(label));
 }
 assert.equal(calls,0);
});
test('collection HTTP loader uses same-origin typed association filters and no-store',async()=>{
 const f=createShortsCollectionHttpLoader(async(url,init)=>{assert.equal(url,'/api/public/shorts?limit=12&associationType=project&publicRef=project-public');assert.equal(init?.cache,'no-store');return new Response(JSON.stringify({items:[],nextCursor:null}),{headers:{'content-type':'application/json','cache-control':'no-store'}})});
 assert.deepEqual(await f({limit:12,category:null,cursor:null,associationType:'project',publicRef:'project-public'},new AbortController().signal),{items:[],nextCursor:null});
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEndpoint } from '../scripts/check-release-http.mjs';
const cases = [
  [
    "valid property",
    "/api/properties/public",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 1,
      "items": [
        {
          "id": "p1",
          "portfolio": "Commercial",
          "ownerName": "TLC Protected Owner",
          "verifiedBy": "TLC",
          "mediaItems": [
            {
              "approvalStatus": "Approved",
              "approvedForPublic": true
            }
          ]
        }
      ]
    },
    true
  ],
  [
    "credential error",
    "/api/properties/public",
    503,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {},
    false
  ],
  [
    "count mismatch",
    "/api/properties/public",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 2,
      "items": [
        {
          "id": "p1",
          "portfolio": "Commercial",
          "ownerName": "TLC Protected Owner",
          "verifiedBy": "TLC",
          "mediaItems": [
            {
              "approvalStatus": "Approved",
              "approvedForPublic": true
            }
          ]
        }
      ]
    },
    false
  ],
  [
    "empty",
    "/api/properties/public",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 0,
      "items": []
    },
    false
  ],
  [
    "duplicate",
    "/api/properties/public",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 2,
      "items": [
        {
          "id": "p1",
          "portfolio": "Commercial",
          "ownerName": "TLC Protected Owner",
          "verifiedBy": "TLC",
          "mediaItems": [
            {
              "approvalStatus": "Approved",
              "approvedForPublic": true
            }
          ]
        },
        {
          "id": "p1",
          "portfolio": "Commercial",
          "ownerName": "TLC Protected Owner",
          "verifiedBy": "TLC",
          "mediaItems": [
            {
              "approvalStatus": "Approved",
              "approvedForPublic": true
            }
          ]
        }
      ]
    },
    false
  ],
  [
    "owner contact",
    "/api/properties/public",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 1,
      "items": [
        {
          "id": "p1",
          "portfolio": "Commercial",
          "ownerName": "TLC Protected Owner",
          "verifiedBy": "TLC",
          "mediaItems": [
            {
              "approvalStatus": "Approved",
              "approvedForPublic": true
            }
          ],
          "ownerPhone": "synthetic"
        }
      ]
    },
    false
  ],
  [
    "owner identity",
    "/api/properties/public",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 1,
      "items": [
        {
          "id": "p1",
          "portfolio": "Commercial",
          "ownerName": "synthetic",
          "verifiedBy": "TLC",
          "mediaItems": [
            {
              "approvalStatus": "Approved",
              "approvedForPublic": true
            }
          ]
        }
      ]
    },
    false
  ],
  [
    "media leakage",
    "/api/properties/public",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 1,
      "items": [
        {
          "id": "p1",
          "portfolio": "Commercial",
          "ownerName": "TLC Protected Owner",
          "verifiedBy": "TLC",
          "mediaItems": [
            {
              "approvalStatus": "Approved",
              "approvedForPublic": true,
              "fileName": "synthetic"
            }
          ]
        }
      ]
    },
    false
  ],
  [
    "pending media",
    "/api/properties/public",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 1,
      "items": [
        {
          "id": "p1",
          "portfolio": "Commercial",
          "ownerName": "TLC Protected Owner",
          "verifiedBy": "TLC",
          "mediaItems": [
            {
              "approvedForPublic": true,
              "approvalStatus": "Pending Review"
            }
          ]
        }
      ]
    },
    false
  ],
  [
    "residential",
    "/api/properties/public",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 1,
      "items": [
        {
          "id": "p1",
          "portfolio": "Residential",
          "ownerName": "TLC Protected Owner",
          "verifiedBy": "TLC",
          "mediaItems": [
            {
              "approvalStatus": "Approved",
              "approvedForPublic": true
            }
          ]
        }
      ]
    },
    false
  ],
  [
    "cache header",
    "/api/properties/public",
    200,
    {
      "content-type": "application/json"
    },
    {
      "ok": true,
      "count": 1,
      "items": [
        {
          "id": "p1",
          "portfolio": "Commercial",
          "ownerName": "TLC Protected Owner",
          "verifiedBy": "TLC",
          "mediaItems": [
            {
              "approvalStatus": "Approved",
              "approvedForPublic": true
            }
          ]
        }
      ]
    },
    false
  ],
  [
    "valid project",
    "/api/projects",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 1,
      "projects": [
        {
          "id": "q1",
          "division": "Commercial"
        }
      ]
    },
    true
  ],
  [
    "unclassified project",
    "/api/projects",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {
      "ok": true,
      "count": 1,
      "projects": [
        {
          "id": "q1"
        }
      ]
    },
    false
  ],
  [
    "valid manifest",
    "/manifest.webmanifest",
    200,
    {
      "content-type": "application/manifest+json",
      "cache-control": "no-cache"
    },
    {
      "display": "standalone",
      "scope": "/",
      "start_url": "/",
      "icons": [
        {
          "sizes": "192x192"
        },
        {
          "sizes": "512x512"
        }
      ]
    },
    true
  ],
  [
    "HTML fallback",
    "/manifest.webmanifest",
    200,
    {
      "content-type": "text/html",
      "cache-control": "no-cache"
    },
    {
      "display": "standalone",
      "scope": "/",
      "start_url": "/",
      "icons": [
        {
          "sizes": "192x192"
        },
        {
          "sizes": "512x512"
        }
      ]
    },
    false
  ],
  [
    "valid worker",
    "/sw.js",
    200,
    {
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "no-cache"
    },
    "self.addEventListener('fetch',()=>{});",
    true
  ],
  [
    "worker cache",
    "/sw.js",
    200,
    {
      "content-type": "application/javascript",
      "cache-control": "public, immutable"
    },
    "self.addEventListener('fetch',()=>{});",
    false
  ],
  [
    "valid icon",
    "/pwa/icon-192.png",
    200,
    {
      "content-type": "image/png"
    },
    [
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10
    ],
    true
  ],
  [
    "invalid icon",
    "/pwa/icon-192.png",
    200,
    {
      "content-type": "image/png"
    },
    [
      0
    ],
    false
  ],
  [
    "admin denied",
    "/api/admin/users",
    401,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {},
    true
  ],
  [
    "admin success",
    "/api/admin/users",
    200,
    {
      "content-type": "application/json",
      "cache-control": "private, no-store"
    },
    {},
    false
  ],
  [
    "admin HTML denial",
    "/api/admin/users",
    401,
    {
      "content-type": "text/html"
    },
    null,
    false
  ],
  [
    "home valid",
    "/",
    200,
    {
      "content-type": "text/html"
    },
    "<link rel=\"manifest\" href=\"/manifest.webmanifest\">",
    true
  ],
  [
    "home fallback",
    "/",
    200,
    {
      "content-type": "text/html"
    },
    "<html></html>",
    false
  ]
];
for(const [name,path,status,headers,body,expected] of cases) test(name,()=>assert.equal(validateEndpoint(path,status,headers,body).ok,expected));

import { validatePublication } from '../scripts/check-release-http.mjs';
import { directoryMedia, directoryProjects } from '../server/publicDirectory.ts';
const listing={propertyCode:'A',verificationStatus:'Verified',approvalStatus:'Approved'};
test('sheet confirmation and database approval are independent',()=>{
  assert.equal(validatePublication([listing],new Set(['A'])),true);
  assert.equal(validatePublication([listing],new Set(['B'])),false);
  for(const change of [{verificationStatus:'Pending'},{approvalStatus:'Pending'},{sourceMissingFromMasterSheet:true}])
    assert.equal(validatePublication([{...listing,...change}],new Set(['A'])),false);
});
const project={id:'p',division:'Commercial',builderPocPhone:'private',ownerPhone:'private',extra:'private'};
const media={id:'m',approvedForPublic:true,approvalStatus:'Approved',uploadedBy:'private',extra:'private'};
test('commercial projection after edits and staff separation',()=>{
  const rows=[project,{...project,division:'Residential'}];
  assert.deepEqual(directoryProjects(rows,false),[{id:'p',division:'Commercial'}]);
  assert.deepEqual(directoryProjects(rows,true),[project]);
});
test('only approved media and known public metadata survive',()=>{
  const rows=[media,{...media,approvedForPublic:'true'},{...media,approvalStatus:'Pending'}];
  assert.deepEqual(directoryMedia(rows,false),[{id:'m',approvedForPublic:true,approvalStatus:'Approved'}]);
  assert.deepEqual(directoryMedia(rows,true),[media]);
});
test('HTTP gate rejects raw directory records and accepts projections',()=>{
  const check=(projects,centralMediaLibrary)=>validateEndpoint('/api/projects',200,
    {'content-type':'application/json','cache-control':'no-store'},{ok:true,count:1,projects,centralMediaLibrary}).ok;
  const safe=directoryProjects([project],false);
  assert.equal(check([project],[]),false);
  assert.equal(check(safe,[media]),false);
  assert.equal(check(safe,directoryMedia([media],false)),true);
});

import { inventoryLocation, publicFloor } from '../server/inventoryLocation.ts';
test('sheet location ignores mixed private unit and floor area headers',()=>{
  const headers=new Map([['tower wing unit no',0],['ground floor carpet sq ft',1]]);
  assert.deepEqual(inventoryLocation(['Tower X | 999','181.59'],headers),{towerName:undefined,floor:''});
  headers.set('tower wing',2); headers.set('floor number',3);
  assert.deepEqual(inventoryLocation(['private','100','East','9'],headers),{towerName:'East',floor:'9'});
});
test('legacy areas and composite addresses never become public floor labels',()=>{
  for(const raw of ['181.59','999','Level 2 | 222',null]) assert.equal(publicFloor(raw),'');
  for(const raw of ['9','Ground','9th Floor']) assert.equal(publicFloor(raw),raw);
  assert.deepEqual(directoryProjects([{...project,towers:['private']}],false),[{id:'p',division:'Commercial'}]);
  assert.equal('towerName' in directoryMedia([{...media,towerName:'private'}],false)[0],false);
  assert.equal('towerName' in directoryMedia([{...media,scope:'UNIT',projectId:'p',propertyId:'unit',towerName:'private'}],false)[0],false);
  assert.equal('towerName' in directoryMedia([{...media,scope:'TOWER',projectId:'p',propertyId:'unit',towerName:'private'}],false)[0],false);
  assert.equal(directoryMedia([{...media,scope:'TOWER',projectId:'p',towerName:'East Tower'}],false)[0].towerName,'East Tower');
});

import {confirmedCodes, cachedConfirmation} from '../server/confirmedInventory.ts';
import {loadServerConfig, DEFAULT_SUPABASE_URL} from '../server/config.ts';
const column=(...values)=>({values:values.map(x=>[x])});
const source=(id,status='Confirmed / Verified')=>[column('Unit ID',id), column('Verification Status',status), column('Inventory Status','Available')];
test('confirmation requires both exact status columns and a unique code across tabs',()=>{
  assert.deepEqual([...confirmedCodes([...source('A'),...source('B','Availability to Confirm')])],['A']);
  assert.equal(confirmedCodes([...source('A'),...source(' a ')]).size,0);
  const data=[...source('A'),...source('B')];
  data[2].values[1]=['Sold'];
  assert.deepEqual([...confirmedCodes(data)],['B']);
  data[4].values[0]=['Other'];
  assert.throws(()=>confirmedCodes(data));
  assert.throws(()=>confirmedCodes(data.slice(0,3)));
});
test('coalesce sheet reads, reject stale results and recover after an outage',async()=>{
  let n=0,now=0;
  const read=cachedConfirmation(async()=>{n++;if(n===2)throw Error('outage');return new Set([n]);},()=>now);
  await Promise.all([read(),read(),read()]);
  assert.equal(n,1); now=120001;
  await assert.rejects(read());
  assert.deepEqual([...(await read())],[3]);
});
test('legacy auth aliases are scoped to preview and pinned project only',()=>{
  const previous=process.env;
  try {
    process.env={VERCEL_ENV:'preview',TLC_AUTH_URL:DEFAULT_SUPABASE_URL,TLC_AUTH_ANON_KEY:'sb_publishable_fixture'};
    assert.equal(loadServerConfig().supabaseAnonKey,'sb_publishable_fixture');
    process.env.TLC_AUTH_ANON_KEY='sb_secret_fixture';
    assert.equal(loadServerConfig().supabaseAnonKey,'');
    process.env.TLC_AUTH_ANON_KEY='sb_publishable_fixture';
    process.env.TLC_AUTH_URL='https://other.invalid';
    assert.equal(loadServerConfig().supabaseAnonKey,'');
    process.env.TLC_AUTH_URL=DEFAULT_SUPABASE_URL;
    process.env.VERCEL_ENV='production';
    assert.equal(loadServerConfig().supabaseAnonKey,'');
  } finally {process.env=previous;}
});

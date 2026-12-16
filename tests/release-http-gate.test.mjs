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

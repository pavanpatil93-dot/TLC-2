import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const config=JSON.parse(readFileSync('vercel.json','utf8'));
const local={
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "functions": {
    "api/index.ts": {
      "memory": 1024,
      "maxDuration": 30,
      "includeFiles": "{dist/index.html,public/assets/**}"
    }
  },
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        {
          "key": "X-Content-Type-Options",
          "value": "nosniff"
        },
        {
          "key": "Referrer-Policy",
          "value": "strict-origin-when-cross-origin"
        },
        {
          "key": "X-Frame-Options",
          "value": "SAMEORIGIN"
        }
      ]
    },
    {
      "source": "/api/og/(.*)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "public, max-age=300"
        }
      ]
    },
    {
      "source": "/api/((?!og/).*)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "no-store, max-age=0"
        }
      ]
    }
  ],
  "rewrites": [
    {
      "source": "/api/:path*",
      "destination": "/api/index.ts?__api_path=:path*"
    },
    {
      "source": "/sitemap.xml",
      "destination": "/api/index.ts?__api_path=sitemap.xml"
    },
    {
      "source": "/locations",
      "destination": "/api/index.ts?__api_path=locations"
    },
    {
      "source": "/locations/:slug",
      "destination": "/api/index.ts?__api_path=locations/:slug"
    },
    {
      "source": "/properties",
      "destination": "/api/index.ts?__api_path=og/page/properties"
    },
    {
      "source": "/projects",
      "destination": "/api/index.ts?__api_path=og/page/projects"
    },
    {
      "source": "/properties/:slug",
      "destination": "/api/index.ts?__api_path=og/page/properties/:slug"
    },
    {
      "source": "/projects/:slug",
      "destination": "/api/index.ts?__api_path=og/page/projects/:slug"
    },
    {
      "source": "/((?!api/|assets/|favicon\\.ico|robots\\.txt|sitemap\\.xml).*)",
      "destination": "/index.html"
    }
  ]
};
const pwa={
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "buildCommand": "node --test tests/pwa-foundation.test.mjs && npm run build",
  "outputDirectory": "dist",
  "functions": {
    "api/index.ts": {
      "memory": 1024,
      "maxDuration": 30,
      "includeFiles": "{dist/index.html,public/assets/**}"
    }
  },
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        {
          "key": "X-Content-Type-Options",
          "value": "nosniff"
        },
        {
          "key": "Referrer-Policy",
          "value": "strict-origin-when-cross-origin"
        },
        {
          "key": "X-Frame-Options",
          "value": "SAMEORIGIN"
        }
      ]
    },
    {
      "source": "/api/og/(.*)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "public, max-age=300"
        }
      ]
    },
    {
      "source": "/api/((?!og/).*)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "no-store, max-age=0"
        }
      ]
    },
    {
      "source": "/manifest.webmanifest",
      "headers": [
        {
          "key": "Content-Type",
          "value": "application/manifest+json; charset=utf-8"
        },
        {
          "key": "Cache-Control",
          "value": "no-cache"
        }
      ]
    },
    {
      "source": "/sw.js",
      "headers": [
        {
          "key": "Content-Type",
          "value": "application/javascript; charset=utf-8"
        },
        {
          "key": "Cache-Control",
          "value": "no-cache"
        }
      ]
    },
    {
      "source": "/assets/index-:hash([A-Za-z0-9_-]{8,}).:ext(js|css)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "public, max-age=31536000, immutable"
        }
      ]
    }
  ],
  "rewrites": [
    {
      "source": "/api/:path*",
      "destination": "/api/index.ts?__api_path=:path*"
    },
    {
      "source": "/sitemap.xml",
      "destination": "/api/index.ts?__api_path=sitemap.xml"
    },
    {
      "source": "/properties",
      "destination": "/api/index.ts?__api_path=og/page/properties"
    },
    {
      "source": "/projects",
      "destination": "/api/index.ts?__api_path=og/page/projects"
    },
    {
      "source": "/properties/:slug",
      "destination": "/api/index.ts?__api_path=og/page/properties/:slug"
    },
    {
      "source": "/projects/:slug",
      "destination": "/api/index.ts?__api_path=og/page/projects/:slug"
    },
    {
      "source": "/((?!api/|assets/|pwa/|manifest\\.webmanifest|sw\\.js|favicon\\.ico|robots\\.txt|sitemap\\.xml).*)",
      "destination": "/index.html"
    }
  ]
};
const guard=config.headers.find(r=>r.headers.some(h=>h.key==='X-Robots-Tag'));
const root=config.headers.find(r=>r.source==='/');
function mergeSeo(target) {
  // Only exclude the locations route after its real dynamic rewrites exist.
  const hasLocations=target.rewrites.some(r=>r.source==='/locations') &&
    target.rewrites.some(r=>r.source==='/locations/:slug');
  const rule=structuredClone(guard);
  if(hasLocations) rule.source=rule.source.replace('properties|projects','properties|projects|locations');
  return {...target,headers:[...target.headers,root,rule]};
}
function check(target,locations) {
  const rule=target.headers.find(r=>r.headers.some(h=>h.key==='X-Robots-Tag'));
  const re=new RegExp('^'+rule.source+'$');
  for(const p of ['/admin','/crm','/settings','/auth/reset-callback','/api/enquiries','/index.html','/unknown','/properties/a/b','/locations-private']) assert.ok(re.test(p),p);
  for(const p of ['/','/properties','/properties/a','/projects','/projects/a','/robots.txt','/sitemap.xml','/manifest.webmanifest','/sw.js','/pwa/icon-192.png']) assert.ok(!re.test(p),p);
  for(const p of ['/locations','/locations/kharadi']) assert.equal(re.test(p),!locations,p);
}
test('standalone technical SEO branch preserves public routes and protects private ones',()=>check(config,false));
for(const [label,target,locations] of [['PR29 local SEO',local,true],['PR100 PWA',pwa,false]]) {
  test(label+' additive header integration preserves rewrites and existing caching',()=>{
    const before=JSON.stringify(target),merged=mergeSeo(target);
    assert.equal(JSON.stringify(target),before);
    assert.deepEqual(merged.rewrites,target.rewrites);
    assert.deepEqual(merged.headers.slice(0,target.headers.length),target.headers);
    assert.equal(merged.buildCommand,target.buildCommand);
    check(merged,locations);
  });
}
test('combined PR29 and PR100 config keeps PWA build/cache and dynamic locations',()=>{
  const combined={...pwa,rewrites:[...pwa.rewrites.slice(0,2),...local.rewrites.filter(r=>r.source.startsWith('/locations')),...pwa.rewrites.slice(2)]};
  const merged=mergeSeo(combined);check(merged,true);
  assert.equal(merged.buildCommand,pwa.buildCommand);
  assert.deepEqual(merged.headers.slice(0,pwa.headers.length),pwa.headers);
  assert.deepEqual(merged.rewrites,combined.rewrites);
});

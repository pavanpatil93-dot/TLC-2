import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShortUrl, auditLegacyVideoUrls } from '../server/tlcShortsIdentity.mjs';

test("YouTube Shorts normalizes tracking and host", ()=>{const x=parseShortUrl(' https://WWW.YouTube.com/shorts/AbCdEf123_-/ ?x=1'.replace('/ ?','/?'));assert.equal(x.identityKey,'youtube:AbCdEf123_-');assert.equal(x.canonicalUrl,'https://www.youtube.com/watch?v=AbCdEf123_-');assert.equal(x.verification,'unverified');assert.equal(x.format,'shorts-path')});

test("YouTube mobile and short share match", ()=>assert.equal(parseShortUrl('https://m.youtube.com/shorts/AbCdEf123_-').identityKey,parseShortUrl('https://youtu.be/AbCdEf123_-?si=foo').identityKey));

test("YouTube watch alias remains unknown format", ()=>{const x=parseShortUrl('https://youtube.com/watch?feature=share&v=AbCdEf123_-');assert.equal(x.identityKey,'youtube:AbCdEf123_-');assert.equal(x.format,'unknown')});

test("Instagram reel canonical identity and case", ()=>{const x=parseShortUrl('https://instagram.com/reels/AbCdE_123/?igsh=abc#hello');assert.equal(x.canonicalUrl,'https://www.instagram.com/reel/AbCdE_123/');assert.notEqual(x.identityKey,parseShortUrl('https://instagram.com/reel/abcde_123/').identityKey)});

test("Facebook reel preserves opaque numeric ID as text", ()=>{const x=parseShortUrl('https://m.facebook.com/reel/12345678901234567890?mibextid=abc');assert.equal(x.contentId,'12345678901234567890');assert.equal(x.canonicalUrl,'https://www.facebook.com/reel/12345678901234567890/')});

test("Opaque share requires resolution: https://facebook.com/share/r/Abc123/", ()=>{const x=parseShortUrl("https://facebook.com/share/r/Abc123/");assert.equal(x.status,'unresolved');assert.equal(x.canonicalUrl,undefined);assert.equal(x.identityKey,undefined)});

test("Opaque share requires resolution: https://fb.watch/Abc123/", ()=>{const x=parseShortUrl("https://fb.watch/Abc123/");assert.equal(x.status,'unresolved');assert.equal(x.canonicalUrl,undefined);assert.equal(x.identityKey,undefined)});

test("Opaque share requires resolution: https://instagram.com/share/reel/Abc123/", ()=>{const x=parseShortUrl("https://instagram.com/share/reel/Abc123/");assert.equal(x.status,'unresolved');assert.equal(x.canonicalUrl,undefined);assert.equal(x.identityKey,undefined)});

test("Reject unsafe or unsupported URL 1", ()=>{const x=parseShortUrl("http://youtube.com/shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 2", ()=>{const x=parseShortUrl("//youtube.com/shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 3", ()=>{const x=parseShortUrl("javascript:alert(1)");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 4", ()=>{const x=parseShortUrl("data:text/html,hello");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 5", ()=>{const x=parseShortUrl("https://youtube.com.evil.test/shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 6", ()=>{const x=parseShortUrl("https://evil.test@youtube.com/shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 7", ()=>{const x=parseShortUrl("https://youtube.com@evil.test/shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 8", ()=>{const x=parseShortUrl("https://youtube.com:443/shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 9", ()=>{const x=parseShortUrl("https://127.0.0.1/shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 10", ()=>{const x=parseShortUrl("https://[::1]/shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 11", ()=>{const x=parseShortUrl("https://youtube.com./shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 12", ()=>{const x=parseShortUrl("https://%79outube.com/shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 13", ()=>{const x=parseShortUrl("https://youtube.com\\@evil.test/shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 14", ()=>{const x=parseShortUrl("https://youtube.com/shorts/%41bCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 15", ()=>{const x=parseShortUrl("https://youtube.com/a/../shorts/AbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 16", ()=>{const x=parseShortUrl("https://youtube.com/shorts/AbCdEf123_-/extra");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 17", ()=>{const x=parseShortUrl("https://youtube.com/shorts/short");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 18", ()=>{const x=parseShortUrl("https://youtube.com/watch?v=AbCdEf123_-&v=ZbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 19", ()=>{const x=parseShortUrl("https://youtube.com/watch?v=AbCdEf123_-&%76=ZbCdEf123_-");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 20", ()=>{const x=parseShortUrl("https://youtube.com/shorts/AbCdEf123_-?x=%0a");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 21", ()=>{const x=parseShortUrl("https://youtube.com/shorts/AbCdEf123_-\n");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 22", ()=>{const x=parseShortUrl("https://instagram.com/p/AbCdE_123/");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 23", ()=>{const x=parseShortUrl("https://instagram.com/reel/AbCdE_123/embed/");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 24", ()=>{const x=parseShortUrl("https://facebook.com/reel/abc123");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 25", ()=>{const x=parseShortUrl("https://facebook.com/watch/?v=123");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 26", ()=>{const x=parseShortUrl("https://youtube.com/redirect?q=https://evil.test");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject unsafe or unsupported URL 27", ()=>{const x=parseShortUrl("https://youtube.com/shorts/AbCdEf123_-?x=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");assert.equal(x.status,'invalid');assert.equal(x.canonicalUrl,undefined)});

test("Reject non-string input", ()=>assert.equal(parseShortUrl({url:'https://youtube.com/shorts/AbCdEf123_-'}).status,'invalid'));

test("Tracking redirect is stripped from known canonical path", ()=>assert.equal(parseShortUrl('https://youtube.com/shorts/AbCdEf123_-?next=https://evil.test').canonicalUrl,'https://www.youtube.com/watch?v=AbCdEf123_-'));

test("Audit preserves inputs, excludes noncommercial, groups exact canonical duplicates, redacts private fields", ()=>{
    const rows=Object.freeze([
      Object.freeze({portfolio:'Commercial',videoUrl:'https://youtube.com/shorts/AbCdEf123_-',ownerPhone:'PRIVATE-PHONE',id:'PRIVATE-ID'}),
      Object.freeze({portfolio:'Commercial',videoUrl:'https://youtu.be/AbCdEf123_-?si=SECRET'}),
      Object.freeze({portfolio:'Commercial',videoUrl:'https://instagram.com/reel/AbCdEf123_-'}),
      Object.freeze({portfolio:'Residential',videoUrl:'https://youtu.be/AbCdEf123_-'}),
      Object.freeze({portfolio:'Commercial',videoUrl:'https://facebook.com/share/r/opaque/'}),
      Object.freeze({portfolio:'Commercial',videoUrl:'https://evil.test/PRIVATE-URL'}),
      Object.freeze({portfolio:'Commercial',videoUrl:' '}),
      Object.freeze({videoUrl:'https://youtu.be/AbCdEf123_-'}),
      null
    ]);
    const before=JSON.stringify(rows);const r=auditLegacyVideoUrls(rows);
    assert.deepEqual(r.counts,{total:9,excluded:3,commercial:6,missing:1,recognized:3,unresolved:1,invalid:1});
    assert.deepEqual(r.duplicateCandidates,[{provider:'youtube',ordinals:[1,2]}]);
    assert.equal(JSON.stringify(rows),before);assert.equal(/PRIVATE|SECRET|https:|AbCdEf/.test(JSON.stringify(r)),false);
  });

test("Audit does not equate different providers or case-sensitive IDs", ()=>{const r=auditLegacyVideoUrls([{portfolio:'Commercial',videoUrl:'https://youtu.be/AbCdEf123_-'},{portfolio:'Commercial',videoUrl:'https://instagram.com/reel/AbCdEf123_-/'},{portfolio:'Commercial',videoUrl:'https://youtu.be/abCdEf123_-'}]);assert.equal(r.duplicateCandidates.length,0)});

test("Audit rejects oversized or nonarray input", ()=>{assert.throws(()=>auditLegacyVideoUrls(new Array(10001)),TypeError);assert.throws(()=>auditLegacyVideoUrls({}),TypeError)});

test("Audit handles malformed and absent URL values without echo", ()=>{const r=auditLegacyVideoUrls([{portfolio:'Commercial',videoUrl:42},{portfolio:'Commercial'},{portfolio:'Commercial',videoUrl:null}]);assert.equal(r.counts.invalid,1);assert.equal(r.counts.missing,2)});

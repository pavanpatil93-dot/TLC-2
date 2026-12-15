import test from 'node:test';
import assert from 'node:assert/strict';
import {createShortsCursorCodec} from '../server/tlcShortsCursorCodec.mjs';
const key=Buffer.alloc(32,7), payload={v:1,scope:'[null,null,null,12]',after:'private-candidate-123',expiresAt:9000};
test('cursor encrypted roundtrip and random nonce',()=>{const c=createShortsCursorCodec(key),a=c.seal(payload),b=c.seal(payload);assert.deepEqual(c.open(a),payload);assert.notEqual(a,b);assert.equal(Buffer.from(a,'base64url').includes(Buffer.from(payload.after)),false)});
test('tampering and wrong key denied',()=>{const c=createShortsCursorCodec(key),bytes=Buffer.from(c.seal(payload),'base64url');bytes[29]^=1;assert.throws(()=>c.open(bytes.toString('base64url')),/invalid-cursor/);assert.throws(()=>createShortsCursorCodec(Buffer.alloc(32,8)).open(c.seal(payload)),/invalid-cursor/)});
test('key length and invalid or noncanonical token denied',()=>{assert.throws(()=>createShortsCursorCodec(Buffer.alloc(31)),/invalid-cursor-key/);const c=createShortsCursorCodec(key);for(const value of ['abc','abc=','!','x'.repeat(2049),null])assert.throws(()=>c.open(value),/invalid-cursor/)});

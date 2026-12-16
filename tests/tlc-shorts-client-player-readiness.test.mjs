import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlayerReadiness} from '../src/features/shorts/shortsPlayerReadiness.mjs';
function register(test,assert,create){
 function fixture(){let jobs=new Map(),seq=0;const c=create({schedule:f=>{jobs.set(++seq,f);return seq},cancel:id=>jobs.delete(id),timeoutMs:100});return {c,count:()=>jobs.size,tick(){for(const f of [...jobs.values()])f()}}}
 test('initial load has one bounded deadline and explicit verified readiness cancels it',()=>{const f=fixture(),e=f.c.start();assert.equal(f.count(),1);e.ready();assert.equal(f.c.getSnapshot(),'ready');assert.equal(f.count(),0);f.tick();assert.equal(f.c.getSnapshot(),'ready')});
 test('iframe document load is not provider readiness',()=>{const f=fixture(),e=f.c.start();e.frameLoaded();assert.equal(f.c.getSnapshot(),'frame-loaded');assert.equal(f.count(),0);e.ready();assert.equal(f.c.getSnapshot(),'ready')});
 test('deadline fails closed and late ready cannot recover',()=>{const f=fixture(),e=f.c.start();f.tick();assert.equal(f.c.getSnapshot(),'failed');e.ready();e.frameLoaded();assert.equal(f.c.getSnapshot(),'failed');assert.equal(f.count(),0)});
 test('provider error after ready retires player state',()=>{const f=fixture(),e=f.c.start();e.ready();e.fail();assert.equal(f.c.getSnapshot(),'failed')});
 test('stop cancels timer and rejects late callbacks',()=>{const f=fixture(),e=f.c.start();f.c.stop();e.ready();e.fail();assert.equal(f.c.getSnapshot(),'loading');assert.equal(f.count(),0)});
 test('new attempt ignores old callbacks and resets failure',()=>{const f=fixture(),a=f.c.start();a.fail();const b=f.c.start();a.ready();a.fail();assert.equal(f.c.getSnapshot(),'loading');b.ready();assert.equal(f.c.getSnapshot(),'ready')});
 test('duplicate events do not notify or restart deadline',()=>{const f=fixture();let n=0;const off=f.c.subscribe(()=>n++),e=f.c.start();e.ready();e.ready();e.frameLoaded();assert.equal(n,1);off();e.fail();assert.equal(n,1)});
}
register(test,assert,createPlayerReadiness);

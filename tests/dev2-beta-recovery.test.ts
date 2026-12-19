import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRecordedPlot} from '../src/utils/geoMap.ts';
import type {GeographyGroup} from '../src/utils/publicGeography.ts';
const group=(key:string,latitude:number,longitude:number,locationStatus:GeographyGroup['locationStatus']='recorded'):GeographyGroup=>({key,name:key,market:'Pune',items:[],locationStatus,coordinates:{latitude,longitude}});
test('recorded plot never invents or plots missing, conflicting or invalid evidence',()=>{
 assert.deepEqual(buildRecordedPlot([group('missing',18.5,73.9,'missing'),group('conflict',18.5,73.9,'conflicting'),group('unreviewed',18.5,73.9,'unreviewed'),group('zero',0,0),group('invalid',NaN,73.9)]),[]);
});
test('recorded plot clusters equivalent coordinates and preserves north/east orientation',()=>{
 const plot=buildRecordedPlot([group('west',18.5,73.7),group('duplicate',18.5,73.7),group('north-east',18.7,73.95)]);
 assert.equal(plot.length,2);
 const west=plot.find(c=>c.groups.some(g=>g.key==='west'))!;
 const east=plot.find(c=>c.groups.some(g=>g.key==='north-east'))!;
 assert.equal(west.groups.length,2);assert.ok(west.x<east.x);assert.ok(west.y>east.y);
 assert.ok(plot.every(c=>c.x>=10-1e-8&&c.x<=90+1e-8&&c.y>=10-1e-8&&c.y<=90+1e-8));
});
test('single recorded location remains centered',()=>{
 const [point]=buildRecordedPlot([group('one',18.5,73.9)]);
 assert.equal(point.x,50);assert.equal(point.y,50);
});

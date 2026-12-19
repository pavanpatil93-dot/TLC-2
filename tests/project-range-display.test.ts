import assert from 'node:assert/strict';
import {test} from 'node:test';
import {positiveRange,projectAreaDisplay,projectLeaseRateDisplay} from '../src/utils/projectRangeDisplay.js';
test('unknown or zero areas remain unknown',()=>{
 assert.equal(projectAreaDisplay('0–0 sq.ft'),'Area on Request');
 assert.equal(projectAreaDisplay(undefined),'Area on Request');
 assert.equal(positiveRange([0,-1,NaN],String),null);
});
test('identical values collapse without changing source',()=>{
 assert.equal(projectAreaDisplay('206–206 sq.ft'),'206 sq.ft.');
 assert.equal(positiveRange([100,100],n=>'₹'+n),'₹100');
 assert.equal(positiveRange([100,120],String),'100 – 120');
 assert.equal(projectAreaDisplay('500–1200 sq.ft'),'500–1200 sq.ft');
});

test('outlying asking rate is flagged without altering data',()=>{
 const rates=[100,75000];
 assert.equal(projectLeaseRateDisplay(rates),'Rate pending verification');
 assert.deepEqual(rates,[100,75000]);
 assert.equal(projectLeaseRateDisplay([100]),'₹100/sq.ft. (Built-up)');
 assert.equal(projectLeaseRateDisplay([]),null);
});

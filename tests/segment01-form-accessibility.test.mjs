import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessibleField } from '../src/utils/formAccessibility.ts';

test('label targets its control', () => { const a = accessibleField(':r0:', 'name'); assert.equal(a.labelProps.htmlFor, a.controlProps.id); });
test('same input produces stable ID', () => { assert.deepEqual(accessibleField('scope', 'name'), accessibleField('scope', 'name')); });
test('multiple form instances are independent', () => { assert.notEqual(accessibleField('a', 'name').controlProps.id, accessibleField('b', 'name').controlProps.id); });
test('keys within a form are distinct', () => { assert.notEqual(accessibleField('a', 'name').controlProps.id, accessibleField('a', 'phone').controlProps.id); });
test('encoded IDs contain no whitespace and delimiters cannot collide', () => { const a = accessibleField('a:b', 'c d').controlProps.id; assert.ok(!/\s/.test(a)); assert.notEqual(a, accessibleField('a', 'b:c d').controlProps.id); });
test('missing scope or key rejected', () => { assert.throws(() => accessibleField(' ', 'name')); assert.throws(() => accessibleField('scope', '')); });
test('no dangling description without content', () => { const a = accessibleField('a', 'name'); assert.equal(a.controlProps['aria-describedby'], undefined); assert.equal(a.help, undefined); assert.equal(a.error, undefined); });
test('required announcement preserves native validation ownership', () => { const a = accessibleField('a', 'name', { required: true }); assert.equal(a.controlProps['aria-required'], true); assert.ok(!('required' in a.controlProps)); assert.equal(accessibleField('a', 'name', { required: false }).controlProps['aria-required'], undefined); });
test('help is linked without marking invalid', () => { const a = accessibleField('a', 'phone', { help: '10 digits' }); assert.equal(a.controlProps['aria-describedby'], a.help.id); assert.equal(a.controlProps['aria-invalid'], undefined); });
test('error is linked and marks invalid', () => { const a = accessibleField('a', 'phone', { error: 'Enter a valid number' }); assert.equal(a.controlProps['aria-describedby'], a.error.id); assert.equal(a.controlProps['aria-invalid'], true); });
test('help and error have distinct linked IDs', () => { const a = accessibleField('a', 'phone', { help: '10 digits', error: 'Invalid' }); assert.notEqual(a.help.id, a.error.id); assert.equal(a.controlProps['aria-describedby'], `${a.help.id} ${a.error.id}`); });
test('cleared or whitespace error removes error linkage', () => { const a = accessibleField('a', 'phone', { help: 'Hint', error: '  ' }); assert.equal(a.error, undefined); assert.equal(a.controlProps['aria-invalid'], undefined); assert.equal(a.controlProps['aria-describedby'], a.help.id); });
test('external description IDs preserved and deduplicated', () => { const a = accessibleField('a', 'phone', { help: 'Hint' }); const b = accessibleField('a', 'phone', { help: 'Hint', describedBy: ` policy  policy ${a.help.id} ` }); assert.equal(b.controlProps['aria-describedby'], `policy ${a.help.id}`); });

import { readFileSync } from 'node:fs';
const dashboardSource = readFileSync(new URL('../src/screens/DashboardScreen.tsx', import.meta.url), 'utf8');
const rotationCode = dashboardSource.slice(dashboardSource.indexOf("    if (sortBy === 'Newest' && !hasActiveFilters && !q)"), dashboardSource.indexOf('    return sorted;', dashboardSource.indexOf("    if (sortBy === 'Newest' && !hasActiveFilters && !q)")));
const rotate = new Function('sorted','sortBy','hasActiveFilters','q','VerificationStatus', rotationCode.replace('const balanced: typeof sorted = [];','const balanced = [];') + 'return sorted;');
const listing = (id,source,verified=true) => ({id,source,verificationStatus:verified?'Verified':'Pending'});
const run = (items,sort='Newest',filtered=false,q='') => rotate(items,sort,filtered,q,{VERIFIED:'Verified'});
test('homepage interleaves explicit sources without losing records',()=>{
 const items=[listing(1,'Direct Owner'),listing(2,'Direct Owner'),listing(3,'Broker'),listing(4,'Developer'),listing(5,'Other')];
 assert.deepEqual(run(items).map(p=>p.id),[1,3,4,2,5]);
});
test('homepage retains verification priority and unknown provenance',()=>{
 const items=[listing(1,'Other'),listing(2,'Broker'),listing(3,'Developer',false),listing(4,undefined,false)];
 assert.deepEqual(run(items).map(p=>p.id),[2,1,3,4]);
});
test('homepage preserves explicit sorting and filtered search',()=>{
 const items=[listing(1,'Broker'),listing(2,'Direct Owner')];
 for(const sort of ['PriceLowHigh','PriceHighLow','AreaHighLow']) assert.equal(run(items,sort),items);
 assert.equal(run(items,'Newest',true),items);
 assert.equal(run(items,'Newest',false,'office'),items);
});
test('homepage rotation handles empty and single-source inventory',()=>{
 assert.deepEqual(run([]),[]);
 const items=[listing(1,'Broker'),listing(2,'Broker')];
 assert.deepEqual(run(items),items);
});

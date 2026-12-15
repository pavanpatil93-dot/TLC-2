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

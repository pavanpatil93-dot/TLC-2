import test from 'node:test';
import assert from 'node:assert/strict';
import { isSuspiciousBuiltUpRate } from '../src/utils/rateValidation';

test('isSuspiciousBuiltUpRate flags outlier lease and sale PSF rates without mutating data', () => {
  assert.equal(isSuspiciousBuiltUpRate(125, true), false);
  assert.equal(isSuspiciousBuiltUpRate(75000, true), true);
  assert.equal(isSuspiciousBuiltUpRate(18500, false), false);
  assert.equal(isSuspiciousBuiltUpRate(150000, false), true);
  assert.equal(isSuspiciousBuiltUpRate(0, true), false);
  assert.equal(isSuspiciousBuiltUpRate(null, false), false);
});

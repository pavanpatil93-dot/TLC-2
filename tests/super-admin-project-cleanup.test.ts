import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProjectNameKey } from '../src/components/SuperAdminProjectCleanup';

test('normalizeProjectNameKey normalizes casing, punctuation, and extra spaces for duplicate review', () => {
  assert.equal(normalizeProjectNameKey('Gera Imperium Alpha'), 'gera imperium alpha');
  assert.equal(normalizeProjectNameKey('Gera   Imperium-Alpha!'), 'gera imperium alpha');
  assert.equal(normalizeProjectNameKey('  WTC Tower-1, Kharadi '), 'wtc tower 1 kharadi');
});

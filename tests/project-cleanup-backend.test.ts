import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateProjectArchiveEligibility,
  isProjectPubliclyVisible,
  transitionProjectGovernanceState,
} from '../server/projectCleanup';

test('isProjectPubliclyVisible excludes Archived, Verification Pending, Draft, and Residential projects', () => {
  assert.equal(isProjectPubliclyVisible({ id: 'p1', officialName: 'WTC', division: 'Commercial', publicationState: 'Published' }), true);
  assert.equal(isProjectPubliclyVisible({ id: 'p2', officialName: 'Old', division: 'Commercial', publicationState: 'Archived' }), false);
  assert.equal(isProjectPubliclyVisible({ id: 'p3', officialName: 'Pending', division: 'Commercial', publicationState: 'Verification Pending' }), false);
  assert.equal(isProjectPubliclyVisible({ id: 'p4', officialName: 'Home', division: 'Residential', publicationState: 'Published' }), false);
});

test('evaluateProjectArchiveEligibility protects linked properties and ChatGPT/Gemini uploads', () => {
  assert.equal(
    evaluateProjectArchiveEligibility({ id: 'p1', officialName: 'Linked', linkedPropertyCount: 2 }).eligible,
    false
  );
  assert.equal(
    evaluateProjectArchiveEligibility({ id: 'p2', officialName: 'GPT', provenance: 'chatgpt', linkedPropertyCount: 0 }).eligible,
    false
  );
  assert.equal(
    evaluateProjectArchiveEligibility({ id: 'p3', officialName: 'Gem', provenance: 'gemini', linkedPropertyCount: 0 }).eligible,
    false
  );
  assert.equal(
    evaluateProjectArchiveEligibility({ id: 'p4', officialName: 'Orphan', provenance: 'master-sheet', linkedPropertyCount: 0 }).eligible,
    true
  );
});

test('transitionProjectGovernanceState archives with audit trail and restores cleanly', () => {
  const fixedNow = new Date('2026-12-18T16:00:00.000Z');
  const archived = transitionProjectGovernanceState(
    { id: 'p4', officialName: 'Orphan', provenance: 'master-sheet', linkedPropertyCount: 0, publicationState: 'Published' },
    'archive',
    'super-admin-1',
    'No linked units',
    fixedNow
  );
  assert.equal(archived.project.publicationState, 'Archived');
  assert.equal(archived.project.archiveReason, 'No linked units');
  assert.equal(archived.audit.action, 'archive');
  assert.equal(archived.audit.actorId, 'super-admin-1');

  const restored = transitionProjectGovernanceState(
    archived.project,
    'restore',
    'super-admin-1',
    'Restored after verification',
    fixedNow
  );
  assert.equal(restored.project.publicationState, 'Published');
  assert.equal(restored.project.archiveReason, undefined);
  assert.equal(restored.audit.action, 'restore');
});

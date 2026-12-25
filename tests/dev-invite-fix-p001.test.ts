import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildDeveloperInviteMessage,
  buildDeveloperInviteUrl,
} from '../src/components/DeveloperInviteModal.js';

test('TLC-DEVELOPER-INVITE-FIX-P001: invite URL & WhatsApp message include project-specific params and TLC approval note', () => {
  const url = buildDeveloperInviteUrl('https://www.theleasingcompany.in/', 'tok_abc 123', 'prj-cp-0197');
  assert.ok(url.startsWith('https://www.theleasingcompany.in/?'));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('intakeToken'), 'tok_abc 123');
  assert.equal(parsed.searchParams.get('projectId'), 'prj-cp-0197');
  assert.equal(parsed.searchParams.get('inviteRole'), 'developer');

  const msg = buildDeveloperInviteMessage(
    { id: 'prj-cp-0197', officialName: 'Gera Imperium Alpha', locality: 'Kharadi' },
    url,
    'Rajesh Kulkarni',
  );
  assert.match(msg, /Hi Rajesh Kulkarni,/);
  assert.match(msg, /Gera Imperium Alpha/);
  assert.match(msg, /Kharadi/);
  assert.match(msg, /TLC Connect/i);
  assert.match(msg, /TLC Shorts/i);
  assert.match(msg, /Market Intelligence & Project Compare/i);
  assert.match(msg, /free-for-everyone/i);
  assert.doesNotMatch(msg, /subject to TLC approval/i);
  assert.ok(msg.includes(url));
});

test('TLC-DEVELOPER-INVITE-FIX-P001: Invite Developer wired in all 3 surfaces & dropdown menu portaled', () => {
  const root = process.cwd();
  const gov = readFileSync(resolve(root, 'src/components/AdminProjectManagementWorkspace.tsx'), 'utf8');
  const pdp = readFileSync(resolve(root, 'src/screens/ProjectDetailPage.tsx'), 'utf8');
  const editor = readFileSync(resolve(root, 'src/components/ProjectFiveStepEditor.tsx'), 'utf8');

  // Portal fix for overlapping dropdown in Project Governance Directory
  assert.match(gov, /createPortal\(/);
  assert.match(gov, /Invite Developer/);
  assert.match(gov, /<DeveloperInviteModal/);

  // Project Profile
  assert.match(pdp, /Invite Developer/);
  assert.match(pdp, /<DeveloperInviteModal/);

  // Project Editor — Contacts & Access (Step 4)
  assert.match(editor, /Invite Developer/);
  assert.match(editor, /<DeveloperInviteModal/);
});

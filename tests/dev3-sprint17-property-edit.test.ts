import test from 'node:test';
import assert from 'node:assert/strict';
import { selectOwnerListings } from '../server/ownerListings.js';
import { UserRole, type PropertyItem } from '../src/types/tlc.js';

test('Owner edits only their own property; unauthorized account cannot access another user listing', () => {
  const ownerPrincipal = { id: 'owner_1', role: UserRole.OWNER, status: 'Active', tokenVerified: true };
  const otherPrincipal = { id: 'owner_2', role: UserRole.OWNER, status: 'Active', tokenVerified: true };

  const listings: PropertyItem[] = [
    {
      id: 'prop_101',
      propertyCode: 'TLC-101',
      submittedById: 'owner_1',
      submittedByRole: UserRole.OWNER,
      category: 'Commercial',
      projectName: 'Panchshil Tech Park',
      location: 'Viman Nagar',
      photos: ['https://example.com/photo1.jpg'],
    } as PropertyItem,
  ];

  const owned = selectOwnerListings(ownerPrincipal, listings);
  assert.equal(owned.length, 1);
  assert.equal(owned[0].id, 'prop_101');
  assert.equal(owned[0].propertyCode, 'TLC-101');
  assert.equal(owned[0].photos?.length, 1);

  const unauthorized = selectOwnerListings(otherPrincipal, listings);
  assert.equal(unauthorized.length, 0);
});

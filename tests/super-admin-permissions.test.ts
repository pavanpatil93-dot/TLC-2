import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSubmitProperty, canViewConfidentialVault, isApprovalRole, type AuthenticatedPrincipal } from '../server/roles.js';
import { projectPublicProperty, projectConfidentialPropertyVault, projectReverificationProperty } from '../server/projections.js';
import { UserRole, VerificationStatus, type AccountStatus, type PropertyItem } from '../src/types/tlc.js';

const staffWriters = new Set([UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.COMMERCIAL_MANAGER,
  UserRole.RESIDENTIAL_MANAGER, UserRole.INVENTORY_MANAGER, UserRole.SALES_EXECUTIVE]);
const externalWriters = new Set([UserRole.OWNER, UserRole.BROKER, UserRole.DEVELOPER]);
const statuses: AccountStatus[] = ['Active', 'Pending Approval', 'Suspended'];
for (const role of Object.values(UserRole)) {
  for (const status of statuses) {
    test('inventory mutation permission: ' + role + ' / ' + status, () => {
      const expected = (status === 'Active' && staffWriters.has(role)) ||
        (status !== 'Suspended' && externalWriters.has(role));
      assert.equal(canSubmitProperty(role, status), expected);
      assert.equal(canViewConfidentialVault(role, status), status === 'Active' && staffWriters.has(role));
      if (status !== 'Active' && isApprovalRole(role)) assert.equal(canSubmitProperty(role, status), false);
    });
  }
}
const fixture = {
  id: 'synthetic-admin', propertyCode: 'CP-SYNTHETIC', projectName: 'Synthetic Tower', location: 'Kharadi',
  verificationStatus: VerificationStatus.VERIFIED, unitNumber: 'PRIVATE_UNIT', ownerName: 'PRIVATE_OWNER',
  ownerPhone: 'PRIVATE_OWNER_PHONE', brokerName: 'PRIVATE_BROKER', brokerPhone: 'PRIVATE_BROKER_PHONE',
  tenantName: 'PRIVATE_TENANT', remarks: 'PRIVATE_REMARKS', source: 'PRIVATE_SOURCE', sourceRef: 'PRIVATE_REF',
  submittedByName: 'PRIVATE_SUBMITTER', submittedById: 'PRIVATE_SUBMITTER_ID',
  adminFollowUpAt: '2026-12-20', images: ['PRIVATE_RAW_IMAGE'],
  mediaItems: [{id:'private-media',url:'PRIVATE_PENDING_MEDIA',approvedForPublic:false,approvalStatus:'Pending Review'},
    {id:'public-media',url:'https://example.invalid/approved.jpg',approvedForPublic:true,approvalStatus:'Approved',
      uploadedBy:'PRIVATE_UPLOADER',sourceAttribution:'PRIVATE_ATTRIBUTION'}],
} as unknown as PropertyItem;
const principal = (role: UserRole) => ({
  id: 'synthetic-actor', email: 'actor@example.invalid', name: 'Synthetic actor', role, status: 'Active',
}) as AuthenticatedPrincipal;
test('public and broker reverification projections do not expose synthetic private values', () => {
  for (const projected of [projectPublicProperty(fixture), projectReverificationProperty(fixture, principal(UserRole.BROKER))]) {
    assert.doesNotMatch(JSON.stringify(projected), /PRIVATE_/);
    assert.equal(projected.adminFollowUpAt, undefined);
    assert.deepEqual(projected.images, ['https://example.invalid/approved.jpg']);
  }
});
test('authorized vault retains private contacts and unit; follow-up restricted to Super Admin', () => {
  const admin = projectConfidentialPropertyVault(fixture, principal(UserRole.ADMIN));
  assert.equal(admin.ownerPhone, fixture.ownerPhone);
  assert.equal(admin.brokerPhone, fixture.brokerPhone);
  assert.equal(admin.unitNumber, fixture.unitNumber);
  assert.equal(admin.adminFollowUpAt, undefined);
  const superAdmin = projectConfidentialPropertyVault(fixture, principal(UserRole.SUPER_ADMIN));
  assert.equal(superAdmin.adminFollowUpAt, fixture.adminFollowUpAt);
});

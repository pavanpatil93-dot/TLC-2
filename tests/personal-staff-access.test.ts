import test from 'node:test';
import assert from 'node:assert/strict';
import type { User } from '@supabase/supabase-js';
import { buildPrincipalFromSupabaseUser } from '../server/auth';
import { isAllowedTeamEmail, isAllowedPublicRegistrationRole, isApprovalRole, canAccessReverification, normalizeAccountStatus } from '../server/roles';
import { canApprovePublish, canAccessReverificationInventory } from '../src/utils/permissions';
import { reviewDue } from '../src/utils/reviewDue';
import { UserRole as R, InventoryTab, AvailabilityStatus, VerificationStatus, type PropertyItem } from '../src/types/tlc';

for (const email of ['person@gmail.com','person+team@example.org','person@theleasingcompany.in']) {
  test('staff needs current verified profile at '+email, async () => {
    const user = {id:'fixture',email,email_confirmed_at:'2026-12-19T00:00:00Z',
      app_metadata:{role:R.SUPER_ADMIN},user_metadata:{role:R.SUPER_ADMIN}} as User;
    const row = {userId:user.id,email,role:R.SALES_EXECUTIVE,status:'Active' as const};
    assert.ok(isAllowedTeamEmail(email));
    const principal = await buildPrincipalFromSupabaseUser(user,async()=>row);
    assert.equal(principal.role,R.SALES_EXECUTIVE);
    assert.equal(principal.id,user.id);
    for(const profile of [null,{...row,userId:'other'},{...row,email:email+'.invalid'},
      {...row,status:'Pending Approval' as const},{...row,status:'Suspended' as const},
      {...row,status:undefined},{...row,role:R.CLIENT}]) {
      assert.equal((await buildPrincipalFromSupabaseUser(user,async()=>profile)).role,R.CLIENT);
    }
    assert.equal((await buildPrincipalFromSupabaseUser({...user,email_confirmed_at:undefined},async()=>row)).role,R.CLIENT);
  });
}
test('active operational staff can review without public privilege assignment',()=>{
  for(const role of [R.ADMIN,R.SUPER_ADMIN,R.SALES_EXECUTIVE,R.INVENTORY_MANAGER,R.RESIDENTIAL_MANAGER,R.COMMERCIAL_MANAGER]) {
    assert.ok(!isAllowedPublicRegistrationRole(role));
    assert.ok(isApprovalRole(role) && canApprovePublish(role));
    for(const status of ['Active','Pending Approval','Suspended'] as const) {
      assert.equal(canAccessReverification(role,status),status==='Active');
      assert.equal(canAccessReverificationInventory(role,status),status==='Active');
    }
  }
  assert.equal(normalizeAccountStatus('unknown'),'Pending Approval');
  assert.ok(!isAllowedTeamEmail('x@@example.org'));
  for(const role of [R.READ_ONLY,R.BROKER,R.OWNER,R.CLIENT,R.DEVELOPER]) assert.ok(!isApprovalRole(role));
});
test('Pune calendar follow-ups leave publication intact and exclude closed listings',()=>{
  const p = Object.freeze({portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,lastVerifiedDate:'2026-12-01',
    verificationStatus:VerificationStatus.VERIFIED,availabilityStatus:AvailabilityStatus.AVAILABLE}) as PropertyItem;
  const due = Date.parse('2026-12-07T18:30:00Z');
  assert.ok(!reviewDue(p,due-1));
  assert.ok(reviewDue(p,due));
  assert.ok(!reviewDue({...p,availabilityStatus:AvailabilityStatus.SOLD},due));
  assert.ok(!reviewDue({...p,sourceMissingFromMasterSheet:true},due));
  assert.ok(!reviewDue({...p,tab:InventoryTab.PRE_LEASED},due));
});

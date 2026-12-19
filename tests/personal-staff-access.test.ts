import test from 'node:test';
import assert from 'node:assert/strict';
import type { User } from '@supabase/supabase-js';
import { buildPrincipalFromSupabaseUser } from '../server/auth';
import { isAllowedTeamEmail, resolveAuthoritativeRole } from '../server/roles';
import { UserRole } from '../src/types/tlc';

test('Gmail team access requires exact allowlisting, verified email, matching active DB profile and limited role',async()=>{
  const before=process.env.TLC_AUTHORIZED_PERSONAL_STAFF;
  process.env.TLC_AUTHORIZED_PERSONAL_STAFF='approved.fixture@gmail.com';
  const email='approved.fixture@gmail.com';
  const user={id:'fixture',email,email_confirmed_at:'2026-12-19T00:00:00Z',app_metadata:{},user_metadata:{role:UserRole.SALES_EXECUTIVE}} as User;
  const profile={userId:user.id,email,role:UserRole.SALES_EXECUTIVE,status:'Active' as const};
  try {
    assert.equal(isAllowedTeamEmail(email),true);
    assert.equal(isAllowedTeamEmail('approvedfixture@gmail.com'),false);
    assert.equal(isAllowedTeamEmail(email+'.evil.invalid'),false);
    assert.equal(resolveAuthoritativeRole(UserRole.SUPER_ADMIN,email),UserRole.CLIENT);
    assert.equal(resolveAuthoritativeRole(UserRole.ADMIN,email),UserRole.CLIENT);
    assert.equal((await buildPrincipalFromSupabaseUser(user,async()=>profile)).role,UserRole.SALES_EXECUTIVE);
    assert.equal((await buildPrincipalFromSupabaseUser({...user,email_confirmed_at:undefined},async()=>profile)).role,UserRole.CLIENT);
    assert.equal((await buildPrincipalFromSupabaseUser(user,async()=>({...profile,userId:'different'}))).role,UserRole.CLIENT);
    assert.equal((await buildPrincipalFromSupabaseUser(user,async()=>({...profile,status:'Suspended'}))).role,UserRole.CLIENT);
    assert.equal((await buildPrincipalFromSupabaseUser({...user,app_metadata:{role:UserRole.SALES_EXECUTIVE}},async()=>null)).role,UserRole.CLIENT);
    assert.equal((await buildPrincipalFromSupabaseUser(user,async()=>({...profile,role:UserRole.CLIENT}))).role,UserRole.CLIENT);
    delete process.env.TLC_AUTHORIZED_PERSONAL_STAFF;
    assert.equal((await buildPrincipalFromSupabaseUser(user,async()=>profile)).role,UserRole.CLIENT);
  } finally {
    if(before===undefined)delete process.env.TLC_AUTHORIZED_PERSONAL_STAFF;
    else process.env.TLC_AUTHORIZED_PERSONAL_STAFF=before;
  }
});

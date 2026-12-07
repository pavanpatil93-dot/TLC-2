import { NextResponse } from 'next/server';
import { readMasterInventory } from '../../../../../lib/server/master-inventory';
import { hasPermission, privateNoStore, resolveVerifiedPrincipal } from '../../../../../lib/server/authorization';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const commercialTabs = ['Commercial Lease Inventory', 'Commercial Resale Inventory'];

export async function GET(request: Request) {
  const reply = (body: unknown, status = 200) =>
    NextResponse.json(body, { status, headers: privateNoStore });
  const principal = await resolveVerifiedPrincipal(request);
  if (!principal) return reply({ error: 'Sign in with your staff account to view the full inventory and contacts.' }, 401);
  if (!hasPermission(principal, 'property:read_private')) return reply({ error: 'Staff inventory access is required.' }, 403);

  try {
    const listings = await readMasterInventory(commercialTabs);
    return reply({
      listings,
      canEdit: hasPermission(principal, 'property:edit'),
      canPublish: hasPermission(principal, 'property:publish')
    });
  } catch {
    return reply({ error: 'The Master Sheet could not be read.' }, 503);
  }
}

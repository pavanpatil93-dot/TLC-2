import {resolvePropertyMedia} from '../src/utils/projectMedia.ts';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createTlcApiApp } from '../server/app.ts';
import { UserRole, VerificationStatus, AvailabilityStatus, InventoryTab } from '../src/types/tlc.ts';

let item = {
  id: 'abc',
  propertyCode: 'ABC',
  portfolio: 'Commercial',
  tab: InventoryTab.OFFICE_LEASE,
  projectName: 'Sample plaza',
  location: 'Pune',
  carpetAreaSqFt: 500,
  priceOrRent: 25000,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  approvalStatus: 'Approved',
  verificationStatus: VerificationStatus.VERIFIED,
  lastVerifiedDate: '2026-01-01',
  ownerName: 'Private sample',
  unitNumber: 'Private unit',
  ownerPhone: 'Private phone',
};
let audits = 0;
const app = createTlcApiApp({
  config: { resolvedAllowedOrigins: [] },
  authService: {
    verifyAccessToken: async (token) => ({
      id: 'viewer',
      status: token === 'inactive' ? 'Suspended' : 'Active',
      role: token === 'staff' ? UserRole.ADMIN : UserRole.SUPER_ADMIN,
    }),
  },
  db: {
    listProperties: async () => [item],
    getPropertyByIdOrCode: async () => item,
    recordAuditLog: async () => {
      audits++;
    },
    upsertProperty: async (value) => (item = value),
  },
} as any);
const server = app.listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/';
  const card = (token: string, body?: object) =>
    fetch(base + 'admin/cards/abc', {
      method: body ? 'PATCH' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
    });
  for (const token of ['', 'staff', 'inactive']) {
    for (const body of [undefined, { priceOrRent: 1 }])
      assert.equal((await card(token, body)).status, token ? 403 : 401);
  }
  assert.equal(audits, 0);
  assert.equal((await (await card('admin')).json()).vault.unitNumber, 'Private unit');
  assert.equal(audits, 1);
  const adminFollowUpAt = '2027-01-01T06:30:00Z';
  assert.equal((await card('admin', { adminFollowUpAt, priceOrRent: 26000, rent: 26000 })).status, 200);
  assert.equal(item.lastVerifiedDate, '2026-01-01');
  assert.equal((await (await card('admin')).json()).vault.adminFollowUpAt, adminFollowUpAt);
  const listings = async () => (await (await fetch(base + 'properties/public')).json()).items;
  const visible = await listings();
  assert.equal(visible[0].priceOrRent, 26000);
  assert.doesNotMatch(JSON.stringify(visible), /Private|adminFollowUpAt/);
  const publish = (body: object) => fetch(base + 'properties/abc', {
    method:'PATCH', headers:{ Authorization:'Bearer admin','Content-Type':'application/json','X-TLC-Publish':'1' },
    body:JSON.stringify(body)
  });
  assert.equal((await publish({availabilityStatus:AvailabilityStatus.SOLD})).status,422);
  const mediaItems = Array.from({length:13},(_,i)=>({
    id:'image-'+i, url:'data:image/webp;base64,'+Buffer.from('sample'+i).toString('base64'),
    projectName:item.projectName, scope:i<9?'PROJECT':'UNIT',category:'Building Exterior',
    approvedForPublic:i<7,approvalStatus:i<7?'Approved':'Pending Review'
  }));
  assert.equal((await publish({mediaItems,images:mediaItems.map(m=>m.url),priceOrRent:27000,rent:27000})).status,200);
  const [publicItem] = await listings();
  assert.equal(publicItem.priceOrRent,27000);
  assert.equal(publicItem.images.length,7);
  assert.equal(resolvePropertyMedia(publicItem,[],[]).gallery.length,7);
  assert.doesNotMatch(JSON.stringify(publicItem),/data:image|Pending Review/);
  assert.equal((await fetch(base+'public/photos/abc/image-7')).status,404);
  assert.equal((await fetch(base+'public/photos/abc/image-1')).status,200);
  assert.equal((await fetch(base+'admin/listing-editor/abc')).status,401);
  const editor = await fetch(base+'admin/listing-editor/abc',{headers:{Authorization:'Bearer admin'}});
  assert.equal((await editor.json()).item.mediaItems.length,13);
  assert.equal((await card('admin', { availabilityStatus: AvailabilityStatus.LEASED })).status, 200);
  assert.equal((await listings()).length, 0);
  assert.equal((await fetch(base+'public/photos/abc/image-1')).status,404);
  console.log('Admin card access, audit, public privacy, edit, follow-up and closure passed');
} finally {
  server.close();
}

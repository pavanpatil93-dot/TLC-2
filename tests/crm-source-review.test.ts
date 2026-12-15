import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewCrmSources, CrmSourceReviewError, type CrmSourceReader } from '../server/crmSourceReview';
import { InventoryTab, UserRole, TLC_ENQUIRY_CONTACT_CONSENT_VERSION, type PropertyEnquiry, type PropertyItem, type DirectoryProject } from '../src/types/tlc';
import type { AuthenticatedPrincipal } from '../server/roles';
import type { UserProfileRecord } from '../server/db';

const principal = (patch: Partial<AuthenticatedPrincipal> = {}): AuthenticatedPrincipal => ({
  id: 'admin-1', role: UserRole.ADMIN, status: 'Active', division: 'Commercial',
  tokenVerified: true, name: 'Synthetic', email: 'admin@example.invalid', phone: '', authProvider: 'staff', ...patch,
});
const source = (id: string, patch: Partial<PropertyEnquiry> = {}): PropertyEnquiry => ({
  id, kind: 'Property Enquiry', propertyId: 'p1', propertyCode: 'TEST-1', projectId: 'project1',
  projectName: 'Synthetic', location: 'Synthetic', requesterId: 'client1',
  requesterName: 'Synthetic', requesterRole: UserRole.CLIENT, submissionChannel: 'Authenticated Portal',
  contactConsent: true, contactConsentVersion: TLC_ENQUIRY_CONTACT_CONSENT_VERSION,
  contactConsentAt: '2026-12-15T10:00:00.000Z', message: 'private synthetic notes', status: 'New',
  createdAt: '2026-12-15', updatedAt: '2026-12-15', ...patch,
});
const property = (patch: Partial<PropertyItem> = {}) => ({
  id: 'p1', propertyCode: 'TEST-1', projectId: 'project1', portfolio: 'Commercial',
  tab: InventoryTab.OFFICE_LEASE, ...patch,
}) as PropertyItem;
const project = (patch: Partial<DirectoryProject> = {}) => ({
  id: 'project1', division: 'Commercial', ...patch,
}) as DirectoryProject;
const profile = (patch: Partial<UserProfileRecord> = {}): UserProfileRecord => ({
  userId: 'client1', role: UserRole.CLIENT, status: 'Active', name: 'Synthetic',
  email: 'private@example.invalid', phone: '9999999999', ...patch,
});
function fixture(rows: PropertyEnquiry[], opts: {
  property?: PropertyItem | null; projects?: DirectoryProject[]; profile?: UserProfileRecord | null;
  returnedSource?: PropertyEnquiry;
} = {}) {
  const calls: string[] = [];
  const reader: CrmSourceReader = {
    async getEnquiryById(id) { calls.push('source:' + id); return opts.returnedSource ?? rows.find(x => x.id === id) ?? null; },
    async getPropertyByIdOrCode(id) { calls.push('property:' + id); return opts.property === undefined ? property() : opts.property; },
    async listProjects() { calls.push('projects'); return opts.projects ?? [project()]; },
    async getUserProfileById(id) { calls.push('profile:' + id); return opts.profile === undefined ? profile() : opts.profile; },
  };
  return { calls, reader };
}

test('unauthenticated, inactive, non-commercial and non-management roles denied before reads', async () => {
  const f = fixture([source('e1')]);
  const denied = [null, principal({ status: 'Suspended' }), principal({ status: 'Pending Approval' }),
    principal({ division: 'Residential' }), principal({ division: 'External Portal' }),
    principal({ tokenVerified: false } as unknown as Partial<AuthenticatedPrincipal>),
    ...[UserRole.READ_ONLY, UserRole.CLIENT, UserRole.BROKER, UserRole.OWNER, UserRole.DEVELOPER,
      UserRole.SALES_EXECUTIVE, UserRole.INVENTORY_MANAGER, UserRole.RESIDENTIAL_MANAGER].map(role => principal({ role }))];
  for (const p of denied) await assert.rejects(reviewCrmSources(f.reader, p, ['e1']),
    (err: unknown) => err instanceof CrmSourceReviewError && err.statusCode === 403);
  assert.deepEqual(f.calls, []);
});
test('invalid, empty and oversized batches rejected before reads', async () => {
  const f = fixture([]);
  for (const ids of [[], [' e1'], ['a/b'], Array.from({length: 101}, (_,i) => 'e'+i)]) {
    await assert.rejects(reviewCrmSources(f.reader, principal(), ids),
      (err: unknown) => err instanceof CrmSourceReviewError && err.statusCode === 400);
  }
  assert.deepEqual(f.calls, []);
});
test('exact persisted source, commercial property and verified account evidence link separate enquiries', async () => {
  const f = fixture([source('e1'), source('e2')]);
  const report = await reviewCrmSources(f.reader, principal(), ['e2','e1','e1']);
  assert.deepEqual(report.sources, [
    {sourceId:'e1',scope:'property',identity:'account-linked'},
    {sourceId:'e2',scope:'property',identity:'account-linked'}]);
  assert.deepEqual(report.candidates, [{recordKeys:['enquiry:e1','enquiry:e2'],evidence:['same-account'],disposition:'account-link-review'}]);
  assert.deepEqual(report.excluded, []);
  assert.equal(f.calls.filter(x => x === 'source:e1').length, 1);
});
test('missing and mismatched source identity fail closed', async () => {
  const f = fixture([], {returnedSource:source('other')});
  assert.deepEqual((await reviewCrmSources(f.reader, principal(), ['e1'])).excluded,
    [{sourceId:'e1',reason:'missing-or-mismatched-source'}]);
  assert.deepEqual(f.calls, ['source:e1']);
});
test('commercial scope requires exact property ID, code, project and commercial tab', async () => {
  for (const p of [null, property({id:'alias'}), property({propertyCode:'OTHER'}), property({projectId:'other'}),
    property({portfolio:'Residential'}), property({tab:InventoryTab.RESIDENTIAL_RENT})]) {
    const f = fixture([source('e1')], {property:p});
    const report = await reviewCrmSources(f.reader, principal(), ['e1']);
    assert.equal(report.excluded[0].reason, 'unresolved-commercial-scope');
    assert.equal(report.sources.length, 0);
    assert.equal(f.calls.some(x=>x.startsWith('profile:')), false);
  }
});
test('project-only intake needs exact unique commercial project, never a name or alias', async () => {
  const row = source('e1',{propertyId:undefined,propertyCode:undefined});
  const f = fixture([row]);
  assert.equal((await reviewCrmSources(f.reader,principal(),['e1'])).sources[0].scope,'project');
  for (const projects of [[],[project({id:'other'})],[project({division:'Residential'})],[project(),project()]]) {
    const x = fixture([row],{projects});
    assert.equal((await reviewCrmSources(x.reader,principal(),['e1'])).excluded[0].reason,'unresolved-commercial-scope');
  }
});
test('unresolved property never falls back to project or property code alone', async () => {
  const f = fixture([source('e1'),source('e2',{propertyId:undefined})],{property:null});
  const report = await reviewCrmSources(f.reader,principal(),['e1','e2']);
  assert.equal(report.excluded.length,2);
  assert.equal(f.calls.includes('projects'),false);
});
test('missing or invalid consent excludes records from identity and contact matching', async () => {
  const f = fixture([source('e1',{contactConsent:undefined}),source('e2',{contactConsentVersion:'legacy'}),
    source('e3',{contactConsentAt:'bad'}),source('e4',{contactConsent:false})]);
  const report = await reviewCrmSources(f.reader,principal(),['e1','e2','e3','e4']);
  assert.ok(report.excluded.every(x=>x.reason==='consent-review-required'));
  assert.deepEqual(report.candidates,[]);
  assert.equal(f.calls.some(x=>x.startsWith('profile:')),false);
});
test('public, referral, missing channel and non-client roles cannot supply account identity', async () => {
  const f = fixture([source('e1',{submissionChannel:'Public Share Link',requesterId:'PUBLIC-WEB'}),
    source('e2',{requesterId:'REF:broker1'}),source('e3',{referringBrokerId:'broker1'}),
    source('e4',{submissionChannel:undefined}),source('e5',{requesterRole:UserRole.BROKER})]);
  const report = await reviewCrmSources(f.reader,principal(),['e1','e2','e3','e4','e5']);
  assert.ok(report.sources.every(x=>x.identity==='unconfirmed'));
  assert.deepEqual(report.candidates,[]);
  assert.equal(f.calls.some(x=>x.startsWith('profile:')),false);
});
test('profile missing, suspended, wrong ID or wrong role cannot promote account linkage', async () => {
  for (const p of [null,profile({status:'Suspended'}),profile({userId:'other'}),profile({role:UserRole.BROKER})]) {
    const f = fixture([source('e1'),source('e2')],{profile:p});
    const report = await reviewCrmSources(f.reader,principal(),['e1','e2']);
    assert.ok(report.sources.every(x=>x.identity==='unconfirmed'));
    assert.deepEqual(report.candidates,[]);
  }
});
test('contact candidates are review-only, preserve input and do not expose private payload or profile contacts', async () => {
  const rows = [source('e1',{submissionChannel:'Public Share Link',requesterId:'PUBLIC-WEB',requesterPhone:'+91 9876543210'}),
    source('e2',{submissionChannel:'Public Share Link',requesterId:'REF:broker1',requesterPhone:'9876543210'})];
  const before = JSON.stringify(rows);
  const f = fixture(rows);
  const report = await reviewCrmSources(f.reader,principal(),['e1','e2']);
  assert.equal(report.candidates[0].disposition,'contact-review');
  assert.deepEqual(report.candidates[0].evidence,['phone-match']);
  assert.doesNotMatch(JSON.stringify(report),/9876543210|private synthetic notes|broker1|client1|example\.invalid/);
  assert.equal(JSON.stringify(rows),before);
});
test('reader failures propagate rather than reporting false complete review', async () => {
  const f = fixture([source('e1')]);
  f.reader.getEnquiryById = async () => {throw new Error('unavailable');};
  await assert.rejects(reviewCrmSources(f.reader,principal(),['e1']),/unavailable/);
});

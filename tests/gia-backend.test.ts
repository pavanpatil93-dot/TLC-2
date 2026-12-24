import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findProjectBySlugOrId, buildOgMetadataForRoutePath, resolveBinaryCoverImage, injectOgMetaIntoHtml } from '../server/og.js';
import { isVerifiedPublicAvailable, projectPublicProperty } from '../server/projections.js';
import { AvailabilityStatus, VerificationStatus, ArchiveStatus } from '../src/types/tlc.js';
import type { DirectoryProject, PropertyItem } from '../src/types/tlc.js';

const project = { id: 'prj-cp-0197', officialName: 'Gera Imperium Alpha', locality: 'Kharadi', division: 'Commercial' } as DirectoryProject;
const db = { isConfigured: () => true, listProjects: async () => [project], listCentralMedia: async () => [] } as unknown as Parameters<typeof buildOgMetadataForRoutePath>[3];
const sheet = { isConfigured: () => false } as unknown as Parameters<typeof buildOgMetadataForRoutePath>[4];
const req = {} as Parameters<typeof buildOgMetadataForRoutePath>[1];
const config = {} as Parameters<typeof buildOgMetadataForRoutePath>[2];
const listing = { id: 'fixture', propertyCode: 'CP-FIXTURE', projectName: project.officialName, location: 'Kharadi', portfolio: 'Commercial', tab: 'Off Lease', archiveStatus: ArchiveStatus.ACTIVE, approvalStatus: 'Approved', verificationStatus: VerificationStatus.VERIFIED, availabilityStatus: AvailabilityStatus.AVAILABLE, builtUpAreaSqFt: 800, priceOrRent: 40000, ownerName: 'PRIVATE_OWNER', ownerPhone: 'PRIVATE_PHONE', brokerName: 'PRIVATE_BROKER', brokerPhone: 'PRIVATE_BROKER_PHONE', unitNumber: 'PRIVATE_UNIT', remarks: 'PRIVATE_REMARKS' } as PropertyItem;

for (const alias of [project.id, 'gera-imperium-alpha', 'gera-imperium-alpha-kharadi']) {
  test('canonical lookup: ' + alias, () => assert.equal(findProjectBySlugOrId([project], alias)?.id, project.id));
  test('standard commercial project metadata: ' + alias, async () => {
    const meta = await buildOgMetadataForRoutePath('/projects/' + alias, req, config, db, sheet);
    assert.equal(meta?.canonicalUrl, 'https://www.theleasingcompany.in/projects/gera-imperium-alpha-kharadi');
    assert.match(meta?.title ?? '', /Gera Imperium Alpha/);
    assert.doesNotMatch(meta?.title + ' ' + meta?.description, /exclusive|mandate/i);
    assert.ok(meta?.imageUrl.endsWith('/gera-imperium-alpha-kharadi'));
  });
}
test('unapproved GIA cover falls back to TLC brand', async () => {
  const unsafeProject = { ...project, coverImageUrl: 'data:image/png;base64,YQ==' };
  const mock = { ...db, listProjects: async () => [unsafeProject] };
  const image = await resolveBinaryCoverImage('project', project.id, mock, sheet);
  assert.equal(image.isBrandFallback, true);
});
test('approved project media is selected', async () => {
  const mock = { ...db, listCentralMedia: async () => [{ projectId: project.id, scope: 'PROJECT', approvedForPublic: true, approvalStatus: 'Approved', url: 'data:image/png;base64,YQ==' }] } as unknown as typeof db;
  const image = await resolveBinaryCoverImage('project', project.id, mock, sheet);
  assert.equal(image.isBrandFallback, false);
});
test('verified available commercial listing is eligible', () => assert.equal(isVerifiedPublicAvailable(listing), true));
test('pending ordinary listing is excluded', () => assert.equal(isVerifiedPublicAvailable({ ...listing, verificationStatus: VerificationStatus.PENDING }), false));
test('closed or archived listings are excluded', () => {
  assert.equal(isVerifiedPublicAvailable({ ...listing, availabilityStatus: AvailabilityStatus.LEASED }), false);
  assert.equal(isVerifiedPublicAvailable({ ...listing, archiveStatus: ArchiveStatus.ARCHIVED }), false);
});
test('public projection removes private fixture values', () => {
  const output = JSON.stringify(projectPublicProperty(listing));
  assert.doesNotMatch(output, /PRIVATE_/);
});

import { selectGiaMandateInventory, GIA_PROJECT_ID } from '../server/giaMandate.js';
const gia = { ...listing, projectId: GIA_PROJECT_ID, transactionType: 'Lease' } as PropertyItem;
test('GIA selector excludes pending WA, on hold and wrong canonical ID', () => {
  const rows = [gia, { ...gia, propertyCode: 'WA-1', sourceRef: 'Commercial Lease Inventory!R2', verificationStatus: VerificationStatus.PENDING }, { ...gia, propertyCode: 'HOLD-1', availabilityStatus: AvailabilityStatus.ON_HOLD }, { ...gia, propertyCode: 'OTHER-1', projectId: 'other' }];
  const result = selectGiaMandateInventory(rows);
  assert.equal(result.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_/);
});
test('GIA transaction filters use eligible rows only', () => {
  const rows = [gia, { ...gia, id: 'sale-1', propertyCode: 'SALE-1', transactionType: 'Sale' } as PropertyItem, { ...gia, id: 'pre-1', propertyCode: 'PRE-1', transactionType: 'Pre-Leased Sale' } as PropertyItem];
  for (const filter of ['lease', 'sale', 'preleased'] as const) assert.equal(selectGiaMandateInventory(rows, filter).length, 1);
});
test('GIA ambiguous duplicate codes are excluded', () => {
  assert.equal(selectGiaMandateInventory([gia, { ...gia, propertyCode: gia.propertyCode.toLowerCase() }]).length, 0);
});

import { validateGiaShortlist } from '../server/giaMandate.js';
test('combined shortlist accepts only distinct eligible canonical IDs', () => {
  const second = { ...gia, id: 'second', propertyCode: 'CP-SECOND' };
  assert.equal(validateGiaShortlist([gia.id, second.id], [gia, second])?.length, 2);
  for (const invalid of [[], [gia.id, gia.id], ['unknown'], [null], 'fixture']) {
    assert.equal(validateGiaShortlist(invalid, [gia, second]), null);
  }
  assert.equal(validateGiaShortlist([gia.id], [{ ...gia, verificationStatus: VerificationStatus.PENDING }]), null);
});

test('GIA duplicate eligible listing IDs are excluded across different codes and transaction filters', () => {
  const duplicate = { ...gia, propertyCode: 'CP-OTHER', transactionType: 'Sale' } as PropertyItem;
  for (const filter of [undefined, 'lease', 'sale', 'preleased'] as const) {
    assert.deepEqual(selectGiaMandateInventory([gia, duplicate], filter), []);
  }
  assert.equal(validateGiaShortlist([gia.id], [gia, duplicate]), null);
});
test('GIA excludes missing, padded and overlong listing IDs', () => {
  const rows = [{ ...gia, id: '' }, { ...gia, id: ' padded ', propertyCode: 'CP-PAD' }, { ...gia, id: 'x'.repeat(129), propertyCode: 'CP-LONG' }];
  assert.deepEqual(selectGiaMandateInventory(rows), []);
});

test('legacy combined unit and area columns stay out of public GIA listings', () => {
  const raw = { ...gia, towerName: 'West | 999', floor: '181.59', unitNumber: '999' };
  const projected = projectPublicProperty(raw);
  assert.equal(projected.towerName, undefined);
  assert.equal(projected.floor, '');
  assert.equal(projected.unitNumber, '');
  assert.equal(raw.unitNumber, '999');
});

import { once } from 'node:events';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { UserRole } from '../src/types/tlc.js';

async function withReleaseApi(check:(base:string, audit:string[], leads:string[])=>Promise<void>) {
  const audit:string[]=[], leads:string[]=[];
  const active=(role:string)=>({id:'fixture-user',role,status:'Active',tokenVerified:true,email:'test@example.invalid',name:'Synthetic client',phone:'9000000000'});
  const tokens:Record<string,string>={client:UserRole.CLIENT,owner:UserRole.OWNER,broker:UserRole.BROKER,
    developer:UserRole.DEVELOPER,admin:UserRole.ADMIN,super:UserRole.SUPER_ADMIN,readonly:UserRole.READ_ONLY};
  let signedOut=false;
  const session={ok:true,statusCode:200,data:{accessToken:'client',refreshToken:'fixture-refresh',principal:active(UserRole.CLIENT)}};
  const held={...gia,id:'held',propertyCode:'HOLD'};
  const rows=[{...gia,submittedById:'fixture-user'},{...held,submittedById:'fixture-user'},{...gia,id:'pending',propertyCode:'PENDING',submittedById:'other-account',verificationStatus:VerificationStatus.PENDING}];
  const deps={
    config:{isProduction:false,resolvedAllowedOrigins:[]},
    authService:{
      verifyAccessToken:async(t:string)=>t==='suspended'?{...active(UserRole.ADMIN),status:'Suspended'}:
        tokens[t] && !(signedOut&&t==='client') ? active(tokens[t]):null,
      signInWithPassword:async(email:string,password:string)=>email==='test@example.invalid'&&password==='fixture'?session:{ok:false,statusCode:401},
      refreshSession:async(token:string)=>!signedOut&&token==='fixture-refresh'?session:{ok:false,statusCode:401},
      signOut:async()=>{signedOut=true;return {ok:true,statusCode:200};}
    },
    masterSheet:{confirmedInventoryCodes:async()=>new Set([gia.propertyCode,'PENDING'])},
    db:{isConfigured:()=>true,listProperties:async()=>rows,listProjects:async()=>[project],listCentralMedia:async()=>[],
      getPropertyByIdOrCode:async(key:string)=>rows.find(p=>p.id===key||p.propertyCode===key)??null,
      recordAuditLog:async(entry:{action:string})=>audit.push(entry.action),
      createEnquiry:async(entry:{kind:string})=>{leads.push(entry.kind);return entry;}}
  } as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try {
    await once(server,'listening');
    const addr=server.address(); assert.ok(addr&&typeof addr!=='string');
    await check('http://127.0.0.1:'+addr.port+'/api',audit,leads);
  } finally {server.close();server.closeAllConnections();}
}
const post=(url:string,body:unknown,headers:Record<string,string>={})=>fetch(url,{
  method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
test('release HTTP login, refresh, session restoration and logout with disposable provider',()=>withReleaseApi(async base=>{
  const auth=base+'/auth/';
  assert.equal((await post(auth+'login',{})).status,401);
  const login=await post(auth+'login',{email:'test@example.invalid',password:'fixture'});
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie')||'';
  for(const rule of ['HttpOnly','Secure','SameSite=Strict','Path=/api/auth'])assert.ok(cookie.includes(rule));
  assert.ok(!(await login.text()).includes('fixture-refresh'));
  const headers={cookie:cookie.split(';')[0],'X-Requested-With':'TLC-Session'};
  assert.equal((await post(auth+'refresh',{},{cookie:headers.cookie})).status,403);
  assert.equal((await post(auth+'refresh',{},headers)).status,200);
  const session=()=>fetch(auth+'session',{headers:{Authorization:'Bearer client'}});
  assert.equal((await session()).status,200);
  assert.equal((await post(auth+'logout',{},headers)).status,200);
  assert.equal((await session()).status,401);
  assert.equal((await post(auth+'refresh',{},headers)).status,401);
}));
test('release listing editor protects held records and audits staff reads',()=>withReleaseApi(async(base,audit)=>{
  for(const key of ['','client','broker','owner','developer','readonly','suspended','admin','super']){
    const response=await fetch(base+'/admin/listing-editor/held',{headers:key?{Authorization:'Bearer '+key}:{}});
    const allowed=['admin','super'].includes(key);
    assert.equal(response.status,allowed?200:key?403:401,key);
    assert.match(response.headers.get('cache-control')||'',/no-store/);
    assert.equal((await response.text()).includes('PRIVATE_PHONE'),allowed);
  }
  assert.deepEqual(audit,['VIEW_CONFIDENTIAL_PROPERTY_VAULT','VIEW_CONFIDENTIAL_PROPERTY_VAULT']);
}));
test('release customer discovery, direct links, enquiry and visit all enforce confirmation',()=>withReleaseApi(async(base,audit,leads)=>{
  const result=await fetch(base+'/properties/public');
  const body=await result.json();
  assert.equal(body.count,1);
  assert.equal(body.items[0].id,gia.id);
  assert.ok(!JSON.stringify(body).includes('PRIVATE_'));
  assert.equal((await fetch(base+'/public/properties/held')).status,401);
  assert.equal((await fetch(base+'/public/properties/'+gia.id)).status,401);
  const detailHeaders={Authorization:'Bearer client'};
  assert.equal((await fetch(base+'/public/properties/held',{headers:detailHeaders})).status,404);
  assert.equal((await fetch(base+'/public/properties/'+gia.id,{headers:detailHeaders})).status,200);
  const submit=(propertyId:string,kind:string,contactConsent=true,token='client')=>post(base+'/enquiries/public',{
    requesterName:'Untrusted visitor',requesterPhone:'9999999999',contactConsent,propertyId,kind},token?{Authorization:'Bearer '+token}:{});
  assert.equal((await submit(gia.id,'Site Visit',true,'')).status,401);
  for(const token of ['readonly','suspended'])assert.equal((await submit(gia.id,'Site Visit',true,token)).status,403);
  assert.deepEqual(leads,[]);
  assert.equal((await submit('held','Site Visit')).status,404);
  assert.equal((await submit(gia.id,'Site Visit',false)).status,400);
  for(const kind of ['Property Enquiry','Site Visit']){
    const receipt=await submit(gia.id,kind);
    assert.equal(receipt.status,201);
    assert.ok(!(await receipt.text()).includes('PRIVATE_'));
  }
  assert.deepEqual(leads,['Property Enquiry','Site Visit']);
  assert.deepEqual(audit,['PUBLIC_ENQUIRY_SUBMITTED','PUBLIC_ENQUIRY_SUBMITTED']);
}));

test('private listing metadata omits amounts and rates while preserving the public link',async()=>{
  const privateRow:PropertyItem={...listing,priceMode:'on-request',rent:40000};
  const repo={...db,getPropertyByIdOrCode:async()=>privateRow};
  const meta=await buildOgMetadataForRoutePath('/properties/cp-fixture',req,config,repo,sheet);
  assert.match(meta?.description??'',/Price on Request/);
  assert.doesNotMatch(JSON.stringify(meta),/40,?000|PRIVATE_/);
});
test('conflicting canonical project id cannot supply the sharing cover',async()=>{
  const repo={...db,listCentralMedia:async()=>[{scope:'PROJECT',projectId:'other',projectName:project.officialName,approvedForPublic:true,approvalStatus:'Approved',url:'data:image/png;base64,YQ=='}]} as unknown as typeof db;
  assert.equal((await resolveBinaryCoverImage('project',project.id,repo,sheet)).isBrandFallback,true);
});

test('route preview replaces multiline shell metadata and never claims unmeasured cover dimensions',()=>{
  const input=`<html><head><title>Generic</title><meta
    name="description" content="Generic description"><meta property="og:title" content="Generic"><meta
    property="og:description" content="Generic"><meta property="og:image" content="/generic.png"><meta property="og:image:width" content="1200"><link rel="canonical" href="https://example.invalid/"></head></html>`;
  const route={title:'GIA & TLC',description:'Verified project',imageUrl:'https://www.theleasingcompany.in/api/og/image/project/prj-cp-0197',canonicalUrl:'https://www.theleasingcompany.in/projects/prj-cp-0197',type:'website' as const};
  const result=injectOgMetaIntoHtml(input,route);
  for(const property of ['og:title','og:description','og:image','og:url']) assert.equal(result.split('property="'+property+'"').length,2);
  assert.equal(result.split('rel="canonical"').length,2);
  assert.match(result,/GIA &amp; TLC/);
  assert.doesNotMatch(result,/Generic|example\.invalid|og:image:width|og:image:height/);
  assert.match(injectOgMetaIntoHtml(input,{...route,noIndex:true}),/name="robots" content="noindex"/);
});
test('property alias shares canonical cover endpoint, not internal database identifier',async()=>{
  const repo={...db,getPropertyByIdOrCode:async()=>listing};
  const meta=await buildOgMetadataForRoutePath('/properties/fixture',req,config,repo,sheet);
  assert.equal(meta?.canonicalUrl,'https://www.theleasingcompany.in/property/gera-imperium-alpha-office-for-lease-kharadi-cp-fixture');
  assert.equal(meta?.imageUrl,'https://www.theleasingcompany.in/api/og/image/property/cp-fixture');
  assert.doesNotMatch(JSON.stringify(meta),/PRIVATE_/);
});

test('private own listing summaries require an active submitter and exact account ownership',()=>withReleaseApi(async base=>{
  for(const token of ['', 'client','readonly','suspended','admin','super']){
    const response=await fetch(base+'/properties/mine',{headers:token?{Authorization:'Bearer '+token}:{}});
    assert.equal(response.status,token?403:401,token);
  }
  for(const token of ['owner','broker','developer']){
    const response=await fetch(base+'/properties/mine',{headers:{Authorization:'Bearer '+token}});
    assert.equal(response.status,200);
    assert.match(response.headers.get('cache-control')||'',/no-store/);
    const body=await response.json();
    assert.deepEqual(body.items.map((p:any)=>p.id).sort(),['fixture','held']);
    assert.equal(body.items.find((p:any)=>p.id==='fixture').isLive,true);
    assert.equal(body.items.find((p:any)=>p.id==='held').isLive,false);
    assert.ok(body.items.every((p:any)=>p.submittedById==='fixture-user'));
    assert.doesNotMatch(JSON.stringify(body),/PRIVATE_|other-account/);
  }
}));

test('public property media strips private tower labels while retaining approved photos', () => {
  const raw = { ...gia, towerName: 'West | 999', mediaItems: [{
    id:'m-fixture', url:'https://example.invalid/photo.jpg', category:'Exterior', scope:'TOWER',
    projectId:gia.projectId, towerName:'West | 999', approvedForPublic:true, approvalStatus:'Approved',
  }] } as PropertyItem;
  const projected = projectPublicProperty({ ...raw, mediaItems: [{
    id:'m-fixture', url:'https://example.invalid/photo.jpg', category:'Exterior', scope:'TOWER',
    projectId:gia.projectId, towerName:'West | 999', approvedForPublic:true, approvalStatus:'Approved',
  }] } as PropertyItem);
  assert.equal(projected.mediaItems?.length, 1);
  assert.equal(projected.mediaItems?.[0].towerName, undefined);
  assert.equal(raw.mediaItems?.[0].towerName, 'West | 999');
});

import { sitemap } from '../server/searchPages.js';
test('technical SEO meta/noindex rules distinguish public indexable pages from private/non-public routes', async () => {
  for (const publicShell of ['/', '/properties', '/projects', '/shorts']) {
    assert.equal(await buildOgMetadataForRoutePath(publicShell, req, config, db, sheet), null, publicShell);
  }
  const publicProjMeta = await buildOgMetadataForRoutePath('/projects/' + project.id, req, config, db, sheet);
  assert.ok(publicProjMeta);
  assert.ok(!publicProjMeta.noIndex);

  const archivedProject = { ...project, id: 'prj-archived', officialName: 'Archived Park', publicationState: 'Archived' } as unknown as DirectoryProject;
  const pendingProject = { ...project, id: 'prj-pending', officialName: 'Pending Park', publicationState: 'Verification Pending' } as unknown as DirectoryProject;
  const repoWithNonPublic = {
    ...db,
    listProperties: async () => [listing, { ...listing, id: 'pending-prop', propertyCode: 'CP-PEND', verificationStatus: VerificationStatus.PENDING }],
    listProjects: async () => [project, archivedProject, pendingProject],
  } as unknown as Parameters<typeof buildOgMetadataForRoutePath>[3];

  const archivedMeta = await buildOgMetadataForRoutePath('/projects/prj-archived', req, config, repoWithNonPublic, sheet);
  assert.equal(archivedMeta?.noIndex, true);
  const pendingMeta = await buildOgMetadataForRoutePath('/projects/prj-pending', req, config, repoWithNonPublic, sheet);
  assert.equal(pendingMeta?.noIndex, true);

  for (const privatePath of ['/admin', '/crm', '/pipeline', '/settings', '/daily-ops', '/my-listings', '/upload', '/auth/reset-callback', '/properties/a/b', '/unknown']) {
    const meta = await buildOgMetadataForRoutePath(privatePath, req, config, repoWithNonPublic, sheet);
    assert.equal(meta?.noIndex, true, privatePath);
    const html = injectOgMetaIntoHtml('<html><head><title>TLC</title></head><body></body></html>', meta!);
    assert.match(html, /name="robots" content="noindex"/, privatePath);
  }

  const xml = await sitemap(repoWithNonPublic);
  assert.ok(xml.includes('/projects/gera-imperium-alpha-kharadi'));
  assert.ok(xml.includes('/property/gera-imperium-alpha-office-for-lease-kharadi-cp-fixture'));
  assert.ok(xml.includes('/shorts'));
  assert.ok(!xml.includes('prj-archived'));
  assert.ok(!xml.includes('prj-pending'));
  assert.ok(!xml.includes('cp-pend'));

  assert.ok(publicProjMeta.structuredData);
  const projHtml = injectOgMetaIntoHtml('<html><head><title>TLC</title></head><body></body></html>', publicProjMeta);
  assert.match(projHtml, /application\/ld\+json/);
  assert.doesNotMatch(projHtml, /PRIVATE_/);

  const publicPropMeta = await buildOgMetadataForRoutePath('/properties/cp-fixture', req, config, { ...db, getPropertyByIdOrCode: async () => listing } as any, sheet);
  assert.ok(publicPropMeta?.structuredData);
  assert.equal((publicPropMeta.structuredData as { offers?: { price?: number } }).offers?.price, 40000);

  const privatePropMeta = await buildOgMetadataForRoutePath('/properties/cp-fixture', req, config, { ...db, getPropertyByIdOrCode: async () => ({ ...listing, priceMode: 'on-request' }) } as any, sheet);
  assert.ok(privatePropMeta?.structuredData);
  assert.equal((privatePropMeta.structuredData as Record<string, unknown>).offers, undefined);
  const privPropHtml = injectOgMetaIntoHtml('<html><head><title>TLC</title></head><body></body></html>', privatePropMeta!);
  assert.match(privPropHtml, /RealEstateListing/);
  assert.doesNotMatch(privPropHtml, /PRIVATE_|9822|40000/);

  const noIndexHtml = injectOgMetaIntoHtml('<html><head><title>TLC</title></head><body></body></html>', { ...publicProjMeta, noIndex: true });
  assert.doesNotMatch(noIndexHtml, /application\/ld\+json/);
});


import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { databasePublicEligible, databasePublicRows, stampDatabaseApproval, clearDatabaseApproval } from '../server/databasePublication.js';
import { databasePublicRowsWithHistoricalRecovery, historicalRecoveryReady, historicalRecoveryPublicationRowsSql } from '../server/historicalRecoveryPublication.js';
import { confirmPropertyPublication } from '../server/superAdminPublicationPolicy.js';
import { ArchiveStatus, AvailabilityStatus, FurnishingType, InventoryTab, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';

const row = {id:'p1',propertyCode:'CP-1',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,
  transactionType:'Lease',projectId:'project-1',projectName:'Fixture Building',location:'Kharadi',
  archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.AVAILABLE,
  verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',builtUpAreaSqFt:800,
  priceOrRent:40000,rent:40000,priceSale:null,askingPriceUnit:'INR',priceMode:'public',
  propertyType:'Office',furnishing:FurnishingType.FURNISHED,ownerName:'Fixture source',ownerPhone:'9999900000',
  mediaItems:[{id:'approved-photo',url:'https://fixture.invalid/photo.png',scope:'UNIT',
    propertyId:'p1',propertyCode:'CP-1',category:'Cover',approvedForPublic:true,approvalStatus:'Approved'}],
  verifiedBy:'Legacy verifier',lastVerifiedDate:'2026-12-01'} as PropertyItem;
const approved = () => {const r={...row}; assert.equal(stampDatabaseApproval(r,'Authorized staff',new Date('2026-12-19T12:00:00Z')),true);return r;};
test('legacy verified records need a new database approval; explicit approval stamps server values',()=>{
  assert.equal(databasePublicEligible(row),false);
  const r=approved();assert.equal(databasePublicEligible(r),true);
  assert.equal(r.verifiedBy,'Authorized staff');assert.equal(r.lastVerifiedDate,'2026-12-19');
  assert.equal(confirmPropertyPublication(r,{...r,databasePublicationApprovedAt:undefined}).ok,false);
  clearDatabaseApproval(r);assert.equal(databasePublicEligible(r),false);
});
test('archived, incomplete, unverified, withdrawn and source-missing listings cannot be approved',()=>{
  for(const patch of [{archiveStatus:ArchiveStatus.ARCHIVED},{verificationStatus:VerificationStatus.PENDING},
    {approvalStatus:'Pending Review' as const},{availabilityStatus:AvailabilityStatus.WITHDRAWN},
    {sourceMissingFromMasterSheet:true},{builtUpAreaSqFt:0},{priceOrRent:0},{ownerPhone:''}]){
    const r={...approved(),...patch};
    assert.equal(databasePublicEligible(r),false);assert.equal(stampDatabaseApproval(r,'Staff'),false);
  }
});
test('duplicate identities and malformed approval timestamps never publish',()=>{
  const r=approved();assert.deepEqual(databasePublicRows([r,{...r,id:'p2',propertyCode:' cp-1 '}]),[]);
  assert.equal(databasePublicEligible({...r,databasePublicationApprovedAt:'invalid'}),false);
});
test('database authority public API does not call Sheets and hides archived and unstamped inventory',async()=>{
  const original=process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY='1';
  let calls=0;
  const app=createTlcApiApp({
    config:{isProduction:true,isVercel:false,resolvedAllowedOrigins:[]},
    authService:{},
    db:{isConfigured:()=>true,listProperties:async()=>[approved(),{...row,id:'legacy',propertyCode:'CP-2'},{...approved(),id:'archived',propertyCode:'CP-3',archiveStatus:ArchiveStatus.ARCHIVED}]},
    masterSheet:{confirmedInventoryCodes:async()=>{calls++;throw Error('sheet offline');}}
  } as unknown as TlcServerDeps);
  const server=app.listen(0,'127.0.0.1');
  try{
    await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const address=server.address();if(!address||typeof address==='string')throw Error('No test listener');
    const response=await fetch('http://127.0.0.1:'+address.port+'/api/properties/public');
    assert.equal(response.status,200);const data=await response.json();
    assert.equal(data.count,1);assert.equal(data.items[0].id,'p1');
    assert.equal(data.items[0].databasePublicationApprovedAt,undefined);assert.equal(calls,0);
  }finally{
    if(original===undefined)delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;else process.env.TLC_DATABASE_PROPERTY_AUTHORITY=original;
    server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});

test('authenticated API creates drafts, requires explicit publish, rejects forged approvals and preserves archived records',async()=>{
  const original=process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY='1';
  const archived={...row,id:'archived',propertyCode:'CP-3',archiveStatus:ArchiveStatus.ARCHIVED};
  const rows=new Map<string,PropertyItem>([[archived.id,archived]]);
  let sheetCalls=0;
  const app=createTlcApiApp({
    config:{isProduction:true,isVercel:false,resolvedAllowedOrigins:[]},
    authService:{verifyAccessToken:async(token:string)=>token==='staff'
      ? {id:'staff-id',name:'Authorized staff',email:'staff@example.invalid',role:'Super Administrator',status:'Active',tokenVerified:true}
      : null},
    db:{isConfigured:()=>true,listProperties:async()=>[...rows.values()],
      getPropertyByIdOrCode:async(id:string)=>rows.get(id)??null,
      createPropertyWithAudit:async(item:PropertyItem)=>{rows.set(item.id,structuredClone(item));return rows.get(item.id);},
      commitPropertyChange:async(_old:PropertyItem,item:PropertyItem)=>{rows.set(item.id,structuredClone(item));return rows.get(item.id);}},
    masterSheet:{confirmedInventoryCodes:async()=>{sheetCalls++;throw Error('sheet offline');}}
  } as unknown as TlcServerDeps);
  const server=app.listen(0,'127.0.0.1');
  try{
    await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const address=server.address();if(!address||typeof address==='string')throw Error('No test listener');
    const base='http://127.0.0.1:'+address.port;
    const write=(path:string,method:string,data:unknown,publish=false,authenticated=true)=>fetch(base+path,{method,
      headers:{'Content-Type':'application/json',...(authenticated?{Authorization:'Bearer staff'}:{}),...(publish?{'X-TLC-Publish':'1'}:{})},body:JSON.stringify(data)});
    const create={portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,transactionType:'Lease',
      projectName:'Fixture Building',location:'Kharadi',builtUpAreaSqFt:800,priceOrRent:40000,priceMode:'public',
      propertyType:'Office',furnishing:FurnishingType.FURNISHED,ownerName:'Fixture source',ownerPhone:'9999900000',
      mediaItems:[{id:'approved-photo',url:'https://fixture.invalid/photo.png',scope:'UNIT',category:'Cover',
        approvedForPublic:true,approvalStatus:'Approved'}]};
    const states={verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',availabilityStatus:AvailabilityStatus.AVAILABLE};
    assert.equal((await write('/api/properties','POST',create,false,false)).status,401);
    assert.equal((await write('/api/properties','POST',{...create,...states,databasePublicationApprovedAt:'2026-12-19T12:00:00Z'})).status,409);
    const created=await write('/api/properties','POST',create);
    assert.equal(created.status,201);const draft=(await created.json()).item;
    assert.equal(draft.databasePublicationApprovedAt,undefined);
    assert.equal((await write('/api/properties/'+draft.id,'PATCH',states)).status,200);
    assert.ok(rows.get(draft.id)?.databasePublicationApprovedAt);
    const published=await write('/api/properties/'+draft.id,'PATCH',states,true);
    assert.equal(published.status,200);
    assert.equal(databasePublicEligible(rows.get(draft.id)!),true);
    assert.equal((await write('/api/properties/archived','PATCH',{archiveStatus:ArchiveStatus.ACTIVE})).status,200);
    assert.equal(rows.get('archived')?.archiveStatus,ArchiveStatus.ACTIVE);
    assert.ok(rows.get('archived')?.databasePublicationApprovedAt);
    assert.equal((await write('/api/properties/'+draft.id,'PATCH',{archiveStatus:ArchiveStatus.ARCHIVED})).status,200);
    assert.equal(rows.get(draft.id)?.databasePublicationApprovedAt,undefined);
    const list=await fetch(base+'/api/properties/public');assert.equal((await list.json()).count,1);
    assert.equal(sheetCalls,0);
  }finally{
    if(original===undefined)delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;else process.env.TLC_DATABASE_PROPERTY_AUTHORITY=original;
    server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});

test('database project authority serves commercial projects from DB without calling Sheets and fails closed on DB error', async () => {
  const original = process.env.TLC_DATABASE_PROJECT_AUTHORITY;
  process.env.TLC_DATABASE_PROJECT_AUTHORITY = '1';
  let sheetCalls = 0;
  let dbShouldFail = false;
  const { createTlcApiApp } = await import('../server/app.js');
  const { DatabaseUnavailableError } = await import('../server/db.js');
  const app = createTlcApiApp({
    config: { isProduction: false, corsAllowedOrigins: [] } as any,
    authService: { authenticateRequest: async () => null } as any,
    masterSheet: {
      isConfigured: () => true,
      isAuthorizedSheet: () => true,
      fetchActiveProjects: async () => {
        sheetCalls += 1;
        return { sheetId: 'sheet-1', projects: [], stats: {}, tabsScanned: 0, fetchedAt: new Date().toISOString() };
      },
    } as any,
    db: {
      isConfigured: () => true,
      listProjects: async () => {
        if (dbShouldFail) throw new DatabaseUnavailableError('DB down');
        return [
          { id: 'prj-1', officialName: 'Gera Imperium Alpha', division: 'Commercial', location: 'Kharadi', status: 'Ready' },
          { id: 'prj-2', officialName: 'Private Res', division: 'Residential', location: 'Baner', status: 'Ready' },
        ];
      },
      listCentralMedia: async () => [],
      applyProjectEdits: async (items: any[]) => items,
      listProperties: async () => [],
    } as any,
  });
  const server = app.listen(0);
  try {
    const port = (server.address() as any).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/projects`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.source, 'hostinger-postgres');
    assert.equal(body.commercialCount, 1);
    assert.equal(body.projects[0].officialName, 'Gera Imperium Alpha');
    assert.equal(sheetCalls, 0);

    dbShouldFail = true;
    const failRes = await fetch(`http://127.0.0.1:${port}/api/projects`);
    assert.equal(failRes.status, 503);
    const failBody = await failRes.json();
    assert.equal(failBody.code, 'PROJECT_DIRECTORY_UNAVAILABLE');
    assert.equal(sheetCalls, 0);
  } finally {
    if (original === undefined) delete process.env.TLC_DATABASE_PROJECT_AUTHORITY;
    else process.env.TLC_DATABASE_PROJECT_AUTHORITY = original;
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('database-first listing lifecycle retains a canonical project, binds images, updates price and hides withdrawn or replaced photos', async () => {
  const original = process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY = '1';
  const rows = new Map<string,PropertyItem>();
  const project = {id:'project-1',officialName:'Fixture Building',locality:'Kharadi',division:'Commercial',developerName:'Fixture Developer'};
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8+eXLfwAJqwP1P6W4nAAAAABJRU5ErkJggg==';
  let sheetCalls=0;
  const auditActions:string[]=[];
  const app=createTlcApiApp({
    config:{isProduction:true,resolvedAllowedOrigins:[]},
    authService:{verifyAccessToken:async(token:string)=>token==='staff'?
      {id:'staff-id',name:'Authorized staff',email:'staff@example.invalid',role:'Super Administrator',status:'Active',tokenVerified:true}:null},
    db:{isConfigured:()=>true,listProperties:async()=>[...rows.values()],listProjects:async()=>[project],
      listCentralMedia:async()=>[], getPropertyByIdOrCode:async(id:string)=>rows.get(id)??null,
      createPropertyWithAudit:async(item:PropertyItem,audit:{action:string})=>{
        if ([...rows.values()].some(p=>p.propertyCode===item.propertyCode)) return null;
        auditActions.push(audit.action); rows.set(item.id,structuredClone(item)); return rows.get(item.id);
      },
      commitPropertyChange:async(_old:PropertyItem,item:PropertyItem,audit:{action:string})=>{
        auditActions.push(audit.action);rows.set(item.id,structuredClone(item));return rows.get(item.id);
      }},
    masterSheet:{confirmedInventoryCodes:async()=>{sheetCalls++;throw Error('unexpected Sheets call');}}
  } as unknown as TlcServerDeps);
  const server=app.listen(0,'127.0.0.1');
  try {
    await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const address=server.address();if(!address||typeof address==='string')throw Error('No listener');
    const base='http://127.0.0.1:'+address.port;
    const write=(path:string,method:string,data:unknown,publish=false)=>fetch(base+path,{method,
      headers:{'Content-Type':'application/json',Authorization:'Bearer staff',...(publish?{'X-TLC-Publish':'1'}:{})},body:JSON.stringify(data)});
    const create={...row,projectId:project.id,projectName:project.officialName,location:project.locality,
      propertyCode:'FIXTURE-CORE-ONE',ownerName:'Private source',ownerPhone:'9999900000',unitNumber:'PRIVATE-UNIT',
      verificationStatus:VerificationStatus.PENDING,approvalStatus:'Draft',availabilityStatus:AvailabilityStatus.NOT_CONFIRMED,
      mediaItems:[{id:'photo-1',url:png,scope:'UNIT',category:'Actual Office Interiors',propertyCode:'FIXTURE-CORE-ONE',
      projectId:project.id,approvedForPublic:true,approvalStatus:'Approved',watermarked:false,addedAt:'2026-12-19'}]};
    assert.equal((await write('/api/properties','POST',{...create,projectId:'unknown'})).status,409);
    assert.equal((await write('/api/properties','POST',{...create,mediaItems:[{...create.mediaItems[0],propertyId:'other-listing'}]})).status,422);
    const created=await write('/api/properties','POST',create);
    assert.equal(created.status,201); const saved=(await created.json()).item;
    assert.equal(saved.projectId,project.id);assert.equal(saved.mediaItems[0].propertyId,saved.id);
    assert.equal((await fetch(base+'/api/properties/public').then(r=>r.json())).count,0);
    const photo='/api/public/photos/'+saved.id+'/photo-1';
    assert.equal((await fetch(base+photo)).status,404);
    const states={verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',availabilityStatus:AvailabilityStatus.AVAILABLE};
    const noPhoto=await write('/api/properties/'+saved.id,'PATCH',{...states,mediaItems:[]},true);
    assert.equal(noPhoto.status,200);
    assert.equal(rows.get(saved.id)?.approvalStatus,'Approved');
    assert.equal((await write('/api/properties/'+saved.id,'PATCH',{...states,mediaItems:create.mediaItems},true)).status,200);
    const publicResult=await fetch(base+'/api/properties/public').then(r=>r.json());
    assert.equal(publicResult.count,1);assert.equal(publicResult.items[0].images[0],photo);
    assert.equal(publicResult.items[0].ownerPhone,'');assert.equal(publicResult.items[0].unitNumber,'');
    assert.equal((await fetch(base+photo)).headers.get('content-type'),'image/png');
    const detail=await fetch(base+'/api/public/properties/'+saved.id,{headers:{Authorization:'Bearer staff'}});
    assert.equal(detail.status,200);assert.equal((await detail.json()).project.id,project.id);
    assert.equal((await write('/api/properties/'+saved.id,'PATCH',{location:'Wrong locality'})).status,409);
    assert.equal((await write('/api/properties/'+saved.id,'PATCH',{priceOrRent:45000})).status,200);
    assert.equal(rows.get(saved.id)?.rent,45000);
    assert.equal((await write('/api/properties/'+saved.id,'PATCH',{mediaItems:[{...create.mediaItems[0],id:'photo-2',propertyId:saved.id}]})).status,200);
    assert.equal((await fetch(base+photo)).status,404);
    assert.equal((await fetch(base+'/api/public/photos/'+saved.id+'/photo-2')).status,200);
    assert.equal((await write('/api/properties/'+saved.id,'PATCH',{mediaItems:[]})).status,200);
    assert.equal(rows.get(saved.id)?.approvalStatus,'Approved');
    assert.equal((await fetch(base+'/api/public/photos/'+saved.id+'/photo-2')).status,404);
    assert.equal((await write('/api/properties/'+saved.id,'PATCH',{...states,mediaItems:[{...create.mediaItems[0],id:'photo-2',propertyId:saved.id}]},true)).status,200);
    assert.equal((await write('/api/properties/'+saved.id,'PATCH',{availabilityStatus:AvailabilityStatus.WITHDRAWN})).status,200);
    assert.equal((await fetch(base+'/api/properties/public').then(r=>r.json())).count,0);
    assert.equal((await fetch(base+'/api/public/photos/'+saved.id+'/photo-2')).status,404);
    assert.equal(rows.get(saved.id)?.databasePublicationApprovedAt,undefined);
    assert.equal((await write('/api/properties/'+saved.id,'PATCH',{availabilityStatus:AvailabilityStatus.AVAILABLE})).status,200);
    assert.ok(rows.get(saved.id)?.databasePublicationApprovedAt);
    assert.equal(rows.size,1);assert.equal(auditActions.length,9);assert.equal(sheetCalls,0);
  } finally {
    if(original===undefined)delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;else process.env.TLC_DATABASE_PROPERTY_AUTHORITY=original;
    server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});

test('historical recovery requires separate trusted receipt, preserves new listing photo rule and rejects blocked rows',()=>{
  const legacy={...row,mediaItems:[],verifiedBy:'',lastVerifiedDate:'',unitNumber:'101'};
  const evidence=(payload:PropertyItem,recovery_approved=true)=>({payload,recovery_approved});
  assert.equal(historicalRecoveryReady(legacy),true);
  assert.equal(databasePublicEligible(legacy),false);
  assert.equal(stampDatabaseApproval({...legacy},'Staff'),true);
  assert.deepEqual(databasePublicRowsWithHistoricalRecovery([evidence(legacy,false)]),[]);
  assert.deepEqual(databasePublicRowsWithHistoricalRecovery([evidence({...legacy,recovery_approved:true} as PropertyItem,false)]),[]);
  assert.deepEqual(databasePublicRowsWithHistoricalRecovery([evidence(legacy)]),[legacy]);
  for (const patch of [{ownerPhone:''},{availabilityStatus:AvailabilityStatus.WITHDRAWN},
    {archiveStatus:ArchiveStatus.ARCHIVED},{approvalStatus:'Pending Review' as const},
    {sourceMissingFromMasterSheet:true},{builtUpAreaSqFt:0},{priceOrRent:0},
    {verificationStatus:VerificationStatus.PENDING},{portfolio:'Residential' as const}]) {
    assert.deepEqual(databasePublicRowsWithHistoricalRecovery([evidence({...legacy,...patch})]),[]);
  }
  assert.deepEqual(databasePublicRowsWithHistoricalRecovery([
    evidence(legacy),evidence({...legacy,id:'conflict',propertyCode:'CP-2'},false)
  ]),[]);
  assert.deepEqual(databasePublicRowsWithHistoricalRecovery([
    evidence(legacy),evidence({...legacy,id:'conflict',propertyCode:' cp-1 '},false)
  ]),[]);
  assert.equal(databasePublicRowsWithHistoricalRecovery([evidence(approved(),false)]).length,1);
  // Trusted restore provenance must bind the original payload; no second approval receipt.
  for (const fragment of ['INVENTORY_RECOVERY_RESTORE', 'originalPayloadDigest','p.property_code','system:inventory-recovery','md5(p.payload::text)']) {
    assert.ok(historicalRecoveryPublicationRowsSql.includes(fragment));
  }
  assert.ok(!historicalRecoveryPublicationRowsSql.includes('INVENTORY_RECOVERY_PUBLICATION_APPROVED'));
});

test('historical publication feed and authenticated details share eligibility and protect confidential fields',async()=>{
  const original=process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY='1';
  const legacy={...row,mediaItems:[],images:['https://fixture.invalid/private-original'],unitNumber:'PRIVATE-UNIT',
    ownerName:'PRIVATE-CONTACT',ownerPhone:'9999900000',verifiedBy:'',lastVerifiedDate:'',priceMode:'on-request'} as PropertyItem;
  let receipt=true;
  const rows=[legacy,{...legacy,id:'other',propertyCode:'CP-2',unitNumber:'DISTINCT'}];
  const app=createTlcApiApp({
    config:{isProduction:true,isVercel:false,resolvedAllowedOrigins:[]},
    authService:{verifyAccessToken:async()=>({id:'staff',email:'staff@example.invalid',name:'Staff',role:'Super Administrator',status:'Active',tokenVerified:true})},
    db:{isConfigured:()=>true,listProperties:async()=>rows,listDatabasePublicationRows:async()=>rows.map(payload=>({payload,recovery_approved:receipt && payload.id===legacy.id})),listCentralMedia:async()=>[],listProjects:async()=>[]},
    masterSheet:{confirmedInventoryCodes:async()=>{throw Error('must not use Sheets at runtime');}}
  } as unknown as TlcServerDeps);
  const server=app.listen(0,'127.0.0.1');
  try {
    await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const address=server.address();if(!address||typeof address==='string')throw Error('No test listener');
    const url='http://127.0.0.1:'+address.port;
    const feed=await fetch(url+'/api/properties/public').then(r=>r.json());
    assert.equal(feed.count,1);
    const item=feed.items[0];assert.equal(item.id,legacy.id);
    assert.equal(item.ownerPhone,'');assert.equal(item.unitNumber,'');
    assert.equal(item.priceOrRent,null);assert.deepEqual(item.images,[]);
    assert.equal(item.recovery_approved,undefined);assert.equal(item.databasePublicationApprovedAt,undefined);
    const detail=await fetch(url+'/api/public/properties/'+legacy.id,{headers:{Authorization:'Bearer staff'}});
    assert.equal(detail.status,200);
    receipt=false;
    assert.equal((await fetch(url+'/api/properties/public').then(r=>r.json())).count,0);
    assert.equal((await fetch(url+'/api/public/properties/'+legacy.id,{headers:{Authorization:'Bearer staff'}})).status,404);
  } finally {
    if(original===undefined)delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;else process.env.TLC_DATABASE_PROPERTY_AUTHORITY=original;
    server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcileDeveloperLeads, evaluateDeveloperVisitAcknowledgement } from '../server/developerSalesEvidence.ts';
import { evaluateAcquisitionMilestones } from '../server/developerSalesPolicy.ts';
import type { ReconciliationRow } from '../server/developerSalesEvidence.ts';

const link = { project: {id:'p1',developerId:'d1',division:'Commercial' as const,verificationStatus:'Developer Verified' as const}, approved:true, developerAssociationVerified:true };
const enquiry = {id:'e1',kind:'Site Visit' as const,projectId:'p1',contactConsent:true,contactConsentAt:'2026-12-01T10:00:00Z',contactConsentVersion:'tlc-enquiry-contact-v1'};
const row = (id='e1', key='opaque-key'): ReconciliationRow => ({
  enquiry:{...enquiry,id}, decision:{enquiryId:id,scopeId:'scope-fixture',disposition:'qualify',canonicalLeadKey:key,genuineVerified:true,tlcAttributionVerified:true,link}
});
const reconcile = (rows: ReconciliationRow[], approvedScopeId: string | null='scope-fixture', populationComplete=true) =>
  reconcileDeveloperLeads({rows,approvedScopeId,populationComplete});

test('same enquiry retry and distinct enquiries with same canonical lead count once', () => {
  const r = reconcile([row(),row(),row('e2')]);
  assert.equal(r.leads.length,1);
  assert.equal(r.leadPopulationComplete,true);
});
test('scope stays undefined and incomplete snapshots cannot report a milestone', () => {
  assert.equal(reconcile([row()],null).leadPopulationComplete,false);
  const r = reconcile([row()], 'scope-fixture',false);
  const result = evaluateAcquisitionMilestones({brokers:[],brokerPopulationComplete:false,approvedLeadScopeId:'scope-fixture',...r});
  assert.equal(result.developerLeads.count,null);
});
test('conflicting canonical decisions on same enquiry fail closed', () => {
  const r = reconcile([row(),row('e1','different')]);
  assert.equal(r.leads.length,0);
  assert.equal(r.unresolvedEnquiries,1);
  assert.equal(r.leadPopulationComplete,false);
});
test('missing, mismatched or unverified evidence cannot qualify', () => {
  const base = row(); const decision = {...base.decision!,disposition:'qualify' as const,canonicalLeadKey:'opaque-key',link,genuineVerified:true,tlcAttributionVerified:true};
  for (const candidate of [null,{...decision,enquiryId:'other'},{...decision,scopeId:'other'},{...decision,genuineVerified:false},{...decision,tlcAttributionVerified:false}]) {
    const r = reconcile([{...base,decision:candidate}]);
    assert.equal(r.leads.length,0); assert.equal(r.leadPopulationComplete,false);
  }
});
test('consent, commercial verification, approval and property linkage are mandatory', () => {
  const base = row(); const decision = {...base.decision!,disposition:'qualify' as const,canonicalLeadKey:'opaque-key',link,genuineVerified:true,tlcAttributionVerified:true};
  for (const candidate of [
    {...base,enquiry:{...enquiry,contactConsent:false}},
    {...base,enquiry:{...enquiry,contactConsentAt:'invalid'}},
    {...base,decision:{...decision,link:{...link,approved:false}}},
    {...base,decision:{...decision,link:{...link,developerAssociationVerified:false}}},
    {...base,decision:{...decision,link:{...link,project:{...link.project,division:'Residential' as const}}}},
    {...base,decision:{...decision,link:{...link,project:{...link.project,verificationStatus:'Portal Listed' as const}}}},
    {...base,enquiry:{...enquiry,propertyId:'unit1'}},
    {...base,enquiry:{...enquiry,propertyId:'unit1'},decision:{...decision,link:{...link,property:{id:'unit1',projectId:'wrong',portfolio:'Commercial' as const}}}}
  ]) assert.equal(reconcile([candidate]).leadPopulationComplete,false);
  const validUnit = {...base,enquiry:{...enquiry,propertyId:'unit1'},decision:{...decision,link:{...link,property:{id:'unit1',projectId:'p1',portfolio:'Commercial' as const}}}};
  assert.equal(reconcile([validUnit]).leads.length,1);
});
test('explicit scoped exclusions are resolved but conflicts are not', () => {
  const excluded: ReconciliationRow = {enquiry,decision:{enquiryId:'e1',scopeId:'scope-fixture',disposition:'exclude'}};
  assert.equal(reconcile([excluded]).leadPopulationComplete,true);
  assert.equal(reconcile([excluded]).leads.length,0);
  assert.equal(reconcile([excluded,row()]).leadPopulationComplete,false);
});

const visit = {id:'visit1',enquiryId:'e1',projectId:'p1',developerId:'d1',registeredAt:'2026-12-01T11:00:00Z',registrationVerified:true,tlcAttributionVerified:true,attendanceVerified:true,attendedAt:'2026-12-02T11:00:00Z'};
const fixture = { principal:{id:'acct1',role:'Developer' as any,status:'Active' as const,tokenVerified:true as const},
 membership:{accountId:'acct1',developerId:'d1',projectId:'p1',verified:true,active:true},enquiry,link,visit,now:'2026-12-03T00:00:00Z'};
test('authorized recorded visit yields stable acknowledgement key but never brokerage entitlement', () => {
  const result = evaluateDeveloperVisitAcknowledgement(fixture);
  assert.deepEqual(result,{allowed:true,acknowledgementKey:'visit1',brokerageEligibility:'Not determined'});
  assert.deepEqual(evaluateDeveloperVisitAcknowledgement(fixture),result);
});
test('cross-account, cross-project, wrong role and revoked membership are denied', () => {
  for(const x of [
    {...fixture,principal:{...fixture.principal,id:'acct2'}},
    {...fixture,principal:{...fixture.principal,role:'Property Owner' as any}},
    {...fixture,principal:{...fixture.principal,status:'Suspended' as const}},
    {...fixture,membership:{...fixture.membership,verified:false}},
    {...fixture,membership:{...fixture.membership,active:false}},
    {...fixture,membership:{...fixture.membership,projectId:'p2'}},
    {...fixture,membership:{...fixture.membership,developerId:'d2'}},
    {...fixture,visit:{...visit,enquiryId:'e2'}}
  ]) assert.deepEqual(evaluateDeveloperVisitAcknowledgement(x),{allowed:false,acknowledgementKey:null,brokerageEligibility:'Not determined'});
});
test('scheduled requests, unverified attendance and invalid chronology cannot acknowledge', () => {
  for(const x of [
    {...fixture,enquiry:{...enquiry,kind:'Property Enquiry' as const}},
    {...fixture,visit:{...visit,attendanceVerified:false}},
    {...fixture,visit:{...visit,registrationVerified:false}},
    {...fixture,visit:{...visit,tlcAttributionVerified:false}},
    {...fixture,visit:{...visit,attendedAt:'2026-12-01T09:00:00Z'}},
    {...fixture,visit:{...visit,attendedAt:'2026-12-04T09:00:00Z'}},
    {...fixture,enquiry:{...enquiry,contactConsent:false}}
  ]) assert.equal(evaluateDeveloperVisitAcknowledgement(x).allowed,false);
});

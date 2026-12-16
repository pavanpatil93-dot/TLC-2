import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSubmitEnquiry, validEnquiryInput } from '../server/enquiryIngressPolicy.ts';
const active = {id:'synthetic',tokenVerified:true,status:'Active'};
for (const role of ['Registered Client','Property Owner','Broker','Developer','Admin','Super Administrator','Sales Executive','Inventory Manager','Commercial Manager','Residential Manager']) {
  test(`active ${role} can submit`,()=>assert.equal(canSubmitEnquiry({...active,role}),true));
  test(`inactive or unverified ${role} denied`,()=>{
    for (const status of ['Pending Approval','Suspended',undefined]) assert.equal(canSubmitEnquiry({...active,role,status}),false);
    assert.equal(canSubmitEnquiry({...active,role,tokenVerified:false}),false);
  });
}
test('guest, read-only, unknown role, missing account and no principal denied',()=>{
  for(const role of ['Guest Visitor','Read-Only','super_admin','',undefined]) assert.equal(canSubmitEnquiry({...active,role}),false);
  assert.equal(canSubmitEnquiry({...active,role:'Admin',id:''}),false);
  assert.equal(canSubmitEnquiry(null),false);
});
const base={propertyId:'prop-1',message:'Office enquiry',contactConsent:true};
for (const kind of ['Property Enquiry','Site Visit','Co-Brokerage']) test(`authenticated ${kind} accepted`,()=>assert.equal(validEnquiryInput({...base,kind},false),true));
test('malformed request payloads rejected',()=>{
  for(const body of [null,[],1,'bad',{}, {...base,propertyId:123},{...base,message:{}},{...base,kind:'Other'},{...base,preferredDate:[]},{...base,refToken:42},{...base,message:'x'.repeat(4001)}]) assert.equal(validEnquiryInput(body,false),false);
});
test('required property or project and message',()=>{
  assert.equal(validEnquiryInput({projectId:'p',message:'hello'},false),true);
  assert.equal(validEnquiryInput({propertyId:' ',message:'hello'},false),false);
  assert.equal(validEnquiryInput({propertyId:'p',message:' '},false),false);
});
test('share link needs real target; optional message; unsupported kind rejected',()=>{
  assert.equal(validEnquiryInput({propertyCode:'ABC',kind:'Site Visit'},true),true);
  assert.equal(validEnquiryInput({projectId:'p'},true),true);
  assert.equal(validEnquiryInput({projectName:'Forged'},true),false);
  assert.equal(validEnquiryInput({propertyCode:'ABC',kind:'Co-Brokerage'},true),false);
  assert.equal(validEnquiryInput({propertyCode:[]},true),false);
});

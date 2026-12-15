// Pure classifier: no cookies, storage, network or raw URL output.
// Campaign identifiers must come from a trusted server registry.
export type LeadChannel='organic-search'|'paid-search'|'social'|'whatsapp'|'email'|'referral'|'broker-link'|'direct-or-unknown';
export type MarketingSource='google'|'bing'|'instagram'|'facebook'|'linkedin'|'whatsapp'|'newsletter'|'other'|'direct'|'broker';
export interface CampaignDefinition {id:string;source:MarketingSource;medium:string}
export interface Attribution {channel:LeadChannel;source:MarketingSource;campaignId?:string}
export interface AttributionInput {search:string;referrer:string;privacyOptOut:boolean;staff:boolean;verifiedBrokerReferral:boolean}
const sources=new Set(['google','bing','instagram','facebook','linkedin','whatsapp','newsletter']);
const media=new Set(['organic','cpc','paid-search','social','paid-social','messaging','email','referral']);
const token=/^[a-z][a-z0-9_-]{0,39}$/;
function single(p:URLSearchParams,k:string){const v=p.getAll(k);return v.length===1&&token.test(v[0])?v[0]:'';}
function referrerSource(raw:string):MarketingSource{
  try{
    const u=new URL(raw);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return 'direct';
    const host=u.hostname.toLowerCase();
    if(['theleasingcompany.in','www.theleasingcompany.in'].includes(host))return 'direct';
    if(['google.com','www.google.com','google.co.in','www.google.co.in'].includes(host))return 'google';
    if(['bing.com','www.bing.com'].includes(host))return 'bing';
    if(['instagram.com','www.instagram.com','l.instagram.com'].includes(host))return 'instagram';
    if(['facebook.com','www.facebook.com','l.facebook.com','m.facebook.com'].includes(host))return 'facebook';
    if(['linkedin.com','www.linkedin.com'].includes(host))return 'linkedin';
    if(['wa.me','whatsapp.com','api.whatsapp.com','web.whatsapp.com'].includes(host))return 'whatsapp';
    return 'other';
  }catch{return 'direct';}
}
function channel(s:MarketingSource,m:string):LeadChannel{
  if(s==='google'||s==='bing')return ['cpc','paid-search'].includes(m)?'paid-search':'organic-search';
  if(['instagram','facebook','linkedin'].includes(s))return 'social';
  if(s==='whatsapp')return 'whatsapp';
  if(s==='newsletter'&&m==='email')return 'email';
  return s==='direct'?'direct-or-unknown':'referral';
}
export function classifyAttribution(input:AttributionInput,registry:readonly CampaignDefinition[]):Attribution|null{
  if(input.privacyOptOut||input.staff)return null;
  if(input.verifiedBrokerReferral)return {channel:'broker-link',source:'broker'};
  const p=new URLSearchParams(input.search.length<=4096?input.search:'');
  const source=single(p,'utm_source'),medium=single(p,'utm_medium'),id=single(p,'utm_campaign');
  const matches=registry.filter(r=>r.id===id&&token.test(r.id)&&sources.has(r.source)&&media.has(r.medium));
  if(matches.length===1&&matches[0].source===source&&matches[0].medium===medium){
    const c=matches[0];return {channel:channel(c.source,c.medium),source:c.source,campaignId:c.id};
  }
  const ref=referrerSource(input.referrer);
  return {channel:channel(ref,''),source:ref};
}
// Marketing consent is independent of enquiry submission and broker entitlement.
// Caller must independently verify broker referral and consent server-side.
export function attributionForLead(input:AttributionInput,registry:readonly CampaignDefinition[],consent:boolean):Attribution|null{
  return consent===true?classifyAttribution(input,registry):null;
}

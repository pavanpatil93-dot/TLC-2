import type {CampaignDefinition,MarketingSource} from './marketingAttribution.js';

export interface CampaignRecord extends CampaignDefinition {
  state:'Active'|'Paused'|'Retired';
  version:number;
  startsAt:string;
  endsAt:string;
}
export interface CampaignSnapshot {
  complete:boolean;
  revision:string;
  records:readonly CampaignRecord[];
}
export interface CampaignRepository {
  // Server-owned configuration or persisted registry; never browser payload.
  readCampaignSnapshot():Promise<CampaignSnapshot>;
}
const pairs:Partial<Record<MarketingSource,readonly string[]>>={
  google:['organic','cpc','paid-search'],bing:['organic','cpc','paid-search'],
  instagram:['social','paid-social'],facebook:['social','paid-social'],linkedin:['social','paid-social'],
  whatsapp:['messaging'],newsletter:['email']
};
const idPattern=/^[a-z][a-z0-9_-]{0,39}$/;
export function activeCampaigns(snapshot:CampaignSnapshot,now:Date):CampaignDefinition[]{
  if(!snapshot.complete||!snapshot.revision.trim()||!Number.isFinite(now.getTime())) throw Error('registry_unavailable');
  const seen=new Set<string>();
  const result:CampaignDefinition[]=[];
  for(const r of snapshot.records){
    if(!idPattern.test(r.id)||seen.has(r.id))throw Error('invalid_registry_identity');
    seen.add(r.id);
    const start=Date.parse(r.startsAt),end=Date.parse(r.endsAt);
    if(!Number.isSafeInteger(r.version)||r.version<1||!pairs[r.source]?.includes(r.medium)||
       !['Active','Paused','Retired'].includes(r.state)||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)
      throw Error('invalid_registry_record');
    if(r.state==='Active'&&start<=now.getTime()&&now.getTime()<end)result.push({id:r.id,source:r.source,medium:r.medium});
  }
  return result;
}
export interface PublicCampaignTarget {
  path:string;
  eligible:boolean;
}
export interface PublicTargetRepository {
  // Must resolve the exact public canonical target using current publication policy.
  resolveCanonicalTarget(path:string):Promise<PublicCampaignTarget|null>;
}
export async function generateCampaignLink(registry:CampaignRepository,targets:PublicTargetRepository,campaignId:string,path:string,now:Date):Promise<string>{
  const campaign=activeCampaigns(await registry.readCampaignSnapshot(),now).find(r=>r.id===campaignId);
  if(!campaign)throw Error('campaign_unavailable');
  if(!/^\/(?:$|(?:properties|projects)(?:\/[a-zA-Z0-9][a-zA-Z0-9_-]{0,119})?$|locations(?:\/[a-z0-9][a-z0-9-]{0,119})?$)/.test(path))throw Error('invalid_target');
  const target=await targets.resolveCanonicalTarget(path);
  if(!target||target.eligible!==true||target.path!==path)throw Error('target_unavailable');
  const url=new URL(path,'https://www.theleasingcompany.in');
  url.searchParams.set('utm_source',campaign.source);
  url.searchParams.set('utm_medium',campaign.medium);
  url.searchParams.set('utm_campaign',campaign.id);
  return url.toString();
}

import {activeCampaigns,type CampaignRecord} from './marketingCampaignRegistry.js';
export type CampaignCommand={kind:'create';id:string;source:CampaignRecord['source'];medium:string;startsAt:string;endsAt:string;expectedVersion:0;eventId:string}|{kind:'pause'|'retire';id:string;expectedVersion:number;eventId:string};
export interface CampaignActor {accountId:string;active:boolean;canManageCommercialCampaigns:boolean}
export interface CampaignHistory {eventId:string;actorAccountId:string;effectiveAt:string;previous:CampaignRecord|null;current:CampaignRecord}
export interface CampaignAdminTransaction {
  verifyActor(id:string):Promise<CampaignActor|null>;
  lockCampaign(id:string):Promise<CampaignRecord|null>;
  eventExists(id:string):Promise<boolean>;
  // Unique campaign ID on creation, exact version CAS on change.
  persistVersion(previous:CampaignRecord|null,current:CampaignRecord):Promise<boolean>;
  appendHistory(event:CampaignHistory):Promise<void>;
}
export interface CampaignAdminRepository {transaction<T>(fn:(tx:CampaignAdminTransaction)=>Promise<T>):Promise<T>}
const id=/^[a-z][a-z0-9_-]{0,39}$/;
const event=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
export async function manageCampaign(repo:CampaignAdminRepository,cmd:CampaignCommand,authenticatedId:string,now:Date){
  if(!id.test(cmd.id)||!event.test(cmd.eventId)||!event.test(authenticatedId)||!Number.isFinite(now.getTime())||!Number.isSafeInteger(cmd.expectedVersion)||cmd.expectedVersion<0||!['create','pause','retire'].includes(cmd.kind))throw Error('invalid_command');
  return repo.transaction(async tx=>{
    const actor=await tx.verifyActor(authenticatedId);
    if(!actor||actor.accountId!==authenticatedId||actor.active!==true||actor.canManageCommercialCampaigns!==true)throw Error('unauthorized');
    const previous=await tx.lockCampaign(cmd.id);
    if(await tx.eventExists(cmd.eventId))throw Error('duplicate_event');
    let current:CampaignRecord;
    if(cmd.kind==='create'){
      if(previous||cmd.expectedVersion!==0)throw Error('campaign_exists');
      current={id:cmd.id,source:cmd.source,medium:cmd.medium,startsAt:cmd.startsAt,endsAt:cmd.endsAt,state:'Active',version:1};
    }else{
      if(!previous||previous.id!==cmd.id||previous.version!==cmd.expectedVersion)throw Error('stale_version');
      if(previous.state==='Retired'||(cmd.kind==='pause'&&previous.state!=='Active'))throw Error('invalid_transition');
      current={...previous,state:cmd.kind==='pause'?'Paused':'Retired',version:previous.version+1};
    }
    activeCampaigns({complete:true,revision:'validation',records:[current]},now);
    if(!await tx.persistVersion(previous,current))throw Error('cas_failed');
    await tx.appendHistory({eventId:cmd.eventId,actorAccountId:actor.accountId,effectiveAt:now.toISOString(),previous,current});
    return current;
  });
}

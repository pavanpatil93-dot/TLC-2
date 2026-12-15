import {Router,type Request} from 'express';
import {readCampaignReport,type CampaignReportRepository,type CampaignReport} from './marketingCampaignReport.js';
export interface MarketingReportActor {accountId:string;active:boolean;tokenVerified:boolean;canViewCommercialMarketing:boolean}
export interface ReportHttpDependencies {
  resolveActor(req:Request):Promise<MarketingReportActor|null>;
  repositoryFor(actor:MarketingReportActor):Promise<CampaignReportRepository>;
  // Server-derived durable pending withdrawal check; incomplete means unsafe.
  withdrawalState(actor:MarketingReportActor):Promise<'clear'|'pending'|'unavailable'>;
  now():Date;
}
const channels=new Set(['organic-search','paid-search','social','whatsapp','email','referral','broker-link','direct-or-unknown']);
const monthPattern=/^20\d{2}-(0[1-9]|1[0-2])$/;
const id=/^[a-z][a-z0-9_-]{0,39}$/;
const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
// Explicit allowlist serialization protects dashboard even if a DTO gains fields.
export function safeDashboardReport(input:CampaignReport,month:string,now:Date):CampaignReport{
  if(input.status==='suppressed')return {status:'suppressed'};
  if(input.status!=='available'||input.month!==month||!monthPattern.test(month)||!count(input.conversions)|| (input.conversions>0&&input.conversions<5))return {status:'unavailable'};
  const at=Date.parse(input.observedAt),time=now.getTime();
  if(!Number.isFinite(at)||!Number.isFinite(time)||at>time||time-at>900000)return {status:'unavailable'};
  if(input.campaigns===null)return input.conversions>=5?{status:'available',month,observedAt:new Date(at).toISOString(),conversions:input.conversions,campaigns:null}:{status:'unavailable'};
  if(!Array.isArray(input.campaigns))return {status:'unavailable'};
  const seen=new Set<string>();let sum=0;
  const rows: {campaignId:string|null;channel:import('./marketingAttribution.js').LeadChannel;conversions:number}[]=[];
  for(const r of input.campaigns){
    if(!r||!channels.has(r.channel)||!count(r.conversions)||r.conversions<5||(r.campaignId!==null&&(typeof r.campaignId!=='string'||!id.test(r.campaignId))))return {status:'unavailable'};
    const key=JSON.stringify([r.campaignId,r.channel]);if(seen.has(key))return {status:'unavailable'};seen.add(key);
    sum+=r.conversions;rows.push({campaignId:r.campaignId,channel:r.channel,conversions:r.conversions});
  }
  if(sum!==input.conversions)return {status:'unavailable'};
  return {status:'available',month,observedAt:new Date(at).toISOString(),conversions:sum,campaigns:rows};
}
// Isolated router: not mounted in the application. Authentication supplied by DEV1.
export function createMarketingReportRouter(deps:ReportHttpDependencies){
  const router=Router();
  router.get('/campaign-report',async(req,res)=>{
    res.set('Cache-Control','private, no-store, max-age=0');res.set('X-Robots-Tag','noindex, nofollow');res.set('Vary','Authorization, Cookie');
    try{
      const actor=await deps.resolveActor(req);
      if(!actor||actor.tokenVerified!==true){res.status(401).json({status:'unavailable'});return;}
      if(actor.active!==true||actor.canViewCommercialMarketing!==true||!actor.accountId){res.status(403).json({status:'unavailable'});return;}
      if(Object.keys(req.query).length!==1||typeof req.query.month!=='string'||!monthPattern.test(req.query.month)){res.status(400).json({status:'unavailable'});return;}
      const month=req.query.month,now=deps.now();
      if(await deps.withdrawalState(actor)!=='clear'){res.status(503).json({status:'unavailable'});return;}
      const report=await readCampaignReport(await deps.repositoryFor(actor),actor,month,now);
      // Recheck before response; adapter must guarantee authoritative current-consent snapshot.
      if(await deps.withdrawalState(actor)!=='clear'){res.status(503).json({status:'unavailable'});return;}
      const safe=safeDashboardReport(report,month,now);
      res.status(safe.status==='unavailable'?503:200).json(safe);
    }catch{res.status(503).json({status:'unavailable'});}
  });return router;
}

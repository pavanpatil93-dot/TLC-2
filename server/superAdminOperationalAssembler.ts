import { UserRole, type PropertyItem } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import { buildOperationalInventoryReport, type InventorySnapshot } from './superAdminInventoryMetrics.js';
import { buildDailyOperationalActions, type OperationalSource, type FollowUpLead,
  type ScheduledVisit, type NegotiationRecord, type ReceivableRecord } from './superAdminDailyActions.js';

type SourceKind = 'inventory'|'follow-up'|'visit'|'negotiation'|'receivable';
type Scope = Readonly<{ actorId:string; segment:'Commercial'; coverage:'commercial-management' }>;
type UnavailableReason = 'not-loaded'|'read-failed'|'incomplete-scope';
type Snapshot<T,K extends SourceKind> =
  | { state:'complete'; source:K; authority:'canonical-repository'; scope:Scope;
      observedAt:string; records:readonly T[] }
  | { state:'partial'|'unavailable'; reason:UnavailableReason };
type Evidence = { recordId:string; version:number; evidenceId:string };
export type CanonicalFollowUp = FollowUpLead & { taskVersion:number; taskState:'Open'|'Completed'|'Cancelled'; taskEvidence:Evidence };
export type CanonicalNegotiation = NegotiationRecord & { negotiationVersion:number; negotiationEvidence:Evidence };
export type CanonicalVisit = ScheduledVisit & {
  scheduleVersion:number;
  confirmation?:Evidence & { kind:'confirmed-appointment'; confirmedAt:string };
};
export type CanonicalReceivable = ReceivableRecord & {
  ledgerVersion:number;
  reconciliation?:Evidence & { kind:'invoice-reconciliation'; reconciledAt:string };
};
/**
 * Trusted server-side ports, not browser DTOs or a permission grant. Each reader must
 * enforce scope in the repository query, use persisted canonical IDs, and attest
 * completeness only after all pages/rows are read consistently. No seed/local data.
 * The attestation cannot itself prove a real adapter's authorization or durability.
 */
export interface OperationalSourceReader {
  readInventory?(scope:Scope):Promise<Snapshot<PropertyItem,'inventory'>>;
  readFollowUps?(scope:Scope):Promise<Snapshot<CanonicalFollowUp,'follow-up'>>;
  readVisits?(scope:Scope):Promise<Snapshot<CanonicalVisit,'visit'>>;
  readNegotiations?(scope:Scope):Promise<Snapshot<CanonicalNegotiation,'negotiation'>>;
  readReceivables?(scope:Scope):Promise<Snapshot<CanonicalReceivable,'receivable'>>;
}
const idPattern=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const managementRoles=new Set([UserRole.SUPER_ADMIN,UserRole.ADMIN,UserRole.COMMERCIAL_MANAGER]);
const financeRoles=new Set([UserRole.SUPER_ADMIN,UserRole.ADMIN]);
const reserved=/^(?:PUBLIC[-_ ]WEB|PUBLIC|GUEST|ANONYMOUS|UNKNOWN|REF(?:[:_-].*)?)$/i;
const isId=(v:unknown):v is string=>typeof v==='string'&&idPattern.test(v)&&!reserved.test(v);
export function canReadOperationalSources(p:AuthenticatedPrincipal|null|undefined):boolean {
  return !!p && p.tokenVerified===true && p.status==='Active' && isId(p.id) &&
    managementRoles.has(p.role) && (p.division==='Commercial'||p.division==='All Businesses');
}
export class OperationalReadError extends Error {
  constructor(readonly code:'FORBIDDEN'|'INVALID_CLOCK',readonly statusCode:403|400){
    super(code==='FORBIDDEN'?'Operational dashboard access denied.':'Invalid operational report clock.');
  }
}
function instant(value:unknown):number|null {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return null;
  const n=Date.parse(value);return Number.isFinite(n)?n:null;
}
function evidenceMatches(e:Evidence|undefined,id:string,version?:number):boolean {
  return !!e && e.recordId===id && isId(e.evidenceId) && Number.isSafeInteger(e.version) && e.version>0 &&
    (version===undefined||e.version===version);
}
type ReadResult<T> = OperationalSource<T>;
const missing=<T>(reason:UnavailableReason):ReadResult<T>=>({state:'unavailable',reason});
/** Independent read failure is isolated and raw exceptions never escape into reports. */
async function readSource<T,K extends SourceKind>(
  scope:Scope, kind:K, read:((scope:Scope)=>Promise<Snapshot<T,K>>)|undefined,
  now:number,maxAgeMs:number,observationClock:()=>Date,valid:(row:T,observedAt:number)=>boolean
):Promise<ReadResult<T>> {
  if(!read)return missing('not-loaded');
  try{
    const result=await read(scope);
    if(!result || result.state!=='complete'){
      const reason=result?.reason;
      return missing(reason==='not-loaded'||reason==='read-failed'||reason==='incomplete-scope'?reason:'incomplete-scope');
    }
    const observed=instant(result.observedAt);
    const completed=observationClock().getTime();
    if(result.source!==kind||result.authority!=='canonical-repository'||
       result.scope?.actorId!==scope.actorId||result.scope?.segment!=='Commercial'||
       result.scope?.coverage!=='commercial-management'||observed===null||!Number.isFinite(completed)||completed<now||observed>completed||
       completed-observed>maxAgeMs||!Array.isArray(result.records)||!result.records.every(row=>valid(row,observed)))
      return missing('incomplete-scope');
    const ids=new Set<string>();
    for(const row of result.records){
      const id=(row as {id:string}).id;
      if(ids.has(id))return missing('incomplete-scope');
      ids.add(id);
    }
    return {state:'complete',observedAt:result.observedAt,records:result.records};
  }catch{return missing('read-failed');}
}
const commercial=(row:{id:string;segment:string})=>!!row&&isId(row.id)&&row.segment==='Commercial';
const validEvidenceDate=(value:unknown,observed:number)=>{const n=instant(value);return n!==null&&n<=observed;};
function businessDate(now:Date):string{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const get=(type:string)=>parts.find(p=>p.type===type)?.value;
  return get('year')+'-'+get('month')+'-'+get('day');
}
/** Server-owned clock and policy options only. No caller-supplied scope, actor or date.
 * Finance is conservatively restricted to Admin/Super Admin until explicit delegated
 * financial authority is implemented. No DB writes, notifications, or raw rows returned. */
export async function assembleOperationalSources(
  reader:OperationalSourceReader,principal:AuthenticatedPrincipal|null|undefined,
  options:{now:Date;maxAgeMs?:number;horizonDays?:number;staleAfterDays?:number;observationClock?:()=>Date}
){
  if(!canReadOperationalSources(principal)||!principal)throw new OperationalReadError('FORBIDDEN',403);
  const now=options.now instanceof Date?options.now.getTime():NaN;
  const maxAgeMs=options.maxAgeMs??86400000;
  if(!Number.isFinite(now)||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<1||maxAgeMs>7*86400000||
    (options.horizonDays!==undefined&&(!Number.isSafeInteger(options.horizonDays)||options.horizonDays<0||options.horizonDays>90))||
    (options.staleAfterDays!==undefined&&(!Number.isSafeInteger(options.staleAfterDays)||options.staleAfterDays<1||options.staleAfterDays>3650)))
    throw new OperationalReadError('INVALID_CLOCK',400);
  const observationClock=options.observationClock??(()=>options.now);
  const scope:Scope=Object.freeze({actorId:principal.id,segment:'Commercial',coverage:'commercial-management'});
  const asOfDate=businessDate(options.now);
  const [inventory,followUps,visits,negotiations,receivables]=await Promise.all([
    readSource(scope,'inventory',reader.readInventory?.bind(reader),now,maxAgeMs,observationClock,row=>
      !!row&&isId(row.id)&&row.portfolio==='Commercial'),
    readSource(scope,'follow-up',reader.readFollowUps?.bind(reader),now,maxAgeMs,observationClock,row=>
      commercial(row)&&['Open','Completed','Cancelled'].includes(row.taskState)&&
      evidenceMatches(row.taskEvidence,row.id,row.taskVersion)&&Number.isSafeInteger(row.taskVersion)&&row.taskVersion>0),
    readSource(scope,'visit',reader.readVisits?.bind(reader),now,maxAgeMs,observationClock,(row,observed)=>
      commercial(row)&&Number.isSafeInteger(row.scheduleVersion)&&row.scheduleVersion>0&&
      (row.status!=='Confirmed'||(row.confirmation?.kind==='confirmed-appointment'&&
        evidenceMatches(row.confirmation,row.id,row.scheduleVersion)&&validEvidenceDate(row.confirmation.confirmedAt,observed)))),
    readSource(scope,'negotiation',reader.readNegotiations?.bind(reader),now,maxAgeMs,observationClock,row=>
      commercial(row)&&evidenceMatches(row.negotiationEvidence,row.id,row.negotiationVersion)&&
      Number.isSafeInteger(row.negotiationVersion)&&row.negotiationVersion>0),
    financeRoles.has(principal.role)
      ? readSource(scope,'receivable',reader.readReceivables?.bind(reader),now,maxAgeMs,observationClock,(row,observed)=>
          commercial(row)&&Number.isSafeInteger(row.ledgerVersion)&&row.ledgerVersion>0&&
          (row.evidence!=='reconciled-ledger'||(row.reconciliation?.kind==='invoice-reconciliation'&&
            evidenceMatches(row.reconciliation,row.id,row.ledgerVersion)&&validEvidenceDate(row.reconciliation.reconciledAt,observed))))
      : Promise.resolve(missing<CanonicalReceivable>('not-loaded'))
  ]);
  const inventoryReport=buildOperationalInventoryReport(inventory as InventorySnapshot,asOfDate,options.staleAfterDays);
  return {inventory:inventoryReport, daily:buildDailyOperationalActions({
    inventory:inventoryReport,followUps:followUps.state==='complete'
      ? {...followUps,records:followUps.records.filter(row=>row.taskState==='Open')}:followUps,
    visits,negotiations,receivables
  },asOfDate,options.horizonDays),
    financialAccess:financeRoles.has(principal.role)?'permitted' as const:'restricted' as const};
}

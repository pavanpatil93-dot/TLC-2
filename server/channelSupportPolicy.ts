/**
 * Developer channel-support authorization foundation. NOT mounted in production.
 * All facts must come from an authoritative server-side, transactionally
 * revalidated repository, never a request body, directory display name or email.
 * External representatives remain Developer accounts, never TLC staff.
 */
export type Capability='project.read'|'project.propose-update'|'lead.read'|'lead.contact'|'lead.register'|'visit.coordinate'|'visit.acknowledge'|'brokerage.status'|'brokerage.submit-evidence';
type Session={id:string;role:string;status:string;tokenVerified:boolean};
type Project={id:string;developerId:string;division:string;approved:boolean};
type Membership={accountId:string;developerId:string;projectId:string;active:boolean;capabilities:readonly Capability[]};
type Assignment={leadId:string;projectId:string;developerId:string;representativeId:string;active:boolean;brokerId:string};
type Consent={leadId:string;projectId:string;developerId:string;recipientId:string;active:boolean;contactAllowed:boolean;expiresAt:number};
type Scope={project:Project;membership:Membership;assignment?:Assignment;consent?:Consent};
const projectOnly=new Set<Capability>(['project.read','project.propose-update']);
const known=new Set<Capability>(['project.read','project.propose-update','lead.read','lead.contact','lead.register','visit.coordinate','visit.acknowledge','brokerage.status','brokerage.submit-evidence']);
const nonblank=(s:unknown):s is string=>typeof s==='string'&&s.trim()===s&&s.length>0;
export function channelSupportAccess(session:Session|null,scope:Scope|null,action:Capability,now:number):boolean{
 if(!session||!scope||session.tokenVerified!==true||session.role!=='Developer'||session.status!=='Active'||!nonblank(session.id)||!known.has(action)||!Number.isFinite(now))return false;
 const {project:p,membership:m,assignment:a,consent:c}=scope;
 if(!p||!m||!nonblank(p.id)||!nonblank(p.developerId)||p.division!=='Commercial'||p.approved!==true||m.active!==true||
    m.accountId!==session.id||m.projectId!==p.id||m.developerId!==p.developerId||!Array.isArray(m.capabilities)||!m.capabilities.includes(action))return false;
 if(projectOnly.has(action))return true;
 if(!a||!nonblank(a.leadId)||!nonblank(a.brokerId)||a.active!==true||a.projectId!==p.id||a.developerId!==p.developerId||a.representativeId!==session.id)return false;
 // Lead disclosure (including anonymized operational status) requires explicit
 // project/recipient-specific consent; TLC-only enquiry consent is insufficient.
 if(!c||c.active!==true||c.leadId!==a.leadId||c.projectId!==p.id||c.developerId!==p.developerId||c.recipientId!==session.id||!Number.isFinite(c.expiresAt)||c.expiresAt<=now)return false;
 return action!=='lead.contact'||c.contactAllowed===true;
}
// Deliberately absent: publishing, access to other brokers' leads, changing
// origin broker, exporting contacts, approving invoices, marking payment paid,
// impersonating TLC staff. Each requires a separate internal workflow.

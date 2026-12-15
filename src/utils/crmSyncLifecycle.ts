import {CrmSyncCoordinator,type FencedSyncStorage,type BoundSyncTransport} from './crmSyncCoordinator';
import type {SyncSession} from './crmSyncOutbox';
export interface LifecycleStorage extends FencedSyncStorage{
  activate(session:Readonly<SyncSession>):Promise<void>;
  revoke(session:Readonly<SyncSession>):Promise<void>;
  isCurrent(session:Readonly<SyncSession>):boolean;
}
export interface VerifiedSyncGrant{
  accountId:string;tokenVerified:true;status:'Active';role:'Admin'|'Super Administrator'|'Commercial Manager';
  division:'Commercial'|'All Businesses';expiresAtMs:number;
}
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const roles=new Set(['Admin','Super Administrator','Commercial Manager']);
type Active={session:Readonly<SyncSession>;coordinator:CrmSyncCoordinator;expiresAtMs:number};
type TransportFactory=(session:SyncSession,credential:string,isCurrent:(session:Readonly<SyncSession>)=>boolean)=>BoundSyncTransport;
/** Isolated lifecycle owner. Verification and epoch creation are trusted adapter
 * responsibilities. Never persist credential or derive identity from editable inputs.
 * Login/logout invalidates visible session synchronously; storage activation and
 * revocation serialize. Already committed server writes cannot be undone by logout.
 */
export class CrmSyncLifecycle{
  private generation=0;
  private active:Active|null=null;
  private tail:Promise<unknown>=Promise.resolve();
  constructor(private readonly storage:LifecycleStorage,private readonly verify:(credential:string)=>Promise<VerifiedSyncGrant|null>,
    private readonly newEpoch:()=>string,private readonly transportFactory:TransportFactory,private readonly now:()=>number=Date.now){}
  private serialize<T>(fn:()=>Promise<T>):Promise<T>{
    const result=this.tail.then(fn);this.tail=result.catch(()=>{});return result;
  }
  private invalidate(){
    const generation=++this.generation,old=this.active;
    this.active=null;old?.coordinator.cancel();
    const revoked=this.serialize(async()=>{if(old)await this.storage.revoke(old.session);});
    return {generation,revoked};
  }
  isCurrent=(s:Readonly<SyncSession>)=>this.active!==null&&this.active.session.accountId===s.accountId&&
    this.active.session.epoch===s.epoch&&this.active.expiresAtMs>this.now()&&this.storage.isCurrent(s);
  async logout(){await this.invalidate().revoked;}
  async login(credential:string):Promise<{session:Readonly<SyncSession>;coordinator:CrmSyncCoordinator}>{
    const {generation,revoked}=this.invalidate();
    await revoked;
    if(generation!==this.generation)throw Error('SESSION_CHANGED');
    if(typeof credential!=='string'||!credential||credential.length>8192)throw Error('AUTHORIZATION_REQUIRED');
    let grant:VerifiedSyncGrant|null;
    try{grant=await this.verify(credential);}catch{throw Error('AUTHORIZATION_REQUIRED');}
    if(generation!==this.generation)throw Error('SESSION_CHANGED');
    if(!grant||grant.tokenVerified!==true||grant.status!=='Active'||typeof grant.accountId!=='string'||!ID.test(grant.accountId)||
      !roles.has(grant.role)||(grant.division!=='Commercial'&&grant.division!=='All Businesses')||
      !Number.isSafeInteger(grant.expiresAtMs)||grant.expiresAtMs<=this.now())throw Error('AUTHORIZATION_REQUIRED');
    const verified=Object.freeze({...grant});
    return this.serialize(async()=>{
      if(generation!==this.generation||verified.expiresAtMs<=this.now())throw Error('SESSION_CHANGED');
      const epoch=this.newEpoch();
      if(typeof epoch!=='string'||!ID.test(epoch))throw Error('SESSION_EPOCH_INVALID');
      const session=Object.freeze({accountId:verified.accountId,epoch});
      await this.storage.activate(session);
      try{
        if(generation!==this.generation||verified.expiresAtMs<=this.now())throw Error('SESSION_CHANGED');
        const transport=this.transportFactory({...session},credential,this.isCurrent);
        const coordinator=new CrmSyncCoordinator({...session},this.storage,transport,this.isCurrent);
        this.active={session,coordinator,expiresAtMs:verified.expiresAtMs};
        return {session,coordinator};
      }catch(e){await this.storage.revoke(session);throw e;}
    });
  }
}

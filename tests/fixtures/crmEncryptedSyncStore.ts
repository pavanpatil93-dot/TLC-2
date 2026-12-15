import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {open,readFile,rename,unlink,stat,chmod} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {validateSyncSnapshot,type SyncSnapshot,type SyncSession} from '../../src/utils/crmSyncOutbox';
import type {FencedSyncStorage} from '../../src/utils/crmSyncCoordinator';

const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const AAD=Buffer.from('TLC-CRM-SYNTHETIC-STORE-v1');
const LIMIT=16*1024*1024;
type DiskState={epochs:string[];snapshots:SyncSnapshot[]};
const valid=(v:unknown):v is string=>typeof v==='string'&&ID.test(v);
const same=(a:Readonly<SyncSession>|null,b:Readonly<SyncSession>)=>a?.accountId===b.accountId&&a?.epoch===b.epoch;
function decode(data:Buffer,key:Buffer):DiskState{
  try{
    if(data.length<29||data.length>LIMIT||data[0]!==1)throw Error();
    const d=createDecipheriv('aes-256-gcm',key,data.subarray(1,13));
    d.setAAD(AAD);d.setAuthTag(data.subarray(13,29));
    const plain=Buffer.concat([d.update(data.subarray(29)),d.final()]);
    const v=JSON.parse(plain.toString('utf8'));
    if(!v||Object.keys(v).length!==2||!Array.isArray(v.epochs)||!Array.isArray(v.snapshots)||
      v.epochs.length>10000||v.snapshots.length>100||!v.epochs.every(valid)||new Set(v.epochs).size!==v.epochs.length)throw Error();
    const snapshots=v.snapshots.map((s:SyncSnapshot)=>validateSyncSnapshot(s,s?.accountId));
    if(new Set(snapshots.map((s:SyncSnapshot)=>s.accountId)).size!==snapshots.length)throw Error();
    return {epochs:v.epochs,snapshots};
  }catch{throw Error('ENCRYPTED_STORE_INVALID');}
}
function encode(state:DiskState,key:Buffer){
  const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(AAD);
  const encrypted=Buffer.concat([c.update(Buffer.from(JSON.stringify(state))),c.final()]);
  const result=Buffer.concat([Buffer.from([1]),iv,c.getAuthTag(),encrypted]);
  if(result.length>LIMIT)throw Error('ENCRYPTED_STORE_LIMIT');return result;
}
/** Single exclusive process handle in a caller-created disposable test directory.
 * SQLite exclusive transaction holds OS file locks for the lifetime of the handle.
 * Never delete or replace the guard database; abrupt process death releases OS locks.
 * Test-only local filesystem, no rollback-resistant hardware counter.
 */
export class EncryptedSyncStore implements FencedSyncStorage{
  private active:Readonly<SyncSession>|null=null;
  private tail:Promise<unknown>=Promise.resolve();
  private closed=false;
  private failed=false;
  private constructor(private readonly dir:string,private key:Buffer,private state:DiskState,private readonly guard:DatabaseSync){}
  static async reopen(dir:string,key:Buffer,existingOnly=false){
    if(!basename(dir).startsWith('tlc-crm-sync-')||key.length!==32)throw Error('DISPOSABLE_STORE_REQUIRED');
    // A legacy sentinel is not proof of death. Never remove it automatically.
    try{await stat(join(dir,'exclusive.lock'));throw Object.assign(Error('LEGACY_LOCK_REVIEW_REQUIRED'),{code:'EEXIST'});}
    catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
    const guard=new DatabaseSync(join(dir,'exclusive.sqlite'));
    try{
      guard.exec('PRAGMA busy_timeout=0; BEGIN EXCLUSIVE;');
      await chmod(join(dir,'exclusive.sqlite'),0o600);
    }catch(e){guard.close();if(/locked|busy/i.test(String((e as Error).message)))throw Object.assign(Error('STORE_LOCKED'),{code:'EEXIST'});throw e;}
    try{
      let state:DiskState={epochs:[],snapshots:[]};
      try{
        const path=join(dir,'queue.enc');
        if((await stat(path)).size>LIMIT)throw Error('ENCRYPTED_STORE_LIMIT');
        state=decode(await readFile(path),key);
      }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT'||existingOnly)throw e;}
      return new EncryptedSyncStore(dir,Buffer.from(key),state,guard);
    }catch(e){guard.close();throw e;}
  }
  private run<T>(fn:()=>Promise<T>):Promise<T>{
    const result=this.tail.then(()=>{if(this.closed||this.failed)throw Error('STORE_UNAVAILABLE');return fn();});
    this.tail=result.catch(()=>{});return result;
  }
  private async write(next:DiskState,key=this.key){
    const file=join(this.dir,'queue.enc'),temp=join(this.dir,'queue-'+randomBytes(12).toString('hex')+'.tmp');
    const data=encode(next,key);
    let renamed=false;
    try{
      const h=await open(temp,'wx',0o600);
      try{await h.writeFile(data);await h.sync();}finally{await h.close();}
      await rename(temp,file);renamed=true;
      const d=await open(this.dir,'r');try{await d.sync();}finally{await d.close();}
      this.state=next;
    }catch(e){if(renamed)this.failed=true;await unlink(temp).catch(()=>{});throw e;}
  }
  /** Call only after external authentication; prototype does not verify credentials. */
  activate(session:Readonly<SyncSession>){
    return this.run(async()=>{
      if(!valid(session.accountId)||!valid(session.epoch)||this.state.epochs.includes(session.epoch)||this.state.epochs.length>=10000)throw Error('SESSION_EPOCH_INVALID');
      this.active=null;
      await this.write({...this.state,epochs:[...this.state.epochs,session.epoch]});
      this.active=Object.freeze({...session});
    });
  }
  revoke(session:Readonly<SyncSession>){return this.run(async()=>{if(same(this.active,session))this.active=null;});}
  isCurrent=(session:Readonly<SyncSession>)=>!this.closed&&!this.failed&&same(this.active,session);
  load(session:Readonly<SyncSession>){return this.run(async()=>{
    if(!this.isCurrent(session))throw Error('SESSION_CHANGED');
    return structuredClone(this.state.snapshots.find(s=>s.accountId===session.accountId)??null);
  });}
  compareAndSet(session:Readonly<SyncSession>,expected:number|null,next:SyncSnapshot){return this.run(async()=>{
    if(!this.isCurrent(session))return false;
    const existing=this.state.snapshots.find(s=>s.accountId===session.accountId);
    if((existing?.revision??null)!==expected)return false;
    const validated=validateSyncSnapshot(next,session.accountId);
    if(validated.revision!==(expected??0)+1)throw Error('INVALID_SYNC_STATE');
    const snapshots=[...this.state.snapshots.filter(s=>s.accountId!==session.accountId),validated];
    if(snapshots.length>100)throw Error('ENCRYPTED_STORE_LIMIT');
    await this.write({...this.state,snapshots});return true;
  });}
  /** Rotation only while inactive; caller must retain both keys until reopen verification.
   * A failure after rename is ambiguous: close, reopen existing with a retained candidate key.
   * Never create a replacement queue on key-recovery failure. */
  rotateKey(nextKey:Buffer){
    const candidate=Buffer.from(nextKey);
    return this.run(async()=>{
      if(this.active||candidate.length!==32||candidate.equals(this.key)||this.state.epochs.length===0)throw Error('KEY_ROTATION_REQUIRES_INACTIVE_STORE');
      await this.write(this.state,candidate);
      this.key.fill(0);this.key=Buffer.from(candidate);
    }).finally(()=>candidate.fill(0));
  }
  async close(){
    if(this.closed)return;
    // Close immediately fences new requests, then drains any previously started write.
    this.closed=true;this.active=null;await this.tail;
    this.key.fill(0);this.guard.close();
  }
}

/** Recovery after an uncertain rotation. Candidate keys come from an approved
 * external key store, never from the encrypted file. No reset on missing/corrupt data.
 * The caller may retire old keys only after verifying the recovered state. */
export async function reopenExistingWithKeys(dir:string,candidates:readonly {id:string;key:Buffer}[]){
  if(candidates.length<1||candidates.length>3||new Set(candidates.map(c=>c.id)).size!==candidates.length||
    candidates.some(c=>!valid(c.id)||c.key.length!==32))throw Error('INVALID_RECOVERY_KEYS');
  for(const candidate of candidates){
    try{return {keyId:candidate.id,store:await EncryptedSyncStore.reopen(dir,candidate.key,true)};}
    catch(e){if((e as Error).message!=='ENCRYPTED_STORE_INVALID')throw e;}
  }
  throw Error('ENCRYPTED_STORE_INVALID');
}

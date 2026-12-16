import type {Pool,PoolClient} from 'pg';
import type {PropertyItem} from '../src/types/tlc.js';
import type {PublicationActor,PublicationAudit,PublicationContinuity,PublicationEvidence,PublicationRepository,PublicationTransaction,VersionedPublicationRow} from './superAdminTransactionalPublication.js';
type Options={
  // Explicit server-owned ports. Each must acquire/retain the appropriate row locks
  // on this SAME client. No network calls or nested transactions. Do not derive
  // division/evidence from client input or legacy property payload.
  lockActor:(client:PoolClient,id:string)=>Promise<PublicationActor|null>;
  lockEvidence:(client:PoolClient,row:VersionedPublicationRow)=>Promise<PublicationEvidence|null>;
  // Append immutable child and read it back on the same transaction connection.
  appendContinuity:(client:PoolClient,event:PublicationContinuity)=>Promise<PublicationContinuity|null>;
  readContinuity:(client:PoolClient,id:string,version:string)=>Promise<PublicationContinuity|null>;
  connectTimeoutMs?:number;
};
const timestamp=`to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
type DbRow={id:string;property_code:string;verification_status:string;availability_status:string;version:string;payload:PropertyItem};
async function lockRow(client:PoolClient,id:string):Promise<VersionedPublicationRow|null>{
  const r=await client.query<DbRow>(`SELECT id,property_code,verification_status,availability_status,${timestamp} AS version,payload
    FROM tlc_properties WHERE id=$1 FOR UPDATE`,[id]);
  if(r.rows.length===0)return null;
  const v=r.rows[0],p=v.payload;
  if(r.rows.length!==1||!p||v.id!==id||p.id!==v.id||p.propertyCode!==v.property_code||
     p.verificationStatus!==v.verification_status||p.availabilityStatus!==v.availability_status)
    throw Error('Canonical row mismatch');
  return {version:v.version,property:p};
}
async function acquire(pool:Pick<Pool,'connect'>,ms:number){
  let expired=false,timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([pool.connect().then(c=>{if(expired){c.release();throw Error('Timeout');}return c;}),
    new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('Timeout'));},ms);})]);}
  finally{if(timer)clearTimeout(timer);}
}
/** Review-only adapter using current property and audit columns; no connection
 * creation, migrations, startup wiring, source restoration or external Sheet writes.
 * The existing best-effort recordAuditLog helper is intentionally NOT used.
 * Production requires approved DB privileges, durable locked actor/evidence ports,
 * bounded pool policy and audit retention/immutability constraints. */
export function createTransactionalPublicationRepository(pool:Pick<Pool,'connect'>,options:Options):PublicationRepository{
  const timeout=options.connectTimeoutMs??2000;
  if(!Number.isSafeInteger(timeout)||timeout<1||timeout>10000)throw Error('Invalid acquisition policy');
  return {async transaction<T>(work:(tx:PublicationTransaction)=>Promise<T>):Promise<T>{
    const client=await acquire(pool,timeout);
    let begun=false,destroy=false;
    try{
      await client.query('BEGIN');begun=true;
      await client.query("SET LOCAL statement_timeout = '2000ms'");
      await client.query("SET LOCAL lock_timeout = '1500ms'");
      let lockedActor:PublicationActor|null=null;
      const tx:PublicationTransaction={
        lockActor:async id=>{lockedActor=await options.lockActor(client,id);return lockedActor;},
        lockProperty:id=>lockRow(client,id),
        lockEvidence:row=>options.lockEvidence(client,row),
        compareAndSet:async(id,expected,next)=>{
          const r=await client.query(`UPDATE tlc_properties SET
            verification_status=$3,availability_status=$4,payload=$5::jsonb,
            updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 microsecond')
            WHERE id=$1 AND updated_at=$2::timestamptz`,
            [id,expected,next.verificationStatus,next.availabilityStatus,JSON.stringify(next)]);
          return r.rowCount===1;
        },
        readLockedProperty:id=>lockRow(client,id),
        appendContinuity:event=>options.appendContinuity(client,event),
        readContinuity:(id,version)=>options.readContinuity(client,id,version),
        appendAudit:async(event:PublicationAudit)=>{
          if(!lockedActor||lockedActor.id!==event.actorId)throw Error('Audit actor mismatch');
          const r=await client.query<{metadata:PublicationAudit}>(
            `INSERT INTO tlc_audit_logs(actor_id,actor_email,actor_role,action,resource_type,resource_id,metadata,created_at)
              VALUES($1,$2,$3,$4,'property',$5,$6::jsonb,clock_timestamp()) RETURNING metadata`,
            [event.actorId,lockedActor.email,lockedActor.role,event.action==='publish'?'ADMIN_PUBLISH_PROPERTY':'ADMIN_UNPUBLISH_PROPERTY',
              event.propertyId,JSON.stringify(event)]);
          return r.rows.length===1?r.rows[0].metadata:null;
        }
      };
      const result=await work(tx);
      await client.query('COMMIT');begun=false;return result;
    }catch(e){
      if(begun)try{await client.query('ROLLBACK');}catch{destroy=true;}
      throw e;
    }finally{client.release(destroy);}
  }};
}

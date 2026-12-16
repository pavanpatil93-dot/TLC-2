// PostgreSQL review queue candidate. Schema is installed only by disposable test fixture.
// Never creates tables, writes to Master Sheet/Drive or publishes.
import {IntakeSubmissionError} from './smartIntakeSubmission.mjs';
const receipt=(r)=>({id:r.id,status:'pending_review',mediaCount:r.media_count,duplicateReview:r.duplicate_review,createdAt:Number(r.created_ms),sync:{database:'queued',masterSheet:'blocked_review',drive:'blocked_review',publication:'blocked_review'}});
export function createIntakePostgresStore(pool){
 return {
  async find(actor,key){
   const q=await pool.query('SELECT * FROM tlc_intake_private.receipts WHERE actor=$1 AND request_key=$2',[actor,key]);const r=q.rows[0];return r?{fingerprint:r.fingerprint,receipt:receipt(r)}:null;
  },
  async status(actor,id){
   const q=await pool.query('SELECT * FROM tlc_intake_private.receipts WHERE actor=$1 AND id=$2',[actor,id]);return q.rows[0]?receipt(q.rows[0]):null;
  },
  async insert(x){
   const c=await pool.connect();
   try{
    await c.query('BEGIN');
    await c.query('LOCK TABLE tlc_intake_private.receipts,tlc_intake_private.candidates IN SHARE ROW EXCLUSIVE MODE');
    const old=(await c.query('SELECT * FROM tlc_intake_private.receipts WHERE actor=$1 AND request_key=$2',[x.actor,x.requestKey])).rows[0];
    if(old){
     if(old.fingerprint!==x.fingerprint)throw new IntakeSubmissionError('IDEMPOTENCY_CONFLICT',409);
     await c.query('COMMIT');return receipt(old);
    }
    let dup=x.duplicates.some(Boolean);
    for(const k of x.recordKeys.filter(Boolean)){
     const q=await c.query('SELECT 1 FROM tlc_intake_private.candidates WHERE candidate_key=$1',[k]);dup ||= q.rowCount>0;
    }
    const r=(await c.query('INSERT INTO tlc_intake_private.receipts(id,actor,request_key,fingerprint,encrypted_payload,media_count,duplicate_review,created_ms) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[x.id,x.actor,x.requestKey,x.fingerprint,x.encryptedPayload,x.mediaCount,dup,x.createdAt])).rows[0];
    for(const k of x.recordKeys.filter(Boolean))await c.query('INSERT INTO tlc_intake_private.candidates(candidate_key,receipt_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[k,x.id]);
    await c.query('INSERT INTO tlc_intake_private.audit(receipt_id,actor,action,created_ms) VALUES($1,$2,$3,$4)',[x.id,x.actor,'SUBMITTED_FOR_REVIEW',x.createdAt]);
    for(const destination of ['canonical_inventory_or_crm','master_sheet','drive','publication'])await c.query('INSERT INTO tlc_intake_private.outbox(receipt_id,destination,state) VALUES($1,$2,$3)',[x.id,destination,'blocked_review']);
    await c.query('COMMIT');return receipt(r);
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }
 };
}

// TLC-SHORTS-001 disposable PostgreSQL adapter for existing durable contract.
export function createPostgresShortsAdapter(pool){
  // Proposed internal adapter only; never instantiate against a live database
  // until schema, auth/evidence sources, RLS and release gates are approved.
  if(typeof pool?.connect!=='function')throw Error('invalid-pool');
  return Object.freeze({
    async transaction(callback){
      const c=await pool.connect();
      let active=true,releaseError;
      const query=async(sql,args=[])=>{if(!active)throw Error('transaction-closed');return c.query(sql,args)};
      try{
        await query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        const tx=Object.freeze({
          async listCandidateIds({after,limit}){
            if((after!==null&&(typeof after!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(after)))||!Number.isInteger(limit)||limit<1||limit>65)throw Error('invalid-candidate-query');
            const r=await query("SELECT id FROM tlc_shorts_p1_video WHERE ($1::text IS NULL OR id COLLATE \"C\">$1::text COLLATE \"C\") AND record->>'reviewStatus'='Approved' AND record->>'publicationStatus'='Published' ORDER BY id COLLATE \"C\" LIMIT $2",[after,limit]);
            return r.rows.map(x=>x.id);
          },
          async readVideo(id){
            const r=await query('SELECT record FROM tlc_shorts_p1_video WHERE id=$1 FOR UPDATE',[id]);
            return r.rows[0]?.record??null;
          },
          async readEvidence(kind,key){
            const r=await query('SELECT version, payload FROM tlc_shorts_p1_evidence WHERE kind=$1 AND evidence_key=$2 FOR SHARE',[kind,key]);
            const row=r.rows[0];return row?{...row.payload,version:row.version}:null;
          },
          async insertUnique(r){
            const result=await query('INSERT INTO tlc_shorts_p1_video (id,provider,content_id,version,record) VALUES ($1,$2,$3,$4,$5::jsonb) ON CONFLICT DO NOTHING',[r.id,r.provider,r.contentId,r.version,JSON.stringify(r)]);
            return result.rowCount===1;
          },
          async compareAndSet(id,version,r){
            const result=await query('UPDATE tlc_shorts_p1_video SET version=$2,record=$3::jsonb WHERE id=$1 AND version=$4 AND provider=$5 AND content_id=$6',[id,r.version,JSON.stringify(r),version,r.provider,r.contentId]);
            return result.rowCount===1;
          },
          // Disposable P3 visit contract. Never provision these tables in production here.
          async readVisitReceipt(requesterId,requestKey){
            const r=await query('SELECT receipt_id AS "receiptId",fingerprint FROM tlc_shorts_p3_visit WHERE requester_id=$1 AND request_key=$2 FOR UPDATE',[requesterId,requestKey]);return r.rows[0]??null;
          },
          async insertVisitReceipt(r){
            const out=await query('INSERT INTO tlc_shorts_p3_visit(requester_id,request_key,fingerprint,receipt_id,plan) VALUES ($1,$2,$3,$4,$5::jsonb) ON CONFLICT(requester_id,request_key) DO NOTHING',[r.requesterId,r.requestKey,r.fingerprint,r.receiptId,JSON.stringify(r.plan)]);return out.rowCount===1;
          },
          async appendVisitAudit(e){
            const out=await query('INSERT INTO tlc_shorts_p3_visit_audit(receipt_id,requester_id,action) VALUES ($1,$2,$3)',[e.receiptId,e.requesterId,e.action]);return out.rowCount===1;
          },
          // P5 disposable account aggregate; caller derives account from verified
          // evidence in this transaction. Never expose this raw port to clients.
          async readAccountLibrary(accountId){
            const r=await query('SELECT state FROM tlc_shorts_p5_library WHERE account_id=$1 FOR UPDATE',[accountId]);return r.rows[0]?.state??null;
          },
          async compareAndSetAccountLibrary(accountId,expected,next){
            if(!Number.isSafeInteger(expected)||expected<0||!Number.isSafeInteger(next?.revision)||next.revision!==expected+1)throw Error('invalid-library-revision');
            const args=[accountId,next.revision,JSON.stringify(next),expected];
            const result=expected===0
              ?await query('INSERT INTO tlc_shorts_p5_library(account_id,revision,state) VALUES ($1,$2,$3::jsonb) ON CONFLICT(account_id) DO NOTHING',args.slice(0,3))
              :await query('UPDATE tlc_shorts_p5_library SET revision=$2,state=$3::jsonb WHERE account_id=$1 AND revision=$4',args);
            return result.rowCount===1;
          },
          async appendAudit(e){
            const result=await query('INSERT INTO tlc_shorts_p1_audit (video_id,version,actor_id,action) VALUES ($1,$2,$3,$4)',[e.videoId,e.version,e.actorId,e.action]);
            return result.rowCount===1;
          },
          async assertEvidenceVersions(refs){
            // Same connection and lock held through COMMIT. Writers must update
            // the authoritative evidence row/version in the same DB transaction.
            for(const r of [...refs].sort((a,b)=>JSON.stringify([a.kind,a.key]).localeCompare(JSON.stringify([b.kind,b.key])))){
              const result=await query('SELECT version FROM tlc_shorts_p1_evidence WHERE kind=$1 AND evidence_key=$2 FOR SHARE',[r.kind,r.key]);
              if(result.rows[0]?.version!==r.version)return false;
            }
            return true;
          }
        });
        const result=await callback(tx);
        await query('COMMIT');active=false;return result;
      }catch(e){
        try{await query('ROLLBACK')}catch(rb){releaseError=rb;}
        active=false;
        // No automatic retry: caller must re-read evidence and re-plan.
        if(e?.code==='40001'||e?.code==='40P01'){const conflict=Error('serialization-conflict');conflict.code='serialization-conflict';throw conflict;}
        throw e;
      }finally{active=false;c.release(releaseError);}
    }
  });
}

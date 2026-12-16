import { DatabaseSync } from 'node:sqlite';
// Disposable file-backed test adapter. Serialize same-process writers to avoid
// blocking the JS event loop with two synchronous SQLite connections.
const locks = new Map();
export function fixture(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS actors (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS requirements (id TEXT PRIMARY KEY, code TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS properties (id TEXT PRIMARY KEY, code TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS proposals (id TEXT PRIMARY KEY, pair_key TEXT NOT NULL UNIQUE, reference_key TEXT NOT NULL UNIQUE, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audits (id TEXT PRIMARY KEY, proposal_id TEXT NOT NULL REFERENCES proposals(id), kind TEXT NOT NULL, payload TEXT NOT NULL, UNIQUE(proposal_id,kind));
    CREATE TABLE IF NOT EXISTS operations (actor_id TEXT NOT NULL, operation_id TEXT NOT NULL, proposal_id TEXT NOT NULL REFERENCES proposals(id), payload TEXT NOT NULL, PRIMARY KEY(actor_id,operation_id));`);
  const put = (table,row,v=1)=>db.prepare('INSERT OR REPLACE INTO '+table+' (id,code,version,payload) VALUES (?,?,?,?)')
    .run(row.id,table==='requirements'?row.requirementCode:row.propertyCode,v,JSON.stringify(row));
  const putActor=actor=>db.prepare('INSERT OR REPLACE INTO actors VALUES (?,?)').run(actor.id,JSON.stringify(actor));
  const decode=row=>row?JSON.parse(row.payload):null;
  let failAt=null;
  const trip=stage=>{if(failAt===stage)throw Error('synthetic '+stage+' failure');};
  const repo={
    async transaction(work){
      const previous=locks.get(path)||Promise.resolve();
      let release;
      const tail=new Promise(resolve=>{release=resolve;});
      locks.set(path,tail);
      await previous;
      try{
        db.exec('BEGIN IMMEDIATE');
        try{
          const result=await work({
            async resolveActor(id){return decode(db.prepare('SELECT payload FROM actors WHERE id=?').get(id));},
            async resolveEvidence(rid,pid){
              const r=db.prepare('SELECT * FROM requirements WHERE id=?').get(rid),p=db.prepare('SELECT * FROM properties WHERE id=?').get(pid);
              if(!r||!p)return null;
              const unique=(table,row)=>db.prepare('SELECT COUNT(*) AS n FROM '+table+' WHERE lower(trim(id))=lower(trim(?)) OR lower(trim(code))=lower(trim(?))').get(row.id,row.code).n===1;
              return {requirement:decode(r),property:decode(p),requirementVersion:r.version,propertyVersion:p.version,
                unambiguous:unique('requirements',r)&&unique('properties',p)};
            },
            async getOperation(actor,op){return decode(db.prepare('SELECT payload FROM operations WHERE actor_id=? AND operation_id=?').get(actor,op));},
            async findByPairOrReference(pair,ref){return decode(db.prepare('SELECT payload FROM proposals WHERE pair_key=? OR reference_key=?').get(pair,ref));},
            async insertProposal(record){db.prepare('INSERT INTO proposals VALUES (?,?,?,?)').run(record.id,record.pairKey,record.referenceKey,JSON.stringify(record));trip('proposal');},
            async appendAudit(event){db.prepare('INSERT INTO audits VALUES (?,?,?,?)').run(event.id,event.proposalId,event.kind,JSON.stringify(event));trip('audit');},
            async insertOperation(actor,op,record){db.prepare('INSERT INTO operations VALUES (?,?,?,?)').run(actor,op,record.receipt.proposalId,JSON.stringify(record));trip('receipt');},
          });
          trip('commit');db.exec('COMMIT');return result;
        }catch(e){db.exec('ROLLBACK');throw e;}
      }finally{release();if(locks.get(path)===tail)locks.delete(path);}
    }
  };
  return {repo,db,put,putActor,fail(stage){failAt=stage;},counts(){return ['proposals','audits','operations'].map(t=>db.prepare('SELECT COUNT(*) AS n FROM '+t).get().n);},
    rows(table){return db.prepare('SELECT payload FROM '+table).all().map(decode);},close(){db.close();}};
}

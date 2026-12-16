import type { Pool } from 'pg';
import { UserRole } from '../src/types/tlc.js';
import { isAllowedPublicRegistrationRole } from './roles.js';
import type { ReconciliationRepository, ReconciliationTransaction, RegistrationEvidence, ReconciledProfile } from './authReconciliation.js';

// Candidate adapter for disposable CI fixture tables only. No production runtime mounting.
export function createReconciliationFixtureRepository(pool: Pool): ReconciliationRepository {
  return { async transaction<T>(userId: string, action: (tx: ReconciliationTransaction) => Promise<T>): Promise<T> {
    const c=await pool.connect();
    try {
      await c.query('BEGIN');
      const target=await c.query('SELECT current_database() AS db, current_user AS usr');
      if(target.rows[0]?.db!=='tlc_auth_fixture' || target.rows[0]?.usr!=='auth_fixture') throw Error('Non-fixture database refused');
      await c.query("SET LOCAL lock_timeout='5s'");
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[userId]);
      const tx: ReconciliationTransaction={
        async getExistingProfile(id) {
          if(id!==userId) throw Error('Scope mismatch');
          const q=await c.query('SELECT user_id AS "userId",email,role,status FROM auth_fixture_profiles WHERE user_id=$1::uuid FOR UPDATE',[id]);
          return (q.rows[0] as ReconciledProfile) ?? null;
        },
        async getApprovedEvidence(id) {
          if(id!==userId) throw Error('Scope mismatch');
          const q=await c.query('SELECT id,user_id AS "userId",email,role,version,state FROM auth_fixture_evidence WHERE user_id=$1::uuid FOR UPDATE',[id]);
          return (q.rows[0] as RegistrationEvidence) ?? null;
        },
        async insertIfAbsentWithAudit(profile,evidenceId,expectedVersion) {
          if(profile.userId!==userId) throw Error('Scope mismatch');
          if(!isAllowedPublicRegistrationRole(profile.role) || profile.status !== (profile.role===UserRole.CLIENT?'Active':'Pending Approval')) throw Error('Invalid enrollment policy');
          const q=await c.query(
            `INSERT INTO auth_fixture_profiles(user_id,email,role,status)
             SELECT user_id,email,role,$4 FROM auth_fixture_evidence
             WHERE user_id=$1::uuid AND id=$2 AND version=$3 AND state='Approved'
               AND email=$5 AND role=$6
             ON CONFLICT(user_id) DO NOTHING
             RETURNING user_id AS "userId",email,role,status`,
            [userId,evidenceId,expectedVersion,profile.status,profile.email,profile.role]);
          if(!q.rowCount)return null;
          await c.query('INSERT INTO auth_fixture_audit(user_id,evidence_id,evidence_version) VALUES($1::uuid,$2,$3)',[userId,evidenceId,expectedVersion]);
          return q.rows[0] as ReconciledProfile;
        }
      };
      const result=await action(tx);
      await c.query('COMMIT');return result;
    } catch(e) {await c.query('ROLLBACK');throw e;}
    finally {c.release();}
  }};
}

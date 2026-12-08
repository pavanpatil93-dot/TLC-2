import "server-only";
import {Pool} from "pg";
/** Staging only until role policies and verified identities are provisioned.
 * No client-side imports. Never use a SUPERUSER or BYPASSRLS account.
 */
let pool:Pool|undefined;
export function databaseConfigured():boolean {return Boolean(process.env.TLC_DATABASE_URL);}
export function databasePool():Pool {
 if(!databaseConfigured())throw new Error("DATABASE_NOT_CONFIGURED");
 if(!pool){
  let connectionString = process.env.TLC_DATABASE_URL!;
  const ca = process.env.TLC_DATABASE_CA?.replace(/\\n/g, "\n");
  if(ca){
   const connection = new URL(connectionString);
   for(const option of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert"]) connection.searchParams.delete(option);
   connectionString = connection.toString();
  }
  pool=new Pool({connectionString,
   ...(ca ? {ssl:{ca,rejectUnauthorized:true}} : {}),
   max:5,connectionTimeoutMillis:7000,idleTimeoutMillis:10000,
   statement_timeout:4000,query_timeout:4500,
   application_name:"tlc2_web_staging"});
 }
 return pool;
}
export async function checkDatabaseConnectivity():Promise<boolean>{
 if(!databaseConfigured())return false;
 try {
  const result=await databasePool().query("SELECT 1 AS ok");
  return result.rows[0]?.ok===1;
 }catch(error){
  if(process.env.VERCEL_ENV === "preview"){
   const failure = error as {code?: unknown; message?: unknown};
   const code = typeof failure.code === "string" && /^[A-Z0-9_]{1,48}$/.test(failure.code) ? failure.code : "UNKNOWN";
   const message = typeof failure.message === "string" ? failure.message : "";
   const reason = /tenant or user not found/i.test(message) ? "POOLER_PROJECT_UNMATCHED"
    : /timeout/i.test(message) ? "CONNECTION_TIMEOUT" : "DATABASE_CONNECTION_FAILED";
   console.warn("TLC staff database readiness check", {code,reason});
  }
  return false;
 }
}

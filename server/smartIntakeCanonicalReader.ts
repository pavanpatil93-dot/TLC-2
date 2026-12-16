import {AUTHORIZED_MASTER_SHEET_ID} from './config.js';
import type {TlcDataRepository} from './db.js';
import type {MasterSheetService} from './masterSheet.js';
// Existing adapters are read-only here. Never use the legacy bulk writer.
// Contact matches are private review hints, not public lookup results.
export function createIntakeCanonicalReader(db:TlcDataRepository,masterSheet:MasterSheetService,configuredSheetId:string){
 return async()=>{
  if(configuredSheetId!==AUTHORIZED_MASTER_SHEET_ID||!masterSheet.isAuthorizedSheet()||!masterSheet.isConfigured()||!db.isConfigured())throw Error('Authorized canonical readers unavailable');
  const [properties,projects,requirements,brokers]=await Promise.all([db.listProperties(),db.listProjects(),db.listBrokerRequirements(),db.listBrokerProfiles()]);
  const source=await masterSheet.syncAll(properties,brokers);
  if(source.sheetId!==AUTHORIZED_MASTER_SHEET_ID)throw Error('Unauthorized source');
  const allProperties=[...properties,...source.properties].filter(p=>p.portfolio==='Commercial');
  const allProjects=[...projects,...source.projects].filter(p=>p.division==='Commercial');
  return {properties:allProperties,projects:allProjects,requirements:requirements.filter(r=>r.segment==='Commercial'),contacts:[...brokers,...source.brokers,...allProperties,...allProjects]};
 };
}

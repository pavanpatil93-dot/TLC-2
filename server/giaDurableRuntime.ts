import type {Pool} from 'pg';
import type {GiaAuthenticatedTransport} from './giaMasterSheetEvidence.js';
import {createGiaMasterSheetEvidenceProvider} from './giaMasterSheetEvidence.js';
import {createGiaPostgresVersionLedger,createGiaPostgresSnapshotReader} from './giaPostgresEvidence.js';
import type {GiaRepositorySnapshotOptions} from './giaStrictEligibility.js';

// Explicit opt-in composition. Server owner must supply authorized transport
// and separately provisioned ledger and inventory pools. No environment reads,
// pool creation, schema changes, or startup registration.
export function createGiaDurableRuntime(input:{
 transport:GiaAuthenticatedTransport;
 ledgerPool:Pick<Pool,'connect'>;
 inventoryPool:Pick<Pool,'connect'>;
}){
 if(!input?.transport||!input.ledgerPool||!input.inventoryPool)throw Error('GIA durable runtime not configured');
 const ledger=createGiaPostgresVersionLedger(input.ledgerPool);
 const provider=createGiaMasterSheetEvidenceProvider(input.transport,{ledger});
 const snapshotOptions:GiaRepositorySnapshotOptions={
  readSnapshot:createGiaPostgresSnapshotReader(input.inventoryPool),
  assertEvidenceCurrent:async(e,signal)=>{
   if(!e.driveVersion)throw Error('GIA durable evidence unavailable');
   await ledger.assertCurrent({sheetId:e.sheetId,version:e.driveVersion,revision:e.revision},signal);
  }
 };
 return {giaSourceEvidence:provider,giaSnapshotOptions:snapshotOptions,invalidate:provider.invalidate};
}

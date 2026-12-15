import {EncryptedSyncStore} from './crmEncryptedSyncStore';
import {emptySyncSnapshot,enqueueSync,beginSync,settleSync,type SyncCommand} from '../../src/utils/crmSyncOutbox';
// This process receives disposable synthetic keys over parent IPC only.
process.once('message',async (value:unknown)=>{
  try{
    const {dir,key}=value as {dir:string;key:string};
    const store=await EncryptedSyncStore.reopen(dir,Buffer.from(key,'hex'));
    const s={accountId:'admin-1',epoch:'child-epoch'};
    await store.activate(s);
    const command:SyncCommand={kind:'create',operationId:'crash-op',sourceId:'enq-1',transaction:'Lease',description:'Interrupted synthetic office',assignedToId:null};
    const original=enqueueSync(emptySyncSnapshot(s.accountId),s,command);
    await store.compareAndSet(s,null,original);
    const sending=beginSync(original,s,command.operationId);
    await store.compareAndSet(s,original.revision,sending.snapshot);
    // Acknowledged earlier receipt is unrelated to the interrupted command.
    const second=enqueueSync(sending.snapshot,s,{...command,operationId:'earlier-op',sourceId:'enq-2'});
    await store.compareAndSet(s,sending.snapshot.revision,second);
    process.send?.({ready:true});
    setInterval(()=>{},1000);
  }catch{process.send?.({ready:false});process.exitCode=1;process.disconnect();}
});

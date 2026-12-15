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
    const original=enqueueSync(emptySyncSnapshot(s.accountId),s,{...command,operationId:'earlier-op',sourceId:'enq-2'});
    await store.compareAndSet(s,null,original);
    const first=beginSync(original,s,'earlier-op');
    await store.compareAndSet(s,original.revision,first.snapshot);
    const acknowledged=settleSync(first.snapshot,s,first.dispatch,{kind:'http',status:200,body:{ok:true,receipt:{
      requirementId:'2d4304e7-01b7-4be0-9b37-a4233b0f0002',clientId:'2d4304e7-01b7-4be0-9b37-a4233b0f0001',version:1}}});
    await store.compareAndSet(s,first.snapshot.revision,acknowledged);
    const second=enqueueSync(acknowledged,s,command);
    await store.compareAndSet(s,acknowledged.revision,second);
    const sending=beginSync(second,s,command.operationId);
    await store.compareAndSet(s,second.revision,sending.snapshot);
    process.send?.({ready:true});
    setInterval(()=>{},1000);
  }catch{process.send?.({ready:false});process.exitCode=1;process.disconnect();}
});

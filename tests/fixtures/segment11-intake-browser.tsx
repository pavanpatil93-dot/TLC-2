import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../src/index.css';
import {SessionSafeIntakeReview,type IntakeSession,type IntakeTransport} from '../../src/components/SessionSafeIntakeReview';
type Pending={id:number;kind:'load'|'save';sourceId:string;signal:AbortSignal;resolve:(data:unknown)=>void;command?:Parameters<IntakeTransport['save']>[0]};
const pending:Pending[]=[];let next=0;
const transport:IntakeTransport={
 load:(sourceId,signal)=>new Promise(resolve=>pending.push({id:++next,kind:'load',sourceId,signal,resolve})),
 save:(command,signal)=>new Promise(resolve=>pending.push({id:++next,kind:'save',sourceId:command.sourceId,signal,resolve,command}))
};
function complete(id:number,label:string){
 const p=pending.find(x=>x.id===id);if(!p)return false;
 if(p.kind==='save'){p.resolve({sourceId:p.sourceId,sourceVersion:'v1',draftIndex:0,version:1,status:'Review Required'});return true;}
 p.resolve({sourceId:p.sourceId,version:'v1',fingerprint:'a'.repeat(64),result:{status:'single',drafts:[{classification:'commercial',fields:{project:label,type:'Office'},evidence:[{field:'project',value:label,line:1,segment:1},{field:'type',value:'Office',line:1,segment:2}],completeness:{percent:33,missing:['transaction','locality','area','primaryAmount']},requiresReview:true}]}});return true;
}
function App(){
 const [session,setSession]=useState<IntakeSession|null>({accountId:'a-1',generation:'g1',authorized:true});
 const [source,setSource]=useState('source-1');
 return <main className="mx-auto max-w-2xl p-3"><button onClick={()=>setSession({accountId:'a-2',generation:'g2',authorized:true})}>Switch account</button><button onClick={()=>setSession(null)}>Logout</button><button onClick={()=>setSession({accountId:'a-1',generation:'g3',authorized:true})}>New session</button><button onClick={()=>setSource('source-2')}>Switch source</button><SessionSafeIntakeReview session={session} sourceId={source} transport={transport}/></main>;
}
Object.assign(window,{intakeFixture:{pending:()=>pending.map(p=>({id:p.id,kind:p.kind,aborted:p.signal.aborted,sourceId:p.sourceId,operationId:p.command?.operationId})),complete}});
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);

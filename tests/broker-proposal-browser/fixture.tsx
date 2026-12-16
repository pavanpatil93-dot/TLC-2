import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrokerProposalManagement} from '../../src/components/BrokerProposalManagement';
import type {ProposalScope,ProposalTransport} from '../../src/utils/brokerProposalClient';
import '../../src/index.css';

const base:ProposalScope={id:'staff-a',role:'Admin',status:'Active',division:'Commercial',authenticated:true,staff:true,adminPortal:true};
type Call={method:string;path:string;body?:string;signal:AbortSignal;resolve:(v:{status:number;data:unknown})=>void;reject:(e:Error)=>void};
const calls:Call[]=[];
const transport:ProposalTransport=req=>new Promise((resolve,reject)=>calls.push({...req,resolve,reject}));
const root=createRoot(document.getElementById('root')!);
let changeScope:(v:ProposalScope)=>void,changeSession:(v:string)=>void,changePair:(v:{requirementId:string;propertyId:string})=>void;
function Harness(){
 const [scope,setScope]=useState(base),[sessionKey,setSession]=useState('login-a'),[candidate,setPair]=useState({requirementId:'req-a',propertyId:'prop-a'});
 changeScope=setScope;changeSession=setSession;changePair=setPair;
 return <main className="mx-auto max-w-4xl p-2 sm:p-6"><BrokerProposalManagement scope={scope} sessionKey={sessionKey} candidate={candidate} enabled transport={transport}/></main>;
}
const fixture={
 calls:()=>calls.map(c=>({method:c.method,path:c.path,body:c.body,aborted:c.signal.aborted})),
 respond:(i:number,status:number,data:unknown)=>calls[i].resolve({status,data}),
 lose:(i:number)=>calls[i].reject(Error('synthetic connection loss')),
 account:(id:string,key:string)=>{changeScope({...base,id});changeSession(key);},
 suspend:()=>changeScope({...base,status:'Suspended'}),
 pair:(requirementId:string,propertyId:string)=>changePair({requirementId,propertyId}),
};
Object.assign(window,{proposalFixture:fixture});
root.render(<Harness/>);

import type {ShortsVisitCommand,ShortsVisitReceipt} from './shortsVisitContract';
export type VisitTarget=ShortsVisitCommand['association'];
export type VisitSession=Readonly<{generation:string;csrfToken:string}>;
export interface VisitSessionSource {getSnapshot():VisitSession|null;subscribe(listener:()=>void):()=>void}
export type VisitOutcome={kind:'receipt';receipt:ShortsVisitReceipt}|{kind:'blocked'}|{kind:'uncertain'};
export type VisitSubmit=(command:ShortsVisitCommand,csrfToken:string,signal:AbortSignal)=>Promise<VisitOutcome>;
export type VisitState=Readonly<{status:'signed-out'|'draft'|'submitting'|'uncertain'|'blocked'|'receipt';selection:VisitTarget|null;consent:boolean;receipt:ShortsVisitReceipt|null}>;
export function createShortsVisitController(opts:{session:VisitSessionSource;submit:VisitSubmit;createRequestKey:()=>string;shortId:string;associations:readonly {type:string;publicRef:string}[]}):{choices:readonly VisitTarget[];connect():()=>void;getSnapshot():VisitState;subscribe(l:()=>void):()=>void;select(type:string,publicRef:string):void;consent(value:boolean):void;cancel():void;send():Promise<void>};

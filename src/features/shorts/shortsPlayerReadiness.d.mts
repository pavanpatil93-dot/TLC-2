export type PlayerReadinessState='loading'|'frame-loaded'|'ready'|'failed';
export interface PlayerReadinessEvents {frameLoaded():void;ready():void;fail():void}
export function createPlayerReadiness(opts:{schedule:(fn:()=>void,ms:number)=>number;cancel:(id:number)=>void;timeoutMs?:number}):{start():PlayerReadinessEvents;stop():void;getSnapshot():PlayerReadinessState;subscribe(f:()=>void):()=>void};

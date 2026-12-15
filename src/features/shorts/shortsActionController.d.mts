import type {ShortsItem,ShortsAssociation} from './shortsFeedController.mjs';
export type ActionRequest = {action:'playback';consent:boolean}|({action:'association'}&ShortsAssociation);
export type PlaybackResult = {mode:'external-link';provider:ShortsItem['provider'];url:string}|{mode:'consent-gated-youtube-embed';provider:'youtube';embedUrl:string;fallbackUrl:string};
export type AssociationResult = ({kind:'canonical-path';path:string}|{kind:'public-reference'})&ShortsAssociation;
export type ActionResult = PlaybackResult|AssociationResult;
export type ActionLoader = (id:string,request:ActionRequest,signal:AbortSignal)=>Promise<unknown>;
export type ActionState = Readonly<{shortId:string|null;status:'idle'|'loading'|'ready'|'error';result:ActionResult|null}>;
export function createShortsActionController(loader:ActionLoader):{subscribe(l:()=>void):()=>void;getSnapshot():ActionState;close():void;run(item:ShortsItem,request:ActionRequest):Promise<ActionResult|null>};

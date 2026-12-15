export type ShortsCategory = 'property-tour'|'project-tour'|'broker-showcase'|'developer-launch'|'market-update'|'investment-opportunity';
export type ShortsAssociation = Readonly<{type:'property'|'project'|'broker'|'developer';publicRef:string}>;
export type ShortsItem = Readonly<{shortId:string;provider:'youtube'|'instagram'|'facebook';sourceUrl:string;category:ShortsCategory|null;associations:readonly ShortsAssociation[];playback:Readonly<{mode:'external-link';url:string}>}>;
export type ShortsQuery = {category:ShortsCategory|null;limit:number;cursor:string|null};
export type ShortsLoader = (query:ShortsQuery,signal:AbortSignal)=>Promise<unknown>;
export type ShortsState = Readonly<{category:ShortsCategory|null;items:readonly ShortsItem[];nextCursor:string|null;status:'idle'|'loading'|'loading-more'|'ready'|'error';error:string|null;needsRefresh:boolean}>;
export interface ShortsController {getSnapshot():ShortsState;subscribe(listener:()=>void):()=>void;refresh():Promise<void>;setCategory(category:ShortsCategory|null):Promise<void>;loadMore():Promise<void>;cancel():void;}
export function createShortsFeedController(loadPage:ShortsLoader):ShortsController;

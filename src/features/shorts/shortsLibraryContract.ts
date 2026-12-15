import type {ShortsCategory,ShortsItem} from './shortsFeedController.mjs';
export type LibraryCommand=Readonly<({action:'save'|'remove';shortId:string}|{action:'set-preferences';categories:readonly ShortsCategory[];consent:true}|{action:'clear-saves'|'clear-library'|'disable-personalization'|'purge-revoked-preferences'})&{expectedRevision:number}>;
export type LibrarySnapshot=Readonly<{revision:number;items:readonly ShortsItem[];unavailableCount:number;preferences:Readonly<{enabled:boolean;categories:readonly ShortsCategory[]}>}>;
export type LibraryMutation=Readonly<{status:'updated'|'unchanged'|'conflict'|'limit';revision:number}>;
export type LibraryError=Readonly<{error:'not-found'|'method-not-allowed'|'request-too-large'|'invalid-request'|'authentication-required'|'request-forbidden'|'library-not-available'|'library-unavailable'}>;
export const libraryPath='/api/shorts/account-library' as const;
export function libraryCommandPath(command:LibraryCommand):string{
 switch(command.action){
  case 'disable-personalization':return libraryPath+'/preferences/disable';
  case 'purge-revoked-preferences':return libraryPath+'/preferences/purge';
  case 'clear-library':return libraryPath+'/clear';
  default:return libraryPath+'/commands';
 }
}

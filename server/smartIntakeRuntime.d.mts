import type { AuthenticatedPrincipal } from './roles.js';
export function canUseIntake(p:unknown,kind?:unknown):boolean;
export function validateFiles(files:unknown):unknown[];
export function sealDraft(draft:unknown,account:string,secret:string,now?:number):string;
export function openDraft(token:unknown,account:string,secret:string,now?:number):any;
export function parseIntake(body:unknown,p:AuthenticatedPrincipal):any;
export function reviewIntake(draft:any,edits:unknown,p:AuthenticatedPrincipal):any;

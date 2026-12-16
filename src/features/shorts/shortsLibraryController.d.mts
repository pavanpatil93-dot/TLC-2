import type {LibraryCommand,LibrarySnapshot,LibraryMutation} from './shortsLibraryContract';
import type {VisitSessionSource} from './shortsVisitController.mjs';
export interface LibraryTransport {read(csrf:string,signal:AbortSignal):Promise<unknown>;mutate(command:LibraryCommand,csrf:string,signal:AbortSignal):Promise<LibraryMutation|null>}
export type LibraryState=Readonly<{status:'idle'|'signed-out'|'loading'|'ready'|'saving'|'error';snapshot:LibrarySnapshot|null;message:string|null}>;
export function validateLibrarySnapshot(raw:unknown):LibrarySnapshot|null;
export function createLibraryController(opts:{session:VisitSessionSource;transport:LibraryTransport}):{getSnapshot():LibraryState;subscribe(f:()=>void):()=>void;connect():()=>void;refresh(message?:string|null):Promise<void>;mutate(command:LibraryCommand):Promise<void>;suspend():void};

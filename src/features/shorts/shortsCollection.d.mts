import type {ShortsLoader,ShortsAssociation,ShortsQuery} from './shortsFeedController.mjs';
export type ScopedShortsQuery=ShortsQuery&{associationType:ShortsAssociation['type'];publicRef:string};
export type ScopedShortsLoader=(query:ScopedShortsQuery,signal:AbortSignal)=>Promise<unknown>;
export function createScopedShortsLoader(loader:ScopedShortsLoader,scope:ShortsAssociation):ShortsLoader;

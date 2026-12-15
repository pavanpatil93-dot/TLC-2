import {createShortsActionController,type ActionLoader} from './shortsActionController.mjs';
export interface ShortsPlaybackCoordinator {claim(revoke:()=>void):{isCurrent():boolean;release():void}}
export function createShortsPlaybackCoordinator():ShortsPlaybackCoordinator;
export const documentShortsPlaybackCoordinator:ShortsPlaybackCoordinator;
export function createCoordinatedShortsActions(loader:ActionLoader,coordinator:ShortsPlaybackCoordinator):ReturnType<typeof createShortsActionController>;

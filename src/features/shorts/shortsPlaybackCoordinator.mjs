import {createShortsActionController} from './shortsActionController.mjs';

export function createShortsPlaybackCoordinator(){
 // One lease across all mounted Shorts surfaces in this JS document.
 // No global browser events, credentials, storage or provider calls.
 let active=null;
 function claim(revoke){
  if(typeof revoke!=='function')throw Error('invalid-playback-owner');
  const previous=active,lease={revoke};active=lease;
  // Assign first: an old owner's cleanup cannot release a newer lease.
  if(previous)previous.revoke();
  return Object.freeze({isCurrent:()=>active===lease,release(){if(active===lease)active=null}});
 }
 return Object.freeze({claim});
}

export function createCoordinatedShortsActions(loader,coordinator){
 const actions=createShortsActionController(loader);
 if(typeof coordinator?.claim!=='function')throw Error('invalid-playback-coordinator');
 let lease=null,epoch=0;
 const close=()=>{epoch++;const old=lease;lease=null;old?.release();actions.close()};
 async function run(item,request){
  close();const n=epoch;
  // Playback including pending eligibility and external-link preparation is
  // exclusive. Association actions also retire this surface's current player.
  if(request.action==='playback')lease=coordinator.claim(close);
  const owned=lease;
  const result=await actions.run(item,request);
  if(n!==epoch||(owned&&!owned.isCurrent()))return null;
  if(!result&&owned){owned.release();lease=null}
  return result;
 }
 return Object.freeze({subscribe:actions.subscribe,getSnapshot:actions.getSnapshot,close,run});
}

export const documentShortsPlaybackCoordinator=createShortsPlaybackCoordinator();

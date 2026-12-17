import {createPublicShortsFeed} from './tlcShortsPublicFeed.mjs';
import {createPublicShortsReader} from './tlcShortsPublicRead.mjs';
import {createShortsPublicActions} from './tlcShortsPublicActions.mjs';
import {createShortsPublicHttpHandler} from './tlcShortsPublicHttp.mjs';
import {createShortsActionHttpHandler} from './tlcShortsActionHttp.mjs';
import {createPolicyBackedShortsCommitter} from './tlcShortsModerationPolicy.mjs';

// Instantiate only after the host has approved durable schema and authoritative
// evidence readers. No fallback store, development fixture or client evidence.
export function createShortsRuntime({adapter,codec,clock=Date.now}){
 const read=createShortsPublicHttpHandler({feed:createPublicShortsFeed(adapter,codec,{clock}),reader:createPublicShortsReader(adapter,{clock})});
 const action=createShortsActionHttpHandler(createShortsPublicActions(adapter,{clock}));
 const moderation=createPolicyBackedShortsCommitter(adapter);
 return Object.freeze({
  async publicRequest(method,target){
   const isAction=/^\/api\/public\/shorts\/[^/?]+\/(playback|association)\?/.test(target);
   return (isAction?action:read).handle({method,target});
  },
  async moderate(actorId,command){
   if(!command||Object.keys(command).length!==3||!['approve','reject','publish','withdraw'].includes(command.action)||
      typeof command.id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(command.id)||
      !Number.isSafeInteger(command.expectedVersion)||command.expectedVersion<1)throw Error('invalid-command');
   const result=await moderation.commit(actorId,command);
   return {ok:true,id:command.id,version:command.expectedVersion+1};
  }
 });
}

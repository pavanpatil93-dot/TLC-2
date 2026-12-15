import {useEffect,useMemo,useState,useSyncExternalStore,type ReactNode} from 'react';
import {createPlayerReadiness,type PlayerReadinessEvents} from './shortsPlayerReadiness.mjs';
import type {PlaybackResult} from './shortsActionController.mjs';
export type EmbedDescriptor=Extract<PlaybackResult,{mode:'consent-gated-youtube-embed'}>;
export type ShortsPlayerRenderer=(descriptor:EmbedDescriptor,events:PlayerReadinessEvents)=>ReactNode;
export function ShortsPlayerAttempt({descriptor,renderPlayer,onRetry,onFallback,timeoutMs=10000}:{descriptor:EmbedDescriptor;renderPlayer?:ShortsPlayerRenderer;onRetry:()=>void;onFallback:()=>void;timeoutMs?:number}){
 const c=useMemo(()=>createPlayerReadiness({schedule:(f,ms)=>window.setTimeout(f,ms),cancel:id=>window.clearTimeout(id),timeoutMs}),[descriptor,timeoutMs]);
 const state=useSyncExternalStore(c.subscribe,c.getSnapshot,c.getSnapshot);
 const [attempt,setAttempt]=useState<{owner:typeof c;events:PlayerReadinessEvents}|null>(null);
 useEffect(()=>{setAttempt({owner:c,events:c.start()});return()=>c.stop()},[c]);
 const events=attempt?.owner===c?attempt.events:null;
 return <div className="tlc-shorts__attempt" aria-busy={state==='loading'}>
  <p role="status" aria-live="polite">{state==='loading'?'Loading player…':state==='frame-loaded'?'Player frame loaded. Playback availability is not confirmed.':state==='ready'?'Player reports ready. Use the player controls to start.':''}</p>
  {state==='failed'?<><p role="alert">The player could not be loaded. Retry or use the original platform.</p><button type="button" onClick={onRetry}>Retry player</button></>:events&&(renderPlayer?renderPlayer(descriptor,events):<iframe title="YouTube Short player" loading="lazy" src={descriptor.embedUrl} onLoad={events.frameLoaded} onError={events.fail} referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation" allow="encrypted-media; fullscreen" allowFullScreen/>)}
  <button type="button" onClick={onFallback}>Use original platform instead</button>
 </div>
}

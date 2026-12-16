// Isolated readiness state. Frame document load is not verified provider playback.
export function createPlayerReadiness({schedule,cancel,timeoutMs=10000}){
 if(typeof schedule!=='function'||typeof cancel!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>15000)throw Error('invalid-player-timing');
 let state='loading',epoch=0,timer=null,active=false;const listeners=new Set();
 const publish=s=>{if(state===s)return;state=s;for(const f of [...listeners])f()};
 const clear=()=>{if(timer!==null){cancel(timer);timer=null}};
 function start(){
  clear();const n=++epoch;active=true;publish('loading');
  const valid=()=>active&&n===epoch;
  const fail=()=>{if(!valid()||state==='failed')return;clear();publish('failed')};
  timer=schedule(fail,timeoutMs);
  return Object.freeze({
   frameLoaded(){if(valid()&&state==='loading'){clear();publish('frame-loaded')}},
   ready(){if(valid()&&(state==='loading'||state==='frame-loaded')){clear();publish('ready')}},
   fail
  });
 }
 function stop(){active=false;epoch++;clear()}
 return Object.freeze({start,stop,getSnapshot:()=>state,subscribe(f){listeners.add(f);return()=>listeners.delete(f)}});
}

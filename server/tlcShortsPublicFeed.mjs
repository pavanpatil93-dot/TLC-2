import {createPublicShortsProjectionPolicy} from './tlcShortsPublicRead.mjs';

// TLC-SHORTS-001 P2 cycle 01. Bounded internal feed query, not an HTTP route.
export function createPublicShortsFeed(adapter,codec,{clock=Date.now}={}){
  // Cursor codec must provide authenticated encryption; no plaintext cursor IDs.
  // Candidate query and projection share one transaction. The page is not a
  // cross-request snapshot: current rights/eligibility are rechecked every page.
  if(typeof adapter?.transaction!=='function'||typeof codec?.seal!=='function'||typeof codec?.open!=='function'||typeof clock!=='function')throw Error('invalid-feed-adapter');
  const policy=createPublicShortsProjectionPolicy({clock});
  const validId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x);
  const categories=['property-tour','project-tour','broker-showcase','developer-launch','market-update','investment-opportunity'];
  const types=['property','project','broker','developer'];
  const invalid=()=>{throw Error('invalid-feed-query')};
  const scanLimit=64, ttlMs=15*60*1000;
  async function getPage(query={}){
    if(!query||typeof query!=='object'||Array.isArray(query)||Object.keys(query).some(k=>!['limit','cursor','category','associationType','publicRef'].includes(k)))invalid();
    const {limit=12,cursor=null,category=null,associationType=null,publicRef=null}=query;
    if(!Number.isInteger(limit)||limit<1||limit>20||(category!==null&&!categories.includes(category))||(associationType!==null&&!types.includes(associationType))||(publicRef!==null&&(!associationType||!validId(publicRef))))invalid();
    const scope=JSON.stringify([category,associationType,publicRef,limit]);
    const now=clock();
    if(!Number.isSafeInteger(now)||now<0||now>Number.MAX_SAFE_INTEGER-ttlMs)throw Error('public-shorts-feed-unavailable');
    let after=null, expiresAt=now+ttlMs;
    if(cursor!==null){
      if(typeof cursor!=='string'||cursor.length<1||cursor.length>2048)invalid();
      let data;
      try{data=codec.open(cursor)}catch{invalid()}
      if(!data||data.v!==1||data.scope!==scope||!validId(data.after)||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=now||data.expiresAt>now+ttlMs)invalid();
      after=data.after;expiresAt=data.expiresAt;
    }
    try{
      const page=await adapter.transaction(async tx=>{
        const ids=await tx.listCandidateIds({after,limit:scanLimit+1});
        if(!Array.isArray(ids)||ids.length>scanLimit+1)throw Error('candidate-contract');
        let prev=after;
        for(const id of ids){if(!validId(id)||(prev!==null&&id<=prev))throw Error('candidate-order');prev=id}
        const selected=[],seen=new Set();let examined=0,last=after;
        for(const id of ids.slice(0,scanLimit)){
          if(selected.length>=limit)break;
          examined++;last=id;
          const candidate=await policy.project(tx,id);
          if(!candidate)continue;
          const p=candidate.projection;
          if(category!==null&&candidate.category!==category)continue;
          if(associationType!==null&&!p.associations.some(a=>a.type===associationType&&(publicRef===null||a.publicRef===publicRef)))continue;
          const key=JSON.stringify([p.provider,p.sourceUrl]);
          if(seen.has(key))continue;seen.add(key);
          selected.push(candidate);
        }
        return {selected,more:examined<ids.length,last};
      });
      // Expiry can occur while reading other candidates or committing the page.
      const items=page.selected.filter(policy.isFreshCandidate).map(({projection:p,category})=>({
        ...p,category,playback:{mode:'external-link',url:p.sourceUrl}
      }));
      if(page.more&&clock()>=expiresAt)throw Error('cursor-expired-during-read');
      const nextCursor=page.more?codec.seal({v:1,scope,after:page.last,expiresAt}):null;
      if(page.more&&(typeof nextCursor!=='string'||nextCursor.length<1||nextCursor.length>2048))throw Error('cursor-contract');
      return {items,nextCursor};
    }catch{throw Error('public-shorts-feed-unavailable')}
  }
  return Object.freeze({getPage});
}

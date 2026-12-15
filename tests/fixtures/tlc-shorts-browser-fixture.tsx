import React from 'react';
import {createRoot} from 'react-dom/client';
import {ShortsFeed} from '../../src/features/shorts/ShortsFeed';
import type {ShortsLoader} from '../../src/features/shorts/shortsFeedController.mjs';
const item=(n:number,category='property-tour')=>({shortId:'s'+n,provider:'facebook',sourceUrl:'https://www.facebook.com/reel/'+n+'/',category,associations:[{type:'property',publicRef:'listing-'+n}],playback:{mode:'external-link',url:'https://www.facebook.com/reel/'+n+'/'}});
let fail=false,explored='',revoked=false;
const load:ShortsLoader=async q=>{if(fail)throw Error('fixture');if(q.category==='project-tour')return {items:[],nextCursor:null};if(q.cursor==='next')return {items:[item(1),item(2)],nextCursor:null};return {items:[item(1)],nextCursor:'next'}};
const root=createRoot(document.getElementById('root')!);
const action:import('../../src/features/shorts/shortsActionController.mjs').ActionLoader=async(id,q)=>{
 if(revoked)throw Error('revoked');
 if(q.action==='association')return {kind:'canonical-path',type:q.type,publicRef:q.publicRef,path:'/properties/listing-1'};
 const n=id.slice(1);return {mode:'external-link',provider:'facebook',url:'https://www.facebook.com/reel/'+n+'/'};
};
root.render(<ShortsFeed loadPage={load} loadAction={action} onNavigate={a=>{explored=a.publicRef}}/>);
const check=(v:unknown,label:string)=>{if(!v)throw Error(label)};
const wait=async (predicate:()=>unknown)=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,20))}throw Error('timeout')};
const button=(name:string)=>[...document.querySelectorAll('button')].find(b=>b.textContent?.trim()===name);
const click=(name:string)=>{const b=button(name);check(b&&!b.disabled,'missing button '+name);b!.click()};
const cards=()=>[...document.querySelectorAll<HTMLElement>('.tlc-shorts__card')];
async function run(){
 await wait(()=>cards().length===1);click('Load more Shorts');await wait(()=>cards().length===2);
 check(cards()[0].tabIndex===0,'keyboard tab entry');cards()[0].focus();cards()[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));check(document.activeElement===cards()[1],'arrow focus');
 click('Prepare original video');await wait(()=>cards()[0].querySelector('a'));
 const link=cards()[0].querySelector('a');check(link?.getAttribute('href')==='https://www.facebook.com/reel/1/'&&link.rel.includes('noopener')&&link.rel.includes('noreferrer'),'safe fallback');
 check(!document.querySelector('iframe,video'),'no autoplay/embed');click('Explore property');await wait(()=>explored==='listing-1');
 const layout=getComputedStyle(cards()[0]).gridTemplateColumns.split(' ').length;check(layout===(innerWidth<=640?1:2),'responsive columns');
 check(getComputedStyle(cards()[0]).outlineStyle!==undefined,'focus styles available');
 click('Projects');await wait(()=>cards().length===0&&document.querySelector('[role=status]')?.textContent?.includes('No Shorts available'));
 check(button('Projects')?.getAttribute('aria-pressed')==='true','filter state');
 click('All');await wait(()=>cards().length===1);fail=true;click('Refresh');await wait(()=>document.querySelector('[role=alert]'));check(cards().length===0,'error removes stale cards');fail=false;click('Try again');await wait(()=>cards().length===1);
 revoked=true;click('Prepare original video');await wait(()=>cards()[0].querySelector('[role=alert]'));check(!cards()[0].querySelector('a'),'revoked fallback hidden');revoked=false;
 const yt=(n:number)=>{const contentId=n===1?'AbCdEf123_-':'ZZZZZZZZZZZ',sourceUrl='https://www.youtube.com/watch?v='+contentId;return {...item(n),provider:'youtube',sourceUrl,playback:{mode:'external-link',url:sourceUrl}}};
 const loadYT:ShortsLoader=async()=>({items:[yt(1),yt(2)],nextCursor:null});
 const actionYT:import('../../src/features/shorts/shortsActionController.mjs').ActionLoader=async(id,q)=>{
  const x=yt(id==='s1'?1:2);
  if(q.action==='playback'&&q.consent)return {mode:'consent-gated-youtube-embed',provider:'youtube',embedUrl:'https://www.youtube-nocookie.com/embed/'+x.sourceUrl.slice(-11),fallbackUrl:x.sourceUrl};
  return {mode:'external-link',provider:'youtube',url:x.sourceUrl};
 };
 root.render(<ShortsFeed key="youtube" loadPage={loadYT} loadAction={actionYT} renderPlayer={p=><div data-synthetic-player={p.embedUrl}>Synthetic player</div>}/>);
 await wait(()=>cards().length===2&&cards()[0].textContent?.includes('Allow YouTube player'));
 check(!document.querySelector('[data-synthetic-player],iframe'),'no player before consent');
 const allow=(n:number)=>{const card=cards()[n];card.scrollIntoView();[...card.querySelectorAll('button')].find(b=>b.textContent==='Allow YouTube player')!.click()};
 allow(0);await wait(()=>cards()[0].querySelector('[data-synthetic-player]'));
 allow(1);await wait(()=>cards()[1].querySelector('[data-synthetic-player]'));check(document.querySelectorAll('[data-synthetic-player]').length===1,'one active player');
 click('Close playback');await wait(()=>!document.querySelector('[data-synthetic-player]'));check(!document.querySelector('iframe'),'no external player requests');
 document.getElementById('result')!.textContent='PASS';
}
run().catch(e=>{document.getElementById('result')!.textContent='FAIL: '+String(e)});

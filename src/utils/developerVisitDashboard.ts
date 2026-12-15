import type { VisitScanPage } from '../../server/developerVisitStatus.ts';

export type VisitDashboardState = {
  scope:string; requestId:number;
  phase:'loading'|'ready'|'partial'|'empty'|'unavailable'|'stale'|'error';
  page:VisitScanPage|null;
};
export function startVisitDashboardRequest(previous:VisitDashboardState|null,scope:string):VisitDashboardState {
 return {scope,requestId:(previous?.requestId??0)+1,phase:'loading',page:null};
}
export type VisitDashboardResult =
 | {kind:'success';page:VisitScanPage}
 | {kind:'unavailable'|'stale'|'error'};
/** scope includes session generation, project and filter. Never persist this state
 * or mix windows; request IDs prevent late/replayed responses updating a new view.
 * Unmount/reset on logout and scope change; all counts are window-local.
 */
export function settleVisitDashboardRequest(state:VisitDashboardState,scope:string,requestId:number,result:VisitDashboardResult):VisitDashboardState {
 if(state.scope!==scope||state.requestId!==requestId||state.phase!=='loading')return state;
 if(result.kind!=='success')return {...state,phase:result.kind,page:null};
 const page=result.page;
 const phase=page.coverage==='partial'?'partial':page.summary.totalVisits===0?'empty':'ready';
 return {...state,phase,page};
}
export function visitDashboardDisplay(state:VisitDashboardState) {
 const page=state.page;
 return {phase:state.phase,totalVisits:page?.coverage==='complete'?page.summary.totalVisits:null,
   observedVisits:page?.summary.observedVisits??null,
   counts:page?.summary??null,items:page?.items??[],
   canContinue:!!page?.nextCursor,
   filteredEmpty:!!page&&page.items.length===0&&page.summary.observedVisits>0,
   message:state.phase==='partial'?'Showing a bounded visit window; project totals are unknown.':
   state.phase==='empty'?'No registered visits in this project.':
   state.phase==='loading'?'Loading visits…':
   state.phase==='unavailable'?'Visit data unavailable.':
   state.phase==='stale'?'Visit data changed. Restart listing.':
   state.phase==='error'?'Unable to load visits. Try again.':null};
}

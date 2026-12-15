import React from 'react';
// Isolated PR24 companion; server owns all validation and draft persistence.
export interface IntakeReviewModel {
  sourceId:string;version:string;fingerprint:string;
  result:{status:string;drafts:readonly {classification:string;fields:Record<string,string|number>;evidence:readonly {field:string;value:string|number;line:number;segment:number}[];completeness:{percent:number;missing:readonly string[]};requiresReview:boolean}[]};
}
export function PropertyIntakeReview({review,selected,onSelect,onSave,busy,error}:{review:IntakeReviewModel|null;selected:number;onSelect:(index:number)=>void;onSave:()=>void;busy:boolean;error?:string}){
  const draft=review?.result.drafts[selected];
  const allowed=!!review&&['single','separated'].includes(review.result.status)&&draft?.classification==='commercial'&&draft.requiresReview===true;
  return <section aria-label="Commercial property draft review" className="space-y-4 rounded-2xl border border-slate-200 p-4">
    <header><h2 className="text-lg font-semibold">Review extracted property</h2><p className="text-sm opacity-75">Private draft only. Completeness does not establish ownership, verification or publication approval.</p></header>
    {error&&<p role="alert" className="text-sm text-red-700">Unable to save or retrieve this draft. Refresh and review again.</p>}
    {!review?<p role="status">No authorized source loaded.</p>:<>
      <label className="block text-sm font-medium">Property draft<select className="mt-1 block w-full rounded border p-2" value={selected} onChange={e=>onSelect(Number(e.target.value))} disabled={busy}>{review.result.drafts.map((_,i)=><option key={i} value={i}>Property {i+1}</option>)}</select></label>
      {draft&&<><p role="status" className="text-sm">{draft.completeness.percent}% core-field completeness · Review required</p>
      <dl className="grid gap-3 sm:grid-cols-2">{Object.entries(draft.fields).map(([field,value])=><div key={field} className="min-w-0 rounded-lg border p-3"><dt className="text-xs font-medium opacity-75">{field}</dt><dd className="break-words font-medium">{String(value)}</dd><dd className="text-xs opacity-70">{draft.evidence.filter(e=>e.field===field).map(e=>'Line '+e.line+', part '+e.segment).join(' · ')}</dd></div>)}</dl>
      {draft.completeness.missing.length>0&&<p className="text-sm">Missing: {draft.completeness.missing.join(', ')}</p>}</>}
      {!allowed&&<p role="status">Source requires manual review before a draft can be saved.</p>}
      <button type="button" disabled={!allowed||busy} onClick={onSave} className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-40">{busy?'Saving…':'Save private draft'}</button>
    </>}
  </section>;
}

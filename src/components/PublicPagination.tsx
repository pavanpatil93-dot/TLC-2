import React,{useRef} from 'react';
interface Props{label:string;page:number;pages:number;total:number;first:number;last:number;onPage:(n:number)=>void;}
export const PublicPagination:React.FC<Props>=({label,page,pages,total,first,last,onPage})=>{
  const status=useRef<HTMLSpanElement>(null);
  const go=(n:number)=>{onPage(n);status.current?.focus({preventScroll:true});};
  return <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-xs">
    <span ref={status} tabIndex={-1} role="status" aria-live="polite" className="min-w-0 focus-visible:outline-2 focus-visible:outline-[#E96932]">{total?first+'–'+last+' of '+total:'0 results'} · Page {page} of {pages}</span>
    <div className="flex flex-wrap gap-1">
      <button type="button" aria-label={'First page: '+label} disabled={page===1} onClick={()=>go(1)} className="min-h-11 min-w-11 rounded border px-2 disabled:opacity-40">First</button>
      <button type="button" aria-label={'Previous page: '+label} disabled={page===1} onClick={()=>go(page-1)} className="min-h-11 min-w-11 rounded border px-2 disabled:opacity-40">Previous</button>
      <button type="button" aria-label={'Next page: '+label} disabled={page===pages} onClick={()=>go(page+1)} className="min-h-11 min-w-11 rounded border px-2 disabled:opacity-40">Next</button>
      <button type="button" aria-label={'Last page: '+label} disabled={page===pages} onClick={()=>go(pages)} className="min-h-11 min-w-11 rounded border px-2 disabled:opacity-40">Last</button>
    </div>
  </nav>;
};

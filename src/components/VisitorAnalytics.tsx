import {useEffect,useState} from 'react';
import {BarChart3,RefreshCw} from 'lucide-react';
import {apiRequest} from '../lib/apiClient';

type Row={label:string;views:number};
type Report={visitors:number;live:number;views:number;seconds:number;whatsapp:number;calls:number;trend:Row[];sources:Row[]|null;listings:Row[]|null};

function Ranking({title,rows}:{title:string;rows:Row[]|null}){
  return <div className="min-w-0">
    <h4 className="mb-3 font-semibold">{title} <span className="float-right text-xs font-normal opacity-70">Views</span></h4>
    {rows?.length ? rows.map((row,i)=><div key={i} className="mb-3">
      <div className="flex justify-between gap-2 text-xs"><span className="break-words">{row.label}</span><b>{row.views}</b></div>
      <div className="mt-1 h-1 rounded bg-slate-200 dark:bg-slate-700"><div className="h-full rounded bg-teal-600" style={{width:100*row.views/rows[0].views+'%'}}/></div>
    </div>):<p className="text-sm opacity-70">No views recorded yet.</p>}
  </div>
}

export function VisitorAnalytics(){
  const [days,range]=useState(7);
  const [data,set]=useState<Report>();
  const [error,fail]=useState(false);
  const [reload,refresh]=useState(0);
  useEffect(()=>{
    let active=true;
    async function load(){
      const res=await apiRequest<{report:Report}>('/api/admin/traffic?days='+days,{cache:'no-store'});
      if(active){set(res.ok?res.data?.report:undefined);fail(!res.ok||!res.data?.report)}
    }
    void load();
    const timer=setInterval(()=>{if(!document.hidden) void load()},60000);
    return ()=>{active=false;clearInterval(timer)};
  },[days,reload]);
  const avg=data?.visitors?Math.round(data.seconds/data.visitors):0;
  const max=Math.max(1,...(data?.trend||[]).map(t=>t.views));
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-xl font-bold"><BarChart3 className="text-teal-600"/>Visitor Analytics</h2>
      <div className="flex items-center gap-1 text-xs">
        {[1,7,30].map(n=><button key={n} aria-pressed={days===n} className={'rounded-lg px-3 py-2 font-semibold '+(days===n?'bg-teal-700 text-white':'hover:bg-teal-500/10')} onClick={()=>{if(n!==days){set(undefined);fail(false);range(n)}}}>{n===1?'Today':n+' days'}</button>)}
        <button aria-label="Refresh visitor analytics" className="p-2" onClick={()=>{set(undefined);fail(false);refresh(x=>x+1)}}><RefreshCw size={16}/></button>
      </div>
    </div>
    {error?<p role="alert" className="my-4">Visitor data unavailable. Try refreshing.</p>:!data?<p role="status" className="my-4">Loading traffic…</p>:<>
      <div className="my-5 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {Object.entries({'Unique browsers':data.visitors,'Last 5 minutes':data.live,'Page views':data.views,'Time per browser':Math.floor(avg/60)+'m '+avg%60+'s','WhatsApp clicks':data.whatsapp,'Call clicks':data.calls}).map(([k,v])=>
          <div key={k} className="rounded-xl bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs opacity-75">{k}</p><p className="mt-1 text-xl font-semibold tabular-nums">{v}</p></div>)}
      </div>
      {days>1 && <div className="mb-6"><h4 className="text-sm font-semibold">Daily visitors</h4>
        <div className="flex h-28 items-end gap-1 border-b border-slate-300">
          {data.trend.map(t=><div key={t.label} className="group relative flex-1 rounded-t bg-teal-600 hover:bg-teal-400" tabIndex={0} aria-label={t.label+' · '+t.views+' visitors'} style={{height:t.views?Math.max(3,t.views/max*76)+'%':'2px',backgroundColor:t.views?undefined:'#94a3b8'}}>
            <span className={'absolute bottom-full mb-1 text-center text-xs '+(days===7?'inset-x-0':'hidden group-focus:block group-hover:block bg-slate-800 text-white rounded p-1 z-10 right-0 whitespace-nowrap')}>{days===30?t.label+' · ':''}{t.views}</span>
          </div>)}
        </div>
        <div className="mt-2 flex justify-between text-xs opacity-70">{data.trend.filter((_,i)=>days===7||i===0||i===29).map(t=><span key={t.label}>{t.label}</span>)}</div>
      </div>}
      <div className="grid gap-6 md:grid-cols-2"><Ranking title="Most viewed properties" rows={data.listings}/><Ranking title="Traffic sources" rows={data.sources}/></div>
      <p className="mt-3 text-xs opacity-70">IST · Updates every minute. Visitors are estimated by browser. Time counts visible tabs. Clicks include shares and do not confirm enquiries.</p>
    </>}
  </section>
}

import type { Pool } from 'pg';
import type { Request } from 'express';
import { createHash } from 'node:crypto';

const limits = new Map<string,number>();
let minute = 0;
export function parseTraffic(req: Request) {
  const {visitor,source,page,listing,event,seconds} = req.body ?? {};
  if (req.get('sec-fetch-site') !== 'same-origin' || !req.is('application/json') ||
      /bot|crawler|spider|preview|headless/i.test(req.get('user-agent') || '') ||
      typeof visitor !== 'string' || !/^[a-f0-9-]{36}$/.test(visitor) ||
      !['Google','WhatsApp','Social','Broker link','Referral','Direct / unknown'].includes(source) ||
      !['dashboard','explore','projects','project-detail','property-detail','compare','saved'].includes(page) ||
      typeof listing !== 'string' || !/^[a-zA-Z0-9_-]{0,100}$/.test(listing) ||
      !['view','time','whatsapp','call'].includes(event) ||
      !Number.isInteger(seconds) || seconds<0 || seconds>60) return;
  const current = Math.floor(Date.now()/60000);
  if(current!==minute){limits.clear();minute=current}
  const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
  const key=hash(current+':'+req.ip);
  const n=limits.get(key)||0;
  if(n>=180 || limits.size>=10000) return;
  limits.set(key,n+1);
  return [hash(visitor),source,page,listing,Number(event==='view'),event==='time'?seconds:0,
    Number(event==='whatsapp'),Number(event==='call')];
}

export async function recordTraffic(pool: Pool, values: (string|number)[]) {
  await pool.query(`with expired as (delete from tlc_metrics.traffic where day < (now() at time zone 'Asia/Kolkata')::date-29)
    insert into tlc_metrics.traffic as t(visitor,source,page,listing,views,seconds,whatsapp,calls)
    values ($1,$2,$3,$4,$5,$6,$7,$8)
    on conflict(day,visitor,source,page,listing) do update set views=t.views+excluded.views,
    seconds=t.seconds+excluded.seconds, whatsapp=t.whatsapp+excluded.whatsapp,
    calls=t.calls+excluded.calls, seen=now()`,values);
}

export async function trafficReport(pool: Pool, days:number) {
  const result=await pool.query(`with recent as (
    select * from tlc_metrics.traffic where day >= (now() at time zone 'Asia/Kolkata')::date - ($1::int-1)
  ), ranked as (
    select listing, sum(views)::int views from recent where listing<>'' group by listing having sum(views)>0 order by views desc limit 8
  )
  select count(distinct visitor)::int visitors,
    count(distinct visitor) filter(where seen>now()-interval '5 minutes')::int live,
    coalesce(sum(views),0)::int views, coalesce(sum(seconds),0)::int seconds,
    coalesce(sum(whatsapp),0)::int whatsapp,coalesce(sum(calls),0)::int calls,
    (select json_agg(s order by s.views desc) from
      (select source label,sum(views)::int views from recent group by source having sum(views)>0) s) sources,
    (select json_agg(json_build_object('label',coalesce(p.payload->>'projectName','Property')||' · '||
        coalesce(p.property_code,r.listing),'views',r.views) order by r.views desc)
      from ranked r left join tlc_properties p on p.id=r.listing) listings,
    (select json_agg(json_build_object('label',to_char(d,'DD Mon'),'views',
        (select count(distinct visitor) from recent where day=d)) order by d)
      from generate_series((now() at time zone 'Asia/Kolkata')::date-($1::int-1),
        (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d) trend
  from recent`,[days]);
  return result.rows[0];
}

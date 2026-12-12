create schema if not exists tlc_media_ops;
revoke all on schema tlc_media_ops from public,anon,authenticated;
create table if not exists tlc_media_ops.discovery (
 project_id text primary key, active_count int not null default 0 check(active_count>=0),
 last_checked timestamptz, retry_after timestamptz, outcome text, candidates jsonb default '[]'
);
create or replace view tlc_media_ops.missing as
select p.id,p.payload->>'officialName' as name,p.payload->>'locality' as locality,
p.payload->>'category' as category,coalesce(d.active_count,0) as active_count,
d.last_checked,d.retry_after,d.outcome
from public.tlc_projects p left join tlc_media_ops.discovery d on d.project_id=p.id
where not exists (select 1 from public.tlc_central_media m where m.project_id=p.id
and m.scope='PROJECT' and m.approval_status='Approved'
and m.payload->>'approvedForPublic'='true' and m.payload->>'isProjectCover'='true'
and length(m.payload->>'url')>0);
create or replace function tlc_media_ops.claim_batch() returns setof tlc_media_ops.missing
language sql security invoker set search_path='' as $$
 with batch as (
 select * from tlc_media_ops.missing where coalesce(retry_after,'-infinity')<=now()
 order by active_count desc,last_checked nulls first,id limit 5
 ), claimed as (
 insert into tlc_media_ops.discovery(project_id,retry_after,last_checked,outcome)
 select id,now()+interval '55 minutes',now(),'searching' from batch
 on conflict(project_id) do update set retry_after=excluded.retry_after,last_checked=now(),outcome='searching'
 where coalesce(tlc_media_ops.discovery.retry_after,'-infinity')<=now()
 returning project_id)
 select b.* from batch b join claimed c on b.id=c.project_id order by b.active_count desc,b.id
$$;
revoke all on function tlc_media_ops.claim_batch() from public,anon,authenticated;
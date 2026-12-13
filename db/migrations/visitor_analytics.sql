create schema tlc_metrics;
revoke all on schema tlc_metrics from public, anon, authenticated;
create table tlc_metrics.traffic (
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  visitor text not null, source text not null, page text not null, listing text not null,
  views integer not null, seconds integer not null, whatsapp integer not null, calls integer not null,
  seen timestamptz not null default now(),
  primary key(day,visitor,source,page,listing)
);
alter table tlc_metrics.traffic enable row level security;
revoke all on tlc_metrics.traffic from public, anon, authenticated;

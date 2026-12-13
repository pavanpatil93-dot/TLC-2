create table tlc_metrics.project_edits (
  project_id text primary key,
  source_name text not null,
  source_locality text not null,
  changes jsonb not null
);
alter table tlc_metrics.project_edits enable row level security;
revoke all on tlc_metrics.project_edits from public, anon, authenticated;

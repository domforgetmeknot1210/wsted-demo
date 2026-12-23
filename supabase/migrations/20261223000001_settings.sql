-- Settings every phone shares, one row each. The first: whether test spots show on everyone's map. Same lock as every
-- other table: the app's server is the only reader and writer, row level security is on with no policies.
-- Safe to run again: the table may already be there from trying the preview.
create table if not exists wsted_settings (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table wsted_settings enable row level security;

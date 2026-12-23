-- Comments from the app's Feedback form. Same shape and same lock as every other table: the app's server is the only
-- reader and writer, row level security is on with no policies, so the public keys cannot read or write it.
create table if not exists wsted_feedback (
  id text primary key,
  data jsonb not null,
  kind text generated always as (data->>'kind') stored,
  comment text generated always as (data->>'text') stored,
  at text generated always as (data->>'at') stored,
  updated_at timestamptz not null default now()
);
create index if not exists wsted_feedback_user on wsted_feedback ((data->>'userId'));
alter table wsted_feedback enable row level security;

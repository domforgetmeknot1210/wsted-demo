-- Photos the team takes to test the AI photo check (Admin, Training photos), kept apart from what residents log: a table
-- of its own here, and files in a private storage bucket of their own (wsted-training, made by the app on first use), which
-- the daily photo clean-up never reads. Same lock as every other table: the app's server is the only reader and writer,
-- row level security is on with no policies. Only adds; nothing that exists is changed.
create table if not exists wsted_training (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table wsted_training enable row level security;

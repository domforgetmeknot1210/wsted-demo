-- WSTED demo, shared build: one Postgres table per collection.
-- Each row is the app's own record (data, JSON) keyed by id. A few columns are copied out of data so the
-- tables read well in the Supabase table editor and can be indexed. The app's server is the only writer:
-- row level security is on with no policies, so the public keys cannot read or write these tables.

create table if not exists wsted_profiles (
  id text primary key,
  data jsonb not null,
  role text generated always as (data->>'role') stored,
  name text generated always as (data->>'displayName') stored,
  live boolean generated always as (coalesce((data->>'live')::boolean, false)) stored,
  updated_at timestamptz not null default now()
);
create table if not exists wsted_zones (
  id text primary key,
  data jsonb not null,
  name text generated always as (data->>'name') stored,
  updated_at timestamptz not null default now()
);
create table if not exists wsted_tags (
  id text primary key,
  data jsonb not null,
  status text generated always as (data->>'status') stored,
  zone_id text generated always as (data->>'zoneId') stored,
  reported_at text generated always as (data->>'createdAt') stored,
  live boolean generated always as (coalesce((data->>'live')::boolean, false)) stored,
  updated_at timestamptz not null default now()
);
create table if not exists wsted_dropoffs (
  id text primary key,
  data jsonb not null,
  name text generated always as (data->>'name') stored,
  status text generated always as (data->>'status') stored,
  updated_at timestamptz not null default now()
);
create table if not exists wsted_dropoff_logs (
  id text primary key,
  data jsonb not null,
  kind text generated always as (data->>'kind') stored,
  at text generated always as (data->>'at') stored,
  updated_at timestamptz not null default now()
);
create table if not exists wsted_events (
  id text primary key,
  data jsonb not null,
  subject_id text generated always as (data->>'subjectId') stored,
  to_status text generated always as (data->>'to') stored,
  at text generated always as (data->>'at') stored,
  updated_at timestamptz not null default now()
);
create table if not exists wsted_photos (
  id text primary key,
  data jsonb not null,
  tag_id text generated always as (data->>'tagId') stored,
  taken_at text generated always as (data->>'takenAt') stored,
  updated_at timestamptz not null default now()
);
create table if not exists wsted_notifications (
  id text primary key,
  data jsonb not null,
  user_id text generated always as (data->>'userId') stored,
  updated_at timestamptz not null default now()
);
-- Housekeeping: when background jobs last ran.
create table if not exists wsted_meta (
  key text primary key,
  value text not null
);

create index if not exists wsted_profiles_role on wsted_profiles ((data->>'role'));
create index if not exists wsted_profiles_zone on wsted_profiles ((data->>'zoneId'));
create index if not exists wsted_tags_status on wsted_tags ((data->>'status'));
create index if not exists wsted_tags_reporter on wsted_tags ((data->>'reporterId'));
create index if not exists wsted_events_to on wsted_events ((data->>'to'));
create index if not exists wsted_events_at on wsted_events ((data->>'at'));
create index if not exists wsted_logs_kind on wsted_dropoff_logs ((data->>'kind'));
create index if not exists wsted_logs_dropoff on wsted_dropoff_logs ((data->>'dropoffId'));
create index if not exists wsted_photos_tag on wsted_photos ((data->>'tagId'));
create index if not exists wsted_photos_dropoff on wsted_photos ((data->>'dropoffId'));
create index if not exists wsted_notifications_user on wsted_notifications ((data->>'userId'));
create index if not exists wsted_notifications_type on wsted_notifications ((data->>'type'));

alter table wsted_profiles enable row level security;
alter table wsted_zones enable row level security;
alter table wsted_tags enable row level security;
alter table wsted_dropoffs enable row level security;
alter table wsted_dropoff_logs enable row level security;
alter table wsted_events enable row level security;
alter table wsted_photos enable row level security;
alter table wsted_notifications enable row level security;
alter table wsted_meta enable row level security;

-- Private photo bucket: only the app's server (secret key) can read or write; people see photos through
-- short-lived signed links that only the crew and admin screens ask for.
do $$
begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('wsted-photos', 'wsted-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do nothing;
exception when others then
  raise notice 'Photo bucket not created here (%); the app creates it on first upload.', sqlerrm;
end $$;

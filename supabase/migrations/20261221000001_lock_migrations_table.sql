-- wsted_migrations (the list of applied migrations, created by scripts/migrate.mjs) was the one table without row
-- level security, so the public key could read and change it. Lock it like every other table: on, with no policies.
-- "if exists": the local Supabase stack applies this folder itself and has no such table.
alter table if exists wsted_migrations enable row level security;

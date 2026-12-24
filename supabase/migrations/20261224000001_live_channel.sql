-- Live updates ("this changed", no report content) go over a private channel, so what a phone may do there is decided by
-- the policies on Supabase's realtime.messages table. This is the only one: the public key may listen to the app's own
-- channel. No policy lets it send, so only the server, whose key skips row level security, can.
-- Supabase owns that table and already has row level security on; its owner check would refuse an "alter table" here.
-- A plain Postgres (tests, checks on GitHub) has no realtime schema, so there is nothing to do there.
do $$ begin
  if to_regclass('realtime.messages') is null then return; end if;
  if not (select relrowsecurity from pg_class where oid = 'realtime.messages'::regclass) then
    raise exception 'realtime.messages has row level security off';
  end if;
  drop policy if exists "phones can hear live updates" on realtime.messages;
  create policy "phones can hear live updates" on realtime.messages for select to anon
    using ((select realtime.topic()) = 'wsted' and extension = 'broadcast');
end $$;

-- Baustein supabase/sync/leeren.sql (seed-staging.yml, Schalter «leeren»):
-- Danach gibt es kein Konto und in keiner public-Tabelle eine Zeile.
-- Alles in einer Transaktion mit rollback; hinterlässt nichts.

\set ON_ERROR_STOP on

begin;
set local statement_timeout = '60s';

insert into auth.users (id, email) values (gen_random_uuid(), 'leeren@tester.local');
insert into auth.identities (provider_id, user_id, identity_data, provider)
select id::text, id, '{}', 'email' from auth.users where email = 'leeren@tester.local';
insert into public.profiles (user_id, display_name)
select id, 'Leeren' from auth.users where email = 'leeren@tester.local';
create table public.zz_leeren_neu (id int);
insert into public.zz_leeren_neu values (1);

\ir ../sync/leeren.sql

do $$
declare
  t record;
  n bigint;
begin
  for t in select schemaname, tablename from pg_tables
            where schemaname = 'public'
               or (schemaname = 'auth' and tablename in ('users', 'identities', 'sessions'))
  loop
    execute format('select count(*) from %I.%I', t.schemaname, t.tablename) into n;
    if n <> 0 then raise exception '%.% hat noch % Zeilen', t.schemaname, t.tablename, n; end if;
  end loop;
end $$;

rollback;

-- Nutzungsbedingungen (ENTWURF; Migration nutzungsbedingungen).
-- - Registrieren mit der geltenden Fassung hält die Zustimmung fest, ohne oder
--   mit einer anderen Fassung nicht
-- - Ein bestehendes Konto stimmt nachträglich zu; ein zweites Mal ändert den
--   Zeitpunkt nicht
-- - Jede Person liest nur die eigene Zustimmung und schreibt keine
-- - Konto gelöscht: der Nachweis ist weg
-- Endet mit rollback; hinterlässt nichts.

\set ON_ERROR_STOP on
\o /dev/null

begin;

create function pg_temp.pruefe(p_ok boolean, p_text text) returns void
language plpgsql as $$
begin
  if p_ok is not true then raise exception 'Nutzungsbedingungen: %', p_text; end if;
end $$;

create temp table ids (name text primary key, id uuid not null default gen_random_uuid());
insert into ids (name) values ('neu'), ('alt'), ('bestand');
grant select on ids to authenticated;

select pg_temp.pruefe(nutzung_fassung() = '2027-01-entwurf-2', 'Zwilling NUTZUNG_FASSUNG (web/lib/rechtliches.ts)');

insert into auth.users (id, email, raw_user_meta_data)
select id, 'nutzung-' || name || '@test.local',
       case name when 'neu' then jsonb_build_object('nutzung_fassung', nutzung_fassung())
                 when 'alt' then '{"nutzung_fassung":"2027-01-entwurf"}'::jsonb end
  from ids;
select pg_temp.pruefe(
  (select array_agg(i.name) from nutzung_zustimmungen n join ids i on i.id = n.user_id) = array['neu'],
  'nur die geltende Fassung zählt, nicht die vorherige');

update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}') || jsonb_build_object('nutzung_fassung', nutzung_fassung())
 where id = (select id from ids where name = 'bestand');
select pg_temp.pruefe(exists (select 1 from nutzung_zustimmungen where user_id = (select id from ids where name = 'bestand')),
  'bestehendes Konto stimmt zu');

update nutzung_zustimmungen set zugestimmt_am = '2027-01-01' where user_id = (select id from ids where name = 'neu');
update auth.users set raw_user_meta_data = raw_user_meta_data || '{"x":1}' where id = (select id from ids where name = 'neu');
select pg_temp.pruefe((select zugestimmt_am = '2027-01-01' from nutzung_zustimmungen where user_id = (select id from ids where name = 'neu')),
  'der Zeitpunkt bleibt');

select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from ids where name = 'neu'), 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.pruefe((select count(*) = 1 from nutzung_zustimmungen), 'liest nur die eigene');
select pg_temp.pruefe(not has_table_privilege('authenticated', 'nutzung_zustimmungen', 'insert, update, delete')
                  and not has_table_privilege('anon', 'nutzung_zustimmungen', 'select'), 'keine Schreibrechte, nichts für anon');
reset role;
select set_config('request.jwt.claims', '', true);

delete from auth.users where id = (select id from ids where name = 'neu');
select pg_temp.pruefe(not exists (select 1 from nutzung_zustimmungen where user_id = (select id from ids where name = 'neu')),
  'Nachweis geht mit dem Konto');

rollback;

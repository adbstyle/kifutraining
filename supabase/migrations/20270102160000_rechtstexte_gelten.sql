-- Die Rechtstexte gelten: Der Hinweis «Entwurf» auf den Seiten entfällt, und
-- die Fassungen heissen nicht mehr so. Die Vereinbarung zur
-- Auftragsbearbeitung nennt neu ihre Schutzmassnahmen. Zwillinge:
-- NUTZUNG_FASSUNG und VEREINBARUNG_FASSUNG (web/lib/rechtliches.ts).
--
-- Alle Konten stimmen den Nutzungsbedingungen erneut zu, frühere Nachweise
-- bleiben; die Verwaltung sieht den Hinweis auf die neue Vereinbarung.
-- Beide Fassungen wechseln immer zusammen (siehe Migration nutzung_community).

set lock_timeout = '5s';

create or replace function nutzung_fassung() returns text
language sql immutable
set search_path = public, pg_temp
as $$ select '2027-01'::text $$;

create or replace function vereinbarung_fassung() returns text
language sql immutable
set search_path = public, pg_temp
as $$ select '2027-01'::text $$;

-- Wer der neuen Fassung schon im neuen Web-Build zugestimmt hat, bevor diese
-- Migration lief (siehe Migration nutzungsbedingungen).
insert into nutzung_zustimmungen (user_id, fassung)
select id, nutzung_fassung() from auth.users
 where raw_user_meta_data ->> 'nutzung_fassung' = nutzung_fassung()
on conflict do nothing;

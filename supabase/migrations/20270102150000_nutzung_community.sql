-- Neue Fassungen der Nutzungsbedingungen und der Vereinbarung zur
-- Auftragsbearbeitung (beides ENTWURF, rechtlich noch nicht geprüft). KiFu ist
-- ein Community-Projekt; wer es nutzt oder selbst betreibt, tut das auf eigene
-- Verantwortung. Die Texte stehen in web/app/(start)/nutzungsbedingungen und
-- web/app/(start)/vereinbarung, die Zwillinge der Fassungen in
-- NUTZUNG_FASSUNG und VEREINBARUNG_FASSUNG (web/lib/rechtliches.ts).
--
-- Nutzungsbedingungen: Alle Konten stimmen erneut zu; frühere Nachweise
-- bleiben. Vereinbarung: Festgehaltene Zustimmungen bleiben, die Verwaltung
-- sieht den Hinweis auf die neue Fassung. Zwischen Migration und neuem Bundle
-- meldet «Verein gründen» kurz VEREINBARUNG_VERALTET.
--
-- Beide Fassungen wechseln immer zusammen: Ein Verein stimmt beim Gründen
-- beiden Texten zu, festgehalten wird nur die Fassung der Vereinbarung.

set lock_timeout = '5s';

create or replace function nutzung_fassung() returns text
language sql immutable
set search_path = public, pg_temp
as $$ select '2027-01-entwurf-2'::text $$;

create or replace function vereinbarung_fassung() returns text
language sql immutable
set search_path = public, pg_temp
as $$ select '2027-01-entwurf'::text $$;

-- Wer der neuen Fassung schon im neuen Web-Build zugestimmt hat, bevor diese
-- Migration lief (siehe Migration nutzungsbedingungen).
insert into nutzung_zustimmungen (user_id, fassung)
select id, nutzung_fassung() from auth.users
 where raw_user_meta_data ->> 'nutzung_fassung' = nutzung_fassung()
on conflict do nothing;

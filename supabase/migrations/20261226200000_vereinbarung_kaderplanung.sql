-- Neue Fassung der Vereinbarung zur Auftragsbearbeitung (ENTWURF, #675): Sie
-- nennt auch die Daten der Kaderplanung (Epic #731). Der Text steht in
-- web/app/(start)/vereinbarung/page.tsx, der Zwilling der Fassung in
-- VEREINBARUNG_FASSUNG (web/lib/rechtliches.ts).
--
-- Festgehaltene Zustimmungen bleiben, wie sie sind: Die Verwaltung erfährt nur,
-- dass eine neue Fassung gilt, und stimmt nicht erneut zu. Zwischen Migration
-- und neuem Bundle meldet «Verein gründen» kurz VEREINBARUNG_VERALTET.

create or replace function vereinbarung_fassung() returns text
language sql immutable
set search_path = public, pg_temp
as $$ select '2026-12-entwurf'::text $$;

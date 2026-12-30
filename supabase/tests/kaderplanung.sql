-- Kaderplanung (Epic #731, Stories #733 bis #739). Was psql braucht: Rollen wie
-- PostgREST, Funktionen und Tabellen, die es über die API nicht gibt.
-- - Rechte: Verwaltung, Bearbeitende, Trainer:in ohne und mit Freigabe,
--   anderer Verein; Verlust des Zugangs beim Verlassen des Vereins
-- - Planung, Optionen, Teams, Besetzung, Kader, Platzhalter, «hört auf»
-- - bestehendes Team bringt Besetzung mit, Kopie ist unabhängig, aufgelöstes
--   Team läuft als neues weiter, gelöschte Personen fallen heraus
-- - Vorschau ändert nichts, Hindernisse, Übernehmen samt Folgen, Fingerabdruck
-- Alles in einer Transaktion mit rollback; hinterlässt nichts.

\set ON_ERROR_STOP on
\o /dev/null

begin;
set local statement_timeout = '60s';

create function pg_temp.als(p_user uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.zurueck() returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;
create function pg_temp.fehler(p_sql text) returns text
language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.erwarte(p_sql text, p_marker text) returns void
language plpgsql as $$
declare f text := pg_temp.fehler(p_sql);
begin
  if f is null or position(p_marker in f) = 0 then
    raise exception 'erwartet % bei «%», bekommen: %', p_marker, p_sql, coalesce(f, 'kein Fehler');
  end if;
end $$;
create function pg_temp.pruefe(p_ok boolean, p_text text) returns void
language plpgsql as $$
begin
  if p_ok is not true then raise exception 'Kaderplanung: %', p_text; end if;
end $$;

create temp table ids (name text primary key, id uuid not null default gen_random_uuid());
insert into ids (name) values ('verw'), ('a'), ('b'), ('c'), ('wverw'), ('v'), ('w'), ('t1'), ('t2'), ('t3'), ('tw'),
  ('s1'), ('s2'), ('s3'), ('s4'), ('s5'), ('s6'), ('k1'), ('k2'), ('tr1'), ('tr2'), ('sp1');
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create function pg_temp.k(p text) returns text language sql stable as $$
  select case when p like 's%' then 's:' else 't:' end || pg_temp.id(p)::text $$;
grant select on ids to authenticated;

insert into auth.users (id, email, email_confirmed_at)
select id, name || '@kaderplanung.test', now() from ids where name in ('verw', 'a', 'b', 'c', 'wverw');
insert into vereine (id, name) values (pg_temp.id('v'), 'Plan-Verein'), (pg_temp.id('w'), 'Anderer Verein');
insert into verein_verwaltung (verein_id, user_id) values (pg_temp.id('v'), pg_temp.id('verw')), (pg_temp.id('w'), pg_temp.id('wverw'));
insert into teams (id, name, verein_id) values
  (pg_temp.id('t1'), 'Ea', pg_temp.id('v')), (pg_temp.id('t2'), 'Eb', pg_temp.id('v')),
  (pg_temp.id('t3'), 'Fa', pg_temp.id('v')), (pg_temp.id('tw'), 'Ea', pg_temp.id('w'));
insert into team_members (team_id, user_id) values
  (pg_temp.id('t1'), pg_temp.id('a')), (pg_temp.id('t2'), pg_temp.id('b')), (pg_temp.id('t1'), pg_temp.id('c'));
insert into spieler (id, verein_id, vorname, nachname, jahrgang) values
  (pg_temp.id('s1'), pg_temp.id('v'), 'Ada', 'Eins', 2015), (pg_temp.id('s2'), pg_temp.id('v'), 'Ben', 'Zwei', 2015),
  (pg_temp.id('s3'), pg_temp.id('v'), 'Cleo', 'Drei', 2016), (pg_temp.id('s4'), pg_temp.id('v'), 'Dan', 'Vier', 2016),
  (pg_temp.id('s5'), pg_temp.id('v'), 'Eva', 'Fünf', 2018), (pg_temp.id('s6'), pg_temp.id('v'), 'Finn', 'Sechs', 2017);
insert into team_spieler (team_id, spieler_id, verein_id, probe_seit) values
  (pg_temp.id('t1'), pg_temp.id('s1'), pg_temp.id('v'), null), (pg_temp.id('t1'), pg_temp.id('s2'), pg_temp.id('v'), null),
  (pg_temp.id('t1'), pg_temp.id('s3'), pg_temp.id('v'), null), (pg_temp.id('t2'), pg_temp.id('s3'), pg_temp.id('v'), null),
  (pg_temp.id('t2'), pg_temp.id('s4'), pg_temp.id('v'), now()), (pg_temp.id('t3'), pg_temp.id('s5'), pg_temp.id('v'), null);
insert into kader (id, team_id, name) values (pg_temp.id('k1'), pg_temp.id('t1'), 'Rot'), (pg_temp.id('k2'), pg_temp.id('t1'), 'Blau');
insert into kader_spieler (kader_id, spieler_id, team_id) values
  (pg_temp.id('k1'), pg_temp.id('s1'), pg_temp.id('t1')), (pg_temp.id('k1'), pg_temp.id('s2'), pg_temp.id('t1')),
  (pg_temp.id('k2'), pg_temp.id('s2'), pg_temp.id('t1'));
insert into training_termine (id, team_id, datum, beginn, ende) values
  (pg_temp.id('tr1'), pg_temp.id('t1'), current_date + 7, '18:00', '19:30'),
  (pg_temp.id('tr2'), pg_temp.id('t1'), current_date - 7, '18:00', '19:30');
insert into training_termine (id, team_id, datum, beginn, ende, art, bezeichnung) values
  (pg_temp.id('sp1'), pg_temp.id('t1'), current_date + 9, '10:00', '12:00', 'spiel', 'Match');
delete from termin_trainer where termin_id in (pg_temp.id('tr1'), pg_temp.id('sp1'));
insert into termin_trainer (termin_id, user_id, verantwortlich) values
  (pg_temp.id('tr1'), pg_temp.id('c'), true), (pg_temp.id('sp1'), pg_temp.id('a'), true);
insert into termin_abmeldungen (termin_id, spieler_id, team_id) values
  (pg_temp.id('tr1'), pg_temp.id('s1'), pg_temp.id('t1')), (pg_temp.id('tr1'), pg_temp.id('s3'), pg_temp.id('t1'));
insert into spiel_meldungen (termin_id, spieler_id, team_id, zustand, gewechselt_am) values
  (pg_temp.id('sp1'), pg_temp.id('s3'), pg_temp.id('t1'), 'angemeldet', now());
-- Nicht aufgeboten, ohne Meldung.
insert into spiel_meldungen (termin_id, spieler_id, team_id, nicht_aufgeboten) values
  (pg_temp.id('sp1'), pg_temp.id('s1'), pg_temp.id('t1'), true);

-- Der Stand des laufenden Betriebs, für «ändert nichts».
create function pg_temp.betrieb() returns text language sql security definer as $$
  select md5(concat_ws('|',
    (select string_agg(t::text, ',' order by id) from (select id, name, verein_id from teams where verein_id = pg_temp.id('v')) t),
    (select string_agg(x::text, ',' order by x::text) from team_spieler x where verein_id = pg_temp.id('v')),
    (select string_agg(x::text, ',' order by x::text) from team_members x join teams t on t.id = x.team_id where t.verein_id = pg_temp.id('v')),
    (select string_agg(x::text, ',' order by x::text) from kader x),
    (select string_agg(x::text, ',' order by x::text) from kader_spieler x),
    (select string_agg(x::text, ',' order by x::text) from termin_abmeldungen x),
    (select string_agg(x::text, ',' order by x::text) from spiel_meldungen x),
    (select string_agg(x::text, ',' order by x::text) from termin_trainer x),
    (select string_agg(id::text || link_token, ',' order by id) from spieler where verein_id = pg_temp.id('v')))) $$;

create function pg_temp.teams_heute() returns text[] language sql security definer as $$
  select array_agg(t.name || '/' || coalesce(k.kategorie, '-') order by k.nr nulls last, t.name)
    from public.teams t left join public.planung_kategorien() k on k.kategorie = public.planung_kategorie_vorschlag(t.id)
   where t.verein_id = pg_temp.id('v') $$;

-- ── Story 1: Rechte, Planung, Teams ─────────────────────────────────────────
do $$
declare
  o uuid; p1 uuid; p2 uuid; n uuid; l jsonb; v_stand text := pg_temp.betrieb();
begin
  perform pg_temp.als(pg_temp.id('a'));
  perform pg_temp.erwarte(format('select verein_planung_anlegen(%L, %L, 2027)', pg_temp.id('v'), 'X'), 'VEREIN_NICHT_GEFUNDEN');
  perform pg_temp.pruefe(verein_planung_lesen(pg_temp.id('v'), null) = '{"rolle": "ansicht", "planung": null}', 'ohne Planung leer');
  perform pg_temp.pruefe(not (meine_vereinslage()->'verein'->>'planung')::boolean, 'Trainer:in ohne Zugang');
  perform pg_temp.als(pg_temp.id('wverw'));
  perform pg_temp.erwarte(format('select verein_planung_lesen(%L, null)', pg_temp.id('v')), 'VEREIN_NICHT_GEFUNDEN');

  perform pg_temp.als(pg_temp.id('verw'));
  perform pg_temp.erwarte(format('select verein_planung_anlegen(%L, %L, null)', pg_temp.id('v'), 'X'), 'PLANUNG_ANGABEN_UNGUELTIG');
  perform pg_temp.erwarte(format('select verein_planung_anlegen(%L, %L, 2024)', pg_temp.id('v'), 'X'), 'PLANUNG_ANGABEN_UNGUELTIG');
  o := (verein_planung_anlegen(pg_temp.id('v'), ' Option  A ', 2027)->>'option')::uuid;
  -- Die Planung beginnt mit allen heutigen Teams samt Besetzung (PC 4).
  l := verein_planung_lesen(pg_temp.id('v'), null);
  perform pg_temp.pruefe(l->>'saison' = '2027' and l->'kategorien'->'E' = '[2017, 2018]' and l->'kategorien'->'FF-21' = '[2007, 2008, 2009, 2010]', 'Saison und Jahrgänge');
  perform pg_temp.pruefe((select array_agg((t->>'name') || '/' || coalesce(t->>'kategorie', '-') order by nr) from jsonb_array_elements(l->'details'->0->'teams') with ordinality x(t, nr))
                       = pg_temp.teams_heute(), 'alle heutigen Teams, nach Kategorie geordnet');
  perform pg_temp.pruefe((select sum(jsonb_array_length(t->'personen')) from jsonb_array_elements(l->'details'->0->'teams') t) = 9
                     and (select sum(jsonb_array_length(t->'kader')) from jsonb_array_elements(l->'details'->0->'teams') t) = 2, 'heutige Besetzung von Anfang an');
  -- Leeren und wieder holen; in eine Option mit Teams geht es nicht.
  perform pg_temp.erwarte(format('select verein_planung_heute_holen(%L)', o), 'PLANUNG_UEBERHOLT');
  perform verein_planung_team_entfernen((t->>'id')::uuid) from jsonb_array_elements(l->'details'->0->'teams') t;
  perform verein_planung_heute_holen(o);
  l := verein_planung_lesen(pg_temp.id('v'), null)->'details'->0->'teams';
  perform pg_temp.pruefe(jsonb_array_length(l) = 3, 'heutigen Stand geholt');
  perform verein_planung_team_entfernen((t->>'id')::uuid) from jsonb_array_elements(l) t;
  -- Eine andere Saison verschiebt die Jahrgänge.
  perform pg_temp.erwarte(format('select verein_planung_saison_setzen(%L, 2101)', pg_temp.id('v')), 'PLANUNG_ANGABEN_UNGUELTIG');
  perform verein_planung_saison_setzen(pg_temp.id('v'), 2026);
  perform pg_temp.pruefe(verein_planung_lesen(pg_temp.id('v'), null)->'kategorien'->'E' = '[2016, 2017]', 'Jahrgänge der Saison 2026/27');
  perform verein_planung_saison_setzen(pg_temp.id('v'), 2027);
  perform pg_temp.erwarte(format('select verein_planung_anlegen(%L, %L, 2027)', pg_temp.id('v'), 'B'), 'PLANUNG_BESTEHT_SCHON');
  p1 := (verein_planung_team_anlegen(o, pg_temp.id('t1'), 'Ea', 'E')->>'team')::uuid;
  perform pg_temp.erwarte(format($s$select verein_planung_team_anlegen(%L, %L, 'Ex', 'E')$s$, o, pg_temp.id('t1')), 'PLANUNG_TEAM_SCHON_DABEI');
  perform pg_temp.erwarte(format($s$select verein_planung_team_anlegen(%L, %L, 'Ex', 'E')$s$, o, pg_temp.id('tw')), 'PLANUNG_UEBERHOLT');
  perform pg_temp.erwarte(format($s$select verein_planung_team_anlegen(%L, null, 'eA ', 'E')$s$, o), 'PLANUNG_NAME_TEAM');
  perform pg_temp.erwarte(format($s$select verein_planung_team_anlegen(%L, null, 'Neu', 'X')$s$, o), 'PLANUNG_ANGABEN_UNGUELTIG');
  perform pg_temp.erwarte(format($s$select verein_planung_team_anlegen(%L, null, %L, 'E')$s$, o, repeat('x', 61)), 'PLANUNG_ANGABEN_UNGUELTIG');
  p2 := (verein_planung_team_anlegen(o, pg_temp.id('t2'), 'Eb', 'E')->>'team')::uuid;
  n := (verein_planung_team_anlegen(o, null, 'FF Eins', 'FF-11')->>'team')::uuid;
  perform pg_temp.erwarte(format($s$select verein_planung_team_aendern(%L, 'EB', 'E')$s$, n), 'PLANUNG_NAME_TEAM');
  perform verein_planung_team_verschieben(n, 1);
  l := verein_planung_lesen(pg_temp.id('v'), null);
  perform pg_temp.pruefe(l->'optionen'->0->>'name' = 'Option A' and l->>'rolle' = 'verwaltung', 'Option bereinigt');
  perform pg_temp.pruefe((select array_agg(t->>'name') from jsonb_array_elements(l->'details'->0->'teams') t) = array['FF Eins', 'Ea', 'Eb'], 'Reihenfolge vorne');
  perform verein_planung_team_verschieben(n, 3);
  l := verein_planung_lesen(pg_temp.id('v'), null)->'details'->0->'teams';
  perform pg_temp.pruefe((select array_agg(t->>'name') from jsonb_array_elements(l) t) = array['Ea', 'Eb', 'FF Eins'], 'Reihenfolge hinten');
  perform verein_planung_team_verschieben(p2, 1);
  perform verein_planung_team_verschieben(p2, 2);
  l := verein_planung_lesen(pg_temp.id('v'), null)->'details'->0->'teams';
  perform pg_temp.pruefe((select array_agg(t->>'name') from jsonb_array_elements(l) t) = array['Ea', 'Eb', 'FF Eins'], 'Reihenfolge Mitte');
  -- Stories 2 und 3, PC 1: Die heutige Besetzung kommt mit.
  perform pg_temp.pruefe(jsonb_array_length(l->0->'personen') = 5 and l->0->'personen' ? pg_temp.k('s1') and l->0->'personen' ? pg_temp.k('a'), 'Besetzung kommt mit');
  perform pg_temp.pruefe((select k->'personen' from jsonb_array_elements(l->0->'kader') k where k->>'name' = 'Blau') = jsonb_build_array(pg_temp.k('s2')), 'Kader kommen mit');
  perform pg_temp.zurueck();
  perform pg_temp.pruefe(pg_temp.betrieb() = v_stand, 'Planen ändert nichts');
  insert into ids values ('o', o), ('p1', p1), ('p2', p2), ('n', n);
end $$;

-- ── Stories 2 bis 4: Besetzung, Kader, Platzhalter ──────────────────────────
do $$
declare
  o uuid := pg_temp.id('o'); p1 uuid := pg_temp.id('p1'); p2 uuid := pg_temp.id('p2'); n uuid := pg_temp.id('n');
  kn uuid; x text; y text; l jsonb;
begin
  perform pg_temp.als(pg_temp.id('verw'));
  -- s1 und s3 aus Ea nach FF Eins (gemeinsam), s6 und verw dazu.
  perform verein_planung_besetzung_aendern(o,
    jsonb_build_array(jsonb_build_array(p1, pg_temp.k('s1')), jsonb_build_array(p1, pg_temp.k('s3'))),
    jsonb_build_array(jsonb_build_array(n, pg_temp.k('s1')), jsonb_build_array(n, pg_temp.k('s3')),
                      jsonb_build_array(n, pg_temp.k('s6')), jsonb_build_array(n, 't:' || pg_temp.id('verw'))), null, null);
  kn := (verein_planung_kader_anlegen(n, 'Grün')->>'kader')::uuid;
  perform pg_temp.erwarte(format($s$select verein_planung_kader_anlegen(%L, 'grün')$s$, n), 'PLANUNG_NAME_KADER');
  perform pg_temp.erwarte(format($s$select verein_planung_kader_anlegen(%L, %L)$s$, n, repeat('x', 31)), 'PLANUNG_ANGABEN_UNGUELTIG');
  perform verein_planung_besetzung_aendern(o, null, null, null, jsonb_build_array(jsonb_build_array(kn, pg_temp.k('s1'))));
  -- Nicht im Team, Trainer:in im Kader, fremde Person, fremdes Team.
  perform pg_temp.erwarte(format('select verein_planung_besetzung_aendern(%L, null, null, null, %L)', o, jsonb_build_array(jsonb_build_array(kn, pg_temp.k('s5')))), 'PLANUNG_UEBERHOLT');
  perform pg_temp.erwarte(format('select verein_planung_besetzung_aendern(%L, null, null, null, %L)', o, jsonb_build_array(jsonb_build_array(kn, 't:' || pg_temp.id('verw')))), 'PLANUNG_UEBERHOLT');
  perform pg_temp.erwarte(format('select verein_planung_besetzung_aendern(%L, null, %L, null, null)', o, jsonb_build_array(jsonb_build_array(n, 't:' || pg_temp.id('wverw')))), 'PLANUNG_UEBERHOLT');
  perform pg_temp.erwarte(format('select verein_planung_besetzung_aendern(%L, null, %L, null, null)', o, jsonb_build_array(jsonb_build_array(gen_random_uuid(), pg_temp.k('s1')))), 'PLANUNG_UEBERHOLT');
  -- Platzhalter.
  x := verein_planung_platzhalter_anlegen(pg_temp.id('v'), 'spieler', 'Kollege von Ada', 2015)->>'k';
  y := verein_planung_platzhalter_anlegen(pg_temp.id('v'), 'trainer', 'Torwarttrainer:in', null)->>'k';
  perform pg_temp.erwarte(format($s$select verein_planung_platzhalter_anlegen(%L, 'trainer', 'T', 2000)$s$, pg_temp.id('v')), 'PLANUNG_ANGABEN_UNGUELTIG');
  perform verein_planung_besetzung_aendern(o, null, jsonb_build_array(jsonb_build_array(n, x), jsonb_build_array(n, y)), null, jsonb_build_array(jsonb_build_array(kn, x)));
  perform verein_planung_platzhalter_aendern(pg_temp.id('v'), x, 'Kollegin von Ada', null);
  perform verein_planung_hoert_auf(pg_temp.id('v'), pg_temp.k('s2'), true);
  perform pg_temp.erwarte(format('select verein_planung_hoert_auf(%L, %L, true)', pg_temp.id('v'), x), 'PLANUNG_UEBERHOLT');
  -- c wird aus Ea genommen.
  perform verein_planung_besetzung_aendern(o, jsonb_build_array(jsonb_build_array(p1, pg_temp.k('c'))), null, null, null);
  l := verein_planung_lesen(pg_temp.id('v'), null);
  perform pg_temp.pruefe((select p->>'name' from jsonb_array_elements(l->'platzhalter') p where p->>'k' = x) = 'Kollegin von Ada', 'Platzhalter geändert');
  perform pg_temp.pruefe((select (p->>'ha')::boolean from jsonb_array_elements(l->'spieler') p where p->>'k' = pg_temp.k('s2')), 'hört auf');
  perform pg_temp.pruefe(l->'details'->0->'teams'->0->'personen' ? pg_temp.k('s2'), 'Aufhören lässt Zuteilung stehen');
  perform pg_temp.zurueck();
  insert into ids values ('kn', kn);
end $$;

-- ── Story 5: Optionen ───────────────────────────────────────────────────────
do $$
declare
  o uuid := pg_temp.id('o'); b uuid; h uuid; l jsonb; tb uuid;
begin
  perform pg_temp.als(pg_temp.id('verw'));
  perform pg_temp.erwarte(format('select verein_planung_option_loeschen(%L)', o), 'PLANUNG_LETZTE_OPTION');
  perform pg_temp.erwarte(format($s$select verein_planung_option_anlegen(%L, 'option-a', %L, null)$s$, pg_temp.id('v'), o), 'PLANUNG_NAME_OPTION');
  b := (verein_planung_option_anlegen(pg_temp.id('v'), 'Option B', o, null)->>'option')::uuid;
  l := verein_planung_lesen(pg_temp.id('v'), array[o, b]);
  perform pg_temp.pruefe(jsonb_array_length(l->'details') = 2, 'zwei Optionen gelesen');
  perform pg_temp.pruefe((select array_agg((t - 'id' - 'kader')::text) from jsonb_array_elements(l->'details'->0->'teams') t) is not null, 'Einzelheiten');
  perform pg_temp.pruefe((select array_agg(t->>'herkunft') from jsonb_array_elements(l->'details'->0->'teams') t)
                       = (select array_agg(t->>'herkunft') from jsonb_array_elements(l->'details'->1->'teams') t), 'Kopie behält Herkunft');
  perform pg_temp.pruefe((select array_agg(jsonb_array_length(t->'personen')) from jsonb_array_elements(l->'details'->0->'teams') t)
                       = (select array_agg(jsonb_array_length(t->'personen')) from jsonb_array_elements(l->'details'->1->'teams') t), 'Kopie behält Zuteilungen');
  -- Unabhängig: In B fällt FF Eins weg, A bleibt.
  tb := (select (t->>'id')::uuid from jsonb_array_elements((select d->'teams' from jsonb_array_elements(l->'details') d where d->>'id' = b::text)) t where t->>'name' = 'Eb');
  perform verein_planung_team_entfernen(tb);
  perform pg_temp.pruefe(jsonb_array_length(verein_planung_lesen(pg_temp.id('v'), array[o])->'details'->0->'teams') = 3, 'A unverändert');
  -- Vom heutigen Stand, mit den zuletzt geplanten Angaben aus teams_heute.
  perform pg_temp.pruefe((select t->>'kategorie' from jsonb_array_elements(l->'teams_heute') t where t->>'id' = pg_temp.id('t1')::text) = 'E', 'zuletzt geplante Angaben');
  h := (verein_planung_option_anlegen(pg_temp.id('v'), 'Heute', null, array[pg_temp.id('t1')])->>'option')::uuid;
  l := verein_planung_lesen(pg_temp.id('v'), array[h, o]);
  perform pg_temp.pruefe((select (d->'teams'->0->>'herkunft') from jsonb_array_elements(l->'details') d where d->>'id' = h::text)
                       = (select (d->'teams'->0->>'herkunft') from jsonb_array_elements(l->'details') d where d->>'id' = o::text), 'gleiches Team in beiden');
  perform verein_planung_option_umbenennen(h, 'Status quo');
  -- «Ohne Alterskategorie» bleibt gemerkt.
  perform verein_planung_team_aendern((select (d->'teams'->0->>'id')::uuid from jsonb_array_elements(l->'details') d where d->>'id' = h::text), 'Ea', null);
  l := verein_planung_lesen(pg_temp.id('v'), null);
  perform pg_temp.pruefe((select t->'kategorie' from jsonb_array_elements(l->'teams_heute') t where t->>'id' = pg_temp.id('t1')::text) = 'null', 'ohne Kategorie gemerkt');
  perform verein_planung_option_loeschen(h);
  perform pg_temp.zurueck();
  insert into ids values ('ob', b);
end $$;

-- ── Einteilung und Vorschlag der Kategorie ──────────────────────────────────
do $$
declare
  r record; v_team uuid := gen_random_uuid(); v_jahr integer := planung_saison_laufend();
begin
  -- SFV, Ausführungsbestimmungen 2026/27, S. 6.
  for r in select * from (values ('G', '[2020, 2021]'), ('F', '[2018, 2019]'), ('E', '[2016, 2017]'), ('D', '[2013, 2014, 2015]'),
    ('C', '[2011, 2012]'), ('B', '[2008, 2009, 2010]'), ('A', '[2006, 2007, 2008]'), ('FF-7', '[2020, 2021]'), ('FF-9', '[2018, 2019]'),
    ('FF-11', '[2016, 2017]'), ('FF-14', '[2013, 2014, 2015]'), ('FF-17', '[2009, 2010, 2011, 2012]'), ('FF-21', '[2006, 2007, 2008, 2009]')) x(k, j) loop
    perform pg_temp.pruefe(planung_jahrgaenge_von(r.k, 2026) = r.j::jsonb, 'SFV-Einteilung ' || r.k);
  end loop;
  insert into teams (id, name, verein_id) values (v_team, 'X', pg_temp.id('w'));
  for r in select * from (values ('Ed', 'E'), ('E1', 'E'), ('D-9 rot', 'D'), ('FC Wyler F Junioren', 'F'), ('B-Junioren', 'B'), ('FF-14b', 'FF-14'),
    ('ff 11', 'FF-11'), ('FF17', 'FF-17'), ('FF-12', null), ('E/F Mix', null), ('1. Mannschaft', null), ('Flöhe', null), ('FC Ost', null)) x(name, k) loop
    update teams set name = r.name where id = v_team;
    perform pg_temp.pruefe(planung_kategorie_vorschlag(v_team) is not distinct from r.k, 'Vorschlag für ' || r.name);
  end loop;
  -- Ohne Kürzel im Namen entscheiden die Jahrgänge der laufenden Saison.
  insert into spieler (verein_id, vorname, nachname, jahrgang)
    select pg_temp.id('w'), 'V' || g, 'Vorschlag', v_jahr - a from unnest(array[9, 10, 12]) with ordinality x(a, g);
  insert into team_spieler (team_id, spieler_id, verein_id) select v_team, id, verein_id from spieler where nachname = 'Vorschlag' and verein_id = pg_temp.id('w');
  perform pg_temp.pruefe(planung_kategorie_vorschlag(v_team) = 'E', 'Vorschlag aus den Jahrgängen');
  -- Ein Buchstabe, der nur zählt, gilt nicht gegen die Jahrgänge.
  update teams set name = 'U10 A' where id = v_team;
  perform pg_temp.pruefe(planung_kategorie_vorschlag(v_team) = 'E', 'Buchstabe gegen die Jahrgänge');
  update teams set name = 'Juniorinnen D' where id = v_team;
  perform pg_temp.pruefe(planung_kategorie_vorschlag(v_team) = 'FF-11', 'Vorschlag für Juniorinnen');
  -- Zwei alte Teams mit demselben Namen verhindern den Start nicht.
  insert into teams (name, verein_id) values ('Ea (2)', pg_temp.id('w'));
  insert into teams (name, verein_id) values ('Flöhe', pg_temp.id('w'));
  set local session_replication_role = replica;
  insert into teams (name, verein_id) values ('E a', pg_temp.id('w'));
  set local session_replication_role = origin;
  perform pg_temp.als(pg_temp.id('wverw'));
  perform verein_planung_anlegen(pg_temp.id('w'), 'A', 2027);
  perform pg_temp.pruefe((select count(distinct t->>'name') from jsonb_array_elements(verein_planung_lesen(pg_temp.id('w'), null)->'details'->0->'teams') t) = 5, 'Altdubletten kommen mit');
  perform pg_temp.zurueck();
  perform pg_temp.pruefe(exists (select 1 from planung_teams pt join planung_optionen o on o.id = pt.option_id join planungen p on p.id = o.planung_id
                                  where p.verein_id = pg_temp.id('w') and pt.kategorie is null), 'ein Team ohne erkannte Kategorie');
  perform pg_temp.als(pg_temp.id('wverw'));
  perform verein_planung_team_aendern((t->>'id')::uuid, 'Flöhe', null)
     from jsonb_array_elements(verein_planung_lesen(pg_temp.id('w'), null)->'details'->0->'teams') t where t->>'name' = 'Flöhe';
  perform pg_temp.zurueck();
  perform pg_temp.pruefe(not exists (select 1 from planung_angaben a join planungen p on p.id = a.planung_id
                                      where p.verein_id = pg_temp.id('w') and a.kategorie is null), 'nicht erkannt gilt nicht als ausdrücklich keine');
  -- Ein abgelehnter Vorschlag bleibt gemerkt, auch wenn vorher nichts stand.
  delete from planung_angaben where team_id = pg_temp.id('tw');
  perform pg_temp.als(pg_temp.id('wverw'));
  perform verein_planung_team_aendern((t->>'id')::uuid, 'Ea', null)
     from jsonb_array_elements(verein_planung_lesen(pg_temp.id('w'), null)->'details'->0->'teams') t where t->>'name' = 'Ea';
  perform pg_temp.pruefe((select t->'kategorie' from jsonb_array_elements(verein_planung_lesen(pg_temp.id('w'), null)->'teams_heute') t where t->>'id' = pg_temp.id('tw')::text) = 'null', 'abgelehnter Vorschlag gemerkt');
  perform pg_temp.zurueck();
  -- Löschen geht auch, wenn mehrere Vereine planen und der andere später begann.
  perform pg_temp.zurueck();
  update planungen set id = id where verein_id = pg_temp.id('v');
  perform pg_temp.als(pg_temp.id('wverw'));
  perform verein_planung_loeschen(pg_temp.id('w'));
  perform pg_temp.zurueck();
  delete from teams where verein_id = pg_temp.id('w') and id <> pg_temp.id('tw');
  delete from spieler where nachname = 'Vorschlag' and verein_id = pg_temp.id('w');
end $$;

-- ── Story 6: Bearbeitende und Freigabe ──────────────────────────────────────
do $$
declare
  o uuid := pg_temp.id('o'); b uuid := pg_temp.id('ob'); v uuid := pg_temp.id('v'); l jsonb; c uuid;
begin
  -- Ohne Freigabe sieht a nichts und ändert nichts.
  perform pg_temp.als(pg_temp.id('a'));
  perform pg_temp.pruefe(verein_planung_lesen(v, array[o]) = '{"rolle": "ansicht", "planung": null}', 'nicht freigegeben, nichts zu sehen');
  perform pg_temp.erwarte(format('select verein_planung_kader_anlegen(%L, %L)', pg_temp.id('p1'), 'X'), 'PLANUNG_NICHT_GEFUNDEN');
  perform pg_temp.als(pg_temp.id('verw'));
  perform verein_planung_option_freigeben(v, o, true);
  perform pg_temp.pruefe(not (verein_planung_lesen(v, null)->'optionen'->1->>'freigegeben')::boolean, 'B nicht freigegeben');
  perform verein_planung_bearbeitende_setzen(v, pg_temp.id('b'), true);
  perform pg_temp.erwarte(format('select verein_planung_bearbeitende_setzen(%L, %L, true)', v, pg_temp.id('wverw')), 'PLANUNG_UEBERHOLT');
  perform pg_temp.pruefe(verein_planung_lesen(v, null)::text like '%@kaderplanung.test%', 'Verwaltung sieht E-Mail');

  perform pg_temp.als(pg_temp.id('a'));
  l := verein_planung_lesen(v, array[b]);
  perform pg_temp.pruefe(jsonb_array_length(l->'optionen') = 1 and l->'details'->0->>'id' = o::text, 'nur die freigegebene');
  perform pg_temp.pruefe(l::text not like '%@%' and l->'bearbeitende' = 'null', 'keine E-Mail, keine Bearbeitenden');
  perform pg_temp.pruefe((meine_vereinslage()->'verein'->>'planung')::boolean, 'Zugang in der Vereinslage');
  perform pg_temp.erwarte(format('select verein_planung_option_umbenennen(%L, %L)', o, 'X'), 'PLANUNG_NICHT_GEFUNDEN');
  perform pg_temp.erwarte(format('select verein_planung_hoert_auf(%L, %L, true)', v, pg_temp.k('s1')), 'PLANUNG_NICHT_GEFUNDEN');

  perform pg_temp.als(pg_temp.id('b'));
  l := verein_planung_lesen(v, null);
  perform pg_temp.pruefe(l->>'rolle' = 'bearbeitung' and jsonb_array_length(l->'optionen') = 2 and l::text not like '%@%', 'Bearbeitende sieht alles ohne E-Mail');
  perform verein_planung_option_umbenennen(b, 'Option B2');
  c := (verein_planung_option_anlegen(v, 'Kopie von A', o, null)->>'option')::uuid;
  perform pg_temp.pruefe(not (select (x->>'freigegeben')::boolean from jsonb_array_elements(verein_planung_lesen(v, null)->'optionen') x where x->>'id' = c::text), 'Kopie nicht freigegeben');
  perform verein_planung_option_loeschen(c);
  perform pg_temp.erwarte(format('select verein_planung_loeschen(%L)', v), 'PLANUNG_NICHT_GEFUNDEN');
  perform pg_temp.erwarte(format('select verein_planung_option_freigeben(%L, %L, true)', v, b), 'PLANUNG_NICHT_GEFUNDEN');
  perform pg_temp.erwarte(format('select verein_planung_bearbeitende_setzen(%L, %L, true)', v, pg_temp.id('a')), 'PLANUNG_NICHT_GEFUNDEN');
  perform pg_temp.erwarte(format('select verein_planung_vorschau(%L, %L)', v, o), 'PLANUNG_NICHT_GEFUNDEN');
  perform pg_temp.erwarte(format('select verein_planung_uebernehmen(%L, %L, null)', v, o), 'PLANUNG_NICHT_GEFUNDEN');
  perform pg_temp.zurueck();

  -- Verlässt b den Verein, ist der Zugang weg, auch nach der Rückkehr.
  delete from team_members where user_id = pg_temp.id('b');
  perform pg_temp.als(pg_temp.id('b'));
  perform pg_temp.erwarte(format('select verein_planung_lesen(%L, null)', v), 'VEREIN_NICHT_GEFUNDEN');
  perform pg_temp.erwarte(format('select verein_planung_option_umbenennen(%L, %L)', b, 'X'), 'PLANUNG_NICHT_GEFUNDEN');
  perform pg_temp.als(pg_temp.id('verw'));
  perform pg_temp.pruefe((select not (t->>'im_verein')::boolean from jsonb_array_elements(verein_planung_lesen(v, null)->'trainer') t where t->>'k' = pg_temp.k('b')), 'nicht mehr im Verein, aber geplant');
  perform pg_temp.pruefe((select bool_and((t ? 'email') = (t->>'im_verein')::boolean) from jsonb_array_elements(verein_planung_lesen(v, null)->'trainer') t), 'E-Mail nur, solange die Person im Verein ist');
  perform pg_temp.zurueck();
  insert into team_members (team_id, user_id) values (pg_temp.id('t2'), pg_temp.id('b'));
  perform pg_temp.pruefe(not exists (select 1 from planung_bearbeitende where user_id = pg_temp.id('b')), 'Rückkehr gibt kein Recht zurück');
end $$;

-- ── Story 7: Vorschau, Hindernisse, Übernehmen ──────────────────────────────
do $$
declare
  o uuid := pg_temp.id('o'); v uuid := pg_temp.id('v'); p1 uuid := pg_temp.id('p1'); p2 uuid := pg_temp.id('p2'); n uuid := pg_temp.id('n');
  s jsonb; t jsonb; v_stand text; r jsonb; kb uuid; neu uuid; h text[];
begin
  -- Hindernisse: Schnuppernde s4 (Eb) auch in FF Eins; Name des nicht geplanten
  -- Teams; Kader «Rot» neu benannt wie der bestehende «Blau», der nicht vorkommt.
  perform pg_temp.als(pg_temp.id('verw'));
  perform verein_planung_besetzung_aendern(o, null, jsonb_build_array(jsonb_build_array(n, pg_temp.k('s4'))), null, null);
  perform verein_planung_team_aendern(n, 'FA', 'FF-11');
  s := verein_planung_lesen(v, array[o])->'details'->0->'teams'->0->'kader';
  kb := (select (k->>'id')::uuid from jsonb_array_elements(s) k where k->>'name' = 'Blau');
  perform verein_planung_kader_entfernen(kb);
  perform verein_planung_kader_umbenennen((select (k->>'id')::uuid from jsonb_array_elements(s) k where k->>'name' = 'Rot'), 'Blau');
  s := verein_planung_vorschau(v, o);
  h := array(select x->>'art' from jsonb_array_elements(s->'hindernisse') x);
  perform pg_temp.pruefe(h = array['team_name', 'kader_name', 'schnuppern'], 'Hindernisse: ' || h::text);
  perform pg_temp.pruefe(s->'hindernisse'->2->'teams' = '["Eb", "FA"]', 'Teams der Schnuppernden');
  perform pg_temp.pruefe(verein_planung_uebernehmen(v, o, s->>'stand')->>'status' = 'geaendert', 'mit Hindernis geschieht nichts');

  -- Auflösen: s4 nur FF Eins (Schnuppern endet), Namen tauschen Ea und Eb,
  -- «Rot» heisst neu «Gelb», «Blau» fehlt in der Option und bleibt.
  perform verein_planung_besetzung_aendern(o, jsonb_build_array(jsonb_build_array(p2, pg_temp.k('s4'))), null, null, null);
  perform verein_planung_team_aendern(n, 'FF Eins', 'FF-11');
  perform verein_planung_team_aendern(p1, 'Tausch', 'E');
  perform verein_planung_team_aendern(p2, 'Ea', 'E');
  perform verein_planung_team_aendern(p1, 'Eb', 'E');
  perform verein_planung_kader_umbenennen((select (k->>'id')::uuid from jsonb_array_elements(verein_planung_lesen(v, array[o])->'details'->0->'teams'->0->'kader') k), 'Gelb');
  perform pg_temp.zurueck();
  -- Ausserhalb geändert: s6 kommt in Ea.
  insert into team_spieler (team_id, spieler_id, verein_id) values (pg_temp.id('t1'), pg_temp.id('s6'), v);
  v_stand := pg_temp.betrieb();
  perform pg_temp.als(pg_temp.id('verw'));
  s := verein_planung_vorschau(v, o);
  perform pg_temp.pruefe(s = verein_planung_vorschau(v, o), 'Vorschau ist wiederholbar');
  perform pg_temp.zurueck();
  perform pg_temp.pruefe(pg_temp.betrieb() = v_stand, 'Vorschau ändert nichts');
  perform pg_temp.pruefe(not exists (select 1 from planung_teams where id = n and team_id is not null), 'Vorschau ändert die Planung nicht');

  t := s->'teams'->0;
  perform pg_temp.pruefe(s->'hindernisse' = '[]' and t->>'name' = 'Eb' and t->'unterschied'->>'name' = 'Ea', 'neuer Name');
  perform pg_temp.pruefe((select array_agg(x->>'name') from jsonb_array_elements(t->'unterschied'->'spieler_weg') x) = array['Ada Eins', 'Ben Zwei', 'Cleo Drei', 'Finn Sechs'], 'wegfallende Spieler:innen: ' || (t->'unterschied'->'spieler_weg')::text);
  perform pg_temp.pruefe(jsonb_array_length(t->'unterschied'->'trainer_weg') = 1, 'wegfallende Trainer:in');
  perform pg_temp.pruefe(t->'kader_bleiben' = '["Blau"]' and t->'unterschied'->'kader_geaendert'->1->>'vorher' = 'Rot', 'Kader bleiben, werden umbenannt');
  perform pg_temp.pruefe((t->>'meldungen')::int = 3, 'verfallende Meldungen: ' || (t->>'meldungen'));
  perform pg_temp.pruefe((t->>'kennzeichnungen')::int = 1 and (s->'teams'->2->>'kennzeichnungen')::int = 0, 'verfallende Kennzeichnungen: ' || (t->>'kennzeichnungen'));
  perform pg_temp.pruefe(t->'geaendert'->'spieler_dazu'->0->>'name' = 'Finn Sechs', 'ausserhalb geändert');
  perform pg_temp.pruefe(t->'nicht_uebernommen'->0->>'grund' = 'hoert_auf', 'Aufhörende kommt nicht mit');
  perform pg_temp.pruefe(s->'teams'->1->'schnuppern_endet'->0->>'name' = 'Dan Vier', 'Schnuppern endet');
  perform pg_temp.pruefe((s->'teams'->2->>'neu')::boolean and (s->'teams'->2->>'spieler')::int = 4 and jsonb_array_length(s->'teams'->2->'nicht_uebernommen') = 2, 'neues Team');
  perform pg_temp.pruefe(jsonb_array_length(s->'termine_ohne') = 1 and s->'termine_ohne'->0->>'team' = 'Eb', 'Termin ohne Verantwortliche');
  perform pg_temp.pruefe(s->'verlassen'->0->>'id' = pg_temp.id('c')::text, 'c verlässt den Verein');

  -- Die Folgen haben sich seit der Vorschau geändert: nichts geschieht.
  insert into termin_abmeldungen (termin_id, spieler_id, team_id) values (pg_temp.id('tr1'), pg_temp.id('s2'), pg_temp.id('t1'));
  v_stand := pg_temp.betrieb();
  perform pg_temp.als(pg_temp.id('verw'));
  perform pg_temp.pruefe(verein_planung_uebernehmen(v, o, s->>'stand')->>'status' = 'geaendert', 'veralteter Stand');
  perform pg_temp.zurueck();
  perform pg_temp.pruefe(pg_temp.betrieb() = v_stand, 'veralteter Stand ändert nichts');

  perform pg_temp.als(pg_temp.id('verw'));
  r := verein_planung_uebernehmen(v, o, verein_planung_vorschau(v, o)->>'stand');
  perform pg_temp.pruefe(r->>'status' = 'uebernommen', 'übernommen');
  perform pg_temp.zurueck();
  neu := (select team_id from planung_teams where id = n);
  perform pg_temp.pruefe((select name from teams where id = pg_temp.id('t1')) = 'Eb' and (select name from teams where id = pg_temp.id('t2')) = 'Ea'
                         and (select name from teams where id = neu) = 'FF Eins', 'Namen getauscht, Team neu');
  perform pg_temp.pruefe(not exists (select 1 from team_spieler where team_id = pg_temp.id('t1')), 'Ea nur noch Aufhörende, also leer');
  perform pg_temp.pruefe((select array_agg(spieler_id order by spieler_id) from team_spieler where team_id = neu and probe_seit is null)
                       = (select array_agg(id order by id) from ids where name in ('s1', 's3', 's4', 's6')), 'Besetzung neues Team');
  perform pg_temp.pruefe((select array_agg(user_id) from team_members where team_id = neu) = array[pg_temp.id('verw')], 'Trainer:in neues Team');
  perform pg_temp.pruefe((select name from kader where id = pg_temp.id('k1')) = 'Gelb' and exists (select 1 from kader where id = pg_temp.id('k2') and name = 'Blau'), 'Kader weitergeführt und belassen');
  perform pg_temp.pruefe((select count(*) from kader_spieler ks join kader k on k.id = ks.kader_id where k.team_id = neu and k.name = 'Grün' and ks.spieler_id = pg_temp.id('s1')) = 1, 'neuer Kader ohne Platzhalter');
  perform pg_temp.pruefe((select count(*) from training_termine where team_id = pg_temp.id('t1')) = 3, 'Termine bleiben');
  perform pg_temp.pruefe(exists (select 1 from team_spieler where team_id = pg_temp.id('t3') and spieler_id = pg_temp.id('s5')), 'nicht geplantes Team unverändert');
  perform pg_temp.pruefe(exists (select 1 from spieler where id = pg_temp.id('s2')), 'Aufhörende bleibt im Verein');
  perform pg_temp.pruefe(person_verein(pg_temp.id('c')) is null, 'c gehört keinem Verein mehr an');
  -- PC 8: In Option B ist das Team samt Kader ein bestehendes.
  perform pg_temp.pruefe(exists (select 1 from planung_teams where option_id = pg_temp.id('ob') and team_id = neu), 'Kopie ist bestehendes Team');
  perform pg_temp.pruefe(not exists (select 1 from planung_kader k join planung_teams t on t.id = k.planung_team_id where t.team_id = neu and k.kader_id is null), 'Kader der Kopie');
  -- Nochmals übernehmen: keine Folgen mehr, nichts ausserhalb geändert.
  v_stand := pg_temp.betrieb();
  perform pg_temp.als(pg_temp.id('verw'));
  s := verein_planung_vorschau(v, o);
  perform pg_temp.pruefe(s->'teams'->0->'geaendert' = 'null' and s->'teams'->0->'unterschied'->'spieler_weg' = '[]' and s->'verlassen' = '[]', 'zweite Vorschau leer');
  perform pg_temp.pruefe(verein_planung_uebernehmen(v, o, s->>'stand')->>'status' = 'uebernommen', 'mehrmals möglich');
  perform pg_temp.zurueck();
  perform pg_temp.pruefe(pg_temp.betrieb() = v_stand, 'zweites Übernehmen ändert nichts');
  -- Eine leere Alterskategorie der übernommenen Option löscht keine bekannte.
  update planung_teams set kategorie = null where option_id = o and team_id = pg_temp.id('t1');
  update planung_angaben set kategorie = 'E' where team_id = pg_temp.id('t1');
  perform pg_temp.als(pg_temp.id('verw'));
  perform pg_temp.pruefe(verein_planung_uebernehmen(v, o, verein_planung_vorschau(v, o)->>'stand')->>'status' = 'uebernommen', 'ohne Kategorie übernommen');
  perform pg_temp.zurueck();
  perform pg_temp.pruefe((select kategorie from planung_angaben where team_id = pg_temp.id('t1')) = 'E', 'bekannte Kategorie bleibt');
end $$;

-- ── Was ausserhalb geschieht ────────────────────────────────────────────────
do $$
declare
  o uuid := pg_temp.id('o'); v uuid := pg_temp.id('v'); s jsonb; h text[];
begin
  -- Aufgelöstes Team läuft als neues weiter (#733 PC 3); gelöschte Personen fallen heraus.
  delete from teams where id = pg_temp.id('t1');
  perform pg_temp.pruefe((select team_id is null and name = 'Eb' from planung_teams where id = pg_temp.id('p1')), 'aufgelöst läuft als neu weiter');
  delete from spieler where id = pg_temp.id('s1');
  perform pg_temp.pruefe(not exists (select 1 from planung_personen where spieler_id = pg_temp.id('s1')), 'gelöschte Spieler:in');
  delete from auth.users where id = pg_temp.id('a');
  perform pg_temp.pruefe(not exists (select 1 from planung_personen where user_id = pg_temp.id('a')), 'gelöschtes Konto');
  -- Trainer:in inzwischen in einem anderen Verein: kein Hindernis, kommt nicht mit.
  delete from team_members where user_id = pg_temp.id('b');
  insert into team_members (team_id, user_id) values (pg_temp.id('tw'), pg_temp.id('b'));
  -- Über 100 Spieler:innen.
  insert into spieler (verein_id, vorname, nachname, jahrgang) select v, 'Nr' || g, 'Viel', 2016 from generate_series(1, 101) g;
  insert into planung_personen (planung_id, art, spieler_id) select p.id, 'spieler', s2.id from planungen p, spieler s2 where p.verein_id = v and s2.nachname = 'Viel' and s2.verein_id = v;
  insert into planung_zuteilungen select pg_temp.id('p2'), id from planung_personen where spieler_id in (select id from spieler where nachname = 'Viel' and verein_id = v);
  insert into planung_zuteilungen select pg_temp.id('p2'), id from planung_personen where user_id = pg_temp.id('b') on conflict do nothing;
  perform pg_temp.als(pg_temp.id('verw'));
  s := verein_planung_vorschau(v, o);
  h := array(select x->>'art' from jsonb_array_elements(s->'hindernisse') x);
  perform pg_temp.pruefe(h = array['spieler_zahl'], 'Hindernisse: ' || h::text);
  perform pg_temp.pruefe(exists (select 1 from jsonb_array_elements(s->'teams') t, jsonb_array_elements(t->'nicht_uebernommen') n where n->>'grund' = 'nicht_im_verein' and n->>'art' = 'trainer'), 'ausgetretene Trainer:in ist genannt');
  -- Planung löschen: endgültig, der Betrieb bleibt.
  perform verein_planung_loeschen(v);
  perform pg_temp.pruefe(verein_planung_lesen(v, null)->'planung' = 'null', 'Planung gelöscht');
  perform pg_temp.zurueck();
  perform pg_temp.pruefe(not exists (select 1 from planung_teams), 'nichts bleibt');
  perform pg_temp.pruefe(exists (select 1 from teams where id = pg_temp.id('t2')), 'Teams bleiben');
end $$;

-- Tabellen und Bausteine sind über die API nicht erreichbar.
do $$
declare f text;
begin
  select string_agg(c.relname, ', ') into f from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relname like 'planung%' and c.relkind = 'r'
     and (has_table_privilege('authenticated', c.oid, 'select') or has_table_privilege('anon', c.oid, 'select') or not c.relrowsecurity);
  perform pg_temp.pruefe(f is null, 'Tabellen offen: ' || coalesce(f, ''));
  select string_agg(p.proname, ', ') into f from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and ((p.proname like 'planung\_%' and has_function_privilege('authenticated', p.oid, 'execute'))
          or ((p.proname like 'planung\_%' or p.proname like 'verein\_planung\_%') and has_function_privilege('anon', p.oid, 'execute')));
  perform pg_temp.pruefe(f is null, 'Funktionen offen: ' || coalesce(f, ''));
end $$;

rollback;

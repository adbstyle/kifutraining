-- Ortsprüfung (Rollen nach Ort, Architekturplan Vereine §5.5):
-- Keine Funktion in `public` darf beide Rollen kennen, also zugleich
-- `ist_team_mitglied` bzw. `meine_team_ids` (Team-Ort) und
-- `ist_verein_verwaltung` (Verein-Ort) im Funktionstext enthalten. Auf der
-- Verein-Seite zählen auch die Bausteine `verwaltung_sperren` und
-- `verwaltung_team_sperren` (Story 5), die das Prädikat in sich tragen: Die
-- `verein_*`-RPCs nennen es sonst nicht mehr selbst.
-- Geprüft wird bewusst nicht die Form der Verknüpfung, sondern nur, dass
-- nicht beide Prädikate in einer Funktion stehen. Eine Ausnahmeliste gibt es
-- nicht. Funktionen, die beides nur anzeigen, lesen `team_members` und
-- `verein_verwaltung` direkt.
--
-- Funktionstext ist `prosrc` und, für Funktionen mit SQL-Standard-Rumpf
-- (`begin atomic … end`, dort ist `prosrc` leer), `pg_get_function_sqlbody`.
--
-- Dazu: Gründen und Löschen des Vereins sowie delete_account und
-- konto_loeschen_info beginnen mit nur_in_der_anwendung() und weisen ein
-- KI-Token ab. Jede andere RPC `verein_*` steht seit Epic #747 auch einem
-- KI-Token offen und prüft als Erstes die Rechte der Person.
--
-- Selbsttest zuerst: vier Attrappen in `public` (plpgsql und SQL-Standard-
-- Rumpf mit beiden Prädikatnamen, dazu je eine mit dem Team-Prädikat und dem
-- Baustein `verwaltung_team_sperren` bzw. `verwaltung_spieler_sperren`) muss
-- die Abfrage finden. Sonst
-- prüfte sie still nichts. Danach fallen die Attrappen, und die eigentliche
-- Prüfung läuft. Alles in einer Transaktion mit rollback; hinterlässt nichts.

\set ON_ERROR_STOP on

begin;
set local statement_timeout = '30s';

-- Die Abfrage, einmal für Selbsttest und Prüfung. pg_temp liegt nicht in
-- `public` und wird darum selbst nicht erfasst.
create function pg_temp.ortspruefung_treffer() returns text
language sql stable as $$
  select string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text)
    from pg_catalog.pg_proc p
    cross join lateral (
      select p.prosrc || ' ' || coalesce(pg_catalog.pg_get_function_sqlbody(p.oid), '') as rumpf
    ) t
   where p.pronamespace = 'public'::regnamespace
     and t.rumpf ~ '\m(ist_team_mitglied|meine_team_ids)\M'
     and t.rumpf ~ '\m(ist_verein_verwaltung|verwaltung_sperren|verwaltung_team_sperren|verwaltung_spieler_sperren)\M'
$$;

create function public.v0_ortspruefung_attrappe_plpgsql() returns void
language plpgsql as $$
begin
  perform 'ist_team_mitglied';
  perform 'ist_verein_verwaltung';
end $$;

create function public.v0_ortspruefung_attrappe_baustein() returns void
language plpgsql as $$
begin
  perform 'ist_team_mitglied';
  perform 'verwaltung_team_sperren';
end $$;

create function public.v0_ortspruefung_attrappe_spieler() returns void
language plpgsql as $$
begin
  perform 'meine_team_ids';
  perform 'verwaltung_spieler_sperren';
end $$;

create function public.v0_ortspruefung_attrappe_sql() returns text
language sql
begin atomic
  select 'meine_team_ids ist_verein_verwaltung';
end;

do $$
declare
  treffer text := coalesce(pg_temp.ortspruefung_treffer(), '');
begin
  if position('v0_ortspruefung_attrappe_plpgsql()' in treffer) = 0
     or position('v0_ortspruefung_attrappe_sql()' in treffer) = 0
     or position('v0_ortspruefung_attrappe_baustein()' in treffer) = 0
     or position('v0_ortspruefung_attrappe_spieler()' in treffer) = 0 then
    raise exception 'Selbsttest der Ortsprüfung: Attrappen nicht gefunden (Treffer: %)', treffer;
  end if;
end $$;

drop function public.v0_ortspruefung_attrappe_plpgsql();
drop function public.v0_ortspruefung_attrappe_sql();
drop function public.v0_ortspruefung_attrappe_baustein();
drop function public.v0_ortspruefung_attrappe_spieler();

do $$
declare
  treffer text := pg_temp.ortspruefung_treffer();
begin
  if treffer is not null then
    raise exception 'Ortsprüfung: Funktionen kennen beide Rollen (Team und Verein): %', treffer;
  end if;
end $$;

-- KI-Assistent im Verein (Epic #747): Nur Gründen und Löschen des Vereins
-- bleiben der Anwendung vorbehalten; keine andere RPC `verein_*` ruft
-- `nur_in_der_anwendung()`.
do $$
declare
  gesperrt text;
begin
  select string_agg(p.oid::regprocedure::text, ', ' order by p.proname) into gesperrt
    from pg_catalog.pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname like 'verein\_%'
     and p.prosrc ~ '\mnur_in_der_anwendung\M';
  if gesperrt is distinct from 'verein_gruenden(text,boolean,text), verein_loeschen(uuid,text)' then
    raise exception 'Für die KI gesperrt sind genau Gründen und Löschen des Vereins, gefunden: %', gesperrt;
  end if;
end $$;

-- Konto löschen und seine Vorschau löschen den Verein der einzigen Person mit
-- (Story 11): dieselbe Regel ausdrücklich, als erste Anweisung.
do $$
declare
  f text;
begin
  foreach f in array array['verein_gruenden(text,boolean,text)', 'verein_loeschen(uuid,text)',
                           'delete_account(text)', 'konto_loeschen_info()'] loop
    if to_regprocedure(f) is null or not has_function_privilege('authenticated', f, 'execute')
       or (select prosrc from pg_catalog.pg_proc where oid = to_regprocedure(f))
          !~ '^\s*(declare\M.*?)?\mbegin\s+perform\s+nur_in_der_anwendung\(\);' then
      raise exception 'Ortsprüfung: % fehlt, hat kein API-Recht oder beginnt nicht mit nur_in_der_anwendung()', f;
    end if;
  end loop;
end $$;

select set_config('request.jwt.claims',
         jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'client_id', 'ki-client')::text, true)
       is not null as ortspruefung_ki_claims \gset
set local role authenticated;
-- Mit KI-Token, ohne jedes Recht und mit Null-Argumenten: Die vier gesperrten
-- melden NUR_IN_DER_ANWENDUNG, jede andere RPC `verein_*` scheitert an der
-- Rechteprüfung der Person - nie läuft eine durch.
do $$
declare
  r record;
  aufruf text;
  meldung text;
begin
  for r in select p.oid::regprocedure as f, p.proname, p.pronargs
             from pg_catalog.pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'verein\_%'
              and p.proname not in ('verein_gruenden', 'verein_loeschen')
              and has_function_privilege('authenticated', p.oid, 'execute') loop
    aufruf := format('select %I(%s)', r.proname, (select string_agg('null', ', ') from generate_series(1, r.pronargs)));
    meldung := null;
    begin
      execute aufruf;
    exception when others then
      meldung := sqlerrm;
    end;
    if coalesce(meldung, '') !~ '((VEREIN|SPIELER|PLANUNG)_NICHT_GEFUNDEN|PLANUNG_UEBERHOLT)' then
      raise exception '% mit KI-Token ohne Recht: erwartet «nicht gefunden», bekommen: %', r.f, coalesce(meldung, 'kein Fehler');
    end if;
  end loop;
end $$;
do $$
declare
  aufruf text;
  meldung text;
begin
  foreach aufruf in array array['select verein_gruenden(null, null, null)', 'select verein_loeschen(null, null)',
                                'select delete_account(null)', 'select konto_loeschen_info()'] loop
    meldung := null;
    begin
      execute aufruf;
    exception when others then
      meldung := sqlerrm;
    end;
    if position('NUR_IN_DER_ANWENDUNG' in coalesce(meldung, '')) = 0 then
      raise exception '% mit KI-Token: erwartet NUR_IN_DER_ANWENDUNG, bekommen: %', aufruf, coalesce(meldung, 'kein Fehler');
    end if;
  end loop;
end $$;
reset role;

rollback;

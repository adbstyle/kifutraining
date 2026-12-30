-- Verein und Kaderplanung über den KI-Assistenten (Epic #747, Story #750).
--
-- Bisher begann jede RPC `verein_*` mit `nur_in_der_anwendung()` und wies
-- damit jedes KI-Token (Claim `client_id`) ab. Neu darf ein KI-Assistent im
-- Verein, was die Person selbst darf: Die Rechteprüfung jeder RPC bleibt
-- unverändert und wird zur ersten Anweisung. Gesperrt bleiben:
--   verein_gruenden, verein_loeschen, delete_account, konto_loeschen_info.
--
-- Die 48 Funktionen werden aus ihrer geltenden Fassung neu angelegt, ohne die
-- eine Zeile: So kann diese Migration keinen Rumpf versehentlich ändern oder
-- einen älteren Stand zurückholen. `create or replace` behält Eigentümer und
-- Rechte. Wer eine dieser Funktionen später neu schreibt, nimmt den Text aus
-- der Datenbank oder lässt die Zeile weg; `supabase/tests/ortspruefung.sql`
-- prüft beide Richtungen.

do $$
declare
  f record;
  v_neu text;
  v_anzahl int := 0;
begin
  for f in
    select p.oid, p.oid::regprocedure::text as name, pg_get_functiondef(p.oid) as def
      from pg_catalog.pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname like 'verein\_%'
       and p.proname not in ('verein_gruenden', 'verein_loeschen')
       and p.prosrc ~ '\mnur_in_der_anwendung\(\)'
     order by 2
  loop
    v_neu := regexp_replace(f.def, '\n\s*perform\s+(public\.)?nur_in_der_anwendung\(\);', '');
    if v_neu = f.def or v_neu ~ '\mnur_in_der_anwendung\(\)' then
      raise exception '%: Sperre liess sich nicht eindeutig entfernen', f.name;
    end if;
    execute v_neu;
    v_anzahl := v_anzahl + 1;
  end loop;
  if v_anzahl <> 48 then
    raise exception 'Erwartet 48 Funktionen, angepasst %', v_anzahl;
  end if;
end $$;

-- Mehrere Spieler:innen gemeinsam aus einem Team nehmen (Story #752 AK 5):
-- alles oder nichts, in einer Transaktion. Die Person bestätigt vorher die
-- Folgen; `p_teams` sind die Teams, die sie dabei sah, je Spieler:in als
-- {"<spieler-id>": ["<team-id>", …]}. Weicht der Stand ab, ändert sich nichts
-- (PC 1). Alle betroffenen Zeilen `spieler` werden vor dem ersten Herausnehmen
-- gesperrt (Sperrordnung Verein → … → spieler → Termin).
create function public.verein_spieler_gemeinsam_herausnehmen(p_team uuid, p_teams jsonb)
returns jsonb
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_verein uuid;
  v_ids uuid[];
  v_id uuid;
  v_ergebnis jsonb := '[]'::jsonb;
begin
  v_verein := verwaltung_team_sperren(p_team);
  select coalesce(array_agg(k::uuid order by k::uuid), '{}') into v_ids from jsonb_object_keys(p_teams) k;
  perform sperre_teams(array[p_team]);
  perform 1 from spieler where id = any(v_ids) and verein_id = v_verein order by id for update;
  if v_ids = '{}'
     or exists (
       select 1 from unnest(v_ids) i
        where not exists (select 1 from team_spieler ts where ts.team_id = p_team and ts.spieler_id = i)
           or array(select ts.team_id from team_spieler ts where ts.spieler_id = i order by 1)
              <> array(select t::uuid from jsonb_array_elements_text(p_teams -> i::text) t order by 1)) then
    return jsonb_build_object('status', 'geaendert');
  end if;
  foreach v_id in array v_ids loop
    v_ergebnis := v_ergebnis || jsonb_build_array(
      jsonb_build_object('id', v_id) || spieler_aus_team_nehmen_kern(p_team, v_id, false, null));
  end loop;
  return jsonb_build_object('status', 'herausgenommen', 'spieler', v_ergebnis);
end $$;
revoke all on function public.verein_spieler_gemeinsam_herausnehmen(uuid, jsonb) from public, anon;
grant execute on function public.verein_spieler_gemeinsam_herausnehmen(uuid, jsonb) to authenticated;

-- Geplante Teams, geplante Kader und Platzhalter gemeinsam entfernen (Story
-- #756 AK 8): eine Bestätigung für alle Genannten, darum alles oder nichts.
-- Fehlt etwas davon (oder gehört es nicht zur Planung), ist nichts entfernt.
create function public.verein_planung_entfernen(p_verein uuid, p_teams uuid[], p_kader uuid[], p_platzhalter text[])
returns void
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_planung uuid;
begin
  v_planung := planung_verein_sperren(p_verein, false);
  if exists (select 1 from unnest(p_teams) x
              where not exists (select 1 from planung_teams t join planung_optionen o on o.id = t.option_id
                                 where t.id = x and o.planung_id = v_planung))
     or exists (select 1 from unnest(p_kader) x
                 where not exists (select 1 from planung_kader k join planung_teams t on t.id = k.planung_team_id
                                     join planung_optionen o on o.id = t.option_id
                                    where k.id = x and o.planung_id = v_planung))
     or exists (select 1 from unnest(p_platzhalter) x
                 where not exists (select 1 from planung_personen p
                                    where p.planung_id = v_planung and p.schluessel = x and p.bezeichnung is not null)) then
    raise exception 'PLANUNG_UEBERHOLT';
  end if;
  delete from planung_kader where id = any(p_kader);
  delete from planung_teams where id = any(p_teams);
  delete from planung_personen where planung_id = v_planung and schluessel = any(p_platzhalter) and bezeichnung is not null;
end $$;
revoke all on function public.verein_planung_entfernen(uuid, uuid[], uuid[], text[]) from public, anon;
grant execute on function public.verein_planung_entfernen(uuid, uuid[], uuid[], text[]) to authenticated;

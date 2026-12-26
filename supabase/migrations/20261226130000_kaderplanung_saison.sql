-- Kaderplanung (Epic #731), Nachtrag nach dem ersten Durchlauf auf Staging:
-- Eine Planung gilt für eine Saison und beginnt mit allen heutigen Teams. Die
-- Jahrgänge ergeben sich aus Saison und Alterskategorie nach der Einteilung des
-- SFV; niemand gibt sie mehr je Team ein. Wer den Verein verlassen hat, kommt
-- beim Übernehmen nicht wieder ins Team.
--
-- Die Spalten `jahrgaenge` fallen weg: Die Kaderplanung war noch nie auf
-- Produktion, dort laufen beide Migrationen zusammen auf leeren Tabellen.

-- ── Einteilung des SFV ──────────────────────────────────────────────────────

-- Alterskategorien in fester Folge mit dem Alter, das die Spieler:innen im
-- Kalenderjahr des Saisonbeginns erreichen: die regulären Jahrgänge ohne die
-- Spalte «Zusätzlich» (SFV, Ausführungsbestimmungen Kinder- und Jugendfussball
-- 2026/27, S. 5 und 6; D fasst D-7 und D-9 zusammen). Jahrgänge dürfen in zwei
-- Kategorien stehen. EINZIGE
-- Quelle der Jahrgänge; die Namen haben einen Zwilling, PLANUNG_KATEGORIEN in
-- web/lib/planung.ts.
create function planung_kategorien() returns table (nr integer, kategorie text, alter_von integer, alter_bis integer)
language sql immutable set search_path = public, pg_temp as $$
  values (1, 'G', 5, 6), (2, 'F', 7, 8), (3, 'E', 9, 10), (4, 'D', 11, 13), (5, 'C', 14, 15), (6, 'B', 16, 18), (7, 'A', 18, 20),
         (8, 'FF-7', 5, 6), (9, 'FF-9', 7, 8), (10, 'FF-11', 9, 10), (11, 'FF-14', 11, 13), (12, 'FF-17', 14, 17), (13, 'FF-21', 17, 20);
$$;

create function planung_jahrgaenge_von(p_kategorie text, p_saison integer) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select coalesce((select jsonb_agg(j order by j) from planung_kategorien() k, generate_series(p_saison - k.alter_bis, p_saison - k.alter_von) j
                    where k.kategorie = p_kategorie), '[]');
$$;

-- Eine Saison beginnt am 1. Juli; Zwilling von `laufendeSaison` in web/lib/planung.ts.
create function planung_saison_laufend() returns integer
language sql stable set search_path = public, pg_temp as $$
  select extract(year from (now() at time zone 'Europe/Zurich') - interval '6 months')::integer;
$$;

-- `null` ist erlaubt: Die Kategorie eines heutigen Teams lässt sich nicht immer
-- erkennen und fehlt dann, bis jemand sie angibt.
alter table planung_teams drop constraint pt_kategorie, drop constraint pt_jahrgaenge;
create or replace function planung_kategorie_gueltig(p text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select p is null or exists (select 1 from planung_kategorien() where kategorie = p);
$$;
update planung_teams set kategorie = case kategorie when 'FF-12' then 'FF-11' when 'FF-15' then 'FF-14' when 'FF-19' then 'FF-21' end
 where kategorie in ('FF-12', 'FF-15', 'FF-19');
update planung_angaben set kategorie = case kategorie when 'FF-12' then 'FF-11' when 'FF-15' then 'FF-14' when 'FF-19' then 'FF-21' end
 where kategorie in ('FF-12', 'FF-15', 'FF-19');
alter table planung_teams alter column kategorie drop not null,
  add constraint pt_kategorie check (planung_kategorie_gueltig(kategorie)),
  drop column jahrgaenge;
-- `null` merkt sich ausdrücklich «ohne Alterskategorie».
alter table planung_angaben alter column kategorie drop not null, drop column jahrgaenge;

-- Das Kalenderjahr, in dem die geplante Saison beginnt: 2027 = Saison 2027/28.
alter table planungen add column saison integer constraint pl_saison check (saison between 2025 and 2100);
update planungen set saison = planung_saison_laufend() + 1;
alter table planungen alter column saison set not null;

drop function verein_planung_anlegen(uuid, text);
drop function verein_planung_option_anlegen(uuid, text, uuid, jsonb);
drop function verein_planung_team_anlegen(uuid, uuid, text, text, integer[]);
drop function verein_planung_team_aendern(uuid, text, text, integer[]);
drop function planung_team_einfuegen(uuid, uuid, uuid, text, text, integer[]);
drop function planung_angaben_merken(uuid, uuid, text, smallint[]);
drop function planung_jahrgaenge(integer[]);
drop function planung_jahrgaenge_gueltig(smallint[]);

-- Die Alterskategorie eines heutigen Teams: zuerst aus dem Namen («FF-14b»,
-- «F Junioren Team», «Eb»), sonst die, in die in der laufenden Saison mehr als
-- die Hälfte seiner Spieler:innen gehört. `null`, wenn beides nichts ergibt.
-- Ein Buchstabe kann auch nur zählen («U10 A»): Er gilt nur, wenn mindestens die
-- Hälfte der Spieler:innen höchstens ein Jahr daneben liegt. Bei Juniorinnen gilt
-- er nie, denn ihre Kategorien heissen FF.
create function planung_kategorie_vorschlag(p_team uuid) returns text
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_name text := (select name from teams where id = p_team);
  v_ff text := (regexp_match(v_name, '\mFF[ -]?(\d{1,2})', 'i'))[1];
  v_buchstaben text[];
  v_juniorinnen boolean := v_name ~* '(\mFF|juniorinnen|mädchen|girls)';
begin
  if exists (select 1 from planung_kategorien() where kategorie = 'FF-' || v_ff::integer) then return 'FF-' || v_ff::integer; end if;
  if v_ff is null and not v_juniorinnen then
    v_buchstaben := array(select distinct m[1] from regexp_matches(v_name, '\m([A-G])(?:[a-d]|\d{1,2})?\M', 'g') m);
    if cardinality(v_buchstaben) = 1 and (
         select count(*) filter (where planung_saison_laufend() - s.jahrgang between k.alter_von - 1 and k.alter_bis + 1) * 2 >= count(*)
           from planung_kategorien() k, team_spieler ts join spieler s on s.id = ts.spieler_id
          where k.kategorie = v_buchstaben[1] and ts.team_id = p_team) then
      return v_buchstaben[1];
    end if;
  end if;
  return (select k.kategorie
            from team_spieler ts join spieler s on s.id = ts.spieler_id
            join planung_kategorien() k on planung_saison_laufend() - s.jahrgang between k.alter_von and k.alter_bis
             and (k.kategorie like 'FF-%') = v_juniorinnen
           where ts.team_id = p_team
           group by k.kategorie, k.nr
          having count(*) * 2 > (select count(*) from team_spieler where team_id = p_team)
           order by count(*) desc, k.nr limit 1);
end;
$$;

-- «Ohne Alterskategorie» merkt sie sich nur, wo eine stand oder vorgeschlagen
-- wird: Nicht erkannt ist nicht «ausdrücklich keine», dort gilt später ein neuer
-- Vorschlag.
create function planung_angaben_merken(p_planung uuid, p_team uuid, p_kategorie text) returns void
language sql set search_path = public, pg_temp as $$
  insert into planung_angaben (planung_id, team_id, kategorie)
  select p_planung, p_team, p_kategorie
   where p_team is not null
     and (p_kategorie is not null or planung_kategorie_vorschlag(p_team) is not null
          or exists (select 1 from planung_angaben where planung_id = p_planung and team_id = p_team))
  on conflict (planung_id, team_id) do update set kategorie = excluded.kategorie;
$$;

-- Fügt ein Team hinten an die Option an; ein bestehendes Team bringt seine
-- heutige Besetzung mit (#734 PC 1, #735 PC 1).
create function planung_team_einfuegen(p_planung uuid, p_option uuid, p_team uuid, p_name text, p_kategorie text)
returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare
  v_verein uuid := (select verein_id from planungen where id = p_planung);
  v_name text := spieler_text_bereinigt(p_name);
  v_id uuid;
begin
  if p_team is not null then
    if not exists (select 1 from teams where id = p_team and verein_id = v_verein) then
      raise exception 'PLANUNG_UEBERHOLT';
    end if;
    if exists (select 1 from planung_teams where option_id = p_option and team_id = p_team) then
      raise exception 'PLANUNG_TEAM_SCHON_DABEI';
    end if;
    -- Der gelesene Stand ist einer: Teams ändern sich nur unter ihrer Sperre.
    perform sperre_teams(array[p_team]);
  end if;
  if v_name is null or char_length(v_name) not between 1 and 60 or not planung_kategorie_gueltig(p_kategorie) then
    raise exception 'PLANUNG_ANGABEN_UNGUELTIG';
  end if;
  begin
    insert into planung_teams (option_id, herkunft, team_id, name, kategorie, position, basis)
    values (p_option,
            coalesce((select t.herkunft from planung_teams t join planung_optionen o on o.id = t.option_id
                       where o.planung_id = p_planung and t.team_id = p_team limit 1), gen_random_uuid()),
            p_team, v_name, p_kategorie,
            (select coalesce(max(position), 0) + 1 from planung_teams where option_id = p_option),
            planung_abbild(p_team))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'PLANUNG_NAME_TEAM';
  end;
  perform planung_angaben_merken(p_planung, p_team, p_kategorie);
  if p_team is null then return v_id; end if;

  perform planung_personen_sichern(p_planung,
    array(select 's:' || spieler_id::text from team_spieler where team_id = p_team
          union all select 't:' || user_id::text from team_members where team_id = p_team));
  insert into planung_zuteilungen (planung_team_id, person_id)
  select v_id, p.id from planung_personen p
   where p.planung_id = p_planung
     and (p.spieler_id in (select spieler_id from team_spieler where team_id = p_team)
          or p.user_id in (select user_id from team_members where team_id = p_team));
  insert into planung_kader (planung_team_id, herkunft, kader_id, name, position)
  select v_id, coalesce((select pk.herkunft from planung_kader pk join planung_teams pt on pt.id = pk.planung_team_id
                           join planung_optionen o on o.id = pt.option_id
                          where o.planung_id = p_planung and pk.kader_id = k.id limit 1), gen_random_uuid()),
         k.id, k.name, row_number() over (order by k.created_at, k.name)
    from kader k where k.team_id = p_team;
  insert into planung_kader_personen (kader_id, planung_team_id, person_id)
  select pk.id, v_id, p.id
    from planung_kader pk
    join kader_spieler ks on ks.kader_id = pk.kader_id
    join planung_personen p on p.planung_id = p_planung and p.spieler_id = ks.spieler_id
   where pk.planung_team_id = v_id;
  return v_id;
end;
$$;

-- Der heutige Stand: alle Teams des Vereins oder die genannten, nach Kategorie
-- und Name geordnet, mit der zuletzt geplanten, sonst der erkannten Kategorie.
-- Tragen zwei alte Teams denselben Namen (Altdubletten, siehe `teams_vorher`),
-- erhält das spätere eine Nummer: In der Option ist jeder Name eindeutig.
create function planung_heute_einfuegen(p_planung uuid, p_option uuid, p_teams uuid[]) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  v_verein uuid := (select verein_id from planungen where id = p_planung);
  v_teams uuid[] := array(select id from teams where verein_id = v_verein and (p_teams is null or id = any(p_teams)) order by id);
  r record; v_name text; n integer;
begin
  -- Alle auf einmal, aufsteigend (Sperrordnung).
  perform sperre_teams(v_teams);
  for r in select x.id, x.name, x.kategorie
             from (select t.id, t.name, case when a.team_id is null then planung_kategorie_vorschlag(t.id) else a.kategorie end as kategorie
                     from teams t left join planung_angaben a on a.planung_id = p_planung and a.team_id = t.id
                    where t.id = any(v_teams)) x
             left join planung_kategorien() k on k.kategorie = x.kategorie
            order by k.nr nulls last, x.name, x.id loop
    v_name := r.name;
    n := 1;
    -- Auch ein Name, den ein noch folgendes Team trägt, ist nicht frei.
    while exists (select 1 from planung_teams where option_id = p_option and spieler_text_schluessel(name) = spieler_text_schluessel(v_name))
       or (n > 1 and exists (select 1 from teams where id = any(v_teams) and spieler_text_schluessel(name) = spieler_text_schluessel(v_name))) loop
      n := n + 1;
      v_name := left(r.name, 55) || ' (' || n || ')';
    end loop;
    perform planung_team_einfuegen(p_planung, p_option, r.id, v_name, r.kategorie);
  end loop;
end;
$$;

-- ── Lesen, Planung und Optionen ─────────────────────────────────────────────

create or replace function verein_planung_lesen(p_verein uuid, p_optionen uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_rolle text;
  v_planung uuid;
  v_sichtbar uuid[];
  v_wahl uuid[];
  v_saison integer;
begin
  perform nur_in_der_anwendung();
  v_rolle := planung_rolle(p_verein);
  if v_rolle is null then raise exception 'VEREIN_NICHT_GEFUNDEN'; end if;
  select id, saison into v_planung, v_saison from planungen where verein_id = p_verein;
  v_sichtbar := array(select id from planung_optionen
                       where planung_id = v_planung and (v_rolle <> 'ansicht' or freigegeben)
                       order by created_at, id);
  if v_planung is null or (v_rolle = 'ansicht' and cardinality(v_sichtbar) = 0) then
    return jsonb_build_object('rolle', v_rolle, 'planung', null);
  end if;
  v_wahl := array(select x from unnest(p_optionen) x where x = any(v_sichtbar));
  if cardinality(v_wahl) = 0 then v_wahl := v_sichtbar[1:1]; end if;

  return jsonb_build_object(
    'rolle', v_rolle,
    'planung', v_planung,
    'saison', v_saison,
    -- Die offiziellen Jahrgänge je Alterskategorie in dieser Saison.
    'kategorien', (select jsonb_object_agg(kategorie, planung_jahrgaenge_von(kategorie, v_saison)) from planung_kategorien()),
    'optionen', (select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'freigegeben', o.freigegeben,
                            'teams', (select count(*) from planung_teams t where t.option_id = o.id))
                          order by o.created_at, o.id)
                   from planung_optionen o where o.id = any(v_sichtbar)),
    'teams_heute', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name)
                              || case when v_rolle = 'ansicht' then '{}'::jsonb else jsonb_build_object(
                                   'kategorie', case when a.team_id is null then planung_kategorie_vorschlag(t.id) else a.kategorie end) end
                              order by t.name, t.id), '[]')
                      from teams t
                      left join planung_angaben a on a.team_id = t.id and a.planung_id = v_planung
                     where t.verein_id = p_verein),
    'bearbeitende', case when v_rolle = 'verwaltung' then
                      (select coalesce(jsonb_agg('t:' || b.user_id::text), '[]') from planung_bearbeitende b where b.planung_id = v_planung) end,
    'spieler', (select coalesce(jsonb_agg(jsonb_build_object('k', 's:' || s.id::text, 'v', s.vorname, 'n', s.nachname, 'j', s.jahrgang)
                          || case when h.teams is not null then jsonb_build_object('heute', h.teams) else '{}'::jsonb end
                          || case when p.hoert_auf then '{"ha": true}'::jsonb else '{}'::jsonb end), '[]')
                  from spieler s
                  left join (select ts.spieler_id, jsonb_agg(ts.team_id order by ts.team_id) as teams
                               from team_spieler ts join teams t on t.id = ts.team_id
                              where t.verein_id = p_verein group by ts.spieler_id) h on h.spieler_id = s.id
                  left join planung_personen p on p.planung_id = v_planung and p.spieler_id = s.id
                 where s.verein_id = p_verein),
    'trainer', (select coalesce(jsonb_agg(jsonb_build_object('k', 't:' || x.user_id::text, 'name', anzeige_name(x.user_id),
                            'heute', coalesce((select jsonb_agg(m.team_id order by m.team_id) from team_members m join teams t on t.id = m.team_id
                                                where m.user_id = x.user_id and t.verein_id = p_verein), '[]'),
                            'im_verein', x.im_verein,
                            'verwaltung', exists (select 1 from verein_verwaltung w where w.verein_id = p_verein and w.user_id = x.user_id))
                          || case when x.hoert_auf then '{"ha": true}'::jsonb else '{}'::jsonb end
                          || case when v_rolle = 'verwaltung' and x.im_verein then jsonb_build_object('email', u.email) else '{}'::jsonb end), '[]')
                  from (select z.user_id, bool_or(z.im_verein) as im_verein, bool_or(z.hoert_auf) as hoert_auf
                          from (select w.user_id, true as im_verein, false as hoert_auf from verein_verwaltung w where w.verein_id = p_verein
                                union all
                                select m.user_id, true, false from team_members m join teams t on t.id = m.team_id where t.verein_id = p_verein
                                union all
                                select p.user_id, false, p.hoert_auf from planung_personen p
                                 where p.planung_id = v_planung and p.user_id is not null) z
                         group by z.user_id) x
                  join auth.users u on u.id = x.user_id
                 -- Nicht mehr im Verein: nur, wer in einer sichtbaren Option steht.
                 where x.im_verein or exists (select 1 from planung_personen p
                                                join planung_zuteilungen z on z.person_id = p.id
                                                join planung_teams t on t.id = z.planung_team_id
                                               where p.planung_id = v_planung and p.user_id = x.user_id and t.option_id = any(v_sichtbar))),
    'platzhalter', (select coalesce(jsonb_agg(jsonb_build_object('k', p.schluessel, 'art', p.art, 'name', p.bezeichnung, 'j', p.jahrgang)), '[]')
                      from planung_personen p
                     where p.planung_id = v_planung and p.bezeichnung is not null
                       and (v_rolle <> 'ansicht' or exists (select 1 from planung_zuteilungen z join planung_teams t on t.id = z.planung_team_id
                                                             where z.person_id = p.id and t.option_id = any(v_sichtbar)))),
    'details', (select jsonb_agg(jsonb_build_object('id', o.id, 'teams',
                  (select coalesce(jsonb_agg(jsonb_build_object(
                             'id', t.id, 'herkunft', t.herkunft, 'team', t.team_id, 'name', t.name,
                             'kategorie', t.kategorie,
                             'personen', (select coalesce(jsonb_agg(p.schluessel), '[]') from planung_zuteilungen z
                                            join planung_personen p on p.id = z.person_id where z.planung_team_id = t.id),
                             'kader', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'herkunft', k.herkunft, 'name', k.name,
                                          'personen', (select coalesce(jsonb_agg(p.schluessel), '[]') from planung_kader_personen kp
                                                         join planung_personen p on p.id = kp.person_id where kp.kader_id = k.id))
                                          order by k.position, k.id), '[]')
                                         from planung_kader k where k.planung_team_id = t.id))
                             order by t.position, t.id), '[]')
                     from planung_teams t where t.option_id = o.id)))
                  from planung_optionen o where o.id = any(v_wahl)));
end;
$$;

-- Beginnt mit allen heutigen Teams (#733 PC 4).
create function verein_planung_anlegen(p_verein uuid, p_name text, p_saison integer) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
  v_option uuid;
begin
  perform nur_in_der_anwendung();
  perform verwaltung_sperren(p_verein);
  if p_saison is null or p_saison not between 2025 and 2100 then raise exception 'PLANUNG_ANGABEN_UNGUELTIG'; end if;
  insert into planungen (verein_id, saison) values (p_verein, p_saison) on conflict (verein_id) do nothing returning id into v_planung;
  if v_planung is null then raise exception 'PLANUNG_BESTEHT_SCHON'; end if;
  v_option := planung_option_einfuegen(v_planung, p_name);
  perform planung_heute_einfuegen(v_planung, v_option, null);
  return jsonb_build_object('option', v_option);
end;
$$;

-- Die Sperre zuerst und nur einmal: Im WHERE lief sie je Zeile und scheiterte,
-- sobald andere Vereine auch planen.
create or replace function verein_planung_loeschen(p_verein uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, true);
  delete from planungen where id = v_planung;
end;
$$;

create function verein_planung_saison_setzen(p_verein uuid, p_saison integer) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, false);
  if p_saison is null or p_saison not between 2025 and 2100 then raise exception 'PLANUNG_ANGABEN_UNGUELTIG'; end if;
  update planungen set saison = p_saison where id = v_planung;
end;
$$;

-- Holt alle heutigen Teams in eine Option, die noch keine hat.
create function verein_planung_heute_holen(p_option uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_option_sperren(p_option);
  if exists (select 1 from planung_teams where option_id = p_option) then raise exception 'PLANUNG_UEBERHOLT'; end if;
  perform planung_heute_einfuegen(v_planung, p_option, null);
end;
$$;

-- Eine weitere Option: von einer anderen (`p_von`) oder vom heutigen Stand der
-- gewählten Teams (`p_teams`). Nie freigegeben.
create function verein_planung_option_anlegen(p_verein uuid, p_name text, p_von uuid, p_teams uuid[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
  v_option uuid;
  v_neu uuid;
  r record;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, false);
  v_option := planung_option_einfuegen(v_planung, p_name);
  if p_von is null then
    if p_teams is null or exists (select 1 from unnest(p_teams) x where not exists (select 1 from teams t where t.id = x and t.verein_id = p_verein)) then
      raise exception 'PLANUNG_UEBERHOLT';
    end if;
    perform planung_heute_einfuegen(v_planung, v_option, p_teams);
    return jsonb_build_object('option', v_option);
  end if;

  if not exists (select 1 from planung_optionen where id = p_von and planung_id = v_planung) then
    raise exception 'PLANUNG_UEBERHOLT';
  end if;
  for r in select * from planung_teams where option_id = p_von order by position, id loop
    insert into planung_teams (option_id, herkunft, team_id, name, kategorie, position, basis)
    values (v_option, r.herkunft, r.team_id, r.name, r.kategorie, r.position, r.basis)
    returning id into v_neu;
    insert into planung_zuteilungen (planung_team_id, person_id)
    select v_neu, person_id from planung_zuteilungen where planung_team_id = r.id;
    insert into planung_kader (planung_team_id, herkunft, kader_id, name, position)
    select v_neu, herkunft, kader_id, name, position from planung_kader where planung_team_id = r.id order by position, id;
    insert into planung_kader_personen (kader_id, planung_team_id, person_id)
    select n.id, v_neu, kp.person_id
      from planung_kader_personen kp
      join planung_kader a on a.id = kp.kader_id
      join planung_kader n on n.planung_team_id = v_neu and n.herkunft = a.herkunft
     where kp.planung_team_id = r.id;
  end loop;
  return jsonb_build_object('option', v_option);
end;
$$;

create function verein_planung_team_anlegen(p_option uuid, p_team uuid, p_name text, p_kategorie text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_option_sperren(p_option);
  return jsonb_build_object('team', planung_team_einfuegen(v_planung, p_option, p_team, p_name, p_kategorie));
end;
$$;

create function verein_planung_team_aendern(p_planungsteam uuid, p_name text, p_kategorie text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
  v_name text := spieler_text_bereinigt(p_name);
  v_team uuid;
  v_vorher text;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_team_sperren(p_planungsteam);
  select kategorie into v_vorher from planung_teams where id = p_planungsteam;
  if v_name is null or char_length(v_name) not between 1 and 60 or not planung_kategorie_gueltig(p_kategorie) then
    raise exception 'PLANUNG_ANGABEN_UNGUELTIG';
  end if;
  update planung_teams set name = v_name, kategorie = p_kategorie
   where id = p_planungsteam returning team_id into v_team;
  -- Wer nur umbenennt, hat über die Kategorie nichts entschieden.
  if p_kategorie is distinct from v_vorher then
    perform planung_angaben_merken(v_planung, v_team, p_kategorie);
  end if;
exception when unique_violation then
  raise exception 'PLANUNG_NAME_TEAM';
end;
$$;

-- ── Übernehmen ──────────────────────────────────────────────────────────────

-- Trainer:innen, die dem Verein nicht mehr angehören, kommen nicht wieder ins
-- Team; die Vorschau nennt sie unter «nicht übernommen» (#739 AK 8). Das
-- Hindernis «anderer_verein» entfällt damit.
create or replace function planung_uebernehmen_kern(p_option uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid := (select planung_id from planung_optionen where id = p_option);
  v_verein uuid := (select verein_id from planungen where id = v_planung);
  v_hindernisse jsonb;
  v_vorher jsonb := '{}';
  v_melde jsonb := '{}';
  v_verantwortet uuid[] := '{}';
  v_personen uuid[];
  v_im_verein uuid[];
  v_schnuppern jsonb;
  v_freigegeben integer := 0;
  v_teams jsonb := '[]';
  v_neu jsonb;
  v_bestand uuid[];
  v_team uuid;
  r record;
begin
  -- Sperren in der Sperrordnung; der Verein ist schon gesperrt.
  v_bestand := array(select team_id from planung_teams where option_id = p_option and team_id is not null order by team_id);
  v_personen := array(select user_id from (
      select p.user_id from planung_zuteilungen z join planung_teams t on t.id = z.planung_team_id
        join planung_personen p on p.id = z.person_id where t.option_id = p_option and p.user_id is not null
      union select m.user_id from team_members m where m.team_id = any(v_bestand)) x order by user_id);
  perform sperre_person(x) from (select unnest(v_personen) as x order by 1) y;
  perform sperre_teams(v_bestand);
  perform 1 from spieler where id in (
      select p.spieler_id from planung_zuteilungen z join planung_teams t on t.id = z.planung_team_id
        join planung_personen p on p.id = z.person_id where t.option_id = p_option
      union select ts.spieler_id from team_spieler ts where ts.team_id = any(v_bestand)) order by id for update;

  -- Soll: erfasste Personen ohne die Aufhörenden und ohne Trainer:innen, die
  -- dem Verein nicht mehr angehören (#739 PC 1).
  create temporary table if not exists planung_soll (
    planung_team_id uuid, team_id uuid, spieler_id uuid, user_id uuid) on commit drop;
  truncate planung_soll;
  insert into planung_soll
  select t.id, t.team_id, p.spieler_id, p.user_id
    from planung_teams t join planung_zuteilungen z on z.planung_team_id = t.id join planung_personen p on p.id = z.person_id
   where t.option_id = p_option and not p.hoert_auf and p.bezeichnung is null
     and (p.user_id is null or person_verein(p.user_id) is not distinct from v_verein);

  -- Hindernisse (AK 9, 10): alle auf einmal, je Zeile Teams und Personen.
  select coalesce(jsonb_agg(h order by nr, h::text), '[]') into v_hindernisse from (
    select 0 as nr, jsonb_build_object('art', 'leer') as h
     where not exists (select 1 from planung_teams where option_id = p_option)
    union all
    select 1, jsonb_build_object('art', 'teams_zahl', 'zahl', x.zahl)
      from (select (select count(*) from teams where verein_id = v_verein)
                 + (select count(*) from planung_teams where option_id = p_option and team_id is null) as zahl) x where x.zahl > 30
    union all
    select 2, jsonb_build_object('art', 'team_name', 'teams', jsonb_build_array(pt.name, t.name))
      from planung_teams pt join teams t on t.verein_id = v_verein and t.id <> all(v_bestand)
       and spieler_text_schluessel(t.name) = spieler_text_schluessel(pt.name)
     where pt.option_id = p_option
    union all
    select 3, jsonb_build_object('art', 'spieler_zahl', 'teams', jsonb_build_array(pt.name), 'zahl', count(*))
      from planung_soll s join planung_teams pt on pt.id = s.planung_team_id where s.spieler_id is not null
     group by pt.id, pt.name having count(*) > 100
    union all
    -- Zwei Einträge mit gleichem Namen und Jahrgang nimmt ein Team nicht auf.
    select 4, jsonb_build_object('art', 'spieler_doppelt', 'teams', jsonb_build_array(min(pt.name)),
                                 'personen', planung_spieler_kurz(array_agg(p.id)))
      from planung_soll s join planung_teams pt on pt.id = s.planung_team_id join spieler p on p.id = s.spieler_id
     group by pt.id, spieler_text_schluessel(p.vorname), spieler_text_schluessel(p.nachname), p.jahrgang having count(*) > 1
    union all
    select 5, jsonb_build_object('art', 'kader_zahl', 'teams', jsonb_build_array(x.name), 'zahl', x.zahl)
      from (select pt.name, (select count(*) from planung_kader k where k.planung_team_id = pt.id)
                 + (select count(*) from kader k where k.team_id = pt.team_id
                     and not exists (select 1 from planung_kader pk where pk.planung_team_id = pt.id
                                      and (pk.kader_id = k.id or (pk.kader_id is null and kader_schluessel(pk.name) = kader_schluessel(k.name))))) as zahl
              from planung_teams pt where pt.option_id = p_option) x where x.zahl > 20
    union all
    -- Ein umbenannter Kader trifft auf einen bestehenden, der nicht in der Option steht.
    select 6, jsonb_build_object('art', 'kader_name', 'teams', jsonb_build_array(pt.name), 'kader', pk.name)
      from planung_teams pt join planung_kader pk on pk.planung_team_id = pt.id and pk.kader_id is not null
      join kader k on k.team_id = pt.team_id and k.id <> pk.kader_id and kader_schluessel(k.name) = kader_schluessel(pk.name)
     where pt.option_id = p_option
       and not exists (select 1 from planung_kader o where o.planung_team_id = pt.id and o.kader_id = k.id)
    union all
    -- Schnuppernde: danach in mehr als einem Team, während das Schnuppern weiterliefe.
    select 7, jsonb_build_object('art', 'schnuppern', 'personen', planung_spieler_kurz(array[ts.spieler_id]),
                                 'teams', (select jsonb_agg(n.name order by n.name) from (
                                     select pt.name from planung_soll s join planung_teams pt on pt.id = s.planung_team_id where s.spieler_id = ts.spieler_id
                                     union all
                                     select t.name from team_spieler o join teams t on t.id = o.team_id
                                      where o.spieler_id = ts.spieler_id and o.team_id <> all(v_bestand)) n))
      from team_spieler ts join teams heim on heim.id = ts.team_id
     where heim.verein_id = v_verein and ts.probe_seit is not null
       and (ts.team_id <> all(v_bestand) or exists (select 1 from planung_soll s where s.spieler_id = ts.spieler_id and s.team_id = ts.team_id))
       and exists (select 1 from planung_soll s where s.spieler_id = ts.spieler_id and s.team_id is distinct from ts.team_id)) alle;

  -- Der Stand vor dem Übernehmen.
  foreach v_team in array v_bestand loop
    v_vorher := v_vorher || jsonb_build_object(v_team::text, planung_abbild(v_team));
    v_melde := v_melde || jsonb_build_object(v_team::text, planung_meldungen(v_team));
    v_verantwortet := v_verantwortet || planung_termine_verantwortet(v_team);
  end loop;
  v_im_verein := array(select x from unnest(v_personen) x where person_verein(x) = v_verein);
  v_schnuppern := (select coalesce(jsonb_object_agg(x.team_id, x.wer), '{}') from (
      select ts.team_id, planung_spieler_kurz(array_agg(ts.spieler_id)) as wer from team_spieler ts
       where ts.team_id = any(v_bestand) and ts.probe_seit is not null
         and not exists (select 1 from planung_soll s where s.team_id = ts.team_id and s.spieler_id = ts.spieler_id)
       group by ts.team_id) x);

  -- Was seit der Basis ausserhalb der Planung geschah und wer nicht mitkommt;
  -- beides gilt auch mit Hindernis.
  for r in select pt.id, pt.name, pt.team_id, pt.basis from planung_teams pt where pt.option_id = p_option order by pt.position, pt.id loop
    v_teams := v_teams || jsonb_build_object(
      'name', r.name, 'neu', r.team_id is null,
      'geaendert', case when r.team_id is not null and r.basis is not null and r.basis <> v_vorher->(r.team_id::text)
                        then planung_unterschied(r.basis, v_vorher->(r.team_id::text)) end,
      'nicht_uebernommen', (select coalesce(jsonb_agg(jsonb_build_object(
                                'grund', case when p.hoert_auf then 'hoert_auf' when p.bezeichnung is not null then 'platzhalter' else 'nicht_im_verein' end, 'art', p.art,
                                'name', case when p.bezeichnung is not null then p.bezeichnung
                                             when p.user_id is not null then anzeige_name(p.user_id)
                                             else s.vorname || ' ' || s.nachname end)
                                order by p.hoert_auf, p.art, coalesce(p.bezeichnung, s.vorname, ''), coalesce(s.nachname, ''), p.schluessel), '[]')
                              from planung_zuteilungen z join planung_personen p on p.id = z.person_id
                              left join spieler s on s.id = p.spieler_id
                             where z.planung_team_id = r.id and (p.hoert_auf or p.bezeichnung is not null
                                    or (p.user_id is not null and person_verein(p.user_id) is distinct from v_verein))));
  end loop;
  if v_hindernisse <> '[]' then
    return jsonb_build_object('hindernisse', v_hindernisse, 'teams', v_teams);
  end if;

  -- Teams: umbenannte zuerst auf einen freien Namen, damit Namen tauschen können.
  foreach v_team in array v_bestand loop
    perform kader_vorher(v_team);
  end loop;
  update teams t set name = t.id::text from planung_teams pt
   where pt.option_id = p_option and pt.team_id = t.id and pt.name <> t.name;
  for r in select id, herkunft, name from planung_teams where option_id = p_option and team_id is null order by position, id loop
    insert into teams (name, verein_id) values (r.name, v_verein) returning id into v_team;
    -- Das neue Team ist ab jetzt in jeder Option ein bestehendes (PC 8).
    update planung_teams pt set team_id = v_team from planung_optionen o
     where o.id = pt.option_id and o.planung_id = v_planung and pt.herkunft = r.herkunft;
    update planung_soll set team_id = v_team where planung_team_id = r.id;
  end loop;
  update teams t set name = pt.name from planung_teams pt
   where pt.option_id = p_option and pt.team_id = t.id and pt.name <> t.name;

  -- Spieler:innen: erst alle weg, dann alle dazu (Schnuppern, Grenze, Doppel).
  for r in select distinct s.team_id from planung_soll s where s.spieler_id is not null and s.team_id = any(v_bestand) order by 1 loop
    v_freigegeben := v_freigegeben + spielerzahl_freigeben(r.team_id);
  end loop;
  delete from team_spieler ts where ts.team_id = any(v_bestand)
     and not exists (select 1 from planung_soll s where s.team_id = ts.team_id and s.spieler_id = ts.spieler_id);
  insert into team_spieler (team_id, spieler_id, verein_id)
  select s.team_id, s.spieler_id, v_verein from planung_soll s
   where s.spieler_id is not null
     and not exists (select 1 from team_spieler ts where ts.team_id = s.team_id and ts.spieler_id = s.spieler_id)
   order by s.team_id, s.spieler_id;

  -- Kader: Ein neuer geplanter Kader führt den bestehenden seines Namens weiter,
  -- sofern den kein anderer geplanter Kader führt (PC 3). Bestehende Kader, die
  -- in der Option fehlen, bleiben (PC 4).
  update planung_kader pk set kader_id = k.id
    from planung_teams pt, kader k
   where pt.id = pk.planung_team_id and pt.option_id = p_option and pk.kader_id is null
     and k.team_id = pt.team_id and kader_schluessel(k.name) = kader_schluessel(pk.name)
     and not exists (select 1 from planung_kader o where o.planung_team_id = pt.id and o.kader_id = k.id);
  update kader k set name = left(md5(k.id::text), 30) from planung_kader pk join planung_teams pt on pt.id = pk.planung_team_id
   where pt.option_id = p_option and pk.kader_id = k.id and pk.name <> k.name;
  for r in select pk.id, pk.name, pt.team_id from planung_kader pk join planung_teams pt on pt.id = pk.planung_team_id
            where pt.option_id = p_option and pk.kader_id is null order by pt.position, pk.position, pk.id loop
    insert into kader (team_id, name) values (r.team_id, r.name) returning id into v_team;
    update planung_kader set kader_id = v_team where id = r.id;
  end loop;
  update kader k set name = pk.name from planung_kader pk join planung_teams pt on pt.id = pk.planung_team_id
   where pt.option_id = p_option and pk.kader_id = k.id and pk.name <> k.name;
  delete from kader_spieler ks using planung_kader pk, planung_teams pt
   where pt.id = pk.planung_team_id and pt.option_id = p_option and ks.kader_id = pk.kader_id
     and not exists (select 1 from planung_kader_personen kp join planung_personen p on p.id = kp.person_id
                      where kp.kader_id = pk.id and p.spieler_id = ks.spieler_id and not p.hoert_auf);
  insert into kader_spieler (kader_id, spieler_id, team_id)
  select pk.kader_id, p.spieler_id, pt.team_id
    from planung_teams pt join planung_kader pk on pk.planung_team_id = pt.id
    join planung_kader_personen kp on kp.kader_id = pk.id join planung_personen p on p.id = kp.person_id
   where pt.option_id = p_option and p.spieler_id is not null and not p.hoert_auf
  on conflict do nothing;

  -- Trainer:innen: erst dazu, dann weg, damit niemand den Verein dazwischen verlässt.
  insert into team_members (team_id, user_id)
  select s.team_id, s.user_id from planung_soll s
   where s.user_id is not null
     and not exists (select 1 from team_members m where m.team_id = s.team_id and m.user_id = s.user_id)
   order by s.team_id, s.user_id;
  delete from team_members m where m.team_id = any(v_bestand)
     and not exists (select 1 from planung_soll s where s.team_id = m.team_id and s.user_id = m.user_id);

  -- Meldungen, die mit den neuen Kadern niemanden mehr betreffen.
  foreach v_team in array v_bestand loop
    perform kader_bereinigen_teile(v_team);
  end loop;

  -- Die Planung führt neue Kader in allen Optionen als bestehende weiter und
  -- merkt sich Angaben und Stand der geplanten Teams.
  update planung_kader z set kader_id = q.kader_id
    from planung_kader q join planung_teams qt on qt.id = q.planung_team_id, planung_teams zt
   where qt.option_id = p_option and zt.team_id = qt.team_id and zt.id <> qt.id and z.planung_team_id = zt.id
     and z.herkunft = q.herkunft and z.kader_id is null
     and not exists (select 1 from planung_kader o where o.planung_team_id = zt.id and o.kader_id = q.kader_id);
  update planung_teams z set basis = planung_abbild(z.team_id)
    from planung_teams q where q.option_id = p_option and z.team_id = q.team_id;
  perform planung_angaben_merken(v_planung, team_id, kategorie) from planung_teams pt
   where option_id = p_option
     and (kategorie is not null or exists (select 1 from planung_angaben a where a.planung_id = v_planung and a.team_id = pt.team_id));

  -- Die Folgen, je Team in der Reihenfolge der Option.
  v_neu := '[]';
  for r in select row_number() over (order by pt.position, pt.id) - 1 as nr, pt.id, pt.team_id, pt.basis
             from planung_teams pt where pt.option_id = p_option order by pt.position, pt.id loop
    v_neu := v_neu || jsonb_build_array((v_teams->r.nr::integer) || jsonb_build_object(
      'unterschied', planung_unterschied(
         coalesce(v_vorher->(r.team_id::text), jsonb_build_object('name', r.basis->'name', 'spieler', '[]'::jsonb, 'trainer', '[]'::jsonb, 'kader', '[]'::jsonb)),
         r.basis),
      'schnuppern_endet', coalesce(v_schnuppern->(r.team_id::text), '[]'),
      'kader_bleiben', (select coalesce(jsonb_agg(k.name order by k.name), '[]') from kader k
                         where k.team_id = r.team_id and not exists (select 1 from planung_kader pk where pk.planung_team_id = r.id and pk.kader_id = k.id)),
      'spieler', jsonb_array_length(r.basis->'spieler'),
      'trainer', jsonb_array_length(r.basis->'trainer'),
      -- Ein neues Team hatte vorher keine.
      'meldungen', coalesce((v_melde->(r.team_id::text)->>'meldungen')::integer - (planung_meldungen(r.team_id)->>'meldungen')::integer, 0),
      'kennzeichnungen', coalesce((v_melde->(r.team_id::text)->>'kennzeichnungen')::integer - (planung_meldungen(r.team_id)->>'kennzeichnungen')::integer, 0)));
  end loop;
  return jsonb_build_object(
    'hindernisse', '[]'::jsonb,
    'teams', v_neu,
    'spielerzahl_entfaellt', v_freigegeben,
    'termine_ohne', (select coalesce(jsonb_agg(jsonb_build_object('team', t.name, 'art', x.art, 'datum', x.datum,
                                'beginn', to_char(x.beginn, 'HH24:MI'), 'bezeichnung', x.bezeichnung)
                                order by x.datum, x.beginn, t.name, x.id), '[]')
                       from training_termine x join teams t on t.id = x.team_id
                      where x.id = any(v_verantwortet)
                        and not exists (select 1 from termin_trainer tr where tr.termin_id = x.id and tr.verantwortlich)),
    'verlassen', planung_trainer_kurz(array(select x from unnest(v_im_verein) x where person_verein(x) is null)));
end;
$$;

-- ── Rechte ──────────────────────────────────────────────────────────────────

do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_catalog.pg_proc
            where pronamespace = 'public'::regnamespace and (proname like 'planung\_%' or proname like 'verein\_planung\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  for f in select oid::regprocedure from pg_catalog.pg_proc
            where pronamespace = 'public'::regnamespace and proname like 'verein\_planung\_%' loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

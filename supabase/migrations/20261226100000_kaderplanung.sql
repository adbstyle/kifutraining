-- Kaderplanung (Epic #731, Stories #733 bis #739): Die Vereinsverwaltung plant
-- die Teams der nächsten Saison in einer oder mehreren Optionen, neben dem
-- laufenden Betrieb. Nichts davon ändert Teams, Zuteilungen oder Termine des
-- Vereins, bis die Verwaltung eine Option übernimmt.
--
-- Zugriff: Die Tabellen haben RLS ohne Policy und keine API-Rechte. Gelesen und
-- geschrieben wird nur über die RPCs `verein_planung_*` (Ort Verein, AP Vereine
-- §4; nie über einen KI-Assistenten). Rollen der Planung:
--   verwaltung   alles
--   bearbeitung  alle Optionen ansehen und bearbeiten (planung_bearbeitende)
--   ansicht      freigegebene Optionen ansehen (jedes Mitglied des Vereins)
--
-- Alle Schreibwege halten die Vereinssperre (Stufe 1 der Sperrordnung); das
-- Übernehmen nimmt danach Personen, Teams und Spieler:innen in dieser Folge.

-- ── Tabellen ────────────────────────────────────────────────────────────────

create table planungen (
  id uuid primary key default gen_random_uuid(),
  -- Höchstens eine Planung je Verein (#733 AK 2).
  verein_id uuid not null unique references vereine(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table planung_bearbeitende (
  planung_id uuid not null references planungen(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (planung_id, user_id)
);
create index planung_bearbeitende_user_idx on planung_bearbeitende (user_id);

create table planung_optionen (
  id uuid primary key default gen_random_uuid(),
  planung_id uuid not null references planungen(id) on delete cascade,
  name text not null constraint po_name
    check (name = spieler_text_bereinigt(name) and char_length(name) between 1 and 60),
  freigegeben boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create unique index planung_optionen_name on planung_optionen (planung_id, spieler_text_schluessel(name));

-- Alle Werte sind Jahrgänge, mindestens einer, ohne Lücken im Array.
create function planung_jahrgaenge_gueltig(p smallint[]) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(cardinality(p) between 1 and 100 and array_position(p, null) is null
                  and 1000 <= all (p) and 9999 >= all (p), false);
$$;

-- Zwilling von PLANUNG_KATEGORIEN in web/lib/planung.ts.
create function planung_kategorie_gueltig(p text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(p in ('G', 'F', 'E', 'D', 'C', 'B', 'A', 'FF-9', 'FF-12', 'FF-15', 'FF-19'), false);
$$;

create table planung_teams (
  id uuid primary key default gen_random_uuid(),
  option_id uuid not null references planung_optionen(id) on delete cascade,
  -- Dasselbe Team über alle Optionen: Kopien behalten die Herkunft (#737 AK 6).
  herkunft uuid not null default gen_random_uuid(),
  -- Das bestehende Team; null = neues Team. Löst die Verwaltung das Team auf,
  -- läuft es in der Planung als neues weiter (#733 PC 3).
  team_id uuid references teams(id) on delete set null,
  name text not null constraint pt_name
    check (name = spieler_text_bereinigt(name) and char_length(name) between 1 and 60),
  kategorie text not null constraint pt_kategorie check (planung_kategorie_gueltig(kategorie)),
  jahrgaenge smallint[] not null constraint pt_jahrgaenge check (planung_jahrgaenge_gueltig(jahrgaenge)),
  position integer not null,
  -- Stand des bestehenden Teams, als seine Besetzung in die Planung kam oder
  -- zuletzt übernommen wurde (`planung_abbild`), für #739 AK 7. Nur Kennungen
  -- und Namen von Team und Kadern, keine Namen von Personen.
  basis jsonb,
  constraint planung_teams_team unique (option_id, team_id),
  constraint planung_teams_herkunft unique (option_id, herkunft)
);
create unique index planung_teams_name on planung_teams (option_id, spieler_text_schluessel(name));
create index planung_teams_team_idx on planung_teams (team_id);
create index planung_teams_herkunft_idx on planung_teams (herkunft);

-- Die zuletzt geplanten Angaben eines bestehenden Teams (#737 PC 1).
create table planung_angaben (
  planung_id uuid not null references planungen(id) on delete cascade,
  team_id uuid not null references teams(id) on delete cascade,
  kategorie text not null,
  jahrgaenge smallint[] not null,
  primary key (planung_id, team_id)
);
create index planung_angaben_team_idx on planung_angaben (team_id);

-- Wer in der Planung vorkommt: erfasste Personen (Zeile entsteht mit der ersten
-- Zuteilung oder dem ersten «hört auf») und Platzhalter. Gilt für die ganze
-- Planung, nicht je Option (#736 AK 7, 9).
create table planung_personen (
  id uuid primary key default gen_random_uuid(),
  planung_id uuid not null references planungen(id) on delete cascade,
  art text not null constraint pp_art check (art in ('spieler', 'trainer')),
  spieler_id uuid references spieler(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  bezeichnung text constraint pp_bezeichnung
    check (bezeichnung = spieler_text_bereinigt(bezeichnung) and char_length(bezeichnung) between 1 and 60),
  jahrgang smallint constraint pp_jahrgang check (jahrgang between 1000 and 9999),
  hoert_auf boolean not null default false,
  -- Kennung nach aussen: «s:» Spieler:in, «t:» Trainer:in, «p:» Platzhalter.
  schluessel text not null generated always as (
    case when spieler_id is not null then 's:' || spieler_id::text
         when user_id is not null then 't:' || user_id::text
         else 'p:' || id::text end) stored,
  constraint pp_eines check (num_nonnulls(spieler_id, user_id, bezeichnung) = 1),
  constraint pp_art_passt check ((spieler_id is null or art = 'spieler') and (user_id is null or art = 'trainer')),
  constraint pp_nur_platzhalter check (jahrgang is null or (bezeichnung is not null and art = 'spieler')),
  constraint pp_hoert_auf check (not hoert_auf or bezeichnung is null),
  constraint planung_personen_schluessel unique (planung_id, schluessel)
);
create index planung_personen_spieler_idx on planung_personen (spieler_id);
create index planung_personen_user_idx on planung_personen (user_id);

create table planung_zuteilungen (
  planung_team_id uuid not null references planung_teams(id) on delete cascade,
  person_id uuid not null references planung_personen(id) on delete cascade,
  primary key (planung_team_id, person_id)
);
create index planung_zuteilungen_person_idx on planung_zuteilungen (person_id);

create table planung_kader (
  id uuid primary key default gen_random_uuid(),
  planung_team_id uuid not null references planung_teams(id) on delete cascade,
  herkunft uuid not null default gen_random_uuid(),
  kader_id uuid references kader(id) on delete set null,
  name text not null constraint pk_name
    check (name = spieler_text_bereinigt(name) and char_length(name) between 1 and 30),
  position integer not null,
  constraint planung_kader_team unique (id, planung_team_id),
  constraint planung_kader_herkunft unique (planung_team_id, herkunft),
  constraint planung_kader_kader unique (planung_team_id, kader_id)
);
create unique index planung_kader_name on planung_kader (planung_team_id, kader_schluessel(name));
create index planung_kader_kader_idx on planung_kader (kader_id);

create table planung_kader_personen (
  kader_id uuid not null,
  planung_team_id uuid not null,
  person_id uuid not null,
  primary key (kader_id, person_id),
  foreign key (kader_id, planung_team_id) references planung_kader(id, planung_team_id) on delete cascade,
  -- In einem Kader ist nur, wer dem Team zugeteilt ist.
  foreign key (planung_team_id, person_id) references planung_zuteilungen(planung_team_id, person_id) on delete cascade
);
create index planung_kader_personen_zuteilung_idx on planung_kader_personen (planung_team_id, person_id);

do $$
declare t text;
begin
  foreach t in array array['planungen', 'planung_bearbeitende', 'planung_optionen', 'planung_teams', 'planung_angaben',
                           'planung_personen', 'planung_zuteilungen', 'planung_kader', 'planung_kader_personen'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from public, anon, authenticated', t);
  end loop;
end $$;

-- ── Trigger ─────────────────────────────────────────────────────────────────

-- Höchstens 20 Kader je geplantes Team (#735 AK 5); Zwilling von
-- PLANUNG_KADER_MAX in web/lib/planung.ts. Die Schreibwege halten die Vereinssperre.
create function planung_kader_grenze() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (select count(*) from planung_kader where planung_team_id = new.planung_team_id) >= 20 then
    raise exception 'PLANUNG_ZU_VIELE_KADER';
  end if;
  return new;
end;
$$;
create trigger planung_kader_grenze before insert on planung_kader
  for each row execute function planung_kader_grenze();

-- Trainer:innen gehören zum Team, nie zu einem Kader (#735 OoS 1).
create function planung_kader_nur_spieler() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from planung_personen where id = new.person_id and art = 'spieler') then
    raise exception 'PLANUNG_UEBERHOLT';
  end if;
  return new;
end;
$$;
create trigger planung_kader_nur_spieler before insert on planung_kader_personen
  for each row execute function planung_kader_nur_spieler();

-- Wer dem Verein nicht mehr angehört, verliert den Zugang als Bearbeitende
-- (#738 PC 3) und erhält ihn bei einer späteren Rückkehr nicht von selbst wieder.
create function planung_bearbeitende_austragen() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from planung_bearbeitende b using planungen p
   where b.planung_id = p.id and b.user_id = old.user_id
     and person_verein(old.user_id) is distinct from p.verein_id;
  return null;
end;
$$;
create trigger planung_bearbeitende_austragen after delete on team_members
  for each row execute function planung_bearbeitende_austragen();
create trigger planung_bearbeitende_austragen after delete on verein_verwaltung
  for each row execute function planung_bearbeitende_austragen();

-- ── Rechte und Bausteine (ohne API-Recht) ───────────────────────────────────

-- Die Rolle der angemeldeten Person in der Planung ihres Vereins; null, wenn sie
-- dem Verein nicht angehört.
create function planung_rolle(p_verein uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when ist_verein_verwaltung(p_verein) then 'verwaltung'
    when not ist_verein_mitglied(p_verein) then null
    when exists (select 1 from planung_bearbeitende b join planungen p on p.id = b.planung_id
                  where p.verein_id = p_verein and b.user_id = auth.uid()) then 'bearbeitung'
    else 'ansicht' end;
$$;

-- Sperrt den Verein der Option und prüft davor und danach, dass die Person die
-- Planung bearbeiten darf. Kein Recht und keine Option sind ununterscheidbar.
create function planung_option_sperren(p_option uuid) returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare
  v_planung uuid;
  v_verein uuid;
begin
  select p.id, p.verein_id into v_planung, v_verein
    from planung_optionen o join planungen p on p.id = o.planung_id where o.id = p_option;
  if v_verein is null or coalesce(planung_rolle(v_verein), '') not in ('verwaltung', 'bearbeitung') then
    raise exception 'PLANUNG_NICHT_GEFUNDEN';
  end if;
  perform sperre_verein(v_verein);
  if coalesce(planung_rolle(v_verein), '') not in ('verwaltung', 'bearbeitung')
     or not exists (select 1 from planung_optionen where id = p_option) then
    raise exception 'PLANUNG_NICHT_GEFUNDEN';
  end if;
  return v_planung;
end;
$$;

-- Dasselbe über den Verein, für alles, was die ganze Planung betrifft.
create function planung_verein_sperren(p_verein uuid, p_nur_verwaltung boolean) returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare
  v_rollen text[] := case when p_nur_verwaltung then array['verwaltung'] else array['verwaltung', 'bearbeitung'] end;
  v_planung uuid;
begin
  if not coalesce(planung_rolle(p_verein) = any(v_rollen), false) then raise exception 'PLANUNG_NICHT_GEFUNDEN'; end if;
  perform sperre_verein(p_verein);
  if not coalesce(planung_rolle(p_verein) = any(v_rollen), false) then raise exception 'PLANUNG_NICHT_GEFUNDEN'; end if;
  v_planung := (select id from planungen where verein_id = p_verein);
  if v_planung is null then raise exception 'PLANUNG_NICHT_GEFUNDEN'; end if;
  return v_planung;
end;
$$;

-- Die Option eines geplanten Teams bzw. Kaders, gesperrt.
create function planung_team_sperren(p_planungsteam uuid) returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare
  v_option uuid := (select option_id from planung_teams where id = p_planungsteam);
  v_planung uuid;
begin
  if v_option is null then raise exception 'PLANUNG_UEBERHOLT'; end if;
  v_planung := planung_option_sperren(v_option);
  if not exists (select 1 from planung_teams where id = p_planungsteam) then raise exception 'PLANUNG_UEBERHOLT'; end if;
  return v_planung;
end;
$$;

create function planung_jahrgaenge(p integer[]) returns smallint[]
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v integer[] := array(select distinct x from unnest(p) x where x is not null order by x);
begin
  if cardinality(v) = 0 or cardinality(v) > 100 or v[1] < 1000 or v[cardinality(v)] > 9999 then
    raise exception 'PLANUNG_ANGABEN_UNGUELTIG';
  end if;
  return v::smallint[];
end;
$$;

-- Der Stand eines bestehenden Teams als Kennungen, in fester Ordnung.
create function planung_abbild(p_team uuid) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'name', t.name,
    'spieler', (select coalesce(jsonb_agg(ts.spieler_id order by ts.spieler_id), '[]') from team_spieler ts where ts.team_id = t.id),
    'trainer', (select coalesce(jsonb_agg(m.user_id order by m.user_id), '[]') from team_members m where m.team_id = t.id),
    'kader', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name,
                'spieler', (select coalesce(jsonb_agg(ks.spieler_id order by ks.spieler_id), '[]')
                              from kader_spieler ks where ks.kader_id = k.id)) order by k.id), '[]')
                from kader k where k.team_id = t.id))
    from teams t where t.id = p_team;
$$;

create function planung_kennungen(p jsonb) returns uuid[]
language sql immutable set search_path = public, pg_temp as $$
  select array(select x::uuid from jsonb_array_elements_text(coalesce(p, '[]')) x);
$$;

create function planung_spieler_kurz(p uuid[]) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.vorname || ' ' || s.nachname, 'jahrgang', s.jahrgang)
                            order by s.vorname, s.nachname, s.jahrgang, s.id), '[]')
    from spieler s where s.id = any(p);
$$;

create function planung_trainer_kurz(p uuid[]) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name, x.id), '[]')
    from (select u.id, anzeige_name(u.id) as name from auth.users u where u.id = any(p)) x;
$$;

-- Was `p_neu` gegenüber `p_alt` ändert (beide aus `planung_abbild`). Personen,
-- die es nicht mehr gibt, werden nur gezählt.
create function planung_unterschied(p_alt jsonb, p_neu jsonb) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare
  s_alt uuid[] := planung_kennungen(p_alt->'spieler');
  s_neu uuid[] := planung_kennungen(p_neu->'spieler');
  t_alt uuid[] := planung_kennungen(p_alt->'trainer');
  t_neu uuid[] := planung_kennungen(p_neu->'trainer');
  s_weg uuid[] := array(select unnest(s_alt) except select unnest(s_neu));
  t_weg uuid[] := array(select unnest(t_alt) except select unnest(t_neu));
begin
  return jsonb_build_object(
    'name', case when p_alt->>'name' is distinct from p_neu->>'name' then p_alt->'name' end,
    'spieler_dazu', planung_spieler_kurz(array(select unnest(s_neu) except select unnest(s_alt))),
    'spieler_weg', planung_spieler_kurz(s_weg),
    'spieler_geloescht', (select count(*) from unnest(s_weg) x where not exists (select 1 from spieler where id = x)),
    'trainer_dazu', planung_trainer_kurz(array(select unnest(t_neu) except select unnest(t_alt))),
    'trainer_weg', planung_trainer_kurz(t_weg),
    'trainer_geloescht', (select count(*) from unnest(t_weg) x where not exists (select 1 from auth.users where id = x)),
    'kader_dazu', (select coalesce(jsonb_agg(jsonb_build_object('name', n->'name',
                      'spieler', planung_spieler_kurz(planung_kennungen(n->'spieler'))) order by n->>'name'), '[]')
                     from jsonb_array_elements(p_neu->'kader') n
                    where not exists (select 1 from jsonb_array_elements(p_alt->'kader') a where a->>'id' = n->>'id')),
    'kader_weg', (select coalesce(jsonb_agg(a->'name' order by a->>'name'), '[]')
                    from jsonb_array_elements(p_alt->'kader') a
                   where not exists (select 1 from jsonb_array_elements(p_neu->'kader') n where a->>'id' = n->>'id')),
    'kader_geaendert', (select coalesce(jsonb_agg(jsonb_build_object('name', n->'name',
                           'vorher', case when a->>'name' <> n->>'name' then a->'name' end,
                           'dazu', planung_spieler_kurz(array(select unnest(planung_kennungen(n->'spieler'))
                                                              except select unnest(planung_kennungen(a->'spieler')))),
                           'weg', planung_spieler_kurz(array(select unnest(planung_kennungen(a->'spieler'))
                                                             except select unnest(planung_kennungen(n->'spieler')))))
                           order by n->>'name'), '[]')
                          from jsonb_array_elements(p_neu->'kader') n
                          join jsonb_array_elements(p_alt->'kader') a on a->>'id' = n->>'id'
                         where a <> n));
end;
$$;

-- Legt für erfasste Personen («s:», «t:») die fehlenden Zeilen an und prüft,
-- dass es alle gibt: Spieler:innen des Vereins, Trainer:innen und Personen der
-- Verwaltung des Vereins; wer schon in der Planung steht, zählt auch ohne den
-- Verein (#735 PC 2). Platzhalter müssen bestehen.
create function planung_personen_sichern(p_planung uuid, p_schluessel text[]) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  v_verein uuid := (select verein_id from planungen where id = p_planung);
begin
  insert into planung_personen (planung_id, art, spieler_id)
  select p_planung, 'spieler', s.id
    from spieler s
   where s.verein_id = v_verein and ('s:' || s.id::text) = any(p_schluessel)
  on conflict (planung_id, schluessel) do nothing;
  insert into planung_personen (planung_id, art, user_id)
  select p_planung, 'trainer', z.user_id
    from (select w.user_id from verein_verwaltung w where w.verein_id = v_verein
          union
          select m.user_id from team_members m join teams t on t.id = m.team_id where t.verein_id = v_verein) z
   where ('t:' || z.user_id::text) = any(p_schluessel)
  on conflict (planung_id, schluessel) do nothing;
  if exists (select 1 from unnest(p_schluessel) k
              where not exists (select 1 from planung_personen where planung_id = p_planung and schluessel = k)) then
    raise exception 'PLANUNG_UEBERHOLT';
  end if;
end;
$$;

create function planung_angaben_merken(p_planung uuid, p_team uuid, p_kategorie text, p_jahrgaenge smallint[]) returns void
language sql set search_path = public, pg_temp as $$
  insert into planung_angaben (planung_id, team_id, kategorie, jahrgaenge)
  select p_planung, p_team, p_kategorie, p_jahrgaenge where p_team is not null
  on conflict (planung_id, team_id) do update set kategorie = excluded.kategorie, jahrgaenge = excluded.jahrgaenge;
$$;

-- Fügt ein Team hinten an die Option an; ein bestehendes Team bringt seine
-- heutige Besetzung mit (#734 PC 1, #735 PC 1).
create function planung_team_einfuegen(p_planung uuid, p_option uuid, p_team uuid, p_name text, p_kategorie text, p_jahrgaenge integer[])
returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare
  v_verein uuid := (select verein_id from planungen where id = p_planung);
  v_name text := spieler_text_bereinigt(p_name);
  v_jahrgaenge smallint[] := planung_jahrgaenge(p_jahrgaenge);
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
    insert into planung_teams (option_id, herkunft, team_id, name, kategorie, jahrgaenge, position, basis)
    values (p_option,
            coalesce((select t.herkunft from planung_teams t join planung_optionen o on o.id = t.option_id
                       where o.planung_id = p_planung and t.team_id = p_team limit 1), gen_random_uuid()),
            p_team, v_name, p_kategorie, v_jahrgaenge,
            (select coalesce(max(position), 0) + 1 from planung_teams where option_id = p_option),
            planung_abbild(p_team))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'PLANUNG_NAME_TEAM';
  end;
  perform planung_angaben_merken(p_planung, p_team, p_kategorie, v_jahrgaenge);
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

create function planung_option_einfuegen(p_planung uuid, p_name text) returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare
  v_name text := spieler_text_bereinigt(p_name);
  v_id uuid;
begin
  if v_name is null or char_length(v_name) not between 1 and 60 then raise exception 'PLANUNG_ANGABEN_UNGUELTIG'; end if;
  insert into planung_optionen (planung_id, name) values (p_planung, v_name) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'PLANUNG_NAME_OPTION';
end;
$$;

-- ── Lesen ───────────────────────────────────────────────────────────────────

-- Die Planung, wie die angemeldete Person sie sehen darf: Optionen, Personen und
-- die Einzelheiten der gewünschten Optionen (`p_optionen`; leer = die erste).
-- Wer nur ansehen darf, erhält nur freigegebene Optionen, und ohne eine solche
-- dasselbe, wie wenn es keine Planung gäbe. E-Mail-Adressen und Bearbeitende
-- erhält nur die Verwaltung (#738 AK 6).
create function verein_planung_lesen(p_verein uuid, p_optionen uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_rolle text;
  v_planung uuid;
  v_sichtbar uuid[];
  v_wahl uuid[];
begin
  perform nur_in_der_anwendung();
  v_rolle := planung_rolle(p_verein);
  if v_rolle is null then raise exception 'VEREIN_NICHT_GEFUNDEN'; end if;
  v_planung := (select id from planungen where verein_id = p_verein);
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
    'optionen', (select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'freigegeben', o.freigegeben,
                            'teams', (select count(*) from planung_teams t where t.option_id = o.id))
                          order by o.created_at, o.id)
                   from planung_optionen o where o.id = any(v_sichtbar)),
    'teams_heute', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name)
                              || case when v_rolle = 'ansicht' then '{}'::jsonb else jsonb_build_object(
                                   'kategorie', a.kategorie, 'jahrgaenge', a.jahrgaenge) end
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
                             'kategorie', t.kategorie, 'jahrgaenge', t.jahrgaenge,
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

-- ── Planung und Optionen ────────────────────────────────────────────────────

create function verein_planung_anlegen(p_verein uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  perform verwaltung_sperren(p_verein);
  insert into planungen (verein_id) values (p_verein) on conflict (verein_id) do nothing returning id into v_planung;
  if v_planung is null then raise exception 'PLANUNG_BESTEHT_SCHON'; end if;
  return jsonb_build_object('option', planung_option_einfuegen(v_planung, p_name));
end;
$$;

create function verein_planung_loeschen(p_verein uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform nur_in_der_anwendung();
  delete from planungen where id = planung_verein_sperren(p_verein, true);
end;
$$;

-- Eine weitere Option: von einer anderen (`p_von`) oder vom heutigen Stand der
-- gewählten Teams (`p_teams`: [{team, kategorie, jahrgaenge}]). Nie freigegeben.
create function verein_planung_option_anlegen(p_verein uuid, p_name text, p_von uuid, p_teams jsonb) returns jsonb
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
    for r in select t.id, t.name, e.wert->>'kategorie' as kategorie,
                    array(select x::integer from jsonb_array_elements_text(e.wert->'jahrgaenge') x) as jahrgaenge
               from jsonb_array_elements(coalesce(p_teams, '[]')) with ordinality e(wert, nr)
               left join teams t on t.id = (e.wert->>'team')::uuid and t.verein_id = p_verein
              order by e.nr loop
      if r.id is null then raise exception 'PLANUNG_UEBERHOLT'; end if;
      perform planung_team_einfuegen(v_planung, v_option, r.id, r.name, r.kategorie, r.jahrgaenge);
    end loop;
    return jsonb_build_object('option', v_option);
  end if;

  if not exists (select 1 from planung_optionen where id = p_von and planung_id = v_planung) then
    raise exception 'PLANUNG_UEBERHOLT';
  end if;
  for r in select * from planung_teams where option_id = p_von order by position, id loop
    insert into planung_teams (option_id, herkunft, team_id, name, kategorie, jahrgaenge, position, basis)
    values (v_option, r.herkunft, r.team_id, r.name, r.kategorie, r.jahrgaenge, r.position, r.basis)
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

create function verein_planung_option_umbenennen(p_option uuid, p_name text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_name text := spieler_text_bereinigt(p_name);
begin
  perform nur_in_der_anwendung();
  perform planung_option_sperren(p_option);
  if v_name is null or char_length(v_name) not between 1 and 60 then raise exception 'PLANUNG_ANGABEN_UNGUELTIG'; end if;
  update planung_optionen set name = v_name where id = p_option;
exception when unique_violation then
  raise exception 'PLANUNG_NAME_OPTION';
end;
$$;

create function verein_planung_option_loeschen(p_option uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_option_sperren(p_option);
  if (select count(*) from planung_optionen where planung_id = v_planung) <= 1 then
    raise exception 'PLANUNG_LETZTE_OPTION';
  end if;
  delete from planung_optionen where id = p_option;
end;
$$;

create function verein_planung_option_freigeben(p_verein uuid, p_option uuid, p_freigegeben boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, true);
  update planung_optionen set freigegeben = coalesce(p_freigegeben, false) where id = p_option and planung_id = v_planung;
  if not found then raise exception 'PLANUNG_NICHT_GEFUNDEN'; end if;
end;
$$;

create function verein_planung_bearbeitende_setzen(p_verein uuid, p_user uuid, p_bearbeitet boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, true);
  if not coalesce(p_bearbeitet, false) then
    delete from planung_bearbeitende where planung_id = v_planung and user_id = p_user;
    return;
  end if;
  if p_user is null or person_verein(p_user) is distinct from p_verein then raise exception 'PLANUNG_UEBERHOLT'; end if;
  insert into planung_bearbeitende (planung_id, user_id) values (v_planung, p_user) on conflict do nothing;
end;
$$;

-- ── Geplante Teams ──────────────────────────────────────────────────────────

create function verein_planung_team_anlegen(p_option uuid, p_team uuid, p_name text, p_kategorie text, p_jahrgaenge integer[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_option_sperren(p_option);
  return jsonb_build_object('team', planung_team_einfuegen(v_planung, p_option, p_team, p_name, p_kategorie, p_jahrgaenge));
end;
$$;

create function verein_planung_team_aendern(p_planungsteam uuid, p_name text, p_kategorie text, p_jahrgaenge integer[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
  v_name text := spieler_text_bereinigt(p_name);
  v_team uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_team_sperren(p_planungsteam);
  if v_name is null or char_length(v_name) not between 1 and 60 or not planung_kategorie_gueltig(p_kategorie) then
    raise exception 'PLANUNG_ANGABEN_UNGUELTIG';
  end if;
  update planung_teams set name = v_name, kategorie = p_kategorie, jahrgaenge = planung_jahrgaenge(p_jahrgaenge)
   where id = p_planungsteam returning team_id into v_team;
  perform planung_angaben_merken(v_planung, v_team, p_kategorie, planung_jahrgaenge(p_jahrgaenge));
exception when unique_violation then
  raise exception 'PLANUNG_NAME_TEAM';
end;
$$;

create function verein_planung_team_entfernen(p_planungsteam uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform nur_in_der_anwendung();
  perform planung_team_sperren(p_planungsteam);
  delete from planung_teams where id = p_planungsteam;
end;
$$;

-- Setzt das Team an die Stelle `p_position` (ab 1); die übrigen rücken nach.
create function verein_planung_team_verschieben(p_planungsteam uuid, p_position integer) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform nur_in_der_anwendung();
  perform planung_team_sperren(p_planungsteam);
  update planung_teams t set position = n.neu
    from (select x.id, row_number() over (order by x.rang, x.position, x.id) as neu
            from (select a.id, a.position,
                         case when a.id = p_planungsteam then greatest(coalesce(p_position, 1), 1) - 0.5
                              else row_number() over (partition by a.id = p_planungsteam order by a.position, a.id) end as rang
                    from planung_teams a
                   where a.option_id = (select option_id from planung_teams where id = p_planungsteam)) x) n
   where t.id = n.id and t.position <> n.neu;
end;
$$;

-- ── Besetzung ───────────────────────────────────────────────────────────────

-- Zuteilungen und Kader als Paare [[Ziel, Person], …], in dieser Folge: aus
-- Teams nehmen, Teams zuteilen, aus Kadern nehmen, Kadern zuteilen. Alles oder
-- nichts; schon Zutreffendes ist kein Fehler (zwei Personen planen zugleich).
create function verein_planung_besetzung_aendern(p_option uuid, p_weg jsonb, p_dazu jsonb, p_kader_weg jsonb, p_kader_dazu jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_option_sperren(p_option);
  -- Jedes Team und jeder Kader muss (noch) zur Option gehören.
  if exists (select 1 from (select e->>0 as id from jsonb_array_elements(coalesce(p_weg, '[]') || coalesce(p_dazu, '[]')) e) x
              where not exists (select 1 from planung_teams t where t.id = x.id::uuid and t.option_id = p_option))
     or exists (select 1 from (select e->>0 as id from jsonb_array_elements(coalesce(p_kader_weg, '[]') || coalesce(p_kader_dazu, '[]')) e) x
                 where not exists (select 1 from planung_kader k join planung_teams t on t.id = k.planung_team_id
                                    where k.id = x.id::uuid and t.option_id = p_option)) then
    raise exception 'PLANUNG_UEBERHOLT';
  end if;
  perform planung_personen_sichern(v_planung, array(select distinct e->>1 from jsonb_array_elements(
    coalesce(p_weg, '[]') || coalesce(p_dazu, '[]') || coalesce(p_kader_weg, '[]') || coalesce(p_kader_dazu, '[]')) e));

  delete from planung_zuteilungen z using jsonb_array_elements(coalesce(p_weg, '[]')) e, planung_personen p
   where p.planung_id = v_planung and p.schluessel = e->>1
     and z.planung_team_id = (e->>0)::uuid and z.person_id = p.id;
  insert into planung_zuteilungen (planung_team_id, person_id)
  select (e->>0)::uuid, p.id from jsonb_array_elements(coalesce(p_dazu, '[]')) e
    join planung_personen p on p.planung_id = v_planung and p.schluessel = e->>1
  on conflict do nothing;
  delete from planung_kader_personen kp using jsonb_array_elements(coalesce(p_kader_weg, '[]')) e, planung_personen p
   where p.planung_id = v_planung and p.schluessel = e->>1
     and kp.kader_id = (e->>0)::uuid and kp.person_id = p.id;
  insert into planung_kader_personen (kader_id, planung_team_id, person_id)
  select k.id, k.planung_team_id, p.id from jsonb_array_elements(coalesce(p_kader_dazu, '[]')) e
    join planung_kader k on k.id = (e->>0)::uuid
    join planung_personen p on p.planung_id = v_planung and p.schluessel = e->>1
  on conflict do nothing;
exception when foreign_key_violation then
  -- Nicht (mehr) im Team des Kaders.
  raise exception 'PLANUNG_UEBERHOLT';
end;
$$;

create function verein_planung_kader_anlegen(p_planungsteam uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_name text := spieler_text_bereinigt(p_name);
  v_id uuid;
begin
  perform nur_in_der_anwendung();
  perform planung_team_sperren(p_planungsteam);
  if v_name is null or char_length(v_name) not between 1 and 30 then raise exception 'PLANUNG_ANGABEN_UNGUELTIG'; end if;
  insert into planung_kader (planung_team_id, name, position)
  values (p_planungsteam, v_name, (select coalesce(max(position), 0) + 1 from planung_kader where planung_team_id = p_planungsteam))
  returning id into v_id;
  return jsonb_build_object('kader', v_id);
exception when unique_violation then
  raise exception 'PLANUNG_NAME_KADER';
end;
$$;

create function planung_kader_sperren(p_kader uuid) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  v_team uuid := (select planung_team_id from planung_kader where id = p_kader);
begin
  perform planung_team_sperren(v_team);
  if not exists (select 1 from planung_kader where id = p_kader) then raise exception 'PLANUNG_UEBERHOLT'; end if;
end;
$$;

create function verein_planung_kader_umbenennen(p_kader uuid, p_name text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_name text := spieler_text_bereinigt(p_name);
begin
  perform nur_in_der_anwendung();
  perform planung_kader_sperren(p_kader);
  if v_name is null or char_length(v_name) not between 1 and 30 then raise exception 'PLANUNG_ANGABEN_UNGUELTIG'; end if;
  update planung_kader set name = v_name where id = p_kader;
exception when unique_violation then
  raise exception 'PLANUNG_NAME_KADER';
end;
$$;

create function verein_planung_kader_entfernen(p_kader uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform nur_in_der_anwendung();
  perform planung_kader_sperren(p_kader);
  delete from planung_kader where id = p_kader;
end;
$$;

-- ── Platzhalter und Aufhörende ──────────────────────────────────────────────

create function verein_planung_platzhalter_anlegen(p_verein uuid, p_art text, p_bezeichnung text, p_jahrgang integer) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
  v_name text := spieler_text_bereinigt(p_bezeichnung);
  v_schluessel text;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, false);
  if v_name is null or char_length(v_name) not between 1 and 60 or p_art is null or p_art not in ('spieler', 'trainer')
     or (p_jahrgang is not null and (p_art = 'trainer' or p_jahrgang not between 1000 and 9999)) then
    raise exception 'PLANUNG_ANGABEN_UNGUELTIG';
  end if;
  insert into planung_personen (planung_id, art, bezeichnung, jahrgang) values (v_planung, p_art, v_name, p_jahrgang)
  returning schluessel into v_schluessel;
  return jsonb_build_object('k', v_schluessel);
end;
$$;

create function verein_planung_platzhalter_aendern(p_verein uuid, p_schluessel text, p_bezeichnung text, p_jahrgang integer) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
  v_name text := spieler_text_bereinigt(p_bezeichnung);
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, false);
  if v_name is null or char_length(v_name) not between 1 and 60
     or (p_jahrgang is not null and p_jahrgang not between 1000 and 9999) then
    raise exception 'PLANUNG_ANGABEN_UNGUELTIG';
  end if;
  update planung_personen set bezeichnung = v_name, jahrgang = case when art = 'spieler' then p_jahrgang end
   where planung_id = v_planung and schluessel = p_schluessel and bezeichnung is not null;
  if not found then raise exception 'PLANUNG_UEBERHOLT'; end if;
end;
$$;

create function verein_planung_platzhalter_entfernen(p_verein uuid, p_schluessel text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, false);
  delete from planung_personen where planung_id = v_planung and schluessel = p_schluessel and bezeichnung is not null;
end;
$$;

create function verein_planung_hoert_auf(p_verein uuid, p_schluessel text, p_hoert_auf boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, false);
  if p_schluessel is null or p_schluessel like 'p:%' then raise exception 'PLANUNG_UEBERHOLT'; end if;
  perform planung_personen_sichern(v_planung, array[p_schluessel]);
  update planung_personen set hoert_auf = coalesce(p_hoert_auf, false) where planung_id = v_planung and schluessel = p_schluessel;
end;
$$;

-- ── Übernehmen (#739) ───────────────────────────────────────────────────────

-- Meldungen von Spieler:innen zu künftigen Terminen eines Teams.
-- `kennzeichnungen`: als nicht aufgeboten markierte, auch ohne Meldung (#464).
create function planung_meldungen(p_team uuid) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('meldungen',
          (select count(*) from termin_abmeldungen a join training_termine t on t.id = a.termin_id
            where t.team_id = p_team and a.verfallen_am is null and not termin_begonnen(t.datum, t.beginn))
        + (select count(*) from spiel_meldungen m join training_termine t on t.id = m.termin_id
            where t.team_id = p_team and m.zustand is not null and not termin_begonnen(t.datum, t.beginn)),
          'kennzeichnungen',
          (select count(*) from spiel_meldungen m join training_termine t on t.id = m.termin_id
            where t.team_id = p_team and m.nicht_aufgeboten and not termin_begonnen(t.datum, t.beginn)));
$$;

-- Die künftigen, nicht ausgefallenen Termine eines Teams mit verantwortlicher Trainer:in.
create function planung_termine_verantwortet(p_team uuid) returns uuid[]
language sql stable set search_path = public, pg_temp as $$
  select array(select t.id from training_termine t join termin_trainer tr on tr.termin_id = t.id and tr.verantwortlich
                where t.team_id = p_team and not t.ausgefallen and not termin_begonnen(t.datum, t.beginn));
$$;

-- Bringt die Teams des Vereins auf den Stand der Option und gibt die Folgen
-- zurück; bei einem Hindernis ändert sie nichts und nennt die Hindernisse. Die
-- Vorschau ruft dieselbe Funktion in einer Subtransaktion auf, die sie verwirft.
-- Das Ergebnis enthält keine zufälligen Kennungen (neue Teams und Kader stehen
-- mit Namen): Sein Fingerabdruck entscheidet, ob die Folgen noch dieselben sind.
create function planung_uebernehmen_kern(p_option uuid) returns jsonb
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

  -- Soll: erfasste Personen ohne die Aufhörenden.
  create temporary table if not exists planung_soll (
    planung_team_id uuid, team_id uuid, spieler_id uuid, user_id uuid) on commit drop;
  truncate planung_soll;
  insert into planung_soll
  select t.id, t.team_id, p.spieler_id, p.user_id
    from planung_teams t join planung_zuteilungen z on z.planung_team_id = t.id join planung_personen p on p.id = z.person_id
   where t.option_id = p_option and not p.hoert_auf and p.bezeichnung is null;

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
       and exists (select 1 from planung_soll s where s.spieler_id = ts.spieler_id and s.team_id is distinct from ts.team_id)
    union all
    select 8, jsonb_build_object('art', 'anderer_verein', 'personen', planung_trainer_kurz(array[x.user_id]), 'teams', x.teams)
      from (select s.user_id, jsonb_agg(pt.name order by pt.name) as teams
              from planung_soll s join planung_teams pt on pt.id = s.planung_team_id
             where s.user_id is not null and person_verein(s.user_id) is not null and person_verein(s.user_id) <> v_verein
             group by s.user_id) x) alle;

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
                                'grund', case when p.hoert_auf then 'hoert_auf' else 'platzhalter' end, 'art', p.art,
                                'name', case when p.bezeichnung is not null then p.bezeichnung
                                             when p.user_id is not null then anzeige_name(p.user_id)
                                             else s.vorname || ' ' || s.nachname end)
                                order by p.hoert_auf, p.art, coalesce(p.bezeichnung, s.vorname, ''), coalesce(s.nachname, ''), p.schluessel), '[]')
                              from planung_zuteilungen z join planung_personen p on p.id = z.person_id
                              left join spieler s on s.id = p.spieler_id
                             where z.planung_team_id = r.id and (p.hoert_auf or p.bezeichnung is not null)));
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
  perform planung_angaben_merken(v_planung, team_id, kategorie, jahrgaenge) from planung_teams where option_id = p_option;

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

-- Die Folgen, ohne etwas zu ändern: Das Übernehmen läuft in einer
-- Subtransaktion, die immer verworfen wird. `stand` ist der Fingerabdruck, den
-- das Übernehmen verlangt (#739 PC 2).
create function verein_planung_vorschau(p_verein uuid, p_option uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
  v jsonb;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, true);
  if not exists (select 1 from planung_optionen where id = p_option and planung_id = v_planung) then
    raise exception 'PLANUNG_NICHT_GEFUNDEN';
  end if;
  begin
    v := planung_uebernehmen_kern(p_option);
    raise exception 'VORSCHAU_ZURUECK';
  exception when raise_exception then
    if sqlerrm <> 'VORSCHAU_ZURUECK' then raise; end if;
  end;
  return v || jsonb_build_object('stand', md5(v::text));
end;
$$;

create function verein_planung_uebernehmen(p_verein uuid, p_option uuid, p_stand text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_planung uuid;
  v jsonb;
begin
  perform nur_in_der_anwendung();
  v_planung := planung_verein_sperren(p_verein, true);
  if not exists (select 1 from planung_optionen where id = p_option and planung_id = v_planung) then
    raise exception 'PLANUNG_NICHT_GEFUNDEN';
  end if;
  begin
    v := planung_uebernehmen_kern(p_option);
    if v->'hindernisse' <> '[]' or p_stand is distinct from md5(v::text) then
      raise exception 'VORSCHAU_ZURUECK';
    end if;
  exception when raise_exception then
    if sqlerrm <> 'VORSCHAU_ZURUECK' then raise; end if;
    return jsonb_build_object('status', 'geaendert');
  end;
  return jsonb_build_object('status', 'uebernommen');
end;
$$;

-- ── Vereinslage: Zugang zur Planung für die Navigation ──────────────────────

create or replace function meine_vereinslage() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_verein uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  v_verein := person_verein(v_uid);
  if v_verein is null then
    return jsonb_build_object('verein', null, 'grenzen', jsonb_build_object(
      'uebungen',  jsonb_build_object('bestand', konto_anzahl(v_uid, 'uebungen'),  'max', konto_grenze('uebungen')),
      'trainings', jsonb_build_object('bestand', konto_anzahl(v_uid, 'trainings'), 'max', konto_grenze('trainings'))));
  end if;
  return jsonb_build_object(
    'verein', (select jsonb_build_object(
                 'id', v.id, 'name', v.name,
                 'ist_verwaltung', exists (select 1 from verein_verwaltung w
                                            where w.verein_id = v.id and w.user_id = v_uid),
                 'ist_teammitglied', exists (select 1 from team_members m join teams t on t.id = m.team_id
                                              where t.verein_id = v.id and m.user_id = v_uid),
                 -- Ob es für dieses Konto in der Kaderplanung etwas zu sehen gibt.
                 'planung', planung_rolle(v.id) <> 'ansicht'
                            or exists (select 1 from planungen p join planung_optionen o on o.planung_id = p.id
                                        where p.verein_id = v.id and o.freigegeben))
                 from vereine v where v.id = v_verein),
    'grenzen', null);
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

-- Nutzungsbedingungen (ENTWURF, rechtlich noch nicht geprüft): Jedes Konto
-- stimmt ihnen zu, beim Registrieren oder, wenn es das Konto schon gab, bevor
-- es KiFu weiter nutzt.
--
-- Die Anwendung legt die Zustimmung als `nutzung_fassung` in den Angaben des
-- Kontos ab (auth.users.raw_user_meta_data), weil Middleware und KI-Zugang das
-- Konto ohnehin bei jedem Aufruf lesen. Der Trigger hält dazu fest, wer wann
-- welcher Fassung zugestimmt hat: Den Zeitpunkt setzt die Datenbank, und eine
-- einmal festgehaltene Zustimmung ändert sich nicht mehr.
--
-- Der Nachweis geht mit dem Konto (FK on delete cascade). Bestehende Konten
-- haben keine Zeile und stimmen beim nächsten Besuch zu.

set lock_timeout = '5s';

create table nutzung_zustimmungen (
  user_id uuid not null references auth.users (id) on delete cascade,
  fassung text not null,
  zugestimmt_am timestamptz not null default now(),
  primary key (user_id, fassung)
);
alter table nutzung_zustimmungen enable row level security;
-- Nur lesen, nur die eigenen; geschrieben wird allein im Trigger.
revoke all on nutzung_zustimmungen from public, anon, authenticated;
grant select on nutzung_zustimmungen to authenticated;
create policy nutzung_zustimmungen_eigene on nutzung_zustimmungen
  for select to authenticated using (user_id = (select auth.uid()));

-- Die geltende Fassung. Zwilling: NUTZUNG_FASSUNG in web/lib/rechtliches.ts.
create function nutzung_fassung() returns text
language sql immutable
set search_path = public, pg_temp
as $$ select '2027-01-entwurf'::text $$;
revoke all on function nutzung_fassung() from public, anon, authenticated;

create function nutzung_zustimmung_festhalten() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  -- Nur die geltende Fassung zählt; alles andere bleibt ohne Nachweis, und
  -- die Anwendung fragt erneut.
  if new.raw_user_meta_data ->> 'nutzung_fassung' = nutzung_fassung() then
    insert into nutzung_zustimmungen (user_id, fassung)
    values (new.id, nutzung_fassung())
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke all on function nutzung_zustimmung_festhalten() from public, anon, authenticated;

create trigger nutzung_zustimmung_festhalten
  after insert or update of raw_user_meta_data on auth.users
  for each row execute function nutzung_zustimmung_festhalten();

-- Wer schon zugestimmt hat, bevor der Trigger bzw. `nutzung_fassung()` hier
-- stand: Der Web-Build läuft parallel zur Migration und kann schneller sein,
-- und die Anwendung fragt nach der Zustimmung nicht noch einmal. JEDE spätere
-- Fassung trägt darum am Ende ihrer Migration ebenso nach.
insert into nutzung_zustimmungen (user_id, fassung)
select id, nutzung_fassung() from auth.users
 where raw_user_meta_data ->> 'nutzung_fassung' = nutzung_fassung()
on conflict do nothing;

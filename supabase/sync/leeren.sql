-- Leert die Testumgebung (seed-staging.yml, Schalter «leeren»): alle Konten
-- samt Sitzungen und KI-Zugängen und alle Zeilen in `public`. Schema, Vault,
-- Cron, Storage und Auth-Einstellungen bleiben. Ein einziges `truncate`, darum
-- spielt die Reihenfolge der Fremdschlüssel keine Rolle.
--
-- Ohne eigenes begin/commit: der Workflow (bzw. der Test) umschliesst den
-- Baustein mit seiner Transaktion.
--
-- Nur für Staging. Geprüft von supabase/tests/sync_leeren.sql.
do $$
begin
  execute (
    select 'truncate auth.users, auth.audit_log_entries, auth.flow_state, '
           || string_agg(format('public.%I', tablename), ', ') || ' cascade'
      from pg_catalog.pg_tables
     where schemaname = 'public');
end $$;

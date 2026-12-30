# CLAUDE.md

Projektsprache ist **Deutsch** — Code-Kommentare, Doku, Commit-Messages und Inhalte auf Deutsch halten.

## Überblick

Monorepo mit **zwei Teilprojekten**:

1. **Übungs-Datenbank** (Repo-Root, Python) — YAML pro Übung als kanonische Quelle, extrahiert aus dem SFV-Manual Kinderfussball. Generiert eine lesbare Markdown-Ansicht. Trainer-Übungen in der DB können zusätzlich im Juniorenschema zuhause sein (Epic #71); die YAML-Datenbank selbst bleibt der Kinderfussball-Bestand.
2. **Web-App** (`web/`, Next.js 15 + Supabase) — Trainings (einzelne Einheiten, SFV: „Trainingslektion") aus den Übungen zusammenstellen.

**Zwei Altersstufen** (Epics #71 und #120): Jede Übung und jedes Training gehört zu genau einer Altersstufe — Kinderfussball (Alterskategorien G/F/E; Auffangen, Einleitung, Hauptteil, Ausklang) oder Juniorenfussball (D/C/B/A; Auffangen, Einstieg, Hauptteil, Abschluss — vier Teile mit zusammen sieben Blöcken). Die Altersstufe ist eine geführte Angabe (`altersstufe`-Spalte), wird bei Übungen beim Erfassen gewählt und per Umwandlung geändert, bei Trainings beim Anlegen gewählt und danach nie mehr. Fachliche Gating-Quelle ist `web/lib/altersstufe.ts` — jede Funktion nennt dort ihren SQL-Constraint-Zwilling (Migration `altersstufe_regeln`). Die Abbildungsregel (`docs/superpowers/specs/2026-08-15-junioren-abbildungsregel.md`) dient nur noch als Einordnungs-Vorschlag beim Umwandeln einer Übung; einen Schema-Wechsel von Trainings und eine Nacharbeit gibt es nicht mehr.

**Vereine** (Epic #575): Jedes Team gehört genau einem Verein (`teams.verein_id`, unveränderlich); Spieler:innen gehören dem Verein und sind über `team_spieler` keinem, einem oder mehreren Teams zugeordnet, mit einem privaten Link für alle Teams. Vereinsmitglied ist abgeleitet (Team oder `verein_verwaltung`), höchstens ein Verein je Person; kein Rollenfeld, keine Plattform-Admin-Rolle. **Rollen nach Ort:** im Team (`/team/[id]`, RPC mit `p_team`, `ist_team_mitglied`) gilt nur Trainer:in, im Bereich „Verein" (`/verein/…`, `verein_*`-RPC mit `p_verein`, `ist_verein_verwaltung`) nur Verwaltung. Das gilt ebenso für den KI-Assistenten (Werkzeuge `verein_*`, `planung_*`, Epic #747). Ein Konto ohne Verein (kein Team, keine Verwaltung) hat keine Teams und höchstens 50 eigene Übungen / 30 eigene Trainings. Fachlich: `docs/produkt/verein.md`; Architektur: `docs/superpowers/specs/2026-10-29-vereine-architekturplan.md`.

## Commands

### Übungs-Datenbank (Root)
```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python scripts/validate.py     # YAML gegen schema/uebung.schema.json prüfen
.venv/bin/python scripts/build_docs.py   # docs/uebungen/*.md neu bauen
.venv/bin/pytest                         # Parser-/Schema-/Vokabular-Tests
```
Immer `.venv/bin/python` / `.venv/bin/pytest` explizit aufrufen (kein aktiviertes venv vorausgesetzt).

### Web-App (`web/`)
```bash
npm run db:start      # lokalen Supabase-Stack hochfahren (Migrationen + seed.sql laufen mit)
npm run gen:vocab     # web/lib/vocab.ts aus data/vokabular.yaml generieren
npm run gen:types     # lib/database.types.ts aus lokaler DB generieren
npm run dev           # Next.js Dev-Server
npm run typecheck     # tsc --noEmit (CI-Gate)
npm run seed          # Manual-Übungen idempotent in DB laden (nutzt SERVICE_ROLE_KEY, umgeht RLS)
```
Die `supabase`-CLI läuft aus `web/` heraus mit `--workdir ..` — die `supabase/config.toml` liegt im Repo-Root, nicht in `web/`.

## Architektur & Gotchas

- **Lokale authed-Flows / E2E:** Auth ist E-Mail/Passwort, **kein geseedeter Test-User**. Bestätigten User via Admin-API anlegen (`$SR` = `SUPABASE_SERVICE_ROLE_KEY` aus `web/.env.local`): `curl -X POST http://127.0.0.1:54321/auth/v1/admin/users -H "apikey: $SR" -H "Authorization: Bearer $SR" -H "Content-Type: application/json" -d '{"email":"e2e@test.local","password":"Test1234!","email_confirm":true}'`. Ein frisches Konto ist ein **Konto ohne Verein**: `/teams` zeigt den Einstieg, keine Teams, Grenze 50 Übungen / 30 Trainings. Für Team-Flows erst einen Verein gründen (Einstieg) und sich als Verwaltung in ein angelegtes Team aufnehmen, oder von einem Vereinskonto aufnehmen lassen; Testkonten mit vielen Übungen brauchen einen Verein.
- **Eine Vokabular-Quelle:** `data/vokabular.yaml` ist kanonisch. `web/lib/vocab.ts` ist **auto-generiert** (`npm run gen:vocab`) — **nie von Hand editieren** (wird überschrieben). Schema-Enums hängen an derselben Quelle.
- **Supabase ist server-only:** **keine `NEXT_PUBLIC_*`-Variablen.** DB-Credentials verlassen nie den Server. Client wird über `web/lib/supabase/server.ts` (request-gebunden) bzw. `admin.ts` (Seed) erzeugt — keinen Browser-Client einführen.
- **RLS + RPC:** Zugriffskontrolle via Row Level Security; mehrstufige Mutationen laufen über `SECURITY DEFINER`-RPCs (`supabase/migrations/*_rpc_functions.sql`) mit der Rechteprüfung (Eigentum, Teammitglied bzw. Vereinsverwaltung) als erster Anweisung.
- **Vereine – Regeln für neuen Code** (AP §4, §5.6):
  - Kein Prädikat und keine RPC verknüpft Mitglied **oder** Verwaltung; `ist_team_mitglied` ist nie vereinsbewusst, Team-Inhalte gibt es auch für die Verwaltung nur als Mitglied. Keine Policy mit Verwaltungsklausel; was die Verwaltung ausserhalb ihrer Teams sieht, liefern nur `verein_*`-RPCs. Gemeinsame Logik in `*_kern`-Funktionen ohne API-Recht (Ortsprüfung `supabase/tests/ortspruefung.sql`).
  - Die `verein_*`-RPCs stehen auch KI-Zugängen offen (Epic #747): Es gilt die Rechteprüfung der RPC, sonst nichts. Nur `verein_gruenden`, `verein_loeschen`, `delete_account` und `konto_loeschen_info` rufen als **erste Anweisung** `nur_in_der_anwendung()` (`supabase/tests/ortspruefung.sql` prüft beide Richtungen). Unter `web/lib/mcp/` ruft nichts eine RPC direkt; `lib/kern/verein` importieren nur `werkzeuge/verein*.ts`, `lib/kern/planung` nur `werkzeuge/planung*.ts` (Wächter in `check:kern`, `check:planung`).
  - **Vereins- und Planungs-Werkzeuge** nehmen nie einen Verein als Eingabe (`meinVerein`/`alsVerwaltung`, je Aufruf frisch). Folgenreiches bestätigt man über `web/lib/mcp/bestaetigung.ts` («stand»). Kommt eine Fähigkeit dazu, `web/lib/mcp/umfang.ts` und `check:ki-verein` nachführen.
  - **Sperrordnung:** Verein → Suche → Person → Teams (aufsteigend nach UUID) → `spieler`-Zeile → Termin. Stufen auslassen ja, umkehren nie; löschende RPCs sperren vor dem DELETE.
  - Grenzen (30 Teams/1000/100 Spieler:innen, 50/30 für Konten ohne Verein via `konto_grenze_vorher`) und Eindeutigkeit sitzen in Triggern; jede TS-Konstante nennt ihren SQL-Zwilling. Kein DEFINER-Weg legt zählende Zeilen (eigene Übung/eigenes Training, Besitzwechsel) für ein anderes Konto als `auth.uid()` an; **keine Upserts auf zählende Zeilen** (BEFORE-INSERT-Trigger feuert vor der Konfliktprüfung).
  - Neue Funktionen ohne API-Zweck: `revoke all … from public, anon, authenticated`.
  - psql-Tests (`supabase/tests/`) setzen nach `pg_temp.als(..)` Rolle **und** Claims zurück (Muster `pg_temp.zurueck()` in `supabase/tests/konten_ohne_verein.sql`).
  - `probe_*` (intern) = Schnuppern (aussen); „Probe" in Oberflächen- und KI-Texten fängt ein Wächter. Vereinsnamen stehen ohne Artikel nach „Verein" in « » („im Verein «${name}»", nie „im ${verein}"; Wächter).
  - Bis zum Nachlauf N1: `spieler.team_id`/`probe_seit` sind tot (kein Leserecht); neue Spalten nie als `NOT NULL`/`CHECK`, solange der Sync Prod-Zeilen ohne sie lädt.
- **Kaderplanung** (Epic #731, `docs/produkt/kaderplanung.md`): Migrationen `kaderplanung` und `kaderplanung_saison`, reine Regeln in `web/lib/planung.ts` (`check:planung`), Kern `web/lib/kern/planung.ts`. Tabellen `planung_*` haben kein API-Recht, alles läuft über `verein_planung_*`. Die Vorschau führt das Übernehmen in einer zurückgerollten Untertransaktion wirklich aus: Neue Folgen gehören in `planung_uebernehmen_kern`, nie nur in die Vorschau. Jahrgänge folgen aus Kategorie und Saison: einzige Quelle ist die SQL-Funktion `planung_kategorien` (SFV-Einteilung 2026/27, je Saison um eins verschoben); erscheint eine neue offizielle Einteilung, dort nachführen.
- **Styleguide-first UI:** Vor neuen UI-Komponenten am Styleguide/Kit (`web/app/(app)/styleguide`, `web/components/ui`) orientieren; Neues begründen und im Styleguide ergänzen.
- **Bilder** kommen aus Supabase Storage (öffentliche URLs); erlaubte Hosts stehen in `web/next.config.ts`. Trainer-Uploads werden **client-seitig** verkleinert (`web/lib/image-compress.ts`: browser-image-compression + heic-to → WebP ≤2000px) — keine serverseitige Bildverarbeitung einführen. Bild-Constraints sind Single Source in `web/lib/image.ts` (Client + Server); die Server Action validiert die gespeicherte Datei als Trust-Boundary (`storedImageError`).
- **Migrationen vs. Prod-Daten:** CI prüft Migrationen gegen eine **leere** Wegwerf-DB, Prod hat Daten. Eine Migration, die eine Invariante auf einer bestehenden Tabelle verschärft (neuer `NOT NULL`/`CHECK`), muss `NOT VALID` (+ spätere `VALIDATE`-Migration) nutzen oder vorher backfillen — sonst bricht `supabase db push` an Altzeilen.
- **Lifecycle-Modus:** Es gibt **echte User** (seit 2026-08) → **forward-only**: keine Prod-Resets, keine destruktiven Migrationen; Invarianten-Verschärfungen auf bestehenden Tabellen via `NOT VALID` (+ spätere `VALIDATE`-Migration) bzw. Backfill.
- **Node-Version:** Single Source ist `.nvmrc` (Node 22); Workflows binden sie via `node-version-file`. `@supabase/supabase-js` braucht Node ≥22 (natives WebSocket), sonst scheitert `npm run seed`.
- **Supabase-CLI ist auf 2.122.1 festgelegt** — in den Workflows und in den npm-Skripten (`npx supabase@2.122.1 …`). Nie `latest` und nie ein nacktes `npx supabase`: Version 3 lehnt `[inbucket]` in der `config.toml` ab, und `db push` richtet sich dort ohne Zusatz auf die lokale Datenbank. Der Wechsel auf Version 3 ist #604.

## CI / Deploy

- **Branching-Modell:** Feature-Branch → PR auf `develop` (= Staging) → PR `develop` → `main` (= Prod). Deploys laufen ausschliesslich über CI, nie manuell.
- **Release-Texte nach `docs/releases/`:** Jeder Merge nach `main` bekommt einen GitHub-Release; Titel und Text schreibt man nach den Regeln und der Vorlage in `docs/releases/` (sie erscheinen wörtlich in der App unter «Versionen»).
- **Produktdokumentation bei jedem Prod-Release nachführen:** Was auf Produktion landet, muss in `docs/produkt/` beschrieben sein — Auslöser ist der Merge nach `main`. Neue Fähigkeiten kommen dazu, entfallene raus, geändertes Verhalten wird berichtigt, ebenso der Abschnitt „Bekannte Grenzen". Im selben Zug wird `docs/feedback-triage.md` nachgeführt — die verdichtete Fassung der Produktdoku, mit der ein kleines Modell Fehlermeldungen und Feature-Wünsche einordnet (Stand-Datum und Release im Kopf, Grenzwerte, „Sieht aus wie ein Fehler", bekannte Grenzen). Eine auf Prod sichtbare Änderung, die dort nicht steht, gilt als unfertig. Die Stories unter `docs/superpowers/specs/` sind dagegen **Aufträge**: umgesetzt = als erledigt markieren, nie nachkorrigieren; wo Story und Produktdoku auseinandergehen, gilt die Produktdoku, und wo Produktdoku und Anwendung auseinandergehen, gilt die Anwendung.
- **Ein Worktree pro Session:** Mehrteilige Aufträge (z. B. Diagramm-Runden) **nicht** im Haupt-Checkout ausführen, sondern in einem eigenen `git worktree`. Grund: teilen zwei Sessions dasselbe Arbeitsverzeichnis, verschiebt ein `reset`/`checkout` der einen den Branch der anderen — am 2026-08-17 ist so ein fertiger Commit vom Branch gefallen und erst am Prod-Seed aufgefallen (18 statt 19 Diagramme). Basis ist `develop`, nicht `main` (`worktree.baseRef: "head"` in `.claude/settings.local.json`, Haupt-Checkout vorher auf `develop`). Aufräumen: `git worktree remove <pfad>`, verwaiste Einträge `git worktree prune`.
- **Vercel** deployt die App automatisch per Git-Integration: `main` → Production (ki-fu.ch), `develop` → Preview mit fester Domain **staging.ki-fu.ch** (hinter Vercel Deployment Protection, Login nötig). Vercel-Env: Production-Scope = Prod-Supabase, Preview-Scope = Staging-Supabase (Feature-Branch-Previews können Prod nie anfassen); `APP_ORIGIN` ist im Preview-Scope branch-gescoped auf `develop`. Funktionsregion ist `cdg1` (Paris, `web/vercel.json`) — neben der Prod-Supabase (`eu-west-3`); Vercels Standard `iad1` schickte jede DB-/Auth-Rundreise über den Atlantik.
- **Staging-Supabase** ist ein separates Free-Projekt (Secrets `SUPABASE_STAGING_*`). Free-Projekte pausieren nach ~7 Tagen Inaktivität → vor dem Testen ggf. im Dashboard wecken. Auth-Konfig (Site URL, Redirect-Allowlist, E-Mail-Templates) wird von `db push` **nicht** übertragen — Änderungen daran in beiden Dashboards nachziehen.
- `.github/workflows/deploy.yml` macht **nur** `supabase db push` (Migrationen → Prod) bei Push auf `main`; `deploy-staging.yml` ist das Pendant für `develop` → Staging (jeweils nur wenn `supabase/migrations/**` sich ändert).
- `sync-staging.yml` ist **manuell** (`workflow_dispatch`, Bestätigung `sync`): spiegelt Prod-Daten nach Staging (inkl. `auth.users`; `bild_url`-Hosts werden umgeschrieben und geprüft, Storage-Dateien via `npm run sync:storage` kopiert). Überschreibt die Staging-**DB** komplett und alle gleichnamigen Storage-Dateien; verwaiste Staging-Storage-Dateien bleiben liegen. Die DB-URL-Secrets müssen **Session-Pooler**-URLs sein (Port 5432). Neue public-Tabelle? → `PUBLIC_TABLES` im Workflow nachführen (Guard bricht sonst ab). Für ein vorauseilendes `develop` (Epic Vereine, fällt mit N1 weg) laufen in der Restore-Transaktion zwei Bausteine aus `supabase/sync/`: `vor_restore.sql` leert Staging-eigene public-Tabellen (nicht in `PUBLIC_TABLES`), `nach_restore.sql` ruft `public.staging_nach_sync()` auf, sofern vorhanden. Danach legt `supabase/sync/testkonto.sql` in eigener Transaktion das Testkonto `claude@tester.ch` (Passwort aus Secret `STAGING_TESTKONTO_PASSWORT`) samt erfundenem Verein mit drei Teams (F und E mit dem Konto als Trainer:in, D nur verwaltet), Spieler:innen (Lena, Noah und Mia in zwei Teams, Ole ohne Team), Trainings und Terminen an; ein letzter Schritt meldet sich damit bei Supabase Auth an und lässt den Lauf scheitern, wenn das nicht klappt. Nach `reset-staging` kommt es mit dem anschliessenden Sync zurück.
- `reset-staging.yml` ist **manuell** (`workflow_dispatch`, Bestätigung exakt `reset`, nur von `main`): setzt das **Staging**-Schema per `supabase db reset --linked` auf den Stand von `main` zurück (gebaut für die Generalprobe des Prod-Wegs im Epic Vereine). Der Access-Token gilt kontoweit; Schutz sind die Staging-Secrets (Workflow-Wächter in `pr-checks.yml` greppt gegen Prod-Secrets) und die feste Staging-Ref `lcxxfugtuazsqcahrqou`, mit der Secret und verknüpftes Projekt übereinstimmen müssen. Auslösbar für jeden Branch, der die Datei enthält (Härtung: #607). Löscht alle Daten in `public` und **alle Konten** in `auth`, auch Testkonten; danach `sync-staging` fahren. `reset-staging`, `sync-staging` und `deploy-staging` teilen die `concurrency`-Gruppe `staging-db` und laufen nacheinander.
- `seed-prod.yml` ist **manuell** (`workflow_dispatch`) — Manual-Daten werden nicht bei jedem Deploy geseedet. **Reihenfolge:** bringen die Daten etwas Neues mit, das der Code erst kennen muss (z. B. ein neuer Symbol-Typ im Diagramm), erst den Vercel-Deploy abwarten, dann seeden — sonst rendert das alte Bundle die unbekannten Elemente als „?"-Platzhalter (`FALLBACK_SYMBOL`).
- `pr-checks.yml`: Workflow-Wächter (kein Prod-Secret in `reset-staging.yml`); `gen:vocab` + `typecheck`; Migrationen gegen eine Wegwerf-DB (`supabase start`), danach die psql-Tests (`supabase/tests/run.sh`); zusätzlich `npm run seed` gegen diese DB — prüft den Seed-Runtime (sonst bricht `seed-prod` erst im Ernstfall) **und** dass alle YAML-Daten sämtliche Constraints erfüllen.
- **psql-Tests** unter `supabase/tests/` (alles mit zwei Verbindungen, Funktionstexten oder Daten unter `replica`, z. B. Rennen über `dblink`): `supabase/tests/run.sh [DB-URL]` führt alle `*.sql` alphabetisch aus, **nur gegen die lokale bzw. Wegwerf-DB** (Host `127.0.0.1`/`localhost`, sonst Abbruch); läuft in `pr-checks.yml` direkt nach `supabase start`. Jede Datei ist einzeln lauffähig und räumt im Normalfall auf; nach hartem Abbruch kann `rennen.sql` das Schema `rennen_test` und die Extension `dblink` zurücklassen (Kopf der Datei).

## Wichtige Pfade

| Pfad | Zweck |
|------|-------|
| `data/uebungen/*.yaml` | kanonische Übungen |
| `data/vokabular.yaml` | Vokabular (Single Source) |
| `schema/uebung.schema.json` | JSON-Schema der Übungen |
| `scripts/` | `extract.py`, `parser.py`, `validate.py`, `build_docs.py` |
| `supabase/migrations/` | DB-Schema + RPCs |
| `web/lib/supabase/` | server-only Clients (`server.ts`, `admin.ts`, `middleware.ts`) |
| `docs/superpowers/specs/` | Architektur-/Requirements-Specs (Aufträge) |
| `docs/produkt/` | Produktdokumentation — was die Anwendung kann (Ist-Zustand); Vereine in `docs/produkt/verein.md` |
| `docs/feedback-triage.md` | Produktdoku verdichtet als Kontext für die Einordnung von Fehlermeldungen und Feature-Wünschen |
| `docs/releases/` | Regeln und Vorlage für Release-Texte; ab 1.48.0 auch die Texte selbst (`<version>-<thema>.md`) |

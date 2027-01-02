# Mitmachen bei KiFu

KiFu ist ein Community-Projekt. Du bist eingeladen, Fehler zu melden, Funktionen
zu wünschen und selbst Code einzubringen.

## Fehler und Wünsche

Eröffne ein [Issue](https://github.com/adbstyle/kifutraining/issues). Issues sind
öffentlich: Schreib keine Namen von Spieler:innen, keine privaten Links und keine
Zugangsdaten hinein, auch nicht in Bildern.

**Sicherheitslücken** meldest du nicht als Issue, sondern an die Adresse im
[Impressum](https://ki-fu.ch/impressum).

## Code einbringen

1. Bei grösseren Änderungen zuerst ein Issue eröffnen, damit wir uns absprechen können.
2. Das Repository forken und vom Branch `develop` aus arbeiten.
3. Lokal einrichten und prüfen, siehe [README](README.md#web-app-web).
4. Pull Request auf `develop` stellen und beschreiben, was sich ändert und wie du es geprüft hast.

Projektsprache ist Deutsch, auch in Code-Kommentaren und Commit-Messages. Teste
nur mit erfundenen Daten.

## Lizenz deines Beitrags

Dein Beitrag steht unter der Lizenz des Teils, den du änderst: AGPL-3.0 für Code,
CC BY-SA 4.0 für Übungen und Diagramme (siehe
[README](README.md#lizenz-und-grundlagen)). Reiche nur ein, was du unter dieser
Lizenz weitergeben darfst. Bilder und Texte aus den Manuals des SFV und von J+S
gehören nicht ins Repository.

## Selbst betreiben

Du darfst KiFu selbst betreiben. Du brauchst dafür ein eigenes Supabase-Projekt
und einen Dienst, der eine Next.js-Anwendung ausführt.

1. Datenbank: Migrationen aus `supabase/migrations/` einspielen, danach in `web/`
   mit `npm run seed` die Übungen und Diagramme laden.
2. Anmeldung: in Supabase Auth die Site URL und die erlaubten Weiterleitungen auf
   deine Adresse setzen und die E-Mail-Vorlagen aus `supabase/templates/` übernehmen.
3. Anwendung: die Werte aus [`web/.env.example`](web/.env.example) setzen;
   `APP_ORIGIN` ist im Betrieb Pflicht.
4. Proxy: KiFu hinter einem Proxy betreiben, der den Header `x-real-ip` selbst
   setzt und mitgeschickte Werte überschreibt.
5. Rechtstexte: Impressum, Datenschutzerklärung, Nutzungsbedingungen und die
   Vereinbarung zur Auftragsbearbeitung durch deine eigenen ersetzen, dazu
   `TRAEGERSCHAFT`, `POSTADRESSE_PLATZHALTER` und `KONTAKT_EMAIL` in
   `web/lib/rechtliches.ts`.

Veränderst du den Code, musst du ihn den Nutzer:innen deiner Kopie offenlegen
(AGPL-3.0, Ziffer 13). Setze dazu `REPO_URL` in `web/lib/startseite.ts` auf dein
Repository; der Link steht in der Fusszeile der öffentlichen Seiten und im Impressum.

Für deine Kopie bist du allein verantwortlich, auch für Datenschutz, Sicherheit
und Sicherungen.

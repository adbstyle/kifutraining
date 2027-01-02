import type { Metadata } from "next";
import { KontaktAdresse, Platzhalter, RechtsAbschnitt, RechtsSeite, TextLink } from "@/components/start/RechtsSeite";
import { ExternerLink } from "@/components/ui";
import { DATENSCHUTZ_PFAD, IMPRESSUM_PFAD, NUTZUNG_FASSUNG, NUTZUNG_PFAD, NUTZUNG_TITEL, TRAEGERSCHAFT, VEREINBARUNG_PFAD, VEREINBARUNG_TITEL } from "@/lib/rechtliches";
import { REPO_URL } from "@/lib/startseite";

/* Nutzungsbedingungen. ENTWURF, rechtlich noch nicht geprüft; jedes Konto
   stimmt der geltenden Fassung zu (NUTZUNG_FASSUNG, SQL-Zwilling
   `nutzung_fassung()`). Wer den Inhalt ändert, setzt eine neue Fassung. */
export const metadata: Metadata = {
  title: "Nutzungsbedingungen - KiFu",
  description: "KiFu ist ein Community-Projekt: was für alle gilt, die ein Konto haben, und was du selbst verantwortest.",
  alternates: { canonical: NUTZUNG_PFAD },
};

export default function NutzungsbedingungenSeite() {
  return (
    <RechtsSeite
      titel={NUTZUNG_TITEL}
      fassung={NUTZUNG_FASSUNG}
      hinweis="Diese Fassung gilt, sobald du ihr zustimmst. Ändert sich nach der Prüfung etwas Wesentliches, fragen wir dich erneut."
    >
      <RechtsAbschnitt titel="1. Worum es geht">
        <p>
          KiFu ist ein Community-Projekt für den Kinder- und Juniorenfussball. Es entsteht in der Freizeit, der Code ist
          offen, und alle sind eingeladen, mitzumachen. «Wir» meint die <Platzhalter>{TRAEGERSCHAFT}</Platzhalter>, die
          KiFu unter ki-fu.ch betreibt (siehe <TextLink href={IMPRESSUM_PFAD}>Impressum</TextLink>). Diese Bedingungen
          gelten für alle, die dort ein Konto haben. Sie gelten weiter, wenn KiFu den Namen oder die Adresse ändert. Ist
          die Trägerschaft gegründet, tritt sie an unsere Stelle; wir sagen es dir dann.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="2. Mitmachen und selbst betreiben">
        <p>
          Den Code findest du auf <ExternerLink href={REPO_URL}>GitHub</ExternerLink>. Melde Fehler, wünsch dir
          Funktionen oder bring selbst Code ein. Du darfst den Code ändern, weitergeben und KiFu selbst betreiben, so wie
          es die Lizenz im Repository erlaubt. Dein Beitrag steht unter derselben Lizenz; reiche nur ein, was du
          weitergeben darfst. Wer KiFu selbst betreibt, ist dafür allein verantwortlich, auch für die Daten.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="3. Du nutzt KiFu auf eigene Verantwortung">
        <p>
          Wir stellen KiFu kostenlos zur Verfügung, so wie es ist. Wir versprechen nicht, dass es fehlerfrei ist, dass
          es immer läuft oder dass alle Daten erhalten bleiben. Du hast keinen Anspruch auf Hilfe, auf Fehlerbehebung
          oder auf bestimmte Funktionen. Passt dir das nicht, kannst du KiFu selbst betreiben.
        </p>
        <p>Du bist selbst verantwortlich für:</p>
        <ul>
          <li>
            deine Trainings: ob eine Übung zu Alter, Können, Gesundheit, Platz und Material passt, und für Aufsicht
            und Sicherheit
          </li>
          <li>was du einträgst und wem du Zugang gibst</li>
          <li>die Antworten von KI-Assistenten, die du verwendest: Sie können falsch sein</li>
          <li>
            wichtige Termine und Absagen: Mitteilungen, E-Mails und Kalender können verspätet oder gar nicht ankommen
          </li>
          <li>eine eigene Kopie von allem, was du zwingend brauchst</li>
        </ul>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="4. Haftung">
        <p>
          Wir haften nur für Schäden, die wir absichtlich oder grobfahrlässig verursachen. Jede weitere Haftung
          schliessen wir aus, soweit das Gesetz es zulässt. Das gilt auch für Hilfspersonen, Folgeschäden und
          Datenverlust. Es gilt ebenso zugunsten aller, die an KiFu mitarbeiten, auch freiwillig. Vorbehalten bleibt, was
          das Gesetz zwingend vorschreibt, namentlich bei Körperschäden und beim Datenschutz.
        </p>
        <p>
          Verlangt jemand von uns Schadenersatz, weil du schuldhaft gegen diese Bedingungen oder gegen das Gesetz
          verstossen hast, ersetzt du uns den Schaden und die nötigen Kosten der Abwehr.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="5. Dein Konto">
        <p>
          Du gibst eine gültige E-Mail-Adresse an, hältst dein Passwort geheim und meldest uns, wenn jemand anderes dein
          Konto benutzt. Gründest du einen Verein, bestätigst du, für ihn handeln zu dürfen. Diese Bedingungen und die{" "}
          <TextLink href={VEREINBARUNG_PFAD}>{VEREINBARUNG_TITEL}</TextLink> gelten dann auch für den Verein. Welche Daten
          wir bearbeiten, steht in der <TextLink href={DATENSCHUTZ_PFAD}>Datenschutzerklärung</TextLink>; sie ist nicht
          Teil dieser Bedingungen.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="6. Inhalte und Regeln">
        <p>
          Du trägst nur ein, was du eintragen darfst. Das gilt für Daten anderer Personen ebenso wie für Bilder und
          Texte. Gesundheitsangaben gehören nicht in Kommentare und Notizen. Stellst du eine Übung oder ein Training in
          die Community, dürfen andere Konten sie ansehen, kopieren und anpassen, auch nachdem du dein Konto gelöscht
          hast.
        </p>
        <p>
          Nicht erlaubt sind rechtswidrige Inhalte, Zugriffe auf fremde Daten, das Umgehen von Schutzmassnahmen und
          eine Nutzung, die den Betrieb stört. Wir dürfen solche Inhalte entfernen und Konten sperren, bei schweren
          Verstössen sofort. Schwachstellen kannst du uns melden: <KontaktAdresse />
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="7. Kosten">
        <p>
          KiFu ist zurzeit kostenlos. Wird ein Teil kostenpflichtig, kündigen wir es mindestens 30 Tage vorher an. Ohne
          deine Zustimmung entstehen dir keine Kosten.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="8. Ende">
        <p>
          Du kannst dein Konto jederzeit löschen. Wir können KiFu einstellen. Wenn möglich kündigen wir das mindestens
          30 Tage vorher an, damit du deine Daten sichern kannst.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="9. Änderungen">
        <p>
          Ändern wir diese Bedingungen wesentlich, gilt die neue Fassung für dich erst, wenn du ihr zustimmst. Bist du
          nicht einverstanden, kannst du dein Konto löschen.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="10. Recht und Gerichtsstand">
        <p>
          Es gilt Schweizer Recht. Gerichtsstand ist der Sitz der Trägerschaft, sobald sie gegründet ist. Zwingende
          Gerichtsstände, insbesondere für Konsument:innen, bleiben vorbehalten.
        </p>
      </RechtsAbschnitt>
    </RechtsSeite>
  );
}

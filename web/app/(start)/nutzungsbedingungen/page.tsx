import type { Metadata } from "next";
import { KontaktAdresse, Platzhalter, RechtsAbschnitt, RechtsSeite, TextLink } from "@/components/start/RechtsSeite";
import { DATENSCHUTZ_PFAD, IMPRESSUM_PFAD, NUTZUNG_FASSUNG, NUTZUNG_PFAD, NUTZUNG_TITEL, TRAEGERSCHAFT, VEREINBARUNG_PFAD, VEREINBARUNG_TITEL } from "@/lib/rechtliches";

/* Nutzungsbedingungen. ENTWURF, rechtlich noch nicht geprüft; jedes Konto
   stimmt der geltenden Fassung zu (NUTZUNG_FASSUNG, SQL-Zwilling
   `nutzung_fassung()`). Wer den Inhalt ändert, setzt eine neue Fassung. */
export const metadata: Metadata = {
  title: "Nutzungsbedingungen - KiFu",
  description: "Was du von KiFu erwarten kannst und was für alle gilt, die ein Konto haben.",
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
          KiFu ist eine Anwendung zum Planen von Trainings und zum Führen von Teams und Vereinen im Fussball.
          Betrieben wird sie von der <Platzhalter>{TRAEGERSCHAFT}</Platzhalter> (nachfolgend «wir», siehe{" "}
          <TextLink href={IMPRESSUM_PFAD}>Impressum</TextLink>). Diese Bedingungen gelten für alle, die ein Konto
          haben. Sie gelten weiter, wenn KiFu den Namen oder die Adresse ändert. Ist die Trägerschaft gegründet,
          tritt sie an unsere Stelle; wir sagen es dir dann in der Anwendung oder per E-Mail.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="2. Dein Konto">
        <p>
          Du gibst eine gültige E-Mail-Adresse an, hältst dein Passwort geheim und meldest uns, wenn jemand anderes
          dein Konto benutzt. Wer einen Verein gründet, bestätigt, für ihn handeln zu dürfen, und stimmt für ihn der{" "}
          <TextLink href={VEREINBARUNG_PFAD}>{VEREINBARUNG_TITEL}</TextLink> zu. Welche Daten wir bearbeiten, steht
          in der <TextLink href={DATENSCHUTZ_PFAD}>Datenschutzerklärung</TextLink>; sie ist nicht Teil dieser
          Bedingungen.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="3. Was du einträgst">
        <p>
          Du trägst nur ein, was du eintragen darfst. Das gilt für Daten anderer Personen ebenso wie für Bilder und
          Texte. Gesundheitsangaben gehören nicht in Kommentare und Notizen. Stellst du eine Übung oder ein Training
          in die Community, dürfen andere Konten sie ansehen, kopieren und anpassen, auch nachdem du dein Konto
          gelöscht hast.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="4. Was nicht erlaubt ist">
        <p>
          Nicht erlaubt sind rechtswidrige Inhalte, Zugriffe auf fremde Daten, das Umgehen von Schutzmassnahmen und
          eine Nutzung, die den Betrieb stört. Wir dürfen solche Inhalte entfernen und Konten sperren.
          Schwachstellen kannst du uns melden: <KontaktAdresse />
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="5. Trainings und Übungen">
        <p>
          Übungen und Trainings sind Vorschläge. Auch Antworten von KI-Assistenten können falsch sein. Die
          Trainer:innen entscheiden, ob eine Übung zu Alter, Können, Gesundheit, Platz und Material passt, und sind
          für Aufsicht und Sicherheit verantwortlich.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="6. Betrieb">
        <p>
          Wir betreiben KiFu sorgfältig, sichern aber keine bestimmte Verfügbarkeit zu. Mitteilungen, E-Mails und
          Kalender können verspätet oder gar nicht ankommen. Verlass dich bei wichtigen Terminen und Absagen nicht
          allein darauf. Bewahre Angaben, die du zwingend brauchst, zusätzlich ausserhalb von KiFu auf.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="7. Haftung">
        <p>
          Wir haften für Schäden, die wir absichtlich oder grobfahrlässig verursachen. Für leichte Fahrlässigkeit
          und für Hilfspersonen schliessen wir die Haftung aus, soweit das Gesetz es zulässt. Im gleichen Umfang
          haften wir nicht für indirekte Schäden, Folgeschäden und Datenverlust. Zwingende Ansprüche, namentlich bei
          Körperschäden und nach dem Datenschutzgesetz, bleiben vorbehalten. Die Beschränkung gilt auch zugunsten
          aller, die für uns an KiFu arbeiten.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="8. Kosten">
        <p>
          KiFu ist zurzeit kostenlos. Wird ein Teil kostenpflichtig, kündigen wir es mindestens 30 Tage vorher an.
          Ohne deine Zustimmung entstehen dir keine Kosten.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="9. Ende">
        <p>
          Du kannst dein Konto jederzeit löschen. Wir können KiFu mit einer Frist von drei Monaten einstellen und
          geben dir in dieser Zeit Gelegenheit, deine Daten zu sichern. Bei schweren Verstössen dürfen wir ein Konto
          sofort sperren.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="10. Änderungen">
        <p>
          Ändern wir diese Bedingungen wesentlich, gilt die neue Fassung für dich erst, wenn du ihr zustimmst. Bist
          du nicht einverstanden, kannst du dein Konto löschen.
        </p>
      </RechtsAbschnitt>
      <RechtsAbschnitt titel="11. Recht und Gerichtsstand">
        <p>
          Es gilt Schweizer Recht. Gerichtsstand ist der Sitz der Trägerschaft, sobald sie gegründet ist. Zwingende
          Gerichtsstände, insbesondere für Konsument:innen, bleiben vorbehalten.
        </p>
      </RechtsAbschnitt>
    </RechtsSeite>
  );
}

/* Impressum, Datenschutzerklärung (#672) und Nutzungsbedingungen. REIN: keine Server-Importe —
   `check:kern` lädt die Datei und prüft die Angaben.

   Beides ist ein ENTWURF aus dem Ist-Zustand (Entscheid 2): Die Rechtsberatung
   prüft die Texte vor der Veröffentlichung auf Produktion, bis dahin trägt
   jede Seite sichtbar ENTWURF_HINWEIS. Die Trägerschaft ist noch nicht
   gegründet (Entscheid 1); ihr Name, die Postadresse und die E-Mail-Adresse
   sind darum Platzhalter, die hier an EINER Stelle nachgetragen werden. */

/** Die Adressen der beiden Seiten. Zwilling: FREIGEGEBEN und SITEMAP_PFADE in
 *  lib/auffindbar.ts (Suchmaschinen dürfen sie lesen, AK 8). */
export const IMPRESSUM_PFAD = "/impressum";
export const DATENSCHUTZ_PFAD = "/datenschutz";

/** Die Nutzungsbedingungen (ENTWURF): Jedes Konto stimmt ihnen zu, beim
 *  Registrieren oder auf NUTZUNG_ZUSTIMMEN_PFAD, bevor es KiFu weiter nutzt. */
export const NUTZUNG_PFAD = "/nutzungsbedingungen";
export const NUTZUNG_TITEL = "Nutzungsbedingungen";
export const NUTZUNG_ZUSTIMMEN_PFAD = "/nutzungsbedingungen/zustimmen";

/** Die geltende Fassung. Zwilling: `nutzung_fassung()` (Migration
 *  nutzung_community). Eine neue Fassung ändert beide Stellen in einem Zug;
 *  danach stimmen alle Konten erneut zu. Tippfehler sind keine neue Fassung.
 *  Sie hebt immer auch VEREINBARUNG_FASSUNG an: Beim Gründen hält die
 *  Datenebene nur diese fest, und sie belegt so auch die Nutzungsbedingungen. */
export const NUTZUNG_FASSUNG = "2027-01-entwurf-2";

/** Wo die Zustimmung in den Angaben des Kontos steht (`user_metadata`); ein
 *  Trigger hält dazu den Nachweis mit Zeitpunkt fest. */
export const NUTZUNG_FELD = "nutzung_fassung";

/** Hat das Konto der geltenden Fassung zugestimmt? */
export function hatNutzungZugestimmt(user: { user_metadata?: Record<string, unknown> }): boolean {
  return user.user_metadata?.[NUTZUNG_FELD] === NUTZUNG_FASSUNG;
}

/** Die Texte rund um die Zustimmung, für Formulare und KI-Zugang. */
export const NUTZUNG_TEXT = {
  haken: "Ich stimme den Nutzungsbedingungen zu",
  lesen: "Nutzungsbedingungen lesen",
  fehlt: "Bitte stimme den Nutzungsbedingungen zu.",
  veraltet: "Die Nutzungsbedingungen haben sich geändert. Bitte lade die Seite neu.",
  ki: (url: string) =>
    `Dieses Konto hat den geltenden Nutzungsbedingungen noch nicht zugestimmt. Das kann nur die Person selbst in KiFu tun: ${url}. Danach funktioniert der Zugang wieder, ohne neu zu verbinden.`,
} as const;

/** Die Links auf die Seiten, in dieser Reihenfolge überall gleich:
 *  Fusszeile der Startseite, Anmeldeseiten, privater Link (AK 1). */
export const RECHTLICHE_LINKS = [
  { href: IMPRESSUM_PFAD, label: "Impressum" },
  { href: DATENSCHUTZ_PFAD, label: "Datenschutz" },
  { href: NUTZUNG_PFAD, label: "Nutzungsbedingungen" },
] as const;

/** Sichtbar auf jeder der beiden Seiten, bis die Rechtsberatung den Text
 *  geprüft hat. */
export const ENTWURF_HINWEIS = "Entwurf – rechtlich noch nicht geprüft.";

/** Stand des Entwurfs, oben auf beiden Seiten. */
export const RECHTLICHES_STAND = "Januar 2027";

/** Die Trägerschaft von KiFu (Entscheid 1: Verein oder Organisation, noch
 *  nicht gegründet). Platzhalter, klar als solche erkennbar. */
export const TRAEGERSCHAFT = "Trägerschaft in Gründung";

/** Die Postadresse der Trägerschaft — Platzhalter bis zur Gründung (PC 1). */
export const POSTADRESSE_PLATZHALTER = ["[Postadresse folgt mit der Gründung]"] as const;

/** Die E-Mail-Adresse für Anfragen (AK 2, 6; Entscheid 3), genannt von der
 *  PO am 2026-11-23. */
export const KONTAKT_EMAIL = "feedback.chuck366@passmail.com";

/** Die Vereinbarung zur Auftragsbearbeitung (#675, ENTWURF wie Impressum und
 *  Datenschutz): Seite für alle, Zustimmung beim Gründen eines Vereins. */
export const VEREINBARUNG_PFAD = "/vereinbarung";
export const VEREINBARUNG_TITEL = "Vereinbarung zur Auftragsbearbeitung";

/** Die geltende Fassung der Vereinbarung. Zwilling: `vereinbarung_fassung()`
 *  (Migration nutzung_community); `check:kern-db` vergleicht
 *  beide. Eine neue Fassung ändert beide Stellen in einem Zug — die
 *  Verwaltung sieht dann im Bereich «Verein» den Hinweis (AK 4), auch wenn für
 *  ihren Verein keine Zustimmung festgehalten ist. */
export const VEREINBARUNG_FASSUNG = "2027-01-entwurf";

/* Die Fristen der Datenschutzerklärung (AK 3) stehen nicht hier, sondern
   kommen aus ihren Quellen: AUFBEWAHRUNG_MONATE (lib/feedback/regeln.ts) und
   BENACHRICHTIGUNG_TAGE (lib/benachrichtigung.ts), je mit SQL-Zwilling. */

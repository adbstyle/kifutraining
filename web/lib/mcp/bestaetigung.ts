import { createHash } from "node:crypto";
import { z } from "zod";
import { fehlschlag, type KernFehler } from "@/lib/kern/ergebnis";

/**
 * Die Bestätigung vor folgenreichen Aktionen im Verein (Epic #747), nach dem
 * Muster von «spieler_aus_team_nehmen» (#589): Ohne «stand» ändert der Aufruf
 * nichts und nennt die Folgen mit dem Auftrag, sie der Person vorzulegen. Mit
 * dem «stand» daraus führt derselbe Aufruf aus. Passt er nicht mehr zu den
 * Folgen von jetzt, ändert sich nichts, und die neuen Folgen stehen da.
 *
 * KiFu prüft nicht, ob der Assistent die Person gefragt hat (#747 Out of
 * Scope); der «stand» stellt nur sicher, dass genau das geschieht, was er ihr
 * vorlegen konnte.
 */

/** Was jede Beschreibung eines bestätigten Werkzeugs dazu sagt. */
export const BESTAETIGUNG_MODELL =
  "Ohne «stand» ändert der Aufruf nichts: Er nennt als Rückfrage (Fehlerart «regel», «feld»: «stand») die Folgen und im " +
  "«hinweis» den «stand». Lege der Person die Folgen vor und hole ihre Zustimmung ein; erst dann wiederhole denselben " +
  "Aufruf mit diesem «stand». Hat sich die Lage inzwischen geändert (Fehlerart «konflikt»), ist nichts geschehen, und " +
  "die Antwort nennt die neuen Folgen samt neuem «stand».";

export const StandEingabe = z
  .string()
  .optional()
  .describe("Der «stand» aus der Rückfrage dieses Werkzeugs, erst nach der Zustimmung der Person; ohne ihn ändert der Aufruf nichts.");

/** Ein kurzer Fingerabdruck dessen, was die Person bestätigt. */
export function standVon(...teile: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(teile)).digest("hex").slice(0, 16);
}

/** `null`: bestätigt, ausführen. Sonst die Rückfrage mit den Folgen von jetzt.
 *  `lage` nimmt auf, was die Folgen bestimmt, aber nicht im Text steht (etwa
 *  Kennungen gleichnamiger Teams). */
export function bestaetigung(e: {
  werkzeug: string;
  userId: string;
  /** Wen oder was der Aufruf betrifft: die Eingabe ohne «stand». */
  eingabe: unknown;
  folgen: string;
  lage?: unknown;
  stand?: string;
}): KernFehler | null {
  const stand = standVon(e.werkzeug, e.userId, e.eingabe, e.folgen, e.lage ?? null);
  if (e.stand?.trim() === stand) return null;
  const hinweis =
    "Es ist nichts geändert. Lege der Person diese Folgen vor und hole ihre Zustimmung ein; stimmt sie zu, wiederhole den " +
    `Aufruf mit stand: «${stand}».`;
  return e.stand === undefined
    ? fehlschlag("regel", e.folgen, { feld: "stand", hinweis })
    : fehlschlag("konflikt", `Der «stand» passt nicht mehr: Seit der Rückfrage hat sich etwas geändert. Die Folgen sind jetzt: ${e.folgen}`, {
        feld: "stand",
        hinweis,
      });
}

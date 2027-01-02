"use client";

import { Checkbox } from "@/components/ui";
import { NUTZUNG_FASSUNG, NUTZUNG_PFAD, NUTZUNG_TEXT } from "@/lib/rechtliches";

/* Die ausdrückliche Zustimmung zu den Nutzungsbedingungen, beim Registrieren
   und auf der Seite zum Zustimmen gleich. Nie vorausgewählt; der Wert ist die
   Fassung, die auf dieser Seite gilt. `gesetzt` und `onGesetzt` gibt an, wer
   den Haken über eine Abweisung hinweg behalten muss: als Vorgabe, denn React
   setzt das Formular nach jeder Aktion darauf zurück. */
export function NutzungHaken({ fehler, gesetzt, onGesetzt }: { fehler?: string; gesetzt?: boolean; onGesetzt?: (v: boolean) => void }) {
  return (
    <div>
      <Checkbox
        name="nutzung"
        value={NUTZUNG_FASSUNG}
        required
        defaultChecked={gesetzt}
        onChange={onGesetzt && ((e) => onGesetzt(e.target.checked))}
        aria-invalid={!!fehler}
        aria-describedby={fehler ? "nutzung-fehler" : undefined}
        label={NUTZUNG_TEXT.haken}
        hinweis={
          <a
            href={NUTZUNG_PFAD}
            target="_blank"
            rel="noopener"
            className="focus-ring rounded-klein text-primary underline decoration-1 underline-offset-[3px] hover:decoration-2"
          >
            {NUTZUNG_TEXT.lesen}
            <span className="sr-only"> (öffnet in einem neuen Tab)</span>
          </a>
        }
      />
      {fehler && (
        <p id="nutzung-fehler" role="alert" className="type-body-small text-error">
          {fehler}
        </p>
      )}
    </div>
  );
}

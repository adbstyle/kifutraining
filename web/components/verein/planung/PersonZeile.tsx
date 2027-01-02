"use client";

import { memo } from "react";
import { MoreHorizontal } from "lucide-react";
import { Checkbox, IconButton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { platzhalterText, type Auswahl, type Ort, type PlanPerson } from "@/lib/planung";

/** Was eine Zeile auslösen kann; der Aufrufer hält das Objekt stabil, damit bei
 *  1000 Personen nur die betroffenen Zeilen neu zeichnen (#734 NFR 1). */
export type ZeilenAktionen = {
  waehle: (a: Auswahl) => void;
  /** Wählt alle Einträge einer Liste aus oder ab. */
  waehleAlle: (liste: Auswahl[], an: boolean) => void;
  oeffne: (a: Auswahl) => void;
  ziehe: (a: Auswahl) => void;
  losgelassen: () => void;
};

/** Kästchen und Menüs am Brett bleiben unsichtbar, bis man sie braucht: beim
 *  Überfahren und mit dem Tastaturfokus, am Telefon immer. Ist etwas ausgewählt
 *  (`data-wahl` am Brett), stehen alle Kästchen da. */
export const KAESTCHEN_RUHIG =
  "min-h-0! opacity-0 pointer-coarse:opacity-100 has-[:checked]:opacity-100 has-[:indeterminate]:opacity-100 has-[:focus-visible]:opacity-100 group-data-wahl/brett:opacity-100";

/** Eine Person am Brett: eine Zeile mit Name und Jahrgang, darunter nur, was
 *  auffällt. Sie steht je Ort einmal (Team, Kader); `ortSchluessel`
 *  unterscheidet die Vorkommen. Ziehen ist die Abkürzung mit der Maus, Kästchen
 *  und «⋯» gehen auch mit Tastatur und am Telefon (#734 NFR 2). */
export const PersonZeile = memo(function PersonZeile({
  person,
  team,
  kader,
  auch,
  naeheres,
  passt = true,
  gewaehlt,
  aktionen,
}: {
  person: PlanPerson;
  /** Der Ort als einfache Werte, damit `memo` greift. */
  team: string | null;
  kader: string | null;
  /** Weitere geplante Teams, heutige nicht geplante Teams. */
  auch: string;
  /** Kader und E-Mail: beim Überfahren und im Dialog «Zuteilen». Wer nur
   *  ansieht, hat keinen Dialog und liest es darum in der Zeile. */
  naeheres: string;
  passt?: boolean;
  gewaehlt: boolean;
  /** `null`: nur ansehen. */
  aktionen: ZeilenAktionen | null;
}) {
  const von: Ort | null = team ? { team, kader } : null;
  const auswahl: Auswahl = { k: person.k, art: person.art, von };
  const warnung = [!passt && "Jahrgang passt nicht", person.hoertAuf && "hört auf", !person.imVerein && "nicht mehr im Verein"].filter(Boolean).join(" · ");
  const hinweis = [person.platzhalter && platzhalterText(person.art), !aktionen && naeheres, auch].filter(Boolean).join(" · ");
  return (
    <li
      data-person={person.k}
      title={(aktionen && naeheres) || undefined}
      draggable={!!aktionen}
      onDragStart={
        aktionen
          ? (e) => {
              e.stopPropagation();
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", person.name);
              aktionen.ziehe(auswahl);
            }
          : undefined
      }
      onDragEnd={aktionen?.losgelassen}
      className={cn(
        "group/zeile flex min-h-8 items-center gap-2 rounded-flaeche px-2 [contain-intrinsic-size:auto_32px] [content-visibility:auto] pointer-coarse:min-h-11",
        // Dieselbe Person an einem anderen Ort überfahren (`PlanungBoard`).
        "data-gleich:bg-primary/10",
        // Überfahren zeigt, was ein Zug gleich greift. Nur ansehen: kein Hover.
        aktionen && "state cursor-grab",
        gewaehlt && "bg-primary/10",
      )}
    >
      {aktionen && (
        <Checkbox
          label={<span className="sr-only">{person.name} auswählen</span>}
          className={cn(KAESTCHEN_RUHIG, "group-hover/zeile:opacity-100")}
          checked={gewaehlt}
          onChange={() => aktionen.waehle(auswahl)}
        />
      )}
      <div className="min-w-0 grow py-1">
        <div className="type-body-medium break-words text-on-surface">{person.name}</div>
        {warnung && <div className="type-body-small text-error">{warnung}</div>}
        {hinweis && <div className="type-body-small break-words text-on-surface-mittel">{hinweis}</div>}
      </div>
      {person.jahrgang !== null && (
        <span
          className={cn(
            "type-body-medium shrink-0 tabular-nums text-on-surface-mittel",
            aktionen && "pointer-fine:group-hover/zeile:invisible pointer-fine:group-has-[button:focus-visible]/zeile:invisible",
          )}
        >
          {person.jahrgang}
        </span>
      )}
      {aktionen && (
        // Mit der Maus liegt «⋯» auf dem Platz des Jahrgangs.
        <span className="absolute inset-y-0 right-0 flex shrink-0 items-center opacity-0 has-[:focus-visible]:opacity-100 group-hover/zeile:opacity-100 pointer-coarse:static pointer-coarse:opacity-100">
          <IconButton icon={MoreHorizontal} label={`${person.name} zuteilen`} aria-haspopup="dialog" onClick={() => aktionen.oeffne(auswahl)} />
        </span>
      )}
    </li>
  );
});

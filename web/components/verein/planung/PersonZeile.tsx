"use client";

import { memo } from "react";
import { GripVertical, MoreHorizontal } from "lucide-react";
import { Checkbox, IconButton, Lozenge, SecondaryLozenge } from "@/components/ui";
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

/** Eine Person am Brett. Sie steht je Ort einmal (Team, Kader); `ortSchluessel`
 *  unterscheidet die Vorkommen. Ziehen ist die Abkürzung mit der Maus, Kästchen
 *  und «⋯» gehen auch mit Tastatur und am Telefon (#734 NFR 2). */
export const PersonZeile = memo(function PersonZeile({
  person,
  team,
  kader,
  auch,
  passt = true,
  gewaehlt,
  aktionen,
}: {
  person: PlanPerson;
  /** Der Ort als einfache Werte, damit `memo` greift. */
  team: string | null;
  kader: string | null;
  /** Weitere geplante Teams und Kader, heutige nicht geplante Teams. */
  auch: string;
  passt?: boolean;
  gewaehlt: boolean;
  /** `null`: nur ansehen. */
  aktionen: ZeilenAktionen | null;
}) {
  const von: Ort | null = team ? { team, kader } : null;
  const auswahl: Auswahl = { k: person.k, art: person.art, von };
  const marken = person.platzhalter || person.hoertAuf || !passt || !person.imVerein;
  return (
    <li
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
        "flex items-start gap-2 rounded-flaeche px-1 [contain-intrinsic-size:auto_40px] [content-visibility:auto]",
        // Überfahren zeigt, was ein Zug gleich greift. Nur ansehen: kein Hover.
        aktionen && "state cursor-grab",
        gewaehlt && "bg-primary/10",
      )}
    >
      {aktionen && (
        <>
          <GripVertical size={16} aria-hidden className="mt-2.5 shrink-0 text-on-surface-mittel pointer-coarse:hidden" />
          <Checkbox label={<span className="sr-only">{person.name} auswählen</span>} checked={gewaehlt} onChange={() => aktionen.waehle(auswahl)} />
        </>
      )}
      <div className="min-w-0 grow py-2">
        <div className="type-body-medium break-words text-on-surface">
          {person.name}
          {person.jahrgang !== null && <span className="text-on-surface-mittel"> {person.jahrgang}</span>}
        </div>
        {marken && (
          <div className="mt-0.5 flex flex-wrap gap-1">
            {person.platzhalter && (
              <SecondaryLozenge appearance="discovery">{platzhalterText(person.art)}</SecondaryLozenge>
            )}
            {person.hoertAuf && <Lozenge appearance="warning">hört auf</Lozenge>}
            {!passt && <SecondaryLozenge appearance="danger">Jahrgang passt nicht</SecondaryLozenge>}
            {!person.imVerein && <Lozenge appearance="danger">nicht mehr im Verein</Lozenge>}
          </div>
        )}
        {person.email && <div className="type-body-small break-all text-on-surface-mittel">{person.email}</div>}
        {auch && <div className="type-body-small text-on-surface-mittel">{auch}</div>}
      </div>
      {aktionen && (
        <IconButton icon={MoreHorizontal} label={`${person.name} zuteilen`} aria-haspopup="dialog" onClick={() => aktionen.oeffne(auswahl)} />
      )}
    </li>
  );
});

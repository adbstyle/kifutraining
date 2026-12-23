"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Dialog, Tooltip } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { DiagrammElement } from "@/lib/diagramm";
import { ANSICHTEN, ANSICHT_LABEL, HALTUNGS_GRUPPEN, grundPose, poseTeile, type SpielerPose } from "@/lib/posen";
import { GlyphVorschau } from "./DiagrammView";

type SymbolElement = Extract<DiagrammElement, { art: "symbol" }>;

const kachel = (aktiv: boolean) => (aktiv ? "border-on-surface" : "border-linie");

/** Haltung und Ansicht der Spieler-Figur in der Bedienleiste (#723).
 *
 *  Zu viele Haltungen für eine Knopfreihe, und als blosses Bild sind sie nicht
 *  sicher zu benennen: Der Knopf nennt die aktuelle, die Auswahl steht als
 *  Dialog mit Bild und Namen, nach Gruppen. Ein Dialog und kein Panel an der
 *  Leiste, weil die Zeichenfläche abschneidet, was über sie hinausragt — auf
 *  dem Telefon ist sie keine 250 px hoch.
 *
 *  Eine neue Haltung beginnt in ihrer Grundansicht: So zeigt sie auch der
 *  Dialog, und dort ist sie am besten zu erkennen.
 *
 *  Die Ansicht (seitlich, von vorne, von hinten) wechselt man oft und direkt an
 *  der Figur; sie bleibt darum eine Knopfreihe. */
export function HaltungWahl({
  element,
  onPose,
}: {
  element: SymbolElement;
  onPose: (pose: SpielerPose) => void;
}) {
  const [offen, setOffen] = useState(false);
  const knopfRef = useRef<HTMLButtonElement>(null);
  const { haltung: aktuell, ansicht } = poseTeile(element.pose);
  const ansichten = ANSICHTEN.flatMap((a) => {
    const pose = aktuell.posen[a];
    return pose ? [{ a, pose }] : [];
  });

  return (
    <>
      <button
        ref={knopfRef}
        type="button"
        onClick={() => setOffen(true)}
        aria-haspopup="dialog"
        aria-label={`Haltung: ${aktuell.label}`}
        className="focus-ring state flex h-9 items-center gap-2 rounded-flaeche border border-linie pl-1 pr-2 text-on-surface"
      >
        <GlyphVorschau element={element} groesse={28} />
        <span className="type-title-small">{aktuell.label}</span>
        <ChevronDown size={16} aria-hidden className="text-on-surface-mittel" />
      </button>

      {ansichten.length > 1 && (
        <div className="flex items-center gap-1" role="group" aria-label="Ansicht der Figur">
          {ansichten.map(({ a, pose }) => (
            <Tooltip key={a} label={ANSICHT_LABEL[a]}>
              <button
                type="button"
                onClick={() => a !== ansicht && onPose(pose)}
                aria-label={ANSICHT_LABEL[a]}
                aria-pressed={a === ansicht}
                className={cn(
                  "focus-ring flex size-9 items-center justify-center rounded-flaeche border",
                  kachel(a === ansicht),
                )}
              >
                <GlyphVorschau element={{ ...element, pose }} groesse={28} />
              </button>
            </Tooltip>
          ))}
        </div>
      )}

      <Dialog open={offen} onClose={() => setOffen(false)} title="Haltung wählen" breit>
        {/* Erst beim Öffnen zeichnen: Es sind über zwanzig Bilder. */}
        <div className="flex flex-col gap-5">
          {offen && HALTUNGS_GRUPPEN.map((gruppe) => (
            <section key={gruppe.label} aria-label={gruppe.label}>
              <h3 className="type-title-small mb-2 text-on-surface">{gruppe.label}</h3>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
                {gruppe.haltungen.map((h) => (
                  <li key={h.label}>
                    <button
                      type="button"
                      onClick={() => {
                        // Dieselbe Haltung noch einmal: Die Ansicht bleibt.
                        if (h !== aktuell) onPose(grundPose(h));
                        setOffen(false);
                        knopfRef.current?.focus();
                      }}
                      aria-pressed={h === aktuell}
                      className={cn(
                        "focus-ring state flex h-full w-full flex-col items-center gap-1.5 rounded-flaeche border p-2",
                        kachel(h === aktuell),
                      )}
                    >
                      <GlyphVorschau element={{ ...element, pose: grundPose(h) }} groesse={64} rand={0.08} />
                      <span className="type-body-small text-center text-on-surface">{h.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Dialog>
    </>
  );
}

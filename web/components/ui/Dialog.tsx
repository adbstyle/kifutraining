"use client";

import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/* M2 Dialog — modal, auf dem nativen <dialog>-Element (echter Fokus-Trap,
   Escape, ::backdrop-Scrim aus dem Browser). Die höchste Fläche der App
   (24dp): ein Dialog liegt über allem, also trägt er die hellste Stufe und
   den weichesten Schatten.

   In `actions` steht der Ausweg («Abbrechen», «Schliessen», «Verstanden»)
   immer als Secondary Button (`outlined`) — auch als einzige Aktion, kein
   Text-Knopf. Links im Inhalt (`variant="link"`) bleiben Primary, obwohl es auf 24dp knapp
   unter die 4.5:1 für Fliesstext fällt — Materials eigene Baseline hält es
   genauso, und ein eigener Farbton nur für Dialoge risse die Handlungsfarbe
   der App auseinander. Die Zahl steht nicht hier, sondern gerechnet im
   Styleguide (› Dialog & Snackbar), wo sie auch als bewusste Abweichung
   begründet ist.

   Escape schliesst nicht selbst, sondern meldet nur `onClose`: Ob der Dialog
   zugeht, bestimmt allein `open`. Sonst schloss der Browser ihn auch dann,
   wenn der Aufrufer gerade nicht schliessen wollte (etwa während einer
   Anfrage), und `open` blieb wahr — ein späteres Öffnen änderte nichts mehr.

   Breite: 28 rem für Rückfragen und kurze Formulare; `breit` (40 rem) für
   Formulare mit vielen Angaben wie die Termin-Dialoge (PO 2026-10-06). */
export function Dialog({
  open,
  onClose,
  title,
  children,
  actions,
  breit,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  actions?: ReactNode;
  /** Breiter Dialog (40 rem) für Formulare mit vielen Angaben. */
  breit?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Der Titel ist der Name des Dialogs: Die Vorlesehilfe nennt ihn beim
  // Öffnen, statt nur «Dialog» zu sagen.
  const titelId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={title ? titelId : undefined}
      // Nur die eigenen Ereignisse: React reicht `close` und `cancel` eines
      // darin geschachtelten Dialogs (etwa einer Rückfrage) an die äusseren
      // weiter, sonst schlösse Abbrechen oder Escape dort beide.
      // Das Ereignis kommt verzögert: Ist der Dialog inzwischen wieder offen,
      // gilt es dem früheren Schliessen und darf ihn nicht zuklappen.
      onClose={(e) => {
        if (e.target === ref.current && !ref.current.open) onClose();
      }}
      onCancel={(e) => {
        if (e.target !== ref.current) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={cn(
        // `--zeichen-grund`: der Ring eines `ZeichenPunkt` im Dialog.
        "m-auto rounded-dialog bg-elev-24 p-5 shadow-dp-24 [--zeichen-grund:var(--color-elev-24)]",
        breit ? "w-[min(40rem,calc(100vw-2rem))]" : "w-[min(28rem,calc(100vw-2rem))]",
        "backdrop:bg-scrim/60 backdrop:backdrop-blur-[2px]",
        className,
      )}
    >
      {title && (
        // Title Large wie der Name auf Übungsseite und Detail (PO 2026-10-05):
        // Ein Dialog ist ein Arbeitsschritt, kein Plakat.
        <h2 id={titelId} className="type-title-large mb-3 text-on-surface">
          {title}
        </h2>
      )}
      <div className="type-body-medium text-on-surface-mittel">{children}</div>
      {actions && (
        <div className="mt-5 flex flex-wrap justify-end gap-2">{actions}</div>
      )}
    </dialog>
  );
}

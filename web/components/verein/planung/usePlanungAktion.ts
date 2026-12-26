"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { PlanungAntwort } from "@/lib/actions/planung";

/** Eine Aktion aus einem Dialog der Kaderplanung: läuft, meldet einen Fehler im
 *  Dialog und lädt bei Erfolg die Seite nach. Ist die Seite überholt (`feld`
 *  «planung»), lädt sie ebenso nach; der Satz bleibt stehen. */
export function usePlanungAktion() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [fehler, setFehler] = useState<{ text: string; feld?: string } | null>(null);
  return {
    pending,
    fehler,
    setFehler,
    fuehreAus<T>(aktion: () => Promise<PlanungAntwort<T>>, beiErfolg: (wert: T) => void) {
      setFehler(null);
      startTransition(async () => {
        const r = await aktion();
        if (r.ok) beiErfolg(r.wert);
        else setFehler({ text: r.error, feld: r.feld });
        if (r.ok || r.feld === "planung") router.refresh();
      });
    },
  };
}

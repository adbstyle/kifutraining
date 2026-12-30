"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useSnackbar } from "@/components/layout/SnackbarKontext";
import type { PlanungAntwort } from "@/lib/actions/planung";

/** Eine Antwort, die auch sagen kann, dass keine kam: Ob die Änderung gilt, ist
 *  dann offen. */
export type SichereAntwort<T> = PlanungAntwort<T> | { ok: false; error: string; feld?: undefined; ohneAntwort: true };

export const OHNE_ANTWORT = "Der Server hat nicht geantwortet. Ob die Änderung gespeichert ist, ist offen. Die Seite lädt den Stand neu, sobald die Verbindung wieder da ist.";

/** Ruft eine Server Action auf und fängt, was sie wirft (Verbindung weg):
 *  Ungefangen risse es in einer Transition die ganze Seite mit. */
export async function sicher<T>(aktion: () => Promise<PlanungAntwort<T>>): Promise<SichereAntwort<T>> {
  try {
    return await aktion();
  } catch {
    return { ok: false, error: OHNE_ANTWORT, ohneAntwort: true };
  }
}

export const istOhneAntwort = (r: SichereAntwort<unknown>) => "ohneAntwort" in r;

/** Lehnt ab, wenn der Server nicht erreichbar ist oder 20 Sekunden schweigt. */
const erreiche = () => fetch("/favicon.ico", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(20_000) });

/** Wartet, bis der Server wieder erreichbar ist. Nötig vor `router.refresh()`:
 *  Ohne Verbindung wechselt Next.js sonst zur Fehlerseite des Browsers. */
export async function sobaldErreichbar(): Promise<void> {
  for (;;) {
    try {
      await erreiche();
      return;
    } catch {
      await new Promise((weiter) => setTimeout(weiter, 4000));
    }
  }
}

/** Zuteilungen vom Brett, die noch unterwegs sind oder deren Ergebnis noch kein
 *  Stand vom Server enthält. Überlebt das Verlassen des Bretts: «Zurück» im
 *  Browser zeigt die Seite aus dem Speicher, und nur so weiss das neue Brett,
 *  dass sie überholt ist. Lehnt nie ab. */
export const ausstehend: { kette: Promise<void> | null } = { kette: null };

/** Wartet, bis die Zuteilungen gespeichert sind. Dauert das, fragt es den Server
 *  selbst: `false`, wenn er nicht erreichbar ist (die Kette wartet dann beliebig
 *  lange auf die Verbindung). */
async function zuteilungenGespeichert(): Promise<boolean> {
  const { kette } = ausstehend;
  if (!kette) return true;
  const fertig = kette.then(() => true);
  for (;;) {
    if (await Promise.race([fertig, new Promise<false>((weiter) => setTimeout(() => weiter(false), 1000))])) return true;
    try {
      await Promise.race([fertig, erreiche()]);
    } catch {
      return false;
    }
  }
}

/** Eine Aktion aus einem Dialog der Kaderplanung: läuft, sobald die Zuteilungen
 *  vom Brett gespeichert sind (sonst überholte sie diese: Ein entferntes Team
 *  liesse sie scheitern, und einer Kopie fehlten sie), meldet einen Fehler im
 *  Dialog und lädt bei Erfolg die Seite nach. Ist die Seite überholt (`feld`
 *  «planung»), lädt sie ebenso nach; der Satz bleibt stehen. Blieb die Antwort
 *  aus, schliesst der Dialog: Ein zweiter Versuch legte sonst womöglich doppelt
 *  an, was schon gespeichert ist. */
export function usePlanungAktion(onClose: () => void) {
  const melde = useSnackbar();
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
        if (!(await zuteilungenGespeichert())) {
          setFehler({ text: "Keine Verbindung zum Server. Versuche es noch einmal, sobald sie wieder da ist." });
          return;
        }
        const r = await sicher(aktion);
        if (istOhneAntwort(r)) {
          onClose();
          melde(OHNE_ANTWORT);
          void sobaldErreichbar().then(() => router.refresh());
          return;
        }
        if (r.ok) beiErfolg(r.wert);
        else setFehler({ text: r.error, feld: r.feld });
        if (r.ok || r.feld === "planung") router.refresh();
      });
    },
  };
}

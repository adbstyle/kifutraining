"use client";

import { useRouter } from "next/navigation";
import { Select } from "@/components/ui";
import { PLANUNG_PFAD, type PlanOption } from "@/lib/planung";

/** Welche zwei Optionen verglichen werden; die Wahl steht in der Adresse. */
export function VergleichWahl({ optionen, a, b }: { optionen: PlanOption[]; a: string; b: string }) {
  const router = useRouter();
  const geh = (x: string, y: string) => router.replace(`${PLANUNG_PFAD}/vergleich?a=${x}&b=${y}`, { scroll: false });
  // Dieselbe Option auf beiden Seiten vergleicht nichts: Dann tauschen sie.
  const feld = (label: string, wert: string, andere: string, setze: (neu: string, sonst: string) => void) => (
    <Select
      className="min-w-0 grow basis-56"
      label={label}
      options={optionen.map((o) => ({ value: o.id, label: o.name }))}
      value={wert}
      onChange={(neu) => setze(neu, neu === andere ? wert : andere)}
    />
  );
  return (
    <div className="flex max-w-2xl flex-wrap gap-3">
      {feld("Diese Option", a, b, (neu, sonst) => geh(neu, sonst))}
      {feld("mit dieser vergleichen", b, a, (neu, sonst) => geh(sonst, neu))}
    </div>
  );
}

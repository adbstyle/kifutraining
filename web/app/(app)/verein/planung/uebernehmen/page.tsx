import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Seitenrahmen } from "@/components/layout/Seitenrahmen";
import { Uebernehmen } from "@/components/verein/planung/Uebernehmen";
import { ladePlanung, ladeVorschau } from "@/lib/kern/planung";
import { PLANUNG_PFAD } from "@/lib/planung";
import { getMeinVereinOderWurf } from "@/lib/queries/verein";
import { createClient } from "@/lib/supabase/server";
import { VEREIN_SEITEN } from "@/lib/verein";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Option übernehmen - KiFu", robots: { index: false } };

/* Vor dem Übernehmen (#739): was sich an den Teams des Vereins ändert, was dabei
   verloren geht und was im Weg steht. Nur für die Vereinsverwaltung. */
export default async function PlanungUebernehmenSeite({ searchParams }: { searchParams: Promise<{ option?: string | string[] }> }) {
  const supabase = await createClient();
  const [{ data }, verein, sp] = await Promise.all([supabase.auth.getUser(), getMeinVereinOderWurf(), searchParams]);
  if (!data.user) redirect("/login");
  if (!verein) redirect("/teams");
  const wunsch = typeof sp.option === "string" ? sp.option : "";
  const p = await ladePlanung(supabase, { vereinId: verein.id, optionen: [wunsch] });
  if (!p.ok) throw new Error(p.meldung);
  const option = p.wert.planung?.optionen.find((o) => o.id === wunsch);
  if (p.wert.rolle !== "verwaltung" || !option) redirect(PLANUNG_PFAD);
  const v = await ladeVorschau(supabase, verein.id, option.id);
  if (!v.ok) {
    if (v.art === "nicht_gefunden") redirect(PLANUNG_PFAD);
    throw new Error(v.meldung);
  }
  return (
    <Seitenrahmen
      breite="4xl"
      krumen={[{ label: verein.name }, { label: VEREIN_SEITEN.planung, href: `${PLANUNG_PFAD}?option=${option.id}` }, { label: `${option.name} übernehmen` }]}
    >
      <h1 className="sr-only">{option.name} übernehmen</h1>
      <Uebernehmen vereinId={verein.id} option={option} vorschau={v.wert} />
    </Seitenrahmen>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SquareKanban } from "lucide-react";
import { Leerzustand } from "@/components/ui";
import { VereinSeite } from "@/components/verein/VereinSeite";
import { PlanungAnlegen } from "@/components/verein/planung/PlanungAnlegen";
import { PlanungBoard } from "@/components/verein/planung/PlanungBoard";
import { OptionenTabs, PlanungAktionen } from "@/components/verein/planung/PlanungKopf";
import { ladePlanung } from "@/lib/kern/planung";
import { saisonAuswahl } from "@/lib/planung";
import { getMeinVereinOderWurf } from "@/lib/queries/verein";
import { createClient } from "@/lib/supabase/server";
import { VEREIN_SEITEN } from "@/lib/verein";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Kaderplanung - KiFu", robots: { index: false } };

/* Die Kaderplanung des Vereins (Epic #731). Was die Person sieht, entscheidet
   die Datenebene: die Verwaltung und Bearbeitende alles, die übrigen
   Trainer:innen freigegebene Optionen. Ohne eine solche steht für sie dasselbe
   da, ob es eine Planung gibt oder nicht. */
export default async function KaderplanungSeite({ searchParams }: { searchParams: Promise<{ option?: string | string[] }> }) {
  const supabase = await createClient();
  const [{ data }, verein, sp] = await Promise.all([supabase.auth.getUser(), getMeinVereinOderWurf(), searchParams]);
  if (!data.user) redirect("/login");
  if (!verein) redirect("/teams");
  const wunsch = typeof sp.option === "string" ? sp.option : "";
  const r = await ladePlanung(supabase, { vereinId: verein.id, optionen: [wunsch] });
  if (!r.ok) throw new Error(r.meldung);
  const { planung, rolle } = r.wert;

  if (!planung)
    return (
      <VereinSeite vereinName={verein.name} seite={VEREIN_SEITEN.planung}>
        <div className="mt-6">
          {rolle === "verwaltung" ? (
            <Leerzustand icon={SquareKanban} titel="Noch keine Planung" aktion={<PlanungAnlegen vereinId={verein.id} saisons={saisonAuswahl(new Date())} />}>
              Beginne mit allen heutigen Teams und teile für die nächste Saison um, in einer oder mehreren Optionen. An den heutigen Teams ändert sich nichts, bis du eine Option übernimmst.
            </Leerzustand>
          ) : (
            <Leerzustand icon={SquareKanban} titel="Hier gibt es noch nichts zu sehen">
              Sobald die Vereinsverwaltung eine Option für die Trainer:innen freigibt, steht sie hier.
            </Leerzustand>
          )}
        </div>
      </VereinSeite>
    );

  const option = planung.details[0].id;
  const jahr = new Date().getFullYear();
  return (
    <VereinSeite
      vereinName={verein.name}
      seite={VEREIN_SEITEN.planung}
      aktionen={<PlanungAktionen key={option} planung={planung} option={option} vereinId={verein.id} saisons={saisonAuswahl(new Date(), planung.saison)} />}
    >
      <OptionenTabs key={`tabs-${option}`} planung={planung} option={option} vereinId={verein.id} />
      <PlanungBoard key={option} planung={planung} option={option} vereinId={verein.id} jahr={jahr} />
    </VereinSeite>
  );
}

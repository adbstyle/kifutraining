import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ButtonLink, Leerzustand, SecondaryLozenge } from "@/components/ui";
import { Seitenrahmen } from "@/components/layout/Seitenrahmen";
import { VergleichWahl } from "@/components/verein/planung/VergleichWahl";
import { ladePlanung } from "@/lib/kern/planung";
import { PLANUNG_PFAD, vergleiche, type Abweichung, type PlanPerson, type TeamVergleich } from "@/lib/planung";
import { getMeinVereinOderWurf } from "@/lib/queries/verein";
import { createClient } from "@/lib/supabase/server";
import { VEREIN_SEITEN } from "@/lib/verein";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Optionen vergleichen - KiFu", robots: { index: false } };

/* Zwei Optionen der Kaderplanung nebeneinander (#737 AK 5): je Team, wer und
   was nur in einer steht. Gleiche Teams sind am Ende nur aufgezählt. */
export default async function PlanungVergleichSeite({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createClient();
  const [{ data }, verein, sp] = await Promise.all([supabase.auth.getUser(), getMeinVereinOderWurf(), searchParams]);
  if (!data.user) redirect("/login");
  if (!verein) redirect("/teams");
  const wunsch = [sp.a, sp.b].map((x) => (typeof x === "string" ? x : ""));
  const erst = await ladePlanung(supabase, { vereinId: verein.id, optionen: wunsch });
  if (!erst.ok) throw new Error(erst.meldung);
  let planung = erst.wert.planung;
  if (!planung) redirect(PLANUNG_PFAD);
  const { optionen } = planung;
  const a = optionen.find((o) => o.id === wunsch[0]) ?? optionen[0];
  const b = optionen.find((o) => o.id === wunsch[1] && o.id !== a.id) ?? optionen.find((o) => o.id !== a.id);

  const rahmen = (inhalt: ReactNode) => (
    <Seitenrahmen
      breite="5xl"
      krumen={[{ label: verein.name }, { label: VEREIN_SEITEN.planung, href: `${PLANUNG_PFAD}?option=${a.id}` }, { label: "Vergleich" }]}
    >
      <h1 className="sr-only">Optionen der Kaderplanung vergleichen</h1>
      {inhalt}
    </Seitenrahmen>
  );
  if (!b)
    return rahmen(
      <div className="mt-6">
        <Leerzustand titel="Zum Vergleichen braucht es zwei Optionen" aktion={<ButtonLink href={PLANUNG_PFAD}>Zur Planung</ButtonLink>}>
          Im Moment ist nur eine Option sichtbar.
        </Leerzustand>
      </div>,
    );
  if (!planung.details.some((d) => d.id === a.id) || !planung.details.some((d) => d.id === b.id)) {
    const beide = await ladePlanung(supabase, { vereinId: verein.id, optionen: [a.id, b.id] });
    if (!beide.ok) throw new Error(beide.meldung);
    planung = beide.wert.planung ?? redirect(PLANUNG_PFAD);
  }
  const teams = (id: string) => planung.details.find((d) => d.id === id)?.teams ?? [];
  const personen = new Map(planung.personen.map((p) => [p.k, p]));
  const zeilen = vergleiche(teams(a.id), teams(b.id), (k) => personen.get(k)?.art === "trainer");
  const anders = zeilen.filter((z) => !z.gleich);
  const gleich = zeilen.filter((z) => z.gleich);

  return rahmen(
    <div className="mt-4 flex flex-col gap-4">
      <VergleichWahl optionen={optionen} a={a.id} b={b.id} />
      {anders.length === 0 && <p className="text-on-surface-mittel">Die beiden Optionen unterscheiden sich nicht.</p>}
      {anders.map((z) => (
        <TeamAbschnitt key={z.schluessel} z={z} a={a.name} b={b.name} personen={personen} />
      ))}
      {gleich.length > 0 && anders.length > 0 && (
        <p className="text-on-surface-mittel">Gleich in beiden Optionen: {gleich.map((z) => z.name).join(", ")}</p>
      )}
    </div>,
  );
}

function TeamAbschnitt({ z, a, b, personen }: { z: TeamVergleich; a: string; b: string; personen: Map<string, PlanPerson> }) {
  const name = (k: string) => {
    const p = personen.get(k);
    return p ? (p.jahrgang ? `${p.name} (${p.jahrgang})` : p.name) : "";
  };
  const seiten = (x: Abweichung) =>
    [
      { wo: a, ks: x.nurA },
      { wo: b, ks: x.nurB },
    ].filter((s) => s.ks.length > 0);
  const liste = (x: Abweichung) =>
    seiten(x).map((s) => (
      <p key={s.wo}>
        <span className="text-on-surface-mittel">Nur in {s.wo}:</span> {s.ks.map(name).join(", ")}
      </p>
    ));
  const leer = (x: Abweichung) => seiten(x).length === 0;
  const zeile = (titel: string, inhalt: ReactNode) => (
    <div className="grid gap-1 sm:grid-cols-[9rem_1fr]">
      <dt className="type-label-medium text-on-surface-mittel sm:pt-0.5">{titel}</dt>
      <dd className="type-body-medium min-w-0 break-words text-on-surface">{inhalt}</dd>
    </div>
  );
  return (
    <section className="rounded-flaeche bg-elev-01 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="type-title-medium text-on-surface">{z.name}</h2>
        {z.nur && <SecondaryLozenge appearance="discovery" className="max-w-full">{`nur in ${z.nur === "a" ? a : b}`}</SecondaryLozenge>}
      </div>
      <dl className="mt-2 flex flex-col gap-3">
        {z.angaben.length > 0 && zeile("Angaben", z.angaben.map((s) => <p key={s}>{s}</p>))}
        {!leer(z.trainer) && zeile("Trainer:innen", liste(z.trainer))}
        {!leer(z.spieler) && zeile("Spieler:innen", liste(z.spieler))}
        {z.kader.map((k) => (
          <div key={`${k.nur ?? ""}${k.name}`}>
            {zeile(
              `Kader ${k.name}`,
              <>
                {k.nur && <p>Diesen Kader gibt es nur in {k.nur === "a" ? a : b}.</p>}
                {k.frueher && <p>Heisst in {a} «{k.frueher}».</p>}
                {liste(k.personen)}
              </>,
            )}
          </div>
        ))}
        {z.nur && leer(z.trainer) && leer(z.spieler) && <p className="text-on-surface-mittel">Noch ohne Besetzung.</p>}
      </dl>
    </section>
  );
}

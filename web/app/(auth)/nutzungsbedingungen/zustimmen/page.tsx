import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button, ButtonLink, Card } from "@/components/ui";
import { signOut } from "@/lib/actions/auth";
import { NUTZUNG_ZUSTIMMEN_PFAD, hatNutzungZugestimmt } from "@/lib/rechtliches";
import { createClient } from "@/lib/supabase/server";
import { loginAdresse, sichererRuecksprung } from "@/lib/weiterleitung";
import { ZustimmenForm } from "./ZustimmenForm";

export const metadata: Metadata = {
  title: "Nutzungsbedingungen zustimmen - KiFu",
  robots: { index: false },
};

/* Für Konten, die der geltenden Fassung noch nicht zugestimmt haben; die
   Middleware schickt sie hierher (`brauchtZustimmung`). Wer nicht zustimmen
   will, kann sein Konto trotzdem löschen. */
export default async function NutzungZustimmenSeite({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string | string[] }>;
}) {
  const ziel = sichererRuecksprung((await searchParams).redirect);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(loginAdresse(NUTZUNG_ZUSTIMMEN_PFAD, ""));
  if (hatNutzungZugestimmt(user)) redirect(ziel);

  return (
    <>
      <header className="mb-8">
        <p className="type-label-medium text-primary">KiFu</p>
        <h1 className="type-headline-large mt-1 text-on-surface">Nutzungsbedingungen</h1>
        <p className="type-body-medium mt-2 text-on-surface-mittel">
          KiFu hat neue Nutzungsbedingungen. Sie regeln, was du von KiFu erwarten kannst und was wir von dir
          erwarten. Stimme ihnen zu, dann geht es weiter.
        </p>
      </header>
      <Card className="p-6">
        <ZustimmenForm ziel={ziel} />
      </Card>
      <section className="mt-6">
        <h2 className="type-title-small text-on-surface">Du bist nicht einverstanden?</h2>
        <p className="type-body-medium mt-1 text-on-surface-mittel">
          Dann kannst du KiFu nicht weiter nutzen, aber dein Konto löschen. Bis dahin bleibt alles gespeichert.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
          <ButtonLink href="/konto/daten" variant="link">
            Zu «Daten und Konto»
          </ButtonLink>
          <form action={signOut}>
            <Button type="submit" variant="link">
              Abmelden
            </Button>
          </form>
        </div>
      </section>
    </>
  );
}

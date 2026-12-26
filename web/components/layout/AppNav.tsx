import { cookies, headers } from "next/headers";
import { createClient, getUserImRequest } from "@/lib/supabase/server";
import { PFAD_HEADER } from "@/lib/pfad";
import { APP_VERSION } from "@/lib/version";
import { getAnzeigenameFuer } from "@/lib/queries/profil";
import { getMeineTeamsImRequest } from "@/lib/queries/teams";
import { getTrainingNavKontext } from "@/lib/queries/trainings";
import { getMeinVerein } from "@/lib/queries/verein";
import { BEREICH_COOKIE } from "@/lib/bereich";
import { nachTeamname } from "@/lib/spieler";
import { AppNavClient } from "./AppNavClient";

/** Ein geöffnetes Training in der Adresse: `/training/<uuid>` und alles
 *  darunter (Ansehen, Bearbeiten, Durchführen, Fassung, Diagramm). */
const TRAINING_PFAD = /^\/training\/([0-9a-f-]{36})(\/|$)/i;

/* App-Chrome: die Seitenleiste. Server-Komponente — liest die Session, die
   eigenen Teams und den Verein (der Bereich-Wechsler), den gemerkten Bereich
   (Cookie) und den Anzeigenamen (Konto-Karte). Scheitert die Vereinslage,
   zeigt der Wechsler nur die eigenen Teams (protokolliert in `getMeinVerein`);
   Aktiv-Zustand und Drawer übernimmt der Client-Teil.

   Ein Team-Training liegt zwar unter `/training/…`, gehört aber in den
   Team-Bereich (#156). Ob das der Fall ist, steht am Training und nicht in
   der Adresse — die Zugehörigkeit wird deshalb hier nachgeschlagen. Den Pfad
   liefert die Middleware als Request-Header; `headers()` macht das Layout
   dynamisch, was es durch `auth.getUser()` (liest Cookies) ohnehin schon ist.

   Das gilt nur für den Erstaufbau: Bei einer Client-Navigation rendert Next.js
   das `(app)`-Layout nicht neu, der Wert von hier bliebe also stehen. Für den
   Weg danach meldet das Layout unter `/training/[id]` den Kontext nach —
   siehe `TeamKontext`. Teams und Name werden mit jeder Server Action neu
   gelesen, die `revalidatePath` ruft. */
export async function AppNav() {
  const [supabase, user] = await Promise.all([createClient(), getUserImRequest()]);

  const pfad = (await headers()).get(PFAD_HEADER) ?? "";
  const trainingId = pfad.match(TRAINING_PFAD)?.[1];

  // Nur angemeldet nötig: Teams sieht nur, wer Mitglied ist. Ohne Recht am
  // Training liefert die RLS `null` — die Navigation verrät dann nichts.
  // Scheitert eine der Abfragen, fehlt nur ihr Teil der Leiste, nicht die Seite.
  const [kontext, teams, name, verein] = user
    ? await Promise.all([
        trainingId ? getTrainingNavKontext(trainingId) : null,
        getMeineTeamsImRequest()
          .then((teams) => teams.map(({ id, name }) => ({ id, name })))
          .catch(() => []),
        getAnzeigenameFuer(supabase, user.id).catch(() => null),
        getMeinVerein(),
      ])
    : [null, [], null, null];
  const gemerkt = (await cookies()).get(BEREICH_COOKIE)?.value;

  return (
    <AppNavClient
      konto={
        user
          ? {
              // Ohne Namen (Abfrage gescheitert) der Teil vor dem @.
              name: name ?? user.email?.split("@")[0] ?? "Konto",
              email: user.email,
            }
          : null
      }
      teams={[...teams].sort((a, b) => nachTeamname(a.name, b.name))}
      verein={verein ? { name: verein.name, istVerwaltung: verein.istVerwaltung, planung: verein.planung } : null}
      gemerkt={gemerkt ?? null}
      teamImTraining={kontext?.team?.id ?? null}
      version={APP_VERSION}
    />
  );
}

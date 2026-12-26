"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink, Dialog, SecondaryLozenge, SectionMessage } from "@/components/ui";
import { uebernimmOptionAktion } from "@/lib/actions/planung";
import { datumKurz } from "@/lib/zeit";
import {
  PLANUNG_PFAD,
  hindernisText,
  personText,
  spielerZahl,
  unterschiedLeer,
  type PersonKurz,
  type PlanOption,
  type Unterschied,
  type Vorschau,
  type VorschauTeam,
} from "@/lib/planung";

/* Die Folgen des Übernehmens und die Bestätigung (#739). Übernommen wird genau
   der gezeigte Stand (`stand`): Hat sich seither etwas geändert, geschieht
   nichts, und die Seite zeigt die neuen Folgen. */
export function Uebernehmen({ vereinId, option, vorschau }: { vereinId: string; option: PlanOption; vorschau: Vorschau }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [fragt, setFragt] = useState(false);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [fertig, setFertig] = useState(false);
  const zurueck = `${PLANUNG_PFAD}?option=${option.id}`;

  if (fertig)
    return (
      <div className="mt-6 flex flex-col gap-4">
        <SectionMessage appearance="success">
          {option.name} ist übernommen. Die Teams des Vereins haben jetzt die geplante Besetzung. Benachrichtigt wurde niemand.
        </SectionMessage>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/verein">Zu den Teams</ButtonLink>
          <ButtonLink href={zurueck} variant="outlined">
            Zur Planung
          </ButtonLink>
        </div>
      </div>
    );

  const gesperrt = vorschau.hindernisse.length > 0;
  const nenne = (ps: PersonKurz[]) => ps.map(personText).join(", ");
  const meldungen = vorschau.teams.reduce((s, t) => s + (t.meldungen ?? 0), 0);
  const ohne = vorschau.termine_ohne ?? [];
  const verlassen = vorschau.verlassen ?? [];
  const entfaellt = vorschau.spielerzahl_entfaellt ?? 0;

  function uebernimm() {
    setMeldung(null);
    startTransition(async () => {
      const r = await uebernimmOptionAktion(vereinId, option.id, vorschau.stand);
      setFragt(false);
      if (r.ok && r.wert.status === "uebernommen") return setFertig(true);
      setMeldung(r.ok ? "Inzwischen hat sich etwas geändert. Es ist nichts übernommen. Unten stehen die neuen Folgen." : r.error);
      router.refresh();
    });
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      {meldung && <SectionMessage appearance="error">{meldung}</SectionMessage>}
      {gesperrt ? (
        <SectionMessage appearance="error">
          <p>{option.name} lässt sich noch nicht übernehmen:</p>
          <ul className="mt-1 list-disc pl-5">
            {vorschau.hindernisse.map((h, i) => (
              <li key={i}>{hindernisText(h)}</li>
            ))}
          </ul>
        </SectionMessage>
      ) : (
        <p className="text-on-surface-mittel">
          Das geschieht, wenn du {option.name} übernimmst. Termine und Team-Trainings bleiben, nicht geplante Teams ändern sich nicht. Rückgängig
          machen lässt es sich nicht.
        </p>
      )}

      {!gesperrt && (meldungen > 0 || ohne.length > 0 || verlassen.length > 0 || entfaellt > 0) && (
        <SectionMessage appearance="warning">
          <p className="type-title-small">Das geht verloren</p>
          <ul className="mt-1 list-disc pl-5">
            {meldungen > 0 && (
              <li>
                {meldungen === 1 ? "1 Meldung zu einem künftigen Termin verfällt" : `${meldungen} Meldungen zu künftigen Terminen verfallen`} (
                {vorschau.teams.filter((t) => t.meldungen).map((t) => `${t.name}: ${t.meldungen}`).join(", ")}).
              </li>
            )}
            {ohne.length > 0 && (
              <li>
                {ohne.length === 1 ? "1 Termin steht" : `${ohne.length} Termine stehen`} danach ohne verantwortliche Trainer:in da:
                <ul className="list-disc pl-5">
                  {ohne.map((t, i) => (
                    <li key={i}>
                      {t.team}, {datumKurz(t.datum)}, {t.beginn} Uhr, {t.art === "spiel" ? (t.bezeichnung ? `Spiel «${t.bezeichnung}»` : "Spiel") : "Training"}
                    </li>
                  ))}
                </ul>
              </li>
            )}
            {verlassen.length > 0 && (
              <li>
                {nenne(verlassen)} {verlassen.length === 1 ? "gehört" : "gehören"} dem Verein danach nicht mehr an.
              </li>
            )}
            {entfaellt > 0 && (
              <li>
                Bei {entfaellt === 1 ? "1 Termin" : `${entfaellt} Terminen`} entfällt die erwartete Spielerzahl, weil das Team jetzt Spieler:innen führt.
              </li>
            )}
          </ul>
        </SectionMessage>
      )}

      {vorschau.teams.map((t, i) => (
        <TeamFolgen key={i} t={t} />
      ))}

      <div className="flex flex-wrap gap-2">
        {!gesperrt && (
          <Button onClick={() => setFragt(true)} disabled={pending} aria-haspopup="dialog">
            Option übernehmen
          </Button>
        )}
        <ButtonLink href={zurueck} variant="outlined">
          Zurück zur Planung
        </ButtonLink>
      </div>

      <Dialog
        open={fragt}
        onClose={() => !pending && setFragt(false)}
        title={`${option.name} jetzt übernehmen?`}
        actions={
          <>
            <Button variant="outlined" onClick={() => setFragt(false)} disabled={pending}>
              Abbrechen
            </Button>
            <Button onClick={uebernimm} disabled={pending}>
              Jetzt übernehmen
            </Button>
          </>
        }
      >
        <p>
          {vorschau.teams.length === 1 ? "Das geplante Team erhält" : `Die ${vorschau.teams.length} geplanten Teams erhalten`} sofort die Besetzung aus{" "}
          {option.name}. Das lässt sich nicht rückgängig machen.
        </p>
      </Dialog>
    </div>
  );
}

function TeamFolgen({ t }: { t: VorschauTeam }) {
  const u = t.unterschied;
  const bleiben = t.kader_bleiben ?? [];
  const endet = t.schnuppern_endet ?? [];
  // Bestehende Kader ausserhalb der Option verlieren nur, wer aus dem Team
  // fällt; das steht schon dort.
  const kader = (u?.kader_geaendert ?? []).filter((k) => !bleiben.includes(k.name));
  const nichts = !!u && unterschiedLeer({ ...u, kader_geaendert: kader });
  return (
    <section className="rounded-flaeche bg-elev-01 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="type-title-medium text-on-surface">{t.name}</h2>
        {t.neu && <SecondaryLozenge appearance="success">neues Team</SecondaryLozenge>}
        {nichts && <SecondaryLozenge>unverändert</SecondaryLozenge>}
        {u && (
          <span className="type-body-small text-on-surface-mittel">
            Danach {spielerZahl(t.spieler ?? 0)} und {t.trainer} Trainer:in{t.trainer === 1 ? "" : "nen"}
          </span>
        )}
      </div>
      <dl className="mt-2 flex flex-col gap-2">
        {u?.name && !t.neu && <Zeile titel="Neuer Name">{t.name} statt {u.name}</Zeile>}
        {u && <Aenderungen u={{ ...u, kader_geaendert: kader }} />}
        {endet.length > 0 && <Zeile titel="Schnuppern endet">{endet.map(personText).join(", ")}</Zeile>}
        {bleiben.length > 0 && <Zeile titel="Kader bleiben">{bleiben.join(", ")} (nicht in der Option, bleiben daneben bestehen)</Zeile>}
        {t.nicht_uebernommen.length > 0 && (
          <Zeile titel="Nicht übernommen">
            {t.nicht_uebernommen
              .map((p) => `${p.name} (${p.grund === "hoert_auf" ? "hört auf" : p.art === "spieler" ? "nicht erfasst" : "gesucht"})`)
              .join(", ")}
          </Zeile>
        )}
      </dl>
      {t.geaendert && (
        <div className="mt-3 border-t border-linie pt-3">
          <h3 className="type-title-small text-on-surface">Ausserhalb der Planung geändert</h3>
          <p className="type-body-small text-on-surface-mittel">Seit die Besetzung in die Planung kam oder zuletzt übernommen wurde. Übernommen wird, was in der Option steht.</p>
          <dl className="mt-2 flex flex-col gap-2">
            {t.geaendert.name && <Zeile titel="Name">Hiess «{t.geaendert.name}»</Zeile>}
            <Aenderungen u={t.geaendert} />
          </dl>
        </div>
      )}
    </section>
  );
}

function Aenderungen({ u }: { u: Unterschied }) {
  const geloescht = (n: number) => (n > 0 ? [`${n} gelöscht`] : []);
  const zeilen: [string, string[]][] = [
    ["Spieler:innen dazu", u.spieler_dazu.map(personText)],
    ["Spieler:innen weg", [...u.spieler_weg.map(personText), ...geloescht(u.spieler_geloescht)]],
    ["Trainer:innen dazu", u.trainer_dazu.map(personText)],
    ["Trainer:innen weg", [...u.trainer_weg.map(personText), ...geloescht(u.trainer_geloescht)]],
    ["Kader dazu", u.kader_dazu.map((k) => (k.spieler.length > 0 ? `${k.name} (${k.spieler.map((p) => p.name).join(", ")})` : k.name))],
    ["Kader weg", u.kader_weg],
  ];
  return (
    <>
      {zeilen.map(([titel, werte]) => werte.length > 0 && <Zeile key={titel} titel={titel}>{werte.join(", ")}</Zeile>)}
      {u.kader_geaendert.map((k) => (
        <Zeile key={k.name} titel={`Kader ${k.name}`}>
          {[
            k.vorher && `heisst neu so (bisher «${k.vorher}»)`,
            k.dazu.length > 0 && `dazu ${k.dazu.map((p) => p.name).join(", ")}`,
            k.weg.length > 0 && `weg ${k.weg.map((p) => p.name).join(", ")}`,
          ]
            .filter(Boolean)
            .join("; ")}
        </Zeile>
      ))}
    </>
  );
}

function Zeile({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[11rem_1fr]">
      <dt className="type-label-medium text-on-surface-mittel sm:pt-0.5">{titel}</dt>
      <dd className="type-body-medium min-w-0 break-words text-on-surface">{children}</dd>
    </div>
  );
}

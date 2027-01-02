"use client";

import { useState } from "react";
import { Button, Dialog, Select, Switch } from "@/components/ui";
import { personenZahl, type Auswahl, type Ort, type PlanPerson, type PlanTeam, type Zuteilart } from "@/lib/planung";

const trenner = "|";

/** Zuteilen ohne Ziehen: für eine Person («⋯») oder die ganze Auswahl. Bei
 *  einer Person dazu, was sie sonst betrifft: «hört auf», bei Platzhaltern ihre
 *  Angaben und das Entfernen. */
export function ZuteilenDialog({
  auswahl,
  person,
  hinweise,
  teams,
  onClose,
  onZuteilen,
  onHerausnehmen,
  onAusKader,
  onHoertAuf,
  onAngaben,
  onEntfernen,
}: {
  auswahl: Auswahl[];
  /** Gesetzt, wenn es um genau eine Person geht. */
  person: PlanPerson | null;
  /** Was die Zeile am Brett nur beim Überfahren zeigt: weitere Kader, E-Mail. */
  hinweise?: string;
  teams: PlanTeam[];
  onClose: () => void;
  onZuteilen: (ziel: Ort, art: Zuteilart) => void;
  onHerausnehmen: () => void;
  onAusKader: () => void;
  onHoertAuf: (hoertAuf: boolean) => void;
  onAngaben: () => void;
  onEntfernen: () => void;
}) {
  const [ziel, setZiel] = useState("");
  const mitSpieler = auswahl.some((a) => a.art === "spieler");
  const zugeteilt = auswahl.some((a) => a.von);
  const von = person ? auswahl[0].von : null;
  const team = von && teams.find((t) => t.id === von.team);
  const kader = von?.kader ? team?.kader.find((k) => k.id === von.kader) : undefined;

  const optionen = teams.flatMap((t) =>
    mitSpieler && t.kader.length > 0
      ? [
          { value: `${t.id}${trenner}`, label: `${t.name}, ohne Kader`, group: t.name },
          ...t.kader.map((k) => ({ value: `${t.id}${trenner}${k.id}`, label: `${t.name}, Kader ${k.name}`, group: t.name })),
        ]
      : [{ value: `${t.id}${trenner}`, label: t.name, group: t.name }],
  );
  const gewaehlt: Ort | null = ziel ? { team: ziel.split(trenner)[0], kader: ziel.split(trenner)[1] || null } : null;

  return (
    <Dialog
      open
      onClose={onClose}
      title={person ? person.name : `${personenZahl(auswahl.length)} zuteilen`}
      actions={
        <Button type="button" variant="outlined" onClick={onClose}>
          Schliessen
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {hinweise && <p className="break-words text-on-surface-mittel">{hinweise}</p>}
        {teams.length === 0 ? (
          <p>Nimm zuerst ein Team in die Option auf.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <Select label="Ziel" options={optionen} value={ziel} onChange={setZiel} />
            <div className="flex flex-wrap gap-2">
              {zugeteilt && (
                <Button type="button" disabled={!gewaehlt} onClick={() => gewaehlt && onZuteilen(gewaehlt, "verschieben")}>
                  Verschieben
                </Button>
              )}
              <Button type="button" variant={zugeteilt ? "outlined" : "filled"} disabled={!gewaehlt} onClick={() => gewaehlt && onZuteilen(gewaehlt, "dazu")}>
                {zugeteilt ? "Zusätzlich zuteilen" : "Zuteilen"}
              </Button>
            </div>
          </div>
        )}
        {team && (
          <div className="flex flex-wrap gap-2 border-t border-linie pt-4">
            <Button type="button" variant="outlined" onClick={onHerausnehmen}>
              Aus {team.name} herausnehmen
            </Button>
            {kader && (
              <Button type="button" variant="outlined" onClick={onAusKader}>
                Aus Kader {kader.name} nehmen
              </Button>
            )}
          </div>
        )}
        {person && !person.platzhalter && (
          <label className="flex min-h-9 items-center justify-between gap-3 border-t border-linie pt-4">
            <span>
              <span className="block text-on-surface">Hört auf</span>
              <span className="type-body-small">Gilt in allen Optionen. Die Zuteilungen bleiben stehen.</span>
            </span>
            <Switch checked={person.hoertAuf} onChange={(e) => onHoertAuf(e.target.checked)} />
          </label>
        )}
        {person?.platzhalter && (
          <div className="flex flex-wrap gap-2 border-t border-linie pt-4">
            <Button type="button" variant="outlined" onClick={onAngaben}>
              Angaben ändern
            </Button>
            <Button type="button" variant="dangerOutlined" onClick={onEntfernen}>
              Aus der ganzen Planung entfernen
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

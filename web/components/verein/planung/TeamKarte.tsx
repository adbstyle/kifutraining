"use client";

import { memo, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Checkbox, KategorieLozenge, Lozenge, OverflowMenu, SecondaryLozenge, type MenuItemDef } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PLANUNG_KADER_MAX, jahrgaengeText, jahrgangPasst, kategorieText, ohneKader, spielerZahl, type Ort, type PlanKader, type PlanPerson, type PlanTeam } from "@/lib/planung";
import type { KategorieSlug } from "@/lib/vocab";
import { PersonZeile, type ZeilenAktionen } from "./PersonZeile";

const ZIEL = "outline-2 -outline-offset-2 outline-dashed outline-primary bg-primary/10";

/** Eine Fläche, auf die sich Gezogenes fallen lässt. `nimmt` fragt beim Ziehen,
 *  ob hier etwas geschieht; nur dann hebt sie sich hervor. */
export function Ablage({
  nimmt,
  onAblegen,
  className,
  children,
  ...rest
}: {
  nimmt: () => boolean;
  onAblegen: () => void;
  className?: string;
  children: ReactNode;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "className">) {
  const [ueber, setUeber] = useState(false);
  return (
    <div
      {...rest}
      onDragOver={(e: DragEvent) => {
        // Eine Ablage darin (Kader im Team) hat schon angenommen: Nur sie hebt
        // sich hervor.
        const hier = !e.isDefaultPrevented() && nimmt();
        if (hier) e.preventDefault();
        if (ueber !== hier) setUeber(hier);
      }}
      onDragLeave={(e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setUeber(false);
      }}
      onDrop={(e: DragEvent) => {
        setUeber(false);
        if (e.isDefaultPrevented() || !nimmt()) return;
        e.preventDefault();
        onAblegen();
      }}
      className={cn(className, ueber && ZIEL)}
    >
      {children}
    </div>
  );
}

/** Ein Vorkommen einer Person am Brett: dieselbe Person kann in mehreren Teams
 *  und Kadern stehen und wird je Ort ausgewählt. */
export const ortSchluessel = (k: string, team: string | null, kader: string | null) => `${k}|${team ?? ""}|${kader ?? ""}`;

export type Sicht = {
  personen: Map<string, PlanPerson>;
  zeigt: (k: string) => boolean;
  gefiltert: boolean;
  /** Steht die Art überhaupt zur Anzeige (Filter «Personen»)? */
  spieler: boolean;
  trainer: boolean;
  /** «auch in Eb · heute in Fa» für eine Person an einem Ort. */
  auch: (k: string, team: string | null, kader: string | null) => string;
  aktionen: ZeilenAktionen | null;
};

export function Personenliste({
  schluessel,
  team,
  kader,
  planTeam,
  sicht,
  wahl,
  leer,
  label,
}: {
  schluessel: string[];
  team: string | null;
  kader: string | null;
  planTeam?: PlanTeam;
  sicht: Sicht;
  /** Die ausgewählten Vorkommen als eine Zeichenkette (`ortSchluessel` je
   *  Zeile): Als einfacher Wert bleibt sie für unbeteiligte Teams gleich, und
   *  `memo` lässt deren Karten stehen. */
  wahl: string;
  leer: string;
  label: string;
}) {
  const gewaehlt = useMemo(() => new Set(wahl.split("\n")), [wahl]);
  const sichtbar = schluessel.filter(sicht.zeigt);
  if (sichtbar.length === 0)
    return <p className="type-body-small px-1 py-1 text-on-surface-mittel">{sicht.gefiltert && schluessel.length > 0 ? "Niemand passt zum Filter." : leer}</p>;
  const zahl = sichtbar.filter((k) => gewaehlt.has(ortSchluessel(k, team, kader))).length;
  const alle = zahl === sichtbar.length;
  return (
    <>
      {/* Wählt, was die Liste gerade zeigt, bei aktivem Filter also nur die
          Treffer. Bei einer einzigen Person wäre es ein zweites Kästchen für
          dasselbe. */}
      {sicht.aktionen && sichtbar.length > 1 && (
        <div className="flex items-center gap-2 px-1">
          <span aria-hidden className="w-4 shrink-0 pointer-coarse:hidden" />
          <Checkbox
            label={<span className="text-on-surface-mittel">Alle auswählen</span>}
            aria-label={`Alle auswählen: ${label}`}
            className="gap-2"
            checked={alle}
            teilweise={zahl > 0 && !alle}
            onChange={() =>
              sicht.aktionen?.waehleAlle(
                sichtbar.map((k) => ({ k, art: sicht.personen.get(k)!.art, von: team ? { team, kader } : null })),
                !alle,
              )
            }
          />
        </div>
      )}
      <ul aria-label={label} className="flex flex-col">
        {sichtbar.map((k) => {
          const p = sicht.personen.get(k)!;
          return (
            <PersonZeile
              key={k}
              person={p}
              team={team}
              kader={kader}
              auch={sicht.auch(k, team, kader)}
              passt={planTeam ? jahrgangPasst(p, planTeam) : true}
              gewaehlt={gewaehlt.has(ortSchluessel(k, team, kader))}
              aktionen={sicht.aktionen}
            />
          );
        })}
      </ul>
    </>
  );
}

export function PlanKategorie({ k }: { k: string }) {
  return k.startsWith("FF-") ? <Lozenge title={kategorieText(k)}>{k}</Lozenge> : <KategorieLozenge k={k as KategorieSlug} />;
}

export type TeamAktionen = {
  bearbeite: (t: PlanTeam) => void;
  entferne: (t: PlanTeam) => void;
  verschiebe: (t: PlanTeam, richtung: -1 | 1) => void;
  neuerKader: (t: PlanTeam) => void;
  benenneKader: (k: PlanKader) => void;
  entferneKader: (t: PlanTeam, k: PlanKader) => void;
  zieheTeam: (t: PlanTeam) => void;
  losgelassen: () => void;
  /** Nimmt diese Stelle, was gerade gezogen wird? */
  nimmt: () => boolean;
  legeAb: (ziel: Ort) => void;
};

function Zwischentitel({ children, zahl, rechts }: { children: ReactNode; zahl: number; rechts?: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center gap-2">
      <h4 className="type-title-small min-w-0 break-words text-on-surface">{children}</h4>
      <Badge>{zahl}</Badge>
      {rechts && <div className="ml-auto">{rechts}</div>}
    </div>
  );
}

/* Ein geplantes Team am Brett: Kopf mit Angaben, Trainer:innen, dann die
   Spieler:innen. Mit Kadern stehen diese nebeneinander, danach wer in keinem
   ist; ab zwei Kadern ist es ein Pooltraining (#735 AK 9). */
export const TeamKarte = memo(function TeamKarte({
  team,
  platz,
  anzahl,
  sicht,
  wahl,
  aktionen,
}: {
  team: PlanTeam;
  platz: number;
  anzahl: number;
  sicht: Sicht;
  wahl: string;
  aktionen: TeamAktionen | null;
}) {
  const art = (a: "spieler" | "trainer") => team.personen.filter((k) => sicht.personen.get(k)?.art === a);
  const spieler = art("spieler");
  const trainer = art("trainer");
  const rest = ohneKader(team, spieler);
  const spalten = team.kader.length === 0 ? 1 : team.kader.length + 1;
  const nimmt = () => aktionen?.nimmt() ?? false;

  const menue: MenuItemDef[] = aktionen
    ? [
        { label: "Bearbeiten", icon: Pencil, onSelect: () => aktionen.bearbeite(team) },
        ...(team.kader.length < PLANUNG_KADER_MAX ? [{ label: "Kader anlegen", icon: Plus, onSelect: () => aktionen.neuerKader(team) }] : []),
        ...(platz > 0 ? [{ label: "Nach links", icon: ArrowLeft, trenner: true, onSelect: () => aktionen.verschiebe(team, -1) }] : []),
        ...(platz < anzahl - 1 ? [{ label: "Nach rechts", icon: ArrowRight, trenner: platz === 0, onSelect: () => aktionen.verschiebe(team, 1) }] : []),
        { label: "Aus der Option entfernen", icon: Trash2, danger: true, trenner: true, onSelect: () => aktionen.entferne(team) },
      ]
    : [];

  return (
    <Ablage
      role="group"
      aria-label={`Team ${team.name}`}
      nimmt={nimmt}
      onAblegen={() => aktionen?.legeAb({ team: team.id, kader: null })}
      className="flex shrink-0 flex-col gap-2 rounded-flaeche bg-elev-01 p-3"
      style={{ width: spalten === 1 ? 300 : spalten * 260 + (spalten - 1) * 8 + 24 }}
    >
      <div
        className={cn("-m-1 flex items-start gap-1 rounded-flaeche p-1", aktionen && "state cursor-grab")}
        draggable={!!aktionen}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", team.name);
          aktionen?.zieheTeam(team);
        }}
        onDragEnd={aktionen?.losgelassen}
      >
        {aktionen && <GripVertical size={16} aria-hidden className="mt-2.5 shrink-0 text-on-surface-mittel pointer-coarse:hidden" />}
        <div className="min-w-0 grow">
          <div className="flex min-h-9 items-center gap-2">
            <h3 className="type-title-medium min-w-0 break-words text-on-surface">{team.name}</h3>
            {team.kategorie && <PlanKategorie k={team.kategorie} />}
          </div>
          <p className="type-body-small text-on-surface-mittel">{team.kategorie ? `Jahrgänge ${jahrgaengeText(team.jahrgaenge)}` : "Alterskategorie fehlt"}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            <SecondaryLozenge appearance={team.teamId ? "neutral" : "success"}>{team.teamId ? "bestehendes Team" : "neues Team"}</SecondaryLozenge>
            {team.kader.length >= 2 && <SecondaryLozenge appearance="information">Pooltraining</SecondaryLozenge>}
          </div>
        </div>
        {aktionen && <OverflowMenu items={menue} label={`Weitere Aktionen zu ${team.name}`} />}
      </div>

      {sicht.trainer && (
        // Eine Spalte breit, auch über mehreren Kadern: So steht «⋯» beim Namen.
        <section className={cn(spalten > 1 && "w-[260px]")}>
          <Zwischentitel zahl={trainer.length}>Trainer:innen</Zwischentitel>
          <Personenliste schluessel={trainer} team={team.id} kader={null} planTeam={team} sicht={sicht} wahl={wahl} leer="Noch keine." label={`Trainer:innen ${team.name}`} />
        </section>
      )}
      {sicht.spieler && (
        <section>
          <Zwischentitel zahl={spieler.length}>Spieler:innen</Zwischentitel>
          {team.kader.length === 0 ? (
            <Personenliste schluessel={spieler} team={team.id} kader={null} planTeam={team} sicht={sicht} wahl={wahl} leer="Noch keine." label={`Spieler:innen ${team.name}`} />
          ) : (
            <div className="flex items-stretch gap-2">
              {team.kader.map((k) => (
                <Ablage
                  key={k.id}
                  role="group"
                  aria-label={`Kader ${k.name}, ${spielerZahl(k.personen.length)}`}
                  nimmt={nimmt}
                  onAblegen={() => aktionen?.legeAb({ team: team.id, kader: k.id })}
                  className="kontur w-[260px] shrink-0 rounded-flaeche border-linie p-2"
                >
                  <Zwischentitel
                    zahl={k.personen.length}
                    rechts={
                      aktionen && (
                        <OverflowMenu
                          label={`Weitere Aktionen zu Kader ${k.name}`}
                          items={[
                            { label: "Umbenennen", icon: Pencil, onSelect: () => aktionen.benenneKader(k) },
                            { label: "Kader entfernen", icon: Trash2, danger: true, onSelect: () => aktionen.entferneKader(team, k) },
                          ]}
                        />
                      )
                    }
                  >
                    {k.name}
                  </Zwischentitel>
                  <Personenliste schluessel={k.personen} team={team.id} kader={k.id} planTeam={team} sicht={sicht} wahl={wahl} leer="Noch keine." label={`Spieler:innen im Kader ${k.name}`} />
                </Ablage>
              ))}
              <div className="w-[260px] shrink-0 p-2">
                <Zwischentitel zahl={rest.length}>Ohne Kader</Zwischentitel>
                <Personenliste schluessel={rest} team={team.id} kader={null} planTeam={team} sicht={sicht} wahl={wahl} leer="Alle sind in einem Kader." label={`Spieler:innen ohne Kader ${team.name}`} />
              </div>
            </div>
          )}
        </section>
      )}
    </Ablage>
  );
});

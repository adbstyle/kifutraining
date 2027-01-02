"use client";

import { memo, useId, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { Checkbox, KategorieLozenge, Lozenge, OverflowMenu, type MenuItemDef } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PLANUNG_KADER_MAX, jahrgaengeText, jahrgangPasst, kategorieText, ohneKader, spielerZahl, type Ort, type PlanKader, type PlanPerson, type PlanTeam } from "@/lib/planung";
import type { KategorieSlug } from "@/lib/vocab";
import { KAESTCHEN_RUHIG, PersonZeile, type ZeilenAktionen } from "./PersonZeile";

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
  /** «auch in Eb · heute in Fa» für eine Person in einem Team. */
  auch: (k: string, team: string | null) => string;
  /** «auch im Kader Blau · anna@example.ch»: was die Zeile nicht zeigt. */
  naeheres: (k: string, team: string | null, kader: string | null) => string;
  aktionen: ZeilenAktionen | null;
};

/** Ein Abschnitt am Brett: Titel mit Anzahl und darunter die Personen. Das
 *  Kästchen vor dem Titel wählt, was die Liste gerade zeigt, bei aktivem Filter
 *  also nur die Treffer. */
export function Abschnitt({
  titel,
  label,
  schluessel,
  team,
  kader,
  planTeam,
  sicht,
  wahl,
  leer,
  klappe,
  menue,
}: {
  titel: string;
  /** Der Name der Liste für Vorlesehilfen, samt Team. */
  label: string;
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
  /** Lässt sich der Abschnitt zuklappen? Bei aktivem Filter steht er immer
   *  offen, sonst blieben Treffer verborgen. */
  klappe?: { offen: boolean; umschalten: () => void };
  menue?: ReactNode;
}) {
  const id = useId();
  const gewaehlt = useMemo(() => new Set(wahl.split("\n")), [wahl]);
  const klappbar = klappe && !sicht.gefiltert ? klappe : null;
  const offen = klappbar?.offen ?? true;
  const sichtbar = schluessel.filter(sicht.zeigt);
  const zahl = sichtbar.filter((k) => gewaehlt.has(ortSchluessel(k, team, kader))).length;
  const alle = zahl > 0 && zahl === sichtbar.length;
  const text = (
    <>
      <span className="min-w-0 break-words">{titel}</span>
      <span className="type-body-medium tabular-nums text-on-surface-mittel">{schluessel.length}</span>
    </>
  );
  return (
    <>
      <div className="group/titel relative flex min-h-9 items-center gap-2 px-2">
        {sicht.aktionen && (
          <Checkbox
            label={<span className="sr-only">Alle auswählen: {label}</span>}
            className={cn(KAESTCHEN_RUHIG, "group-hover/titel:opacity-100", sichtbar.length === 0 && "invisible")}
            checked={alle}
            teilweise={zahl > 0 && !alle}
            onChange={() =>
              sicht.aktionen?.waehleAlle(
                sichtbar.map((k) => ({ k, art: sicht.personen.get(k)!.art, von: team ? { team, kader } : null })),
                !alle,
              )
            }
          />
        )}
        <h4 className="type-title-small min-w-0 grow text-on-surface">
          {klappbar ? (
            <button
              type="button"
              aria-expanded={offen}
              aria-controls={id}
              onClick={klappbar.umschalten}
              className={cn("state focus-ring -mr-2 flex min-h-9 w-[calc(100%+0.5rem)] items-center gap-2 rounded-flaeche py-1 pr-2 text-left", !!menue && "pr-16")}
            >
              {text}
              <ChevronDown size={18} aria-hidden className={cn("absolute right-2 shrink-0 text-on-surface-mittel transition-transform", offen && "rotate-180")} />
            </button>
          ) : (
            <span className={cn("flex items-center gap-2", !!menue && "pr-14")}>{text}</span>
          )}
        </h4>
        {menue && (
          <div className="absolute right-7 top-0 opacity-0 pointer-coarse:opacity-100 has-[:focus-visible]:opacity-100 has-[[aria-expanded=true]]:opacity-100 group-hover/titel:opacity-100">
            {menue}
          </div>
        )}
      </div>
      <div id={id} hidden={!offen}>
        {/* In einem Team genügt bei aktivem Filter der Titel. */}
        {offen && sichtbar.length === 0 && !(team && sicht.gefiltert) && (
          <p className={cn("type-body-small px-2 pb-1 text-on-surface-mittel", sicht.aktionen && "pl-[34px]")}>{sicht.gefiltert && schluessel.length > 0 ? "Niemand passt zum Filter." : leer}</p>
        )}
        {offen && sichtbar.length > 0 && (
          <ul aria-label={label} className="flex flex-col">
            {sichtbar.map((k) => {
              const p = sicht.personen.get(k)!;
              return (
                <PersonZeile
                  key={k}
                  person={p}
                  team={team}
                  kader={kader}
                  auch={sicht.auch(k, team)}
                  naeheres={sicht.naeheres(k, team, kader)}
                  passt={planTeam ? jahrgangPasst(p, planTeam) : true}
                  gewaehlt={gewaehlt.has(ortSchluessel(k, team, kader))}
                  aktionen={sicht.aktionen}
                />
              );
            })}
          </ul>
        )}
      </div>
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

/* Ein geplantes Team am Brett. Alle Karten sind gleich breit und gleich
   aufgebaut, damit das Brett ruhig bleibt: Kopf, Trainer:innen (zugeklappt),
   dann die Spieler:innen. Mit Kadern stehen diese untereinander, zuletzt wer in
   keinem ist; ab zwei Kadern ist es ein Pooltraining (#735 AK 9). */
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
  const nimmt = () => aktionen?.nimmt() ?? false;
  // Nur für einen selbst und bis zum Wechsel der Option, wie die Filter.
  const [trainerOffen, setTrainerOffen] = useState(false);
  const [zu, setZu] = useState<ReadonlySet<string>>(new Set());
  const klappe = (id: string) => ({
    offen: !zu.has(id),
    umschalten: () =>
      setZu((alt) => {
        const neu = new Set(alt);
        if (!neu.delete(id)) neu.add(id);
        return neu;
      }),
  });
  // Mit Filter steht nur da, was Treffer hat. Kader bleiben beim Bearbeiten mit
  // ihrem Titel stehen: Sonst liesse sich niemand hineinziehen.
  const steht = (ks: string[]) => !sicht.gefiltert || ks.some(sicht.zeigt);
  const treffer = team.personen.filter(sicht.zeigt).length;
  const angaben = [
    team.kategorie ? `Jahrgänge ${jahrgaengeText(team.jahrgaenge)}` : "Alterskategorie fehlt",
    !team.teamId && "neues Team",
    team.kader.length >= 2 && "Pooltraining",
  ].filter(Boolean);
  const gemeinsam = { team: team.id, planTeam: team, sicht, wahl, leer: "Noch keine." };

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
      data-team={team.id}
      className="w-[calc(100%-1.5rem)] shrink-0 snap-start rounded-flaeche bg-elev-01 px-2 pb-2 sm:w-[272px]"
    >
      {/* Klebt oben, damit in langen Listen sichtbar bleibt, welches Team es ist. */}
      <div className="sticky top-0 z-[2] -mx-2 rounded-flaeche bg-elev-01">
        <div
          className={cn("flex items-start gap-1 rounded-flaeche px-4 pb-2 pt-3", aktionen && "state cursor-grab")}
          draggable={!!aktionen}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", team.name);
            aktionen?.zieheTeam(team);
          }}
          onDragEnd={aktionen?.losgelassen}
        >
          <div className="min-w-0 grow">
            <div className="flex min-h-9 items-center gap-2">
              <h3 className="type-title-medium min-w-0 break-words text-on-surface">{team.name}</h3>
              {/* Heisst das Team wie seine Kategorie, stünde zweimal dasselbe da. */}
              {team.kategorie && team.kategorie !== team.name && <PlanKategorie k={team.kategorie} />}
              <span className="type-body-medium shrink-0 tabular-nums text-on-surface-mittel">
                {sicht.gefiltert ? `${treffer} Treffer` : <><span className="sr-only">{spielerZahl(spieler.length)}</span><span aria-hidden>{spieler.length}</span></>}
              </span>
            </div>
            <p className="type-body-small text-on-surface-mittel">{angaben.join(" · ")}</p>
          </div>
          {aktionen && <OverflowMenu items={menue} label={`Weitere Aktionen zu ${team.name}`} />}
        </div>
      </div>

      {sicht.trainer && steht(trainer) && (
        <section className="border-t border-linie py-1">
          <Abschnitt
            {...gemeinsam}
            titel="Trainer:innen"
            label={`Trainer:innen ${team.name}`}
            schluessel={trainer}
            kader={null}
            klappe={{ offen: trainerOffen, umschalten: () => setTrainerOffen((o) => !o) }}
          />
        </section>
      )}
      {sicht.spieler &&
        team.kader.filter((k) => aktionen || steht(k.personen)).map((k) => (
          <Ablage
            key={k.id}
            role="group"
            aria-label={`Kader ${k.name}, ${spielerZahl(k.personen.length)}`}
            nimmt={nimmt}
            onAblegen={() => aktionen?.legeAb({ team: team.id, kader: k.id })}
            className="border-t border-linie py-1"
          >
            <Abschnitt
              {...gemeinsam}
              titel={k.name}
              label={`Spieler:innen im Kader ${k.name}, ${team.name}`}
              schluessel={k.personen}
              kader={k.id}
              klappe={klappe(k.id)}
              menue={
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
            />
          </Ablage>
        ))}
      {/* Ohne Kader sind es alle. */}
      {sicht.spieler && steht(rest) && (team.kader.length === 0 || rest.length > 0) && (
        <section className="border-t border-linie py-1">
          <Abschnitt
            {...gemeinsam}
            titel={team.kader.length === 0 ? "Spieler:innen" : "Ohne Kader"}
            label={`Spieler:innen ${team.kader.length === 0 ? "" : "ohne Kader "}${team.name}`}
            schluessel={rest}
            kader={null}
            klappe={klappe("rest")}
          />
        </section>
      )}
    </Ablage>
  );
});

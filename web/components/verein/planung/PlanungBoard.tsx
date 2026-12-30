"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AuswahlFilter, AuswahlLeiste, Badge, Button, ChoiceChip, ChoiceChipGroup, FilterKnopf, FilterSuche, Leerzustand, Radio } from "@/components/ui";
import { useSnackbar } from "@/components/layout/SnackbarKontext";
import {
  aendereBesetzungAktion,
  benenneGeplantenKaderUmAktion,
  entferneGeplantenKaderAktion,
  entferneGeplantesTeamAktion,
  entfernePlatzhalterAktion,
  holeHeutigenStandAktion,
  legeGeplantenKaderAnAktion,
  setzeHoertAufAktion,
  verschiebeGeplantesTeamAktion,
  type PlanungAntwort,
} from "@/lib/actions/planung";
import {
  KEIN_FILTER,
  PLANUNG_KADER_NAME_MAX,
  aenderungZwischen,
  auswahlAbgleichen,
  ausKaderNehmen,
  eingegrenzteTeams,
  filterAktiv,
  herausnehmen,
  jahrgangsAuswahl,
  PLAN_STATUS,
  personenZahl,
  trifft,
  zuteilen,
  type Auswahl,
  type Ort,
  type PersonArt,
  type PlanFilter,
  type PlanKader,
  type PlanPerson,
  type PlanStatus,
  type PlanTeam,
  type Planung,
  type Zuteilart,
} from "@/lib/planung";
import { bereinigeSuche } from "@/lib/verein-spielerliste";
import { NameDialog, PlatzhalterDialog, Rueckfrage, TeamDialog } from "./Dialoge";
import { Ablage, Personenliste, TeamKarte, ortSchluessel, type Sicht, type TeamAktionen } from "./TeamKarte";
import type { ZeilenAktionen } from "./PersonZeile";
import { ZuteilenDialog } from "./ZuteilenDialog";
import { ausstehend, istOhneAntwort, sicher, sobaldErreichbar, usePlanungAktion } from "./usePlanungAktion";

type Offen =
  | { art: "zuteilen"; auswahl: Auswahl[]; einzeln: boolean }
  | { art: "team"; team?: PlanTeam }
  | { art: "teamWeg"; team: PlanTeam }
  | { art: "kader"; team: PlanTeam }
  | { art: "kaderName"; kader: PlanKader }
  | { art: "kaderWeg"; team: PlanTeam; kader: PlanKader }
  | { art: "platzhalter"; personArt: PersonArt; person?: PlanPerson }
  | { art: "platzhalterWeg"; person: PlanPerson };

/** So lange nach der letzten Änderung lädt die Seite den Stand vom Server nach
 *  (auch, was andere inzwischen geplant haben). */
const NACHLADEN_MS = 3000;

const ART_TEXT: Record<PersonArt, string> = { spieler: "Spieler:innen", trainer: "Trainer:innen" };

/** Eine leere Option mit allen heutigen Teams füllen (#733 AK 2). */
function HeutigerStand({ option }: { option: string }) {
  const melde = useSnackbar();
  const { pending, fehler, fuehreAus } = usePlanungAktion(() => {});
  return (
    <>
      <Button disabled={pending} onClick={() => fuehreAus(() => holeHeutigenStandAktion(option), () => melde("Alle heutigen Teams stehen in der Option."))}>
        Heutigen Stand übernehmen
      </Button>
      {fehler && <p role="alert" className="type-body-small text-error">{fehler.text}</p>}
    </>
  );
}

/* Das Brett der Kaderplanung (Epic #731, Prototyp «Kaderplanung»): links, wer
   in keinem geplanten Team ist, daneben die geplanten Teams von links nach
   rechts. Das Brett füllt die Bildschirmhöhe und rollt in sich, damit die linke
   Spalte beim Ziehen immer ganz da ist.

   Zuteilungen stehen sofort da und gehen der Reihe nach an den Server
   (`sende`); scheitert eine, gilt wieder dessen Stand. Alles Übrige (Teams,
   Kader, Platzhalter) läuft über Dialoge und lädt die Seite nach. */
export function PlanungBoard({ planung, option, vereinId, jahr }: { planung: Planung; option: string; vereinId: string; jahr: number }) {
  const router = useRouter();
  const melde = useSnackbar();
  const darf = planung.rolle !== "ansicht";
  const vomServer = useMemo(() => planung.details.find((d) => d.id === option)?.teams ?? [], [planung, option]);
  const [teams, setTeams] = useState(vomServer);
  const [hoertAuf, setHoertAuf] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<PlanFilter>(KEIN_FILTER);
  // Die Teams, auf die das Brett eingegrenzt ist; leer heisst alle.
  const [teamWahl, setTeamWahl] = useState<string[]>([]);
  const artName = useId();
  const [auswahl, setAuswahl] = useState<Map<string, Auswahl>>(new Map());
  const [ziehart, setZiehart] = useState<Zuteilart>("verschieben");
  const [offen, setOffen] = useState<Offen | null>(null);

  // ── Stand und Übertragung ─────────────────────────────────────────────────
  const jetzt = useRef(teams);
  const laufend = useRef(0);
  const kette = useRef<Promise<void>>(Promise.resolve());
  const uhr = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const uebernimm = useCallback((neu: PlanTeam[]) => {
    jetzt.current = neu;
    setTeams(neu);
  }, []);
  // Ein neuer Stand vom Server gilt, sobald nichts mehr unterwegs ist; sonst
  // lädt die Seite nach der letzten Änderung noch einmal.
  const letzterStand = useRef(vomServer);
  useEffect(() => {
    if (laufend.current > 0) return;
    if (letzterStand.current !== vomServer) ausstehend.kette = null;
    letzterStand.current = vomServer;
    uebernimm(vomServer);
    setHoertAuf({});
  }, [vomServer, uebernimm]);
  // Beim Einhängen und beim Verlassen: Steht noch etwas aus, lädt die dann
  // offene Seite nach, sobald es gespeichert ist; das leert auch den Speicher
  // für «Zurück».
  const offenesBrett = useRef(false);
  useEffect(() => {
    const nachladen = () => ausstehend.kette?.then(() => router.refresh());
    offenesBrett.current = true;
    nachladen();
    return () => {
      offenesBrett.current = false;
      clearTimeout(uhr.current);
      nachladen();
    };
  }, [router]);

  const sende = useCallback(
    (aktion: () => Promise<PlanungAntwort<unknown>>) => {
      laufend.current += 1;
      clearTimeout(uhr.current);
      kette.current = kette.current.then(async () => {
        const r = await sicher(aktion);
        if (!r.ok) melde(r.error);
        if (istOhneAntwort(r)) await sobaldErreichbar();
        laufend.current -= 1;
        clearTimeout(uhr.current);
        if (laufend.current === 0 && offenesBrett.current)
          uhr.current = setTimeout(() => router.refresh(), r.ok ? NACHLADEN_MS : 0);
      });
      ausstehend.kette = kette.current;
    },
    [melde, router],
  );

  const besetze = useCallback(
    (neu: PlanTeam[]) => {
      const a = aenderungZwischen(jetzt.current, neu);
      if (!a) return;
      uebernimm(neu);
      sende(() => aendereBesetzungAktion(option, a));
    },
    [option, sende, uebernimm],
  );

  // ── Abgeleitetes ──────────────────────────────────────────────────────────
  const personenListe = useMemo(
    () => planung.personen.map((p) => (hoertAuf[p.k] === undefined || hoertAuf[p.k] === p.hoertAuf ? p : { ...p, hoertAuf: hoertAuf[p.k] })),
    [planung.personen, hoertAuf],
  );
  const personen = useMemo(() => new Map(personenListe.map((p) => [p.k, p])), [personenListe]);
  const rang = useMemo(() => new Map(planung.personen.map((p, i) => [p.k, i])), [planung.personen]);
  const jahrgaenge = useMemo(() => jahrgangsAuswahl(jahr, [...planung.personen.map((p) => p.jahrgang), ...Object.values(planung.kategorien).flat()]), [jahr, planung.personen, planung.kategorien]);
  const vorhandene = useMemo(
    () => [...new Set(planung.personen.flatMap((p) => (p.jahrgang === null ? [] : [p.jahrgang])))].sort((a, b) => b - a),
    [planung.personen],
  );
  const teamsVon = useMemo(() => {
    const m = new Map<string, PlanTeam[]>();
    for (const t of teams) for (const k of t.personen) m.set(k, [...(m.get(k) ?? []), t]);
    return m;
  }, [teams]);
  /** Bestehende Teams, die nicht in der Option stehen. */
  const nichtGeplant = useMemo(() => {
    const geplant = new Set(teams.map((t) => t.teamId));
    return new Map(planung.teamsHeute.filter((t) => !geplant.has(t.id)).map((t) => [t.id, t]));
  }, [planung.teamsHeute, teams]);
  // Wer den Verein verlassen hat und in keinem Team dieser Option steht, ist
  // nirgends am Brett und zählt darum auch nicht als Treffer.
  const amBrett = useMemo(() => personenListe.filter((p) => p.imVerein || teamsVon.has(p.k)), [personenListe, teamsVon]);
  const gezeigte = useMemo(() => eingegrenzteTeams(teams, teamWahl), [teams, teamWahl]);
  const eingegrenzt = teams.some((t) => teamWahl.includes(t.id));
  // Wer nur in ausgeblendeten Teams ist, steht nicht am Brett. Die linke Spalte
  // bleibt ganz: Dort stehen alle ohne Team, nicht die aus ausgeblendeten.
  const treffer = useMemo(() => {
    const zuSehen = new Set(gezeigte.flatMap((t) => t.personen));
    return amBrett.filter((p) => (zuSehen.has(p.k) || !teamsVon.has(p.k)) && trifft(p, filter));
  }, [amBrett, filter, gezeigte, teamsVon]);
  const trefferMenge = useMemo(() => new Set(treffer.map((p) => p.k)), [treffer]);
  const gefiltert = filterAktiv(filter);
  // Was nicht mehr am Brett steht, ist auch nicht mehr ausgewählt.
  const gueltig = useMemo(() => auswahlAbgleichen(auswahl, teams, treffer), [auswahl, teams, treffer]);
  if (gueltig !== auswahl) setAuswahl(gueltig);
  const frei = useMemo(() => personenListe.filter((p) => p.imVerein && !teamsVon.has(p.k)), [personenListe, teamsVon]);

  // ── Handlungen ────────────────────────────────────────────────────────────
  const zug = useRef<{ art: "personen"; auswahl: Auswahl[] } | { art: "team"; id: string } | null>(null);
  const auswahlRef = useRef(auswahl);
  useEffect(() => {
    auswahlRef.current = auswahl;
  }, [auswahl]);

  const zeilen = useMemo<ZeilenAktionen | null>(
    () =>
      darf
        ? {
            waehle: (a) =>
              setAuswahl((alt) => {
                const s = ortSchluessel(a.k, a.von?.team ?? null, a.von?.kader ?? null);
                const neu = new Map(alt);
                if (!neu.delete(s)) neu.set(s, a);
                return neu;
              }),
            waehleAlle: (liste, an) =>
              setAuswahl((alt) => {
                const neu = new Map(alt);
                for (const a of liste) {
                  const s = ortSchluessel(a.k, a.von?.team ?? null, a.von?.kader ?? null);
                  if (an) neu.set(s, a);
                  else neu.delete(s);
                }
                return neu;
              }),
            oeffne: (a) => setOffen({ art: "zuteilen", auswahl: [a], einzeln: true }),
            // Wer eine ausgewählte Person zieht, zieht die ganze Auswahl.
            ziehe: (a) => {
              const s = ortSchluessel(a.k, a.von?.team ?? null, a.von?.kader ?? null);
              zug.current = { art: "personen", auswahl: auswahlRef.current.has(s) ? [...auswahlRef.current.values()] : [a] };
            },
            losgelassen: () => {
              zug.current = null;
            },
          }
        : null,
    [darf],
  );

  const fuehreZu = useCallback(
    (liste: Auswahl[], ziel: Ort, art: Zuteilart) => {
      besetze(zuteilen(jetzt.current, liste, ziel, art, rang));
      setAuswahl(new Map());
    },
    [besetze, rang],
  );
  function nimmHeraus(liste: Auswahl[]) {
    besetze(herausnehmen(jetzt.current, liste, rang));
    setAuswahl(new Map());
  }
  const setzePlatz = useCallback(
    (id: string, platz: number) => {
      const alt = jetzt.current;
      const von = alt.findIndex((t) => t.id === id);
      if (von < 0 || von === platz) return;
      const neu = [...alt];
      neu.splice(platz, 0, ...neu.splice(von, 1));
      uebernimm(neu);
      sende(() => verschiebeGeplantesTeamAktion(id, platz + 1));
    },
    [sende, uebernimm],
  );

  // Stabil gehalten, damit bei 30 Teams nur betroffene Karten neu zeichnen.
  const teamAktionen = useMemo<TeamAktionen | null>(() => darf
    ? {
        bearbeite: (team) => setOffen({ art: "team", team }),
        entferne: (team) => setOffen({ art: "teamWeg", team }),
        // Der Nachbar, den man sieht: Dazwischen können ausgeblendete Teams stehen.
        verschiebe: (t, richtung) => {
          const liste = eingegrenzteTeams(jetzt.current, teamWahl);
          const nachbar = liste[liste.findIndex((x) => x.id === t.id) + richtung];
          if (nachbar) setzePlatz(t.id, jetzt.current.indexOf(nachbar));
        },
        neuerKader: (team) => setOffen({ art: "kader", team }),
        benenneKader: (kader) => setOffen({ art: "kaderName", kader }),
        entferneKader: (team, kader) => setOffen({ art: "kaderWeg", team, kader }),
        zieheTeam: (t) => {
          zug.current = { art: "team", id: t.id };
        },
        losgelassen: () => {
          zug.current = null;
        },
        nimmt: () => zug.current !== null,
        legeAb: (ziel) => {
          const z = zug.current;
          zug.current = null;
          if (z?.art === "team") setzePlatz(z.id, jetzt.current.findIndex((t) => t.id === ziel.team));
          else if (z) fuehreZu(z.auswahl, ziel, ziehart);
        },
      }
    : null, [darf, fuehreZu, setzePlatz, teamWahl, ziehart]);
  const wahlJeTeam = useMemo(() => {
    const m = new Map<string | null, string>();
    for (const [s, a] of auswahl) {
      const t = a.von?.team ?? null;
      m.set(t, `${m.get(t) ?? ""}${s}\n`);
    }
    return m;
  }, [auswahl]);

  // Eine Auswahl, die der Filter ausblendet, wäre nicht mehr zu sehen: Mit dem
  // Filter fällt sie.
  const setzeFilter = (f: Partial<PlanFilter>) => {
    setFilter((alt) => ({ ...alt, ...f }));
    setAuswahl(new Map());
  };
  const setzeTeamWahl = (ids: string[]) => {
    setTeamWahl(ids);
    setAuswahl(new Map());
  };

  const sicht = useMemo<Sicht>(() => ({
    personen,
    gefiltert,
    spieler: filter.art !== "trainer",
    trainer: filter.art !== "spieler" && filter.jahrgaenge.length === 0,
    zeigt: (k) => trefferMenge.has(k),
    aktionen: zeilen,
    auch: (k, teamId, kaderId) => {
      const teile: string[] = [];
      const weitere = (teamsVon.get(k) ?? []).filter((t) => t.id !== teamId);
      if (weitere.length > 0) teile.push(`auch in ${weitere.map((t) => t.name).join(", ")}`);
      if (kaderId) {
        const kader = teams.find((t) => t.id === teamId)!.kader.filter((x) => x.id !== kaderId && x.personen.includes(k));
        if (kader.length > 0) teile.push(`auch im Kader ${kader.map((x) => x.name).join(", ")}`);
      }
      const heute = (personen.get(k)?.heute ?? []).flatMap((id) => nichtGeplant.get(id)?.name ?? []);
      if (heute.length > 0) teile.push(`heute in ${heute.join(", ")}`);
      return teile.join(" · ");
    },
  }), [personen, gefiltert, filter, trefferMenge, zeilen, teamsVon, teams, nichtGeplant]);

  const einePerson = offen?.art === "zuteilen" && offen.einzeln ? (personen.get(offen.auswahl[0].k) ?? null) : null;
  const zu = () => setOffen(null);
  const gewaehlte = [...auswahl.values()];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <FilterSuche
          label="Personen durchsuchen"
          initial={filter.suche}
          bereinige={bereinigeSuche}
          onCommit={(eingabe) => {
            // Ein Leerzeichen mehr ist keine neue Suche und hebt keine Auswahl auf.
            const suche = bereinigeSuche(eingabe);
            if (suche !== filter.suche) setzeFilter({ suche });
          }}
        />
        {teams.length > 0 && (
          <AuswahlFilter
            label="Teams"
            options={teams.map((t) => ({ value: t.id, label: t.name }))}
            value={eingegrenzt ? gezeigte.map((t) => t.id) : []}
            onChange={setzeTeamWahl}
          />
        )}
        <FilterKnopf label="Personen" wert={filter.art && ART_TEXT[filter.art]} panelClassName="w-max min-w-56">
          <div role="radiogroup" aria-label="Personen" className="flex flex-col">
            {([null, "spieler", "trainer"] as const).map((a) => (
              <Radio
                key={a ?? "alle"}
                name={artName}
                label={a === null ? "Alle" : ART_TEXT[a]}
                checked={filter.art === a}
                onChange={() => setzeFilter({ art: a })}
                className="state w-full px-3 py-1.5"
              />
            ))}
          </div>
        </FilterKnopf>
        <AuswahlFilter
          label="Jahrgang"
          options={vorhandene.map((j) => ({ value: String(j), label: String(j) }))}
          value={filter.jahrgaenge.map(String)}
          onChange={(w) => setzeFilter({ jahrgaenge: w.map(Number) })}
        />
        <AuswahlFilter
          label="Status"
          options={Object.entries(PLAN_STATUS).map(([value, label]) => ({ value, label }))}
          value={filter.status}
          onChange={(w) => setzeFilter({ status: w as PlanStatus[] })}
        />
        {(gefiltert || eingegrenzt) && (
          <Button
            variant="text"
            onClick={() => {
              setzeFilter(KEIN_FILTER);
              setzeTeamWahl([]);
            }}
          >
            Zurücksetzen
          </Button>
        )}
        <span role="status" className="type-body-small text-on-surface-mittel">
          {gefiltert || eingegrenzt ? `${treffer.length} von ${personenZahl(amBrett.length)}` : ""}
        </span>
        {darf && (
          <div className="ml-auto flex items-center gap-2 pointer-coarse:hidden">
            <span className="type-body-small text-on-surface-mittel">Ziehen bedeutet</span>
            <ChoiceChipGroup ariaLabel="Ziehen bedeutet">
              <ChoiceChip selected={ziehart === "verschieben"} onSelect={() => setZiehart("verschieben")}>
                Verschieben
              </ChoiceChip>
              <ChoiceChip selected={ziehart === "dazu"} onSelect={() => setZiehart("dazu")}>
                Zusätzlich zuteilen
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        )}
      </div>

      <div
        role="region"
        aria-label="Geplante Teams"
        tabIndex={0}
        className="focus-ring mt-3 flex h-[calc(100dvh-3rem)] items-start gap-3 overflow-auto lg:h-dvh"
      >
        <Ablage
          role="group"
          aria-label="In keinem geplanten Team"
          nimmt={() => zug.current?.art === "personen"}
          onAblegen={() => {
            const z = zug.current;
            zug.current = null;
            if (z?.art === "personen") nimmHeraus(z.auswahl);
          }}
          className="flex h-full w-[300px] shrink-0 flex-col gap-2 overflow-y-auto rounded-flaeche bg-elev-01 p-3 sm:sticky sm:left-0 sm:top-0 sm:z-10 sm:shadow-dp-08"
        >
          <h3 className="type-title-medium text-on-surface">In keinem geplanten Team</h3>
          {(["spieler", "trainer"] as const).map((a) => {
            if (!sicht[a]) return null;
            const liste = frei.filter((p) => p.art === a);
            const titel = a === "spieler" ? "Spieler:innen" : "Trainer:innen";
            return (
              <section key={a}>
                <div className="flex min-h-9 items-center gap-2">
                  <h4 className="type-title-small text-on-surface">{titel}</h4>
                  <Badge>{liste.length}</Badge>
                </div>
                <Personenliste schluessel={liste.map((p) => p.k)} team={null} kader={null} sicht={sicht} wahl={wahlJeTeam.get(null) ?? ""} leer="Alle sind zugeteilt." label={`${titel} in keinem geplanten Team`} />
                {darf && (
                  <Button variant="text" onClick={() => setOffen({ art: "platzhalter", personArt: a })}>
                    {a === "spieler" ? "Nicht erfasste Spieler:in" : "Gesuchte Trainer:in"}
                  </Button>
                )}
              </section>
            );
          })}
        </Ablage>
        {gezeigte.map((t, i) => (
          <TeamKarte key={t.id} team={t} platz={i} anzahl={gezeigte.length} sicht={sicht} wahl={wahlJeTeam.get(t.id) ?? ""} aktionen={teamAktionen} />
        ))}
        {darf ? (
          <div className="w-[300px] shrink-0">
            {teams.length === 0 ? (
              <Leerzustand
                titel="Noch kein geplantes Team"
                aktion={
                  <div className="flex flex-col gap-2">
                    {planung.teamsHeute.length > 0 && <HeutigerStand option={option} />}
                    <Button variant="outlined" onClick={() => setOffen({ art: "team" })}>
                      Team aufnehmen
                    </Button>
                  </div>
                }
              >
                Übernimm alle heutigen Teams mit ihren Spieler:innen, Trainer:innen und Kadern und teile danach um. Oder nimm Teams einzeln auf.
              </Leerzustand>
            ) : (
              <Button variant="outlined" onClick={() => setOffen({ art: "team" })}>
                Team aufnehmen
              </Button>
            )}
          </div>
        ) : (
          teams.length === 0 && <p className="p-3 text-on-surface-mittel">Diese Option hat noch keine Teams.</p>
        )}
      </div>

      <AuswahlLeiste offen={auswahl.size > 0} titel={`${auswahl.size} ausgewählt`} onAufheben={() => setAuswahl(new Map())}>
        <Button onClick={() => setOffen({ art: "zuteilen", auswahl: gewaehlte, einzeln: false })}>Zuteilen</Button>
        {gewaehlte.some((a) => a.von) && (
          <Button variant="outlined" onClick={() => nimmHeraus(gewaehlte)}>
            Herausnehmen
          </Button>
        )}
      </AuswahlLeiste>

      {offen?.art === "zuteilen" && (
        <ZuteilenDialog
          auswahl={offen.auswahl}
          person={einePerson}
          teams={teams}
          onClose={zu}
          onZuteilen={(ziel, art) => {
            fuehreZu(offen.auswahl, ziel, art);
            zu();
            // Am Brett wäre davon sonst nichts zu sehen.
            if (!gezeigte.some((t) => t.id === ziel.team)) melde(`In ${teams.find((t) => t.id === ziel.team)?.name} zugeteilt. Das Team ist ausgeblendet.`);
          }}
          onHerausnehmen={() => {
            nimmHeraus(offen.auswahl);
            zu();
          }}
          onAusKader={() => {
            besetze(ausKaderNehmen(jetzt.current, offen.auswahl, rang));
            zu();
          }}
          onHoertAuf={(an) => {
            const { k } = offen.auswahl[0];
            setHoertAuf((h) => ({ ...h, [k]: an }));
            sende(() => setzeHoertAufAktion(vereinId, k, an));
          }}
          onAngaben={() => einePerson && setOffen({ art: "platzhalter", personArt: einePerson.art, person: einePerson })}
          onEntfernen={() => einePerson && setOffen({ art: "platzhalterWeg", person: einePerson })}
        />
      )}
      {offen?.art === "team" && (
        <TeamDialog
          option={option}
          team={offen.team}
          waehlbar={[...nichtGeplant.values()]}
          kategorien={planung.kategorien}
          onClose={zu}
          onFertig={(neu) => {
            // Ein neues Team soll man sehen, auch wenn das Brett eingegrenzt ist.
            if (neu && eingegrenzt) setTeamWahl([...teamWahl, neu]);
            zu();
          }}
        />
      )}
      {offen?.art === "teamWeg" && (
        <Rueckfrage
          titel={`${offen.team.name} aus der Option entfernen?`}
          knopf="Entfernen"
          aktion={() => entferneGeplantesTeamAktion(offen.team.id)}
          onClose={zu}
          onFertig={zu}
        >
          <p>Die geplante Besetzung und die geplanten Kader dieses Teams gehen in dieser Option verloren.</p>
          {offen.team.teamId && <p>Am bestehenden Team ändert sich nichts.</p>}
        </Rueckfrage>
      )}
      {offen?.art === "kader" && (
        <NameDialog
          titel={`Kader in ${offen.team.name} anlegen`}
          knopf="Anlegen"
          label="Name"
          max={PLANUNG_KADER_NAME_MAX}
          aktion={(name) => legeGeplantenKaderAnAktion(offen.team.id, name)}
          onClose={zu}
          onFertig={zu}
        />
      )}
      {offen?.art === "kaderName" && (
        <NameDialog
          titel="Kader umbenennen"
          knopf="Speichern"
          label="Name"
          anfang={offen.kader.name}
          max={PLANUNG_KADER_NAME_MAX}
          aktion={(name) => benenneGeplantenKaderUmAktion(offen.kader.id, name)}
          onClose={zu}
          onFertig={zu}
        />
      )}
      {offen?.art === "kaderWeg" && (
        <Rueckfrage
          titel={`Kader ${offen.kader.name} entfernen?`}
          knopf="Entfernen"
          aktion={() => entferneGeplantenKaderAktion(offen.kader.id)}
          onClose={zu}
          onFertig={zu}
        >
          <p>Die Spieler:innen bleiben im geplanten Team {offen.team.name}.</p>
        </Rueckfrage>
      )}
      {offen?.art === "platzhalter" && (
        <PlatzhalterDialog vereinId={vereinId} art={offen.personArt} person={offen.person} jahrgaenge={jahrgaenge} onClose={zu} onFertig={zu} />
      )}
      {offen?.art === "platzhalterWeg" && (
        <Rueckfrage
          titel={`${offen.person.name} entfernen?`}
          knopf="Entfernen"
          aktion={() => entfernePlatzhalterAktion(vereinId, offen.person.k)}
          onClose={zu}
          onFertig={zu}
        >
          <p>Der Eintrag verschwindet aus allen Optionen der Planung.</p>
        </Rueckfrage>
      )}
    </>
  );
}

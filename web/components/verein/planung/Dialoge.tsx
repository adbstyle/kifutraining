"use client";

import { useId, useState, type ReactNode } from "react";
import { Button, Checkbox, Dialog, MultiSelect, SectionMessage, Select, TextField } from "@/components/ui";
import {
  aenderePlatzhalterAktion,
  aendereGeplantesTeamAktion,
  legeGeplantesTeamAnAktion,
  legeOptionAnAktion,
  legePlatzhalterAnAktion,
  type PlanungAntwort,
} from "@/lib/actions/planung";
import {
  PLANUNG_KATEGORIEN,
  PLANUNG_NAME_MAX,
  type PersonArt,
  type PlanOption,
  type PlanPerson,
  type PlanTeam,
  type TeamHeute,
} from "@/lib/planung";
import { usePlanungAktion } from "./usePlanungAktion";

/* Die Formulare der Kaderplanung (Epic #731). Jeder Dialog wird beim Öffnen neu
   aufgebaut (der Aufrufer rendert ihn nur, solange er offen ist), darum setzen
   die Felder ihren Anfangswert einmal. */

function FormDialog({
  titel,
  knopf,
  pending,
  fehler,
  breit,
  gefahr,
  onClose,
  onSenden,
  children,
}: {
  titel: string;
  knopf: string;
  pending: boolean;
  fehler?: string | null;
  breit?: boolean;
  gefahr?: boolean;
  onClose: () => void;
  onSenden: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Dialog
      open
      breit={breit}
      onClose={() => !pending && onClose()}
      title={titel}
      actions={
        <>
          <Button type="button" variant="outlined" onClick={onClose} disabled={pending}>
            Abbrechen
          </Button>
          <Button type="submit" form={id} variant={gefahr ? "danger" : "filled"} disabled={pending}>
            {knopf}
          </Button>
        </>
      }
    >
      <form
        id={id}
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSenden();
        }}
      >
        {fehler && <SectionMessage appearance="error">{fehler}</SectionMessage>}
        {children}
      </form>
    </Dialog>
  );
}

/** Eine Rückfrage vor etwas, das sich nicht zurücknehmen lässt. */
export function Rueckfrage<T>({
  titel,
  knopf,
  aktion,
  onClose,
  onFertig,
  children,
}: {
  titel: string;
  knopf: string;
  aktion: () => Promise<PlanungAntwort<T>>;
  onClose: () => void;
  onFertig: (wert: T) => void;
  children: ReactNode;
}) {
  const { pending, fehler, fuehreAus } = usePlanungAktion(onClose);
  return (
    <FormDialog titel={titel} knopf={knopf} gefahr pending={pending} fehler={fehler?.text} onClose={onClose} onSenden={() => fuehreAus(aktion, onFertig)}>
      <div className="flex flex-col gap-2">{children}</div>
    </FormDialog>
  );
}

/** Ein einzelner Name: Option, Kader. */
export function NameDialog<T>({
  titel,
  knopf,
  label,
  anfang = "",
  max,
  aktion,
  onClose,
  onFertig,
}: {
  titel: string;
  knopf: string;
  label: string;
  anfang?: string;
  max: number;
  aktion: (name: string) => Promise<PlanungAntwort<T>>;
  onClose: () => void;
  onFertig: (wert: T) => void;
}) {
  const { pending, fehler, setFehler, fuehreAus } = usePlanungAktion(onClose);
  const [name, setName] = useState(anfang);
  const amFeld = fehler?.feld === "name";
  return (
    <FormDialog
      titel={titel}
      knopf={knopf}
      pending={pending}
      fehler={amFeld ? null : fehler?.text}
      onClose={onClose}
      onSenden={() => {
        const problem = nameProblem(name, max);
        if (problem) return setFehler({ text: problem, feld: "name" });
        fuehreAus(() => aktion(name), onFertig);
      }}
    >
      <TextField
        label={label}
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
        autoFocus
        error={amFeld}
        supportingText={amFeld ? fehler.text : `Höchstens ${max} Zeichen`}
      />
    </FormDialog>
  );
}

function nameProblem(name: string, max: number): string | null {
  const n = name.trim();
  if (!n) return "Gib einen Namen an.";
  return n.length > max ? `Höchstens ${max} Zeichen.` : null;
}

const kategorieOptionen = PLANUNG_KATEGORIEN.map((k) => ({
  value: k,
  label: k,
  group: k.startsWith("FF-") ? "Juniorinnen" : k === "G" || k === "F" || k === "E" ? "Kinderfussball" : "Juniorenfussball",
}));

function Einordnung({
  kategorie,
  jahrgaenge,
  auswahl,
  onKategorie,
  onJahrgaenge,
  fehltKategorie,
  fehltJahrgang,
}: {
  kategorie: string;
  jahrgaenge: number[];
  auswahl: number[];
  onKategorie: (k: string) => void;
  onJahrgaenge: (j: number[]) => void;
  fehltKategorie: boolean;
  fehltJahrgang: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Select
        label="Alterskategorie"
        options={kategorieOptionen}
        value={kategorie}
        onChange={onKategorie}
        error={fehltKategorie}
        supportingText={fehltKategorie ? "Wähle eine Alterskategorie." : undefined}
      />
      <MultiSelect
        label="Jahrgänge"
        options={auswahl.map((j) => ({ value: String(j), label: String(j) }))}
        value={jahrgaenge.map(String)}
        onChange={(w) => onJahrgaenge(w.map(Number).sort((a, b) => a - b))}
        actions={false}
        error={fehltJahrgang}
        supportingText={fehltJahrgang ? "Wähle mindestens einen Jahrgang." : undefined}
      />
    </div>
  );
}

const NEU = "neu";

/** Ein geplantes Team aufnehmen (#733 AK 3 bis 5) oder ändern (AK 9). */
export function TeamDialog({
  option,
  team,
  waehlbar = [],
  jahrgaenge,
  onClose,
  onFertig,
}: {
  option: string;
  /** Gesetzt: Dieses Team wird geändert. */
  team?: PlanTeam;
  /** Die bestehenden Teams, die noch nicht in der Option stehen. */
  waehlbar?: TeamHeute[];
  jahrgaenge: number[];
  onClose: () => void;
  onFertig: () => void;
}) {
  const { pending, fehler, setFehler, fuehreAus } = usePlanungAktion(onClose);
  const [wahl, setWahl] = useState(NEU);
  const [name, setName] = useState(team?.name ?? "");
  const [kategorie, setKategorie] = useState(team?.kategorie ?? "");
  const [jahre, setJahre] = useState(team?.jahrgaenge ?? []);
  const [geprueft, setGeprueft] = useState(false);
  const amFeld = fehler?.feld === "name";

  function waehle(w: string) {
    setWahl(w);
    const t = waehlbar.find((x) => x.id === w);
    // Was das Team in der Planung zuletzt hatte, steht schon da.
    setName(t?.name ?? "");
    setKategorie(t?.kategorie ?? "");
    setJahre(t?.jahrgaenge ?? []);
    setFehler(null);
  }

  return (
    <FormDialog
      titel={team ? "Geplantes Team bearbeiten" : "Team in die Option aufnehmen"}
      knopf={team ? "Speichern" : "Aufnehmen"}
      breit
      pending={pending}
      fehler={amFeld ? null : fehler?.text}
      onClose={onClose}
      onSenden={() => {
        setGeprueft(true);
        const problem = nameProblem(name, PLANUNG_NAME_MAX);
        setFehler(problem ? { text: problem, feld: "name" } : null);
        if (problem || !kategorie || jahre.length === 0) return;
        const a = { name, kategorie, jahrgaenge: jahre };
        fuehreAus<unknown>(
          () => (team ? aendereGeplantesTeamAktion(team.id, a) : legeGeplantesTeamAnAktion(option, wahl === NEU ? null : wahl, a)),
          onFertig,
        );
      }}
    >
      {!team && (
        <Select
          label="Team"
          options={[
            { value: NEU, label: "Neues Team" },
            ...waehlbar.map((t) => ({ value: t.id, label: t.name, group: "Bestehende Teams" })),
          ]}
          value={wahl}
          onChange={waehle}
          supportingText={wahl === NEU ? undefined : "Bringt seine heutigen Spieler:innen, Trainer:innen und Kader mit."}
        />
      )}
      <TextField
        label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
        error={amFeld}
        supportingText={amFeld ? fehler.text : "In der Option eindeutig"}
      />
      <Einordnung
        kategorie={kategorie}
        jahrgaenge={jahre}
        auswahl={[...new Set([...jahrgaenge, ...jahre])].sort((a, b) => b - a)}
        onKategorie={setKategorie}
        onJahrgaenge={setJahre}
        fehltKategorie={geprueft && !kategorie}
        fehltJahrgang={geprueft && jahre.length === 0}
      />
    </FormDialog>
  );
}

const HEUTE = "heute";

/** Eine weitere Option (#737 AK 1, 2): von einer anderen oder vom heutigen
 *  Stand gewählter Teams. Dort steht, was ein Team in der Planung zuletzt hatte;
 *  nur ein nie geplantes Team braucht noch Angaben. */
export function OptionDialog({
  vereinId,
  optionen,
  aktuell,
  teams,
  jahrgaenge,
  vorschlag,
  onClose,
  onFertig,
}: {
  vereinId: string;
  optionen: PlanOption[];
  aktuell: string;
  teams: TeamHeute[];
  jahrgaenge: number[];
  vorschlag: string;
  onClose: () => void;
  onFertig: (option: string) => void;
}) {
  const { pending, fehler, setFehler, fuehreAus } = usePlanungAktion(onClose);
  const [name, setName] = useState(vorschlag);
  const [von, setVon] = useState(aktuell);
  const [gewaehlt, setGewaehlt] = useState<string[]>(teams.map((t) => t.id));
  const [angaben, setAngaben] = useState<Record<string, { kategorie: string; jahrgaenge: number[] }>>({});
  const [geprueft, setGeprueft] = useState(false);
  const amFeld = fehler?.feld === "name";
  const stand = (t: TeamHeute) => angaben[t.id] ?? { kategorie: t.kategorie ?? "", jahrgaenge: t.jahrgaenge ?? [] };
  const setze = (t: TeamHeute, neu: Partial<{ kategorie: string; jahrgaenge: number[] }>) =>
    setAngaben((a) => ({ ...a, [t.id]: { ...stand(t), ...neu } }));
  const dabei = teams.filter((t) => gewaehlt.includes(t.id));

  return (
    <FormDialog
      titel="Neue Option"
      knopf="Anlegen"
      breit
      pending={pending}
      fehler={amFeld ? null : fehler?.text}
      onClose={onClose}
      onSenden={() => {
        setGeprueft(true);
        const problem = nameProblem(name, PLANUNG_NAME_MAX);
        if (problem) return setFehler({ text: problem, feld: "name" });
        if (von !== HEUTE) return fuehreAus(() => legeOptionAnAktion(vereinId, name, { von }), (w) => onFertig(w.option));
        if (dabei.length === 0) return setFehler({ text: "Wähle mindestens ein Team." });
        if (dabei.some((t) => !stand(t).kategorie || stand(t).jahrgaenge.length === 0))
          return setFehler({ text: "Gib bei jedem gewählten Team Alterskategorie und Jahrgänge an." });
        fuehreAus(
          () => legeOptionAnAktion(vereinId, name, { teams: dabei.map((t) => ({ team: t.id, ...stand(t) })) }),
          (w) => onFertig(w.option),
        );
      }}
    >
      <TextField
        label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
        error={amFeld}
        supportingText={amFeld ? fehler.text : undefined}
      />
      <Select
        label="Ausgehend von"
        options={[
          ...optionen.map((o) => ({ value: o.id, label: o.name, group: "Kopie einer Option" })),
          { value: HEUTE, label: "Heutiger Stand der Teams", group: "Laufende Saison" },
        ]}
        value={von}
        onChange={setVon}
      />
      {von === HEUTE && (
        <fieldset className="flex flex-col gap-1">
          <legend className="type-label-medium mb-1 text-on-surface-mittel">Diese Teams kommen mit ihrer heutigen Besetzung in die Option</legend>
          {teams.length === 0 && <p>Der Verein hat noch keine Teams.</p>}
          {teams.map((t) => {
            const an = gewaehlt.includes(t.id);
            const a = stand(t);
            return (
              <div key={t.id} className="flex flex-col gap-1 border-b border-linie pb-2 last:border-0">
                <Checkbox
                  label={t.name}
                  checked={an}
                  onChange={() => setGewaehlt((g) => (an ? g.filter((x) => x !== t.id) : [...g, t.id]))}
                />
                {an && (
                  <div role="group" aria-label={`Angaben zu ${t.name}`} className="pl-7">
                    <Einordnung
                      kategorie={a.kategorie}
                      jahrgaenge={a.jahrgaenge}
                      auswahl={[...new Set([...jahrgaenge, ...a.jahrgaenge])].sort((x, y) => y - x)}
                      onKategorie={(kategorie) => setze(t, { kategorie })}
                      onJahrgaenge={(j) => setze(t, { jahrgaenge: j })}
                      fehltKategorie={geprueft && !a.kategorie}
                      fehltJahrgang={geprueft && a.jahrgaenge.length === 0}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
      )}
    </FormDialog>
  );
}

/** Nicht erfasste Spieler:in oder gesuchte Trainer:in anlegen und ändern
 *  (#736 AK 1, 2, 6). */
export function PlatzhalterDialog({
  vereinId,
  art,
  person,
  jahrgaenge,
  onClose,
  onFertig,
}: {
  vereinId: string;
  art: PersonArt;
  person?: PlanPerson;
  jahrgaenge: number[];
  onClose: () => void;
  onFertig: () => void;
}) {
  const { pending, fehler, setFehler, fuehreAus } = usePlanungAktion(onClose);
  const [name, setName] = useState(person?.name ?? "");
  const [jahr, setJahr] = useState(person?.jahrgang ? String(person.jahrgang) : "");
  const amFeld = fehler?.feld === "name";
  const spieler = art === "spieler";
  return (
    <FormDialog
      titel={person ? "Angaben ändern" : spieler ? "Nicht erfasste Spieler:in" : "Gesuchte Trainer:in"}
      knopf={person ? "Speichern" : "Aufnehmen"}
      pending={pending}
      fehler={amFeld ? null : fehler?.text}
      onClose={onClose}
      onSenden={() => {
        const problem = nameProblem(name, PLANUNG_NAME_MAX);
        if (problem) return setFehler({ text: problem.replace("einen Namen", "eine Bezeichnung"), feld: "name" });
        const j = spieler && jahr ? Number(jahr) : null;
        fuehreAus<unknown>(
          () => (person ? aenderePlatzhalterAktion(vereinId, person.k, name, j) : legePlatzhalterAnAktion(vereinId, art, name, j)),
          onFertig,
        );
      }}
    >
      <TextField
        label="Bezeichnung"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
        autoFocus
        error={amFeld}
        supportingText={amFeld ? fehler.text : spieler ? "Zum Beispiel «Zuzug aus dem Quartier»" : "Zum Beispiel «Trainer:in für Eb gesucht»"}
      />
      {spieler && (
        <Select
          label="Jahrgang (freiwillig)"
          options={[
            { value: "", label: "Ohne Jahrgang" },
            ...[...new Set([...jahrgaenge, ...(person?.jahrgang ? [person.jahrgang] : [])])]
              .sort((a, b) => b - a)
              .map((j) => ({ value: String(j), label: String(j) })),
          ]}
          value={jahr}
          onChange={setJahr}
        />
      )}
      {!person && <p className="type-body-small">Steht danach in jeder Option unter «In keinem geplanten Team».</p>}
    </FormDialog>
  );
}


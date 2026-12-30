"use client";

import { useId, useState, type ReactNode } from "react";
import { Button, Checkbox, Dialog, SectionMessage, Select, TextField } from "@/components/ui";
import {
  aenderePlatzhalterAktion,
  aendereGeplantesTeamAktion,
  legeGeplantesTeamAnAktion,
  legeOptionAnAktion,
  legePlanungAnAktion,
  legePlatzhalterAnAktion,
  setzeSaisonAktion,
  type PlanungAntwort,
} from "@/lib/actions/planung";
import {
  type PlanungKategorie,
  PLANUNG_NAME_MAX,
  jahrgaengeText,
  kategorieText,
  saisonText,
  type PersonArt,
  type PlanOption,
  type PlanPerson,
  type PlanTeam,
  type Planung,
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

// Wie im SFV: FF-7 bis FF-11 sind Kinderfussball, erst ab FF-14 beginnt der
// Juniorinnenfussball.
const KATEGORIE_GRUPPEN: [string, PlanungKategorie[]][] = [
  ["Kinderfussball", ["G", "F", "E", "FF-7", "FF-9", "FF-11"]],
  ["Juniorenfussball", ["D", "C", "B", "A"]],
  ["Juniorinnenfussball", ["FF-14", "FF-17", "FF-21"]],
];
const kategorieOptionen = KATEGORIE_GRUPPEN.flatMap(([group, ks]) => ks.map((k) => ({ value: k, label: k, group })));

const OHNE = "ohne";

const NEU = "neu";

/** Ein geplantes Team aufnehmen (#733 AK 3 bis 5) oder ändern (AK 9). */
export function TeamDialog({
  option,
  team,
  waehlbar = [],
  kategorien,
  onClose,
  onFertig,
}: {
  option: string;
  /** Gesetzt: Dieses Team wird geändert. */
  team?: PlanTeam;
  /** Die bestehenden Teams, die noch nicht in der Option stehen. */
  waehlbar?: TeamHeute[];
  kategorien: Planung["kategorien"];
  onClose: () => void;
  /** Mit der ID des Teams, das neu in der Option steht. */
  onFertig: (neu?: string) => void;
}) {
  const { pending, fehler, setFehler, fuehreAus } = usePlanungAktion(onClose);
  const [wahl, setWahl] = useState(NEU);
  const [name, setName] = useState(team?.name ?? "");
  const [kategorie, setKategorie] = useState(team ? (team.kategorie ?? OHNE) : "");
  const [geprueft, setGeprueft] = useState(false);
  const amFeld = fehler?.feld === "name";

  function waehle(w: string) {
    setWahl(w);
    const t = waehlbar.find((x) => x.id === w);
    // Die zuletzt geplante oder erkannte Kategorie steht schon da.
    setName(t?.name ?? "");
    setKategorie(t ? (t.kategorie ?? OHNE) : "");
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
        if (problem || !kategorie) return;
        const a = { name, kategorie: kategorie === OHNE ? null : kategorie };
        if (team) fuehreAus(() => aendereGeplantesTeamAktion(team.id, a), () => onFertig());
        else fuehreAus(() => legeGeplantesTeamAnAktion(option, wahl === NEU ? null : wahl, a), (r) => onFertig(r.team));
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
      <Select
        label="Alterskategorie"
        options={[...kategorieOptionen, { value: OHNE, label: "Ohne Alterskategorie", group: "Andere" }]}
        value={kategorie}
        onChange={setKategorie}
        error={geprueft && !kategorie}
        supportingText={
          geprueft && !kategorie
            ? "Wähle eine Alterskategorie."
            : kategorien[kategorie]
              ? `Jahrgänge ${jahrgaengeText(kategorien[kategorie])}`
              : "Die Jahrgänge ergeben sich aus der Kategorie und der Saison."
        }
      />
    </FormDialog>
  );
}

const HEUTE = "heute";

function SaisonWahl({ saisons, wert, onChange }: { saisons: number[]; wert: number; onChange: (s: number) => void }) {
  return (
    <Select
      label="Saison"
      options={saisons.map((s) => ({ value: String(s), label: saisonText(s) }))}
      value={String(wert)}
      onChange={(w) => onChange(Number(w))}
      supportingText="Bestimmt mit der Alterskategorie die Jahrgänge jedes Teams (Einteilung des SFV)."
    />
  );
}

/** Die Planung beginnen: für eine Saison, mit allen heutigen Teams (#733 AK 2). */
export function BeginnenDialog({ vereinId, saisons, onClose }: { vereinId: string; saisons: number[]; onClose: () => void }) {
  const { pending, fehler, setFehler, fuehreAus } = usePlanungAktion(onClose);
  // Geplant wird meist die nächste Saison.
  const [saison, setSaison] = useState(saisons[1]);
  const [name, setName] = useState("Option A");
  const amFeld = fehler?.feld === "name";
  return (
    <FormDialog
      titel="Planung beginnen"
      knopf="Beginnen"
      pending={pending}
      fehler={amFeld ? null : fehler?.text}
      onClose={onClose}
      onSenden={() => {
        const problem = nameProblem(name, PLANUNG_NAME_MAX);
        if (problem) return setFehler({ text: problem, feld: "name" });
        fuehreAus(() => legePlanungAnAktion(vereinId, name, saison), onClose);
      }}
    >
      <p>Alle heutigen Teams kommen mit ihren Spieler:innen, Trainer:innen und Kadern in die erste Option. Danach teilst du um.</p>
      <SaisonWahl saisons={saisons} wert={saison} onChange={setSaison} />
      <TextField
        label="Name der ersten Option"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
        error={amFeld}
        supportingText={amFeld ? fehler.text : `Höchstens ${PLANUNG_NAME_MAX} Zeichen`}
      />
    </FormDialog>
  );
}

/** Die Saison der ganzen Planung ändern; die Kategorien der Teams bleiben. */
export function SaisonDialog({ vereinId, saisons, saison, onClose }: { vereinId: string; saisons: number[]; saison: number; onClose: () => void }) {
  const { pending, fehler, fuehreAus } = usePlanungAktion(onClose);
  const [wahl, setWahl] = useState(saison);
  return (
    <FormDialog titel="Saison ändern" knopf="Speichern" pending={pending} fehler={fehler?.text} onClose={onClose} onSenden={() => fuehreAus(() => setzeSaisonAktion(vereinId, wahl), onClose)}>
      <SaisonWahl saisons={saisons} wert={wahl} onChange={setWahl} />
      <p className="type-body-small">Gilt für alle Optionen. Die Teams behalten ihre Alterskategorie, die Jahrgänge ändern sich.</p>
    </FormDialog>
  );
}

/** Eine weitere Option (#737 AK 1, 2): von einer anderen oder vom heutigen
 *  Stand gewählter Teams. */
export function OptionDialog({
  vereinId,
  optionen,
  aktuell,
  teams,
  vorschlag,
  onClose,
  onFertig,
}: {
  vereinId: string;
  optionen: PlanOption[];
  aktuell: string;
  teams: TeamHeute[];
  vorschlag: string;
  onClose: () => void;
  onFertig: (option: string) => void;
}) {
  const { pending, fehler, setFehler, fuehreAus } = usePlanungAktion(onClose);
  const [name, setName] = useState(vorschlag);
  const [von, setVon] = useState(aktuell);
  const [gewaehlt, setGewaehlt] = useState<string[]>(teams.map((t) => t.id));
  const amFeld = fehler?.feld === "name";
  const dabei = teams.filter((t) => gewaehlt.includes(t.id));

  return (
    <FormDialog
      titel="Option erstellen"
      knopf="Erstellen"
      breit
      pending={pending}
      fehler={amFeld ? null : fehler?.text}
      onClose={onClose}
      onSenden={() => {
        const problem = nameProblem(name, PLANUNG_NAME_MAX);
        if (problem) return setFehler({ text: problem, feld: "name" });
        if (von !== HEUTE) return fuehreAus(() => legeOptionAnAktion(vereinId, name, { von }), (w) => onFertig(w.option));
        if (dabei.length === 0) return setFehler({ text: "Wähle mindestens ein Team." });
        fuehreAus(() => legeOptionAnAktion(vereinId, name, { teams: dabei.map((t) => t.id) }), (w) => onFertig(w.option));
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
          {teams.map((t) => (
            <Checkbox
              key={t.id}
              label={t.name}
              hinweis={t.kategorie ? kategorieText(t.kategorie) : "Alterskategorie noch offen"}
              checked={gewaehlt.includes(t.id)}
              onChange={() => setGewaehlt((g) => (g.includes(t.id) ? g.filter((x) => x !== t.id) : [...g, t.id]))}
            />
          ))}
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


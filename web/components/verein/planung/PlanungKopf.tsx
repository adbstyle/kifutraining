"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarRange, CopyPlus, Eye, EyeOff, Pencil, Trash2, UserPen } from "lucide-react";
import { Button, ButtonLink, Checkbox, Dialog, Lozenge, OverflowMenu, chipBase, chipOutlined, chipSelected, type MenuItemDef } from "@/components/ui";
import { KopfAktionen, KopfKnopfText } from "@/components/layout/KopfAktionen";
import { useSnackbar } from "@/components/layout/SnackbarKontext";
import {
  benenneOptionUmAktion,
  gibOptionFreiAktion,
  loescheOptionAktion,
  loeschePlanungAktion,
  setzeBearbeitendeAktion,
} from "@/lib/actions/planung";
import { PLANUNG_NAME_MAX, PLANUNG_PFAD, saisonText, type Planung } from "@/lib/planung";
import { cn } from "@/lib/cn";
import { NameDialog, OptionDialog, Rueckfrage, SaisonDialog } from "./Dialoge";
import { istOhneAntwort, sicher, sobaldErreichbar } from "./usePlanungAktion";

const optionPfad = (id: string) => `${PLANUNG_PFAD}?option=${id}`;

/** Ein freier Name für die nächste Option: «Option B», «Option C» … */
function naechsterName(namen: string[]): string {
  const vergeben = new Set(namen.map((n) => n.toLowerCase()));
  for (let i = 0; i < 26; i++) {
    const n = `Option ${String.fromCharCode(65 + i)}`;
    if (!vergeben.has(n.toLowerCase())) return n;
  }
  return "";
}

/* Die Aktionen der Kaderplanung in der Kopfzeile: «Übernehmen» für die
   Verwaltung, alles zur offenen Option und zur ganzen Planung im Menü. Was nur
   der Verwaltung zusteht, fehlt Bearbeitenden ganz (#738 AK 2). */
export function PlanungAktionen({ planung, option, vereinId, saisons }: { planung: Planung; option: string; vereinId: string; saisons: number[] }) {
  const router = useRouter();
  const melde = useSnackbar();
  const [offen, setOffen] = useState<"option" | "name" | "weg" | "saison" | "bearbeitende" | "planungWeg" | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const o = planung.optionen.find((x) => x.id === option)!;
  const verwaltung = planung.rolle === "verwaltung";
  const zu = () => setOffen(null);

  async function freigabe(frei: boolean) {
    setLaeuft(true);
    const r = await sicher(() => gibOptionFreiAktion(vereinId, o.id, frei));
    setLaeuft(false);
    melde(r.ok ? (frei ? `${o.name} ist für alle Trainer:innen des Vereins sichtbar.` : `${o.name} ist nicht mehr freigegeben.`) : r.error);
    if (istOhneAntwort(r)) await sobaldErreichbar();
    router.refresh();
  }

  if (planung.rolle === "ansicht") return null;
  const items: MenuItemDef[] = [
    { label: "Neue Option", icon: CopyPlus, onSelect: () => setOffen("option") },
    { label: "Option umbenennen", icon: Pencil, onSelect: () => setOffen("name") },
    ...(verwaltung
      ? [
          o.freigegeben
            ? { label: "Freigabe zurücknehmen", icon: EyeOff, onSelect: () => freigabe(false) }
            : { label: "Für Trainer:innen freigeben", icon: Eye, onSelect: () => freigabe(true) },
        ]
      : []),
    ...(planung.optionen.length > 1 ? [{ label: "Option löschen", icon: Trash2, danger: true, onSelect: () => setOffen("weg") }] : []),
    { label: "Saison ändern", icon: CalendarRange, trenner: true, onSelect: () => setOffen("saison") },
    ...(verwaltung
      ? [
          { label: "Bearbeitende bestimmen", icon: UserPen, onSelect: () => setOffen("bearbeitende") },
          { label: "Ganze Planung löschen", icon: Trash2, danger: true, onSelect: () => setOffen("planungWeg") },
        ]
      : []),
  ];

  return (
    <>
      <KopfAktionen
        haupt={
          verwaltung ? (
            <ButtonLink href={`${PLANUNG_PFAD}/uebernehmen?option=${o.id}`} variant="filled">
              <KopfKnopfText label="Option übernehmen" kurz="Übernehmen" />
            </ButtonLink>
          ) : undefined
        }
        menue={<OverflowMenu items={items} gesperrt={laeuft} label="Weitere Aktionen zur Planung" />}
      />
      {offen === "option" && (
        <OptionDialog
          vereinId={vereinId}
          optionen={planung.optionen}
          aktuell={o.id}
          teams={planung.teamsHeute}
          vorschlag={naechsterName(planung.optionen.map((x) => x.name))}
          onClose={zu}
          onFertig={(id) => {
            zu();
            router.push(optionPfad(id));
          }}
        />
      )}
      {offen === "name" && (
        <NameDialog
          titel="Option umbenennen"
          knopf="Speichern"
          label="Name"
          anfang={o.name}
          max={PLANUNG_NAME_MAX}
          aktion={(name) => benenneOptionUmAktion(o.id, name)}
          onClose={zu}
          onFertig={zu}
        />
      )}
      {offen === "weg" && (
        <Rueckfrage
          titel={`${o.name} löschen?`}
          knopf="Option löschen"
          aktion={() => loescheOptionAktion(o.id)}
          onClose={zu}
          onFertig={() => {
            zu();
            router.push(PLANUNG_PFAD);
          }}
        >
          <p>Die Option mit ihren geplanten Teams wird endgültig gelöscht. Die anderen Optionen und die Teams des Vereins bleiben, wie sie sind.</p>
        </Rueckfrage>
      )}
      {offen === "planungWeg" && (
        <Rueckfrage
          titel="Ganze Planung löschen?"
          knopf="Planung löschen"
          aktion={() => loeschePlanungAktion(vereinId)}
          onClose={zu}
          onFertig={() => {
            zu();
            router.push(PLANUNG_PFAD);
          }}
        >
          <p>
            {planung.optionen.length === 1 ? "Die Option" : `Alle ${planung.optionen.length} Optionen`}, nicht erfasste Spieler:innen, gesuchte
            Trainer:innen und die Angaben, wer aufhört, werden endgültig gelöscht.
          </p>
          <p>Die Teams des Vereins und ihre Besetzung bleiben, wie sie sind.</p>
        </Rueckfrage>
      )}
      {offen === "saison" && <SaisonDialog vereinId={vereinId} saisons={saisons} saison={planung.saison} onClose={zu} />}
      {offen === "bearbeitende" && <BearbeitendeDialog planung={planung} vereinId={vereinId} onClose={zu} />}
    </>
  );
}

/** Wer ausser der Verwaltung alle Optionen bearbeitet (#738 AK 1). Jedes
 *  Häkchen gilt sofort. */
function BearbeitendeDialog({ planung, vereinId, onClose }: { planung: Planung; vereinId: string; onClose: () => void }) {
  const router = useRouter();
  const melde = useSnackbar();
  const [stand, setStand] = useState(() => new Set(planung.bearbeitende ?? []));
  const [laeuft, setLaeuft] = useState<string | null>(null);
  // Ein neuer Stand vom Server gilt, etwa nach einer ausgebliebenen Antwort.
  const [vomServer, setVomServer] = useState(planung.bearbeitende);
  if (vomServer !== planung.bearbeitende) {
    setVomServer(planung.bearbeitende);
    setStand(new Set(planung.bearbeitende ?? []));
  }
  // Trainer:innen eines Teams; die Verwaltung darf ohnehin alles.
  const zurWahl = planung.personen.filter((p) => p.art === "trainer" && !p.platzhalter && p.imVerein && !p.verwaltung);

  const merke = (k: string, an: boolean) =>
    setStand((s) => {
      const neu = new Set(s);
      if (an) neu.add(k);
      else neu.delete(k);
      return neu;
    });

  async function setze(k: string, an: boolean) {
    setLaeuft(k);
    merke(k, an);
    const r = await sicher(() => setzeBearbeitendeAktion(vereinId, k.slice(2), an));
    setLaeuft(null);
    // Auch bei Erfolg: Ein Nachladen, das vor dem Klick begann, kann den alten
    // Wert zurückgebracht haben.
    merke(k, r.ok ? an : !an);
    if (r.ok) return;
    melde(r.error);
    if (istOhneAntwort(r)) void sobaldErreichbar().then(() => router.refresh());
  }
  const schliessen = () => {
    onClose();
    router.refresh();
  };
  return (
    <Dialog
      open
      onClose={schliessen}
      title="Bearbeitende bestimmen"
      actions={
        <Button variant="outlined" onClick={schliessen}>
          Schliessen
        </Button>
      }
    >
      <p>
        Bearbeitende sehen und ändern alle Optionen, auch nicht freigegebene. Freigeben, übernehmen, die Planung löschen und Bearbeitende bestimmen
        kann nur die Vereinsverwaltung.
      </p>
      {zurWahl.length === 0 && <p className="mt-3">Ausser der Verwaltung hat der Verein noch keine Trainer:innen.</p>}
      <div className="mt-3 flex flex-col">
        {zurWahl.map((p) => (
          <Checkbox key={p.k} label={p.name} hinweis={p.email} checked={stand.has(p.k)} disabled={laeuft === p.k} onChange={(e) => setze(p.k, e.target.checked)} />
        ))}
      </div>
    </Dialog>
  );
}

/** Die Optionen der Planung nebeneinander; jede mit eigener Adresse. Die
 *  Freigabe steht bei jeder Option (#738 AK 5), ausser für Trainer:innen, die
 *  ohnehin nur freigegebene sehen. */
export function OptionenWahl({ planung, option }: { planung: Planung; option: string }) {
  return (
    <nav aria-label="Optionen der Planung" className="mt-4 mb-4 flex flex-wrap items-center gap-2">
      <span className="type-title-small mr-1 text-on-surface">Saison {saisonText(planung.saison)}</span>
      {planung.optionen.map((o) => (
        <Link
          key={o.id}
          href={optionPfad(o.id)}
          aria-current={o.id === option ? "page" : undefined}
          className={cn(chipBase, "h-auto min-h-9 max-w-full", o.id === option ? chipSelected : chipOutlined)}
        >
          <span className="min-w-0 break-words">{o.name}</span>
          {planung.rolle !== "ansicht" && (
            <Lozenge appearance={o.freigegeben ? "information" : "neutral"}>{o.freigegeben ? "freigegeben" : "nicht freigegeben"}</Lozenge>
          )}
        </Link>
      ))}
      {planung.optionen.length > 1 && (
        <ButtonLink href={`${PLANUNG_PFAD}/vergleich?a=${option}`} variant="text">
          Vergleichen
        </ButtonLink>
      )}
    </nav>
  );
}

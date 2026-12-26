"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, CalendarRange, Pencil, Trash2, UserPen } from "lucide-react";
import { Button, ButtonLink, Checkbox, Dialog, OverflowMenu, TabNav, type MenuItemDef } from "@/components/ui";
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

/* Die Aktionen der Kaderplanung in der Kopfzeile: «Option erstellen», im Menü
   nur, was die Optionen gemeinsam betrifft; was eine einzelne betrifft, steht
   unter den Reitern (`OptionenTabs`). Vergleichen darf, wer die Planung sieht;
   das Übrige fehlt Trainer:innen ohne Recht, was nur der Verwaltung zusteht,
   auch Bearbeitenden (#738 AK 2). */
export function PlanungAktionen({ planung, option, vereinId, saisons }: { planung: Planung; option: string; vereinId: string; saisons: number[] }) {
  const router = useRouter();
  const [offen, setOffen] = useState<"option" | "saison" | "bearbeitende" | "planungWeg" | null>(null);
  const verwaltung = planung.rolle === "verwaltung";
  const zu = () => setOffen(null);

  const darf = planung.rolle !== "ansicht";
  const items: MenuItemDef[] = [
    ...(planung.optionen.length > 1
      ? [{ label: "Optionen vergleichen", icon: ArrowLeftRight, onSelect: () => router.push(`${PLANUNG_PFAD}/vergleich?a=${option}`) }]
      : []),
    ...(darf ? [{ label: "Saison ändern", icon: CalendarRange, onSelect: () => setOffen("saison") }] : []),
    ...(verwaltung
      ? [
          { label: "Bearbeitende bestimmen", icon: UserPen, onSelect: () => setOffen("bearbeitende") },
          { label: "Ganze Planung löschen", icon: Trash2, danger: true, onSelect: () => setOffen("planungWeg") },
        ]
      : []),
  ];
  if (!darf && items.length === 0) return null;

  return (
    <>
      <KopfAktionen
        haupt={
          darf && (
            <Button aria-haspopup="dialog" onClick={() => setOffen("option")}>
              <KopfKnopfText label="Option erstellen" kurz="Erstellen" />
            </Button>
          )
        }
        menue={<OverflowMenu items={items} label="Weitere Aktionen zur Planung" />}
      />
      {offen === "option" && (
        <OptionDialog
          vereinId={vereinId}
          optionen={planung.optionen}
          aktuell={option}
          teams={planung.teamsHeute}
          vorschlag={naechsterName(planung.optionen.map((x) => x.name))}
          onClose={zu}
          onFertig={(id) => {
            zu();
            router.push(optionPfad(id));
          }}
        />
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

/** Die Optionen der Planung als Reiter, jede mit eigener Adresse. Darunter, was
 *  für die offene gilt: links leise Saison und Freigabe (#738 AK 5; Trainer:innen
 *  sehen ohnehin nur freigegebene), rechts die Aktionen
 *  zur offenen Option: Freigeben und Übernehmen nur für die Verwaltung,
 *  Umbenennen und Löschen auch für Bearbeitende. */
export function OptionenTabs({ planung, option, vereinId }: { planung: Planung; option: string; vereinId: string }) {
  const router = useRouter();
  const melde = useSnackbar();
  const [laeuft, setLaeuft] = useState(false);
  const [offen, setOffen] = useState<"name" | "weg" | null>(null);
  const zu = () => setOffen(null);
  const o = planung.optionen.find((x) => x.id === option)!;

  async function freigabe(frei: boolean) {
    setLaeuft(true);
    const r = await sicher(() => gibOptionFreiAktion(vereinId, o.id, frei));
    setLaeuft(false);
    melde(r.ok ? (frei ? `${o.name} ist für alle Trainer:innen des Vereins sichtbar.` : `${o.name} ist nicht mehr freigegeben.`) : r.error);
    if (istOhneAntwort(r)) await sobaldErreichbar();
    router.refresh();
  }

  return (
    <>
      <TabNav
        ariaLabel="Optionen der Planung"
        className="mt-2"
        items={planung.optionen.map((x) => ({ label: x.name, href: optionPfad(x.id), current: x.id === option }))}
      />
      <div className="mt-3 mb-4 flex min-h-9 flex-wrap items-center gap-2">
        <p className="type-body-small mr-auto text-on-surface-mittel max-md:w-[calc(100%-2.75rem)]">
          Saison {saisonText(planung.saison)}
          {planung.rolle !== "ansicht" && (o.freigegeben ? " · Für Trainer:innen freigegeben" : " · Nicht freigegeben")}
        </p>
        {planung.rolle === "verwaltung" && (
          <>
            {/* aria-disabled statt disabled: Der Knopf behält den Fokus. */}
            <Button variant="outlined" className="aria-disabled:opacity-40 max-md:order-2" aria-disabled={laeuft || undefined} onClick={() => !laeuft && freigabe(!o.freigegeben)}>
              {o.freigegeben ? "Freigabe zurücknehmen" : "Option freigeben"}
            </Button>
            <ButtonLink href={`${PLANUNG_PFAD}/uebernehmen?option=${o.id}`} variant="outlined" className="max-md:order-2">
              Option übernehmen
            </ButtonLink>
          </>
        )}
        {planung.rolle !== "ansicht" && (
          // Auf schmalen Seiten rückt das Menü neben die Saison: In einer eigenen Zeile
          // ragte es links aus dem Bild.
          <OverflowMenu
            className="max-md:order-1"
            label={`Weitere Aktionen zu ${o.name}`}
            items={[
              { label: "Option umbenennen", icon: Pencil, onSelect: () => setOffen("name") },
              ...(planung.optionen.length > 1 ? [{ label: "Option löschen", icon: Trash2, danger: true, onSelect: () => setOffen("weg") }] : []),
            ]}
          />
        )}
      </div>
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
    </>
  );
}

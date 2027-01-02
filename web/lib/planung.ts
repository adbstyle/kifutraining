// Kaderplanung (Epic #731, Stories #733 bis #739): Formen, Regeln und Sätze.
//
// Hier steht, was Oberfläche und Prüfskript teilen: was Verschieben und
// zusätzlich Zuteilen mit Teams und Kadern macht, welche Änderungen daraus an
// die Datenebene gehen, das Eingrenzen und der Vergleich zweier Optionen.
//
// REIN: keine Server-Importe — `check:planung` lädt diese Datei mit tsx.
import { SPIELER_MAX, aufzaehlung } from "@/lib/spieler";
import { falteSuchtext } from "@/lib/team-spielerliste";
import { VEREIN_TEAMS_MAX } from "@/lib/verein";
import { datumKurz } from "@/lib/zeit";

/** Zwilling der Funktion `planung_kategorien`: G bis A und die
 *  FF-Kategorien des SFV (#733 AK 6). Ihre Jahrgänge rechnet die
 *  Datenbank aus der Saison der Planung; hier stehen sie nicht noch einmal. */
export const PLANUNG_KATEGORIEN = ["G", "F", "E", "D", "C", "B", "A", "FF-7", "FF-9", "FF-11", "FF-14", "FF-17", "FF-21"] as const;
export type PlanungKategorie = (typeof PLANUNG_KATEGORIEN)[number];
/** Zwilling des Triggers `planung_kader_grenze` (#735 AK 5). */
export const PLANUNG_KADER_MAX = 20;
/** Zwillinge der CHECKs `pt_name`, `po_name`, `pp_bezeichnung` und `pk_name`. */
export const PLANUNG_NAME_MAX = 60;
export const PLANUNG_KADER_NAME_MAX = 30;

/** Eine Saison ist das Kalenderjahr, in dem sie beginnt: 2027 heisst «2027/28». */
export const saisonText = (saison: number) => `${saison}/${String((saison + 1) % 100).padStart(2, "0")}`;

/** Die laufende Saison; sie beginnt am 1. Juli. Zwilling von
 *  `planung_saison_laufend`. */
export function laufendeSaison(jetzt: Date): number {
  const [jahr, monat] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit" }).format(jetzt).split("-").map(Number);
  return monat >= 7 ? jahr : jahr - 1;
}

/** Die Saisons zur Auswahl: die laufende und die zwei nächsten, dazu die schon
 *  gewählte. */
export const saisonAuswahl = (jetzt: Date, gewaehlt?: number): number[] => {
  const l = laufendeSaison(jetzt);
  return [...new Set([l, l + 1, l + 2, ...(gewaehlt === undefined ? [] : [gewaehlt])])].sort((a, b) => a - b);
};

export const PLANUNG_PFAD = "/verein/planung";

/** Die Sätze zu den Markern der Datenebene (Migration kaderplanung). */
export const PLANUNG_MELDUNG = {
  PLANUNG_NICHT_GEFUNDEN: "Diese Option gibt es nicht mehr, oder du darfst sie nicht bearbeiten.",
  PLANUNG_UEBERHOLT: "Die Planung hat sich inzwischen geändert. Hier steht jetzt der neue Stand.",
  PLANUNG_BESTEHT_SCHON: "Der Verein hat schon eine Planung.",
  PLANUNG_LETZTE_OPTION: "Die letzte Option lässt sich nicht löschen. Lösche stattdessen die ganze Planung.",
  PLANUNG_TEAM_SCHON_DABEI: "Dieses Team ist schon in der Option.",
  PLANUNG_NAME_TEAM: "In dieser Option trägt schon ein anderes Team diesen Namen.",
  PLANUNG_NAME_OPTION: "In der Planung trägt schon eine andere Option diesen Namen.",
  PLANUNG_NAME_KADER: "In diesem Team trägt schon ein anderer Kader diesen Namen.",
  PLANUNG_ZU_VIELE_KADER: `Ein Team hat höchstens ${PLANUNG_KADER_MAX} Kader.`,
  PLANUNG_ANGABEN_UNGUELTIG: "Diese Angaben lassen sich so nicht speichern. Prüfe sie und versuche es noch einmal.",
} as const;
export type PlanungMarker = keyof typeof PLANUNG_MELDUNG;

/** Marker, nach denen die offene Seite überholt ist: Sie lädt neu. */
export const PLANUNG_NEU_LADEN: readonly PlanungMarker[] = ["PLANUNG_NICHT_GEFUNDEN", "PLANUNG_UEBERHOLT", "PLANUNG_BESTEHT_SCHON"];

// ── Formen ──────────────────────────────────────────────────────────────────

export type PlanungRolle = "verwaltung" | "bearbeitung" | "ansicht";
export type PersonArt = "spieler" | "trainer";

/** Eine Person der Planung. `k` ist die Kennung der Datenebene: «s:» Spieler:in,
 *  «t:» Trainer:in, «p:» Platzhalter (nicht erfasst bzw. gesucht). */
export type PlanPerson = {
  k: string;
  art: PersonArt;
  name: string;
  jahrgang: number | null;
  platzhalter: boolean;
  hoertAuf: boolean;
  /** Die Teams, denen sie heute angehört. */
  heute: string[];
  imVerein: boolean;
  /** Trainer:in aus der Vereinsverwaltung. */
  verwaltung?: boolean;
  /** Nur für die Vereinsverwaltung (#738 AK 6). */
  email?: string;
};
export type PlanKader = { id: string; herkunft: string; name: string; personen: string[] };
export type PlanTeam = {
  id: string;
  /** Dieselbe über alle Kopien eines Teams (#737 AK 6). */
  herkunft: string;
  /** Das bestehende Team; `null` = neues Team. */
  teamId: string | null;
  name: string;
  /** `null`: noch nicht bestimmt, etwa bei einem Team ohne erkennbare Kategorie. */
  kategorie: string | null;
  /** Die der Kategorie in der Saison der Planung; leer ohne Kategorie. */
  jahrgaenge: number[];
  personen: string[];
  kader: PlanKader[];
};
export type PlanOption = { id: string; name: string; freigegeben: boolean; teams: number };
export type TeamHeute = { id: string; name: string; /** Die zuletzt geplante, sonst die erkannte. */ kategorie: string | null };
export type Planung = {
  rolle: PlanungRolle;
  saison: number;
  /** Die Jahrgänge je Alterskategorie in dieser Saison. */
  kategorien: Record<string, number[]>;
  optionen: PlanOption[];
  teamsHeute: TeamHeute[];
  /** Kennungen («t:»); `null`, wenn die Person sie nicht sehen darf. */
  bearbeitende: string[] | null;
  personen: PlanPerson[];
  details: { id: string; teams: PlanTeam[] }[];
};

type PersonRoh = { k: string; ha?: boolean; heute?: string[] };
export type PlanungRoh = {
  rolle: PlanungRolle;
  planung: string | null;
  saison?: number;
  kategorien?: Record<string, number[]>;
  optionen?: PlanOption[];
  teams_heute?: { id: string; name: string; kategorie?: string | null }[];
  bearbeitende?: string[] | null;
  spieler?: (PersonRoh & { v: string; n: string; j: number })[];
  trainer?: (PersonRoh & { name: string; im_verein: boolean; verwaltung?: boolean; email?: string })[];
  platzhalter?: { k: string; art: PersonArt; name: string; j: number | null }[];
  details?: { id: string; teams: (Omit<PlanTeam, "teamId" | "jahrgaenge"> & { team: string | null })[] }[];
};

const nachName = (a: string, b: string) => a.localeCompare(b, "de", { numeric: true, sensitivity: "base" });

/** Die Antwort von `verein_planung_lesen`; `null` ohne Planung (bzw. ohne eine,
 *  die die Person sehen darf). Personen nach Namen, Zuteilungen in derselben
 *  Folge — so steht dieselbe Person überall an der gleichen Stelle. */
export function planungAus(r: PlanungRoh): Planung | null {
  if (!r.planung || !r.optionen || !r.details || !r.saison) return null;
  const kategorien = r.kategorien ?? {};
  const personen: PlanPerson[] = [
    ...(r.spieler ?? []).map((s) => ({
      k: s.k, art: "spieler" as const, name: `${s.v} ${s.n}`, jahrgang: s.j, platzhalter: false,
      hoertAuf: s.ha === true, heute: s.heute ?? [], imVerein: true,
    })),
    ...(r.trainer ?? []).map((t) => ({
      k: t.k, art: "trainer" as const, name: t.name, jahrgang: null, platzhalter: false,
      hoertAuf: t.ha === true, heute: t.heute ?? [], imVerein: t.im_verein, verwaltung: t.verwaltung === true, ...(t.email ? { email: t.email } : {}),
    })),
    ...(r.platzhalter ?? []).map((p) => ({
      k: p.k, art: p.art, name: p.name, jahrgang: p.j, platzhalter: true, hoertAuf: false, heute: [], imVerein: true,
    })),
  ];
  const ordner = new Intl.Collator("de", { numeric: true, sensitivity: "base" });
  personen.sort((a, b) => ordner.compare(a.name, b.name) || (a.jahrgang ?? 0) - (b.jahrgang ?? 0) || (a.k < b.k ? -1 : 1));
  const rang = new Map(personen.map((p, i) => [p.k, i]));
  const geordnet = (ks: string[]) => ks.filter((k) => rang.has(k)).sort((a, b) => rang.get(a)! - rang.get(b)!);
  return {
    rolle: r.rolle,
    saison: r.saison,
    kategorien,
    optionen: r.optionen,
    teamsHeute: (r.teams_heute ?? [])
      .map((t) => ({ id: t.id, name: t.name, kategorie: t.kategorie ?? null }))
      .sort((a, b) => nachName(a.name, b.name)),
    bearbeitende: r.bearbeitende ?? null,
    personen,
    details: r.details.map((d) => ({
      id: d.id,
      teams: d.teams.map(({ team, ...t }) => ({
        ...t, teamId: team, jahrgaenge: kategorien[t.kategorie ?? ""] ?? [], personen: geordnet(t.personen), kader: t.kader.map((k) => ({ ...k, personen: geordnet(k.personen) })),
      })),
    })),
  };
}

// ── Zuteilen ────────────────────────────────────────────────────────────────

/** Wo eine Person steht oder hinkommt: ein geplantes Team, darin ein Kader oder
 *  «ohne Kader» (`kader: null`). `null` als Ort heisst «in keinem geplanten Team». */
export type Ort = { team: string; kader: string | null };
export type Auswahl = { k: string; art: PersonArt; von: Ort | null };

/** `verschieben`: am neuen Ort statt am alten; `dazu`: am neuen Ort zusätzlich. */
export type Zuteilart = "verschieben" | "dazu";

type Besetzung = { personen: Set<string>; kader: Map<string, Set<string>> };
const alsBesetzung = (teams: PlanTeam[]) =>
  new Map<string, Besetzung>(
    teams.map((t) => [t.id, { personen: new Set(t.personen), kader: new Map(t.kader.map((k) => [k.id, new Set(k.personen)])) }]),
  );
const ausTeam = (b: Besetzung | undefined, k: string) => {
  b?.personen.delete(k);
  b?.kader.forEach((s) => s.delete(k));
};

function zurueck(teams: PlanTeam[], b: Map<string, Besetzung>, rang: Map<string, number>): PlanTeam[] {
  const liste = (alt: string[], neu: Set<string>) =>
    alt.length === neu.size && alt.every((k) => neu.has(k)) ? alt : [...neu].sort((x, y) => (rang.get(x) ?? 0) - (rang.get(y) ?? 0));
  return teams.map((t) => {
    const neu = b.get(t.id)!;
    const personen = liste(t.personen, neu.personen);
    const kader = t.kader.map((k) => {
      const p = liste(k.personen, neu.kader.get(k.id)!);
      return p === k.personen ? k : { ...k, personen: p };
    });
    // Unverändertes bleibt dasselbe Objekt: Nur betroffene Karten zeichnen neu.
    return personen === t.personen && kader.every((k, i) => k === t.kader[i]) ? t : { ...t, personen, kader };
  });
}

/** Der Stand nach dem Zuteilen. Verschieben in ein anderes Team nimmt die Person
 *  samt Kadern aus dem alten; innerhalb des Teams ersetzt es nur den Kader, aus
 *  dem sie kommt, und «ohne Kader» nimmt sie aus allen Kadern des Teams. Ein
 *  Kader gilt nur für Spieler:innen (#735 OoS 1). */
export function zuteilen(teams: PlanTeam[], auswahl: Auswahl[], ziel: Ort, art: Zuteilart, rang: Map<string, number>): PlanTeam[] {
  const b = alsBesetzung(teams);
  const z = b.get(ziel.team);
  if (!z) return teams;
  for (const a of auswahl) {
    const zielKader = a.art === "spieler" && ziel.kader ? z.kader.get(ziel.kader) : undefined;
    if (art === "verschieben" && a.von) {
      if (a.von.team !== ziel.team) ausTeam(b.get(a.von.team), a.k);
      else if (zielKader) z.kader.get(a.von.kader ?? "")?.delete(a.k);
      else if (a.art === "spieler") z.kader.forEach((s) => s.delete(a.k));
    }
    z.personen.add(a.k);
    zielKader?.add(a.k);
  }
  return zurueck(teams, b, rang);
}

/** Aus dem geplanten Team nehmen, samt dessen Kadern. */
export function herausnehmen(teams: PlanTeam[], auswahl: Auswahl[], rang: Map<string, number>): PlanTeam[] {
  const b = alsBesetzung(teams);
  for (const a of auswahl) if (a.von) ausTeam(b.get(a.von.team), a.k);
  return zurueck(teams, b, rang);
}

/** Nur aus dem Kader nehmen; im Team bleibt die Person. */
export function ausKaderNehmen(teams: PlanTeam[], auswahl: Auswahl[], rang: Map<string, number>): PlanTeam[] {
  const b = alsBesetzung(teams);
  for (const a of auswahl) if (a.von?.kader) b.get(a.von.team)?.kader.get(a.von.kader)?.delete(a.k);
  return zurueck(teams, b, rang);
}

/** «Rückgängig»: Die genannten Personen stehen wieder, wo sie in `vorher`
 *  standen. Alles andere bleibt: Teams und Kader, die erst danach dazukamen,
 *  rührt es nicht an, weggefallene lässt es aus. */
export function zurueckstellen(teams: PlanTeam[], vorher: PlanTeam[], ks: string[], rang: Map<string, number>): PlanTeam[] {
  const b = alsBesetzung(teams);
  const v = alsBesetzung(vorher);
  for (const [id, t] of b) {
    const damals = v.get(id);
    if (!damals) continue;
    for (const k of ks) {
      if (!damals.personen.has(k)) {
        ausTeam(t, k);
        continue;
      }
      t.personen.add(k);
      t.kader.forEach((s, kader) => {
        const war = damals.kader.get(kader);
        if (war) void (war.has(k) ? s.add(k) : s.delete(k));
      });
    }
  }
  return zurueck(teams, b, rang);
}

/** Die Auswahl ohne Einträge, die am Brett nicht mehr stehen: Person, Team oder
 *  Kader ist weg, die Person steht dort nicht mehr, oder der Filter blendet sie
 *  aus. Sonst träfe die nächste Sammelaktion Unsichtbares. Bleibt alles gültig,
 *  kommt dieselbe Map zurück. */
export function auswahlAbgleichen(auswahl: Map<string, Auswahl>, teams: PlanTeam[], treffer: Pick<PlanPerson, "k" | "imVerein">[]): Map<string, Auswahl> {
  if (auswahl.size === 0) return auswahl;
  const sichtbar = new Map(treffer.map((p) => [p.k, p.imVerein]));
  const steht = ({ k, art, von }: Auswahl) => {
    if (!sichtbar.has(k)) return false;
    // Wer den Verein verlassen hat, steht nicht unter «In keinem geplanten Team».
    if (!von) return sichtbar.get(k) === true && !teams.some((t) => t.personen.includes(k));
    const t = teams.find((x) => x.id === von.team);
    if (!t?.personen.includes(k)) return false;
    if (von.kader) return t.kader.some((x) => x.id === von.kader && x.personen.includes(k));
    // «Ohne Kader» bzw. ein Team ohne Kader.
    return art === "trainer" || !t.kader.some((x) => x.personen.includes(k));
  };
  const gueltig = [...auswahl].filter(([, a]) => steht(a));
  return gueltig.length === auswahl.size ? auswahl : new Map(gueltig);
}

/** Die Paare [Ziel, Person] für `verein_planung_besetzung_aendern`. */
export type Besetzungsaenderung = { weg: [string, string][]; dazu: [string, string][]; kaderWeg: [string, string][]; kaderDazu: [string, string][] };

export function aenderungZwischen(alt: PlanTeam[], neu: PlanTeam[]): Besetzungsaenderung | null {
  const r: Besetzungsaenderung = { weg: [], dazu: [], kaderWeg: [], kaderDazu: [] };
  const altNach = new Map(alt.map((t) => [t.id, t]));
  for (const n of neu) {
    const a = altNach.get(n.id);
    if (!a || a === n) continue;
    const vorher = new Set(a.personen);
    const nachher = new Set(n.personen);
    for (const k of a.personen) if (!nachher.has(k)) r.weg.push([n.id, k]);
    for (const k of n.personen) if (!vorher.has(k)) r.dazu.push([n.id, k]);
    for (const nk of n.kader) {
      const ak = a.kader.find((x) => x.id === nk.id);
      if (!ak || ak === nk) continue;
      const kv = new Set(ak.personen);
      const kn = new Set(nk.personen);
      // Wer aus dem Team geht, verlässt die Kader von selbst.
      for (const k of ak.personen) if (!kn.has(k) && nachher.has(k)) r.kaderWeg.push([nk.id, k]);
      for (const k of nk.personen) if (!kv.has(k)) r.kaderDazu.push([nk.id, k]);
    }
  }
  return r.weg.length + r.dazu.length + r.kaderWeg.length + r.kaderDazu.length > 0 ? r : null;
}

// ── Anzeigen und Eingrenzen ─────────────────────────────────────────────────

/** Spieler:innen eines Teams ohne Kader (#735 AK 8). */
export function ohneKader(team: PlanTeam, spieler: string[]): string[] {
  if (team.kader.length === 0) return spieler;
  const drin = new Set(team.kader.flatMap((k) => k.personen));
  return spieler.filter((k) => !drin.has(k));
}

/** Passt der Jahrgang zum geplanten Team? Ohne Jahrgang oder ohne
 *  Alterskategorie gibt es nichts zu melden (#734 AK 8). */
export function jahrgangPasst(p: PlanPerson, team: PlanTeam): boolean {
  return p.art === "trainer" || p.jahrgang === null || team.kategorie === null || team.jahrgaenge.includes(p.jahrgang);
}

/** Wonach der Filter «Status» eingrenzt; die Reihenfolge ist die der Auswahl.
 *  «vakant» ist die gesuchte Trainer:in, «nicht erfasst» die Spieler:in ohne
 *  Eintrag im Verein: dieselben Wörter trägt die Zeile der Person. */
export const PLAN_STATUS = { hoert_auf: "Hört auf", vakant: "Vakant", nicht_erfasst: "Nicht erfasst" } as const;
export type PlanStatus = keyof typeof PLAN_STATUS;

/** Trifft der Status auf die Person zu? */
export function hatStatus(p: PlanPerson, s: PlanStatus): boolean {
  if (s === "hoert_auf") return p.hoertAuf;
  return p.platzhalter && p.art === (s === "vakant" ? "trainer" : "spieler");
}

/** Das Wort unter dem Namen eines freien Eintrags. */
export const platzhalterText = (art: PersonArt) => PLAN_STATUS[art === "spieler" ? "nicht_erfasst" : "vakant"].toLowerCase();

export type PlanFilter = { suche: string; art: PersonArt | null; jahrgaenge: number[]; status: PlanStatus[] };
export const KEIN_FILTER: PlanFilter = { suche: "", art: null, jahrgaenge: [], status: [] };
export const filterAktiv = (f: PlanFilter) => f.suche !== "" || f.art !== null || f.jahrgaenge.length > 0 || f.status.length > 0;

/** Die gewählten Teams in der Reihenfolge der Option. Ist keines gewählt oder
 *  keines der gewählten mehr da, sind es alle. */
export function eingegrenzteTeams(teams: PlanTeam[], gewaehlt: string[]): PlanTeam[] {
  const wahl = teams.filter((t) => gewaehlt.includes(t.id));
  return wahl.length > 0 ? wahl : teams;
}

/** Kommt jedes gesuchte Wort im Namen vor? Ohne Gross/Klein und Akzente, so
 *  findet sich eine Person auch mit «Nachname Vorname». */
export function namePasst(name: string, suche: string): boolean {
  const gefaltet = falteSuchtext(name);
  return falteSuchtext(suche).split(" ").every((wort) => gefaltet.includes(wort));
}

/** Ein Jahrgang grenzt auf Spieler:innen ein: Trainer:innen haben keinen.
 *  Mehrere Status gelten als «oder», wie mehrere Jahrgänge. */
export function trifft(p: PlanPerson, f: PlanFilter): boolean {
  return (
    namePasst(p.name, f.suche) &&
    (f.art === null || p.art === f.art) &&
    (f.jahrgaenge.length === 0 || (p.jahrgang !== null && f.jahrgaenge.includes(p.jahrgang))) &&
    (f.status.length === 0 || f.status.some((s) => hatStatus(p, s)))
  );
}

/** Die Jahrgänge zur Auswahl für nicht erfasste Spieler:innen: die der letzten zwei Jahrzehnte
 *  Junior:innen, dazu die übergebenen (im Verein vorhandene, geplante Saison). */
export function jahrgangsAuswahl(jahr: number, vorhandene: (number | null)[]): number[] {
  const alle = new Set<number>(Array.from({ length: 17 }, (_, i) => jahr - 4 - i));
  for (const j of vorhandene) if (j !== null) alle.add(j);
  return [...alle].sort((a, b) => b - a);
}

/** Jahrgänge knapp: «2015–2017, 2019». */
export function jahrgaengeText(jahrgaenge: number[]): string {
  const s = [...jahrgaenge].sort((a, b) => a - b);
  const teile: string[] = [];
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    teile.push(j - i >= 2 ? `${s[i]}–${s[j]}` : s.slice(i, j + 1).join(", "));
    i = j + 1;
  }
  return teile.join(", ");
}

/** Für die Vorlesehilfe und die Auswahl: was die Kategorie ist. */
export const kategorieText = (k: string) => `Kategorie ${k}`;

export const personenZahl = (n: number) => `${n} ${n === 1 ? "Person" : "Personen"}`;
export const spielerZahl = (n: number) => `${n} Spieler:in${n === 1 ? "" : "nen"}`;

// ── Vergleich zweier Optionen (#737 AK 5, 6) ────────────────────────────────

export type Abweichung = { nurA: string[]; nurB: string[] };
export type KaderVergleich = { name: string; nur?: "a" | "b"; frueher?: string; personen: Abweichung };
export type TeamVergleich = {
  schluessel: string;
  name: string;
  nur?: "a" | "b";
  /** Unterschiede bei Name und Kategorie, als fertige Sätze. */
  angaben: string[];
  spieler: Abweichung;
  trainer: Abweichung;
  kader: KaderVergleich[];
  gleich: boolean;
};

const unterschied = (a: string[], b: string[]): Abweichung => {
  const sa = new Set(a);
  const sb = new Set(b);
  return { nurA: a.filter((k) => !sb.has(k)), nurB: b.filter((k) => !sa.has(k)) };
};
const leer = (x: Abweichung) => x.nurA.length === 0 && x.nurB.length === 0;
const kaderSchluessel = (n: string) => n.trim().replace(/\s+/g, " ").toLowerCase();

/** Team für Team, zuerst in der Folge von A, dann was nur in B steht. Gleiche
 *  Kader erkennt der Vergleich an der Herkunft, sonst am Namen. */
export function vergleiche(a: PlanTeam[], b: PlanTeam[], istTrainer: (k: string) => boolean): TeamVergleich[] {
  const eintrag = (ta: PlanTeam | undefined, tb: PlanTeam | undefined): TeamVergleich => {
    const t = (ta ?? tb)!;
    const kaderB = [...(tb?.kader ?? [])];
    const paare: [PlanKader | undefined, PlanKader | undefined][] = [];
    const offen: PlanKader[] = [];
    for (const k of ta?.kader ?? []) {
      const i = kaderB.findIndex((x) => x.herkunft === k.herkunft);
      if (i >= 0) paare.push([k, kaderB.splice(i, 1)[0]]);
      else offen.push(k);
    }
    for (const k of offen) {
      const i = kaderB.findIndex((x) => kaderSchluessel(x.name) === kaderSchluessel(k.name));
      paare.push([k, i >= 0 ? kaderB.splice(i, 1)[0] : undefined]);
    }
    for (const k of kaderB) paare.push([undefined, k]);
    const kader = paare
      .map(([ka, kb]): KaderVergleich => ({
        name: (kb ?? ka)!.name,
        nur: ka && kb ? undefined : ka ? "a" : "b",
        frueher: ka && kb && ka.name !== kb.name ? ka.name : undefined,
        personen: unterschied(ka?.personen ?? [], kb?.personen ?? []),
      }))
      .filter((k) => k.nur || k.frueher || !leer(k.personen));
    const angaben: string[] = [];
    if (ta && tb) {
      if (ta.name !== tb.name) angaben.push(`Name: ${ta.name} statt ${tb.name}`);
      if (ta.kategorie !== tb.kategorie) angaben.push(`Kategorie: ${ta.kategorie ?? "keine"} statt ${tb.kategorie ?? "keine"}`);
    }
    const alle = unterschied(ta?.personen ?? [], tb?.personen ?? []);
    const teil = (trainer: boolean): Abweichung => ({
      nurA: alle.nurA.filter((k) => istTrainer(k) === trainer),
      nurB: alle.nurB.filter((k) => istTrainer(k) === trainer),
    });
    return {
      schluessel: t.herkunft,
      name: t.name,
      nur: ta && tb ? undefined : ta ? "a" : "b",
      angaben,
      spieler: teil(false),
      trainer: teil(true),
      kader,
      gleich: !!ta && !!tb && angaben.length === 0 && leer(alle) && kader.length === 0,
    };
  };
  const nachB = new Map(b.map((t) => [t.herkunft, t]));
  const inA = new Set(a.map((t) => t.herkunft));
  return [...a.map((t) => eintrag(t, nachB.get(t.herkunft))), ...b.filter((t) => !inA.has(t.herkunft)).map((t) => eintrag(undefined, t))];
}

// ── Übernehmen (#739) ───────────────────────────────────────────────────────

export type PersonKurz = { id: string; name: string; jahrgang?: number };
type KaderDazu = { name: string; spieler: PersonKurz[] };
type KaderGeaendert = { name: string; vorher: string | null; dazu: PersonKurz[]; weg: PersonKurz[] };
export type Unterschied = {
  /** Der frühere Name; `null`, wenn er gleich bleibt. */
  name: string | null;
  spieler_dazu: PersonKurz[];
  spieler_weg: PersonKurz[];
  spieler_geloescht: number;
  trainer_dazu: PersonKurz[];
  trainer_weg: PersonKurz[];
  trainer_geloescht: number;
  kader_dazu: KaderDazu[];
  kader_weg: string[];
  kader_geaendert: KaderGeaendert[];
};
export type VorschauTeam = {
  name: string;
  neu: boolean;
  /** Was sich ausserhalb der Planung geändert hat (AK 7). */
  geaendert: Unterschied | null;
  /** Wer nicht mitkommt (AK 8). */
  nicht_uebernommen: { grund: "hoert_auf" | "platzhalter" | "nicht_im_verein"; art: PersonArt; name: string }[];
  // Nur ohne Hindernisse:
  unterschied?: Unterschied;
  schnuppern_endet?: PersonKurz[];
  kader_bleiben?: string[];
  spieler?: number;
  trainer?: number;
  /** Verfallende Ab- und Anmeldungen zu künftigen Terminen. */
  meldungen?: number;
  /** Verfallende Kennzeichnungen als nicht aufgeboten an künftigen Spielen. */
  kennzeichnungen?: number;
};
export type Hindernis = {
  art: "leer" | "teams_zahl" | "team_name" | "spieler_zahl" | "spieler_doppelt" | "kader_zahl" | "kader_name" | "schnuppern";
  teams?: string[];
  personen?: PersonKurz[];
  zahl?: number;
  kader?: string;
};
export type TerminOhne = { team: string; art: "training" | "spiel"; datum: string; beginn: string; bezeichnung: string | null };
export type Vorschau = {
  stand: string;
  hindernisse: Hindernis[];
  teams: VorschauTeam[];
  spielerzahl_entfaellt?: number;
  termine_ohne?: TerminOhne[];
  verlassen?: PersonKurz[];
};

export const personText = (p: PersonKurz) => (p.jahrgang ? `${p.name} (${p.jahrgang})` : p.name);
const zitat = (n: string) => `«${n}»`;

/** Die Meldung nach dem Übernehmen, in der Anwendung und beim KI-Assistenten. */
export const uebernommenText = (option: string) =>
  `${option} ist übernommen. Die Teams des Vereins haben jetzt die geplante Besetzung. Benachrichtigt wurde niemand.`;

/** Ein Hindernis als Satz: was im Weg steht und wo (AK 10). Zwillinge der
 *  Zahlen: `teams_vorher`, `team_spieler_vorher`, `kader_grenze`. */
export function hindernisText(h: Hindernis): string {
  const teams = (h.teams ?? []).map(zitat);
  const wer = aufzaehlung((h.personen ?? []).map(personText));
  switch (h.art) {
    case "leer":
      return "Die Option hat keine geplanten Teams.";
    case "teams_zahl":
      return `Der Verein hätte danach ${h.zahl} Teams. Höchstens ${VEREIN_TEAMS_MAX} sind möglich.`;
    case "team_name":
      return `Das geplante Team ${teams[0]} heisst gleich wie das bestehende Team ${teams[1]}, das nicht in der Option steht.`;
    case "spieler_zahl":
      return `Das Team ${teams[0]} hätte ${h.zahl} Spieler:innen. Höchstens ${SPIELER_MAX} sind möglich.`;
    case "spieler_doppelt":
      return `Im Team ${teams[0]} stehen mehrere Einträge mit gleichem Namen und Jahrgang: ${wer}.`;
    case "kader_zahl":
      return `Das Team ${teams[0]} hätte ${h.zahl} Kader, bestehende mitgezählt. Höchstens ${PLANUNG_KADER_MAX} sind möglich.`;
    case "kader_name":
      return `Im Team ${teams[0]} soll ein bestehender Kader neu ${zitat(h.kader ?? "")} heissen. Diesen Namen trägt dort schon ein Kader, der nicht in der Option steht.`;
    case "schnuppern":
      return `${wer} schnuppert und kann nur in einem Team sein. Danach wären es mehrere: ${aufzaehlung(teams)}.`;
  }
}

/** Warum jemand nicht mitkommt (AK 8). */
export function grundText({ grund, art }: VorschauTeam["nicht_uebernommen"][number]): string {
  if (grund === "hoert_auf") return "hört auf";
  if (grund === "nicht_im_verein") return "nicht mehr im Verein";
  return platzhalterText(art);
}

/** Ändert sich am Team etwas? */
export function unterschiedLeer(u: Unterschied): boolean {
  return (
    u.name === null && u.spieler_geloescht + u.trainer_geloescht === 0 &&
    [u.spieler_dazu, u.spieler_weg, u.trainer_dazu, u.trainer_weg, u.kader_dazu, u.kader_weg, u.kader_geaendert].every((l) => l.length === 0)
  );
}

/** Was das Übernehmen an einem Team ändert, ohne Kader, die nur daneben
 *  bestehen bleiben: Wer dort wegfällt, steht schon beim Team. */
export function eigentlicheAenderung(t: VorschauTeam): Unterschied | null {
  if (!t.unterschied) return null;
  const bleiben = t.kader_bleiben ?? [];
  return { ...t.unterschied, kader_geaendert: t.unterschied.kader_geaendert.filter((k) => !bleiben.includes(k.name)) };
}

/** Die Änderungen an einem Team als Titel und Text, nur was es gibt (AK 6). */
export function aenderungsZeilen(u: Unterschied): [string, string][] {
  const geloescht = (n: number) => (n > 0 ? [`${n} gelöscht`] : []);
  const namen = (ps: PersonKurz[]) => ps.map((p) => p.name).join(", ");
  const zeilen: [string, string[]][] = [
    ["Spieler:innen dazu", u.spieler_dazu.map(personText)],
    ["Spieler:innen weg", [...u.spieler_weg.map(personText), ...geloescht(u.spieler_geloescht)]],
    ["Trainer:innen dazu", u.trainer_dazu.map(personText)],
    ["Trainer:innen weg", [...u.trainer_weg.map(personText), ...geloescht(u.trainer_geloescht)]],
    ["Kader dazu", u.kader_dazu.map((k) => (k.spieler.length > 0 ? `${k.name} (${namen(k.spieler)})` : k.name))],
    ["Kader weg", u.kader_weg],
  ];
  return [
    ...zeilen.filter(([, werte]) => werte.length > 0).map(([titel, werte]): [string, string] => [titel, werte.join(", ")]),
    ...u.kader_geaendert.map((k): [string, string] => [
      `Kader ${k.name}`,
      [
        k.vorher && `heisst neu so (bisher «${k.vorher}»)`,
        k.dazu.length > 0 && `dazu ${namen(k.dazu)}`,
        k.weg.length > 0 && `weg ${namen(k.weg)}`,
      ]
        .filter(Boolean)
        .join("; "),
    ]),
  ];
}

/** Was beim Übernehmen verloren geht (AK 9), je ein Satz; `punkte` zählt auf,
 *  was dazugehört. */
export function verlustSaetze(v: Vorschau): { satz: string; punkte?: string[] }[] {
  const summe = (feld: "meldungen" | "kennzeichnungen") => v.teams.reduce((s, t) => s + (t[feld] ?? 0), 0);
  const jeTeam = (feld: "meldungen" | "kennzeichnungen") => v.teams.filter((t) => t[feld]).map((t) => `${t.name}: ${t[feld]}`).join(", ");
  const meldungen = summe("meldungen");
  const kennzeichnungen = summe("kennzeichnungen");
  const ohne = v.termine_ohne ?? [];
  const verlassen = v.verlassen ?? [];
  const entfaellt = v.spielerzahl_entfaellt ?? 0;
  const r: { satz: string; punkte?: string[] }[] = [];
  if (meldungen > 0)
    r.push({ satz: `${meldungen === 1 ? "1 Meldung zu einem künftigen Termin verfällt" : `${meldungen} Meldungen zu künftigen Terminen verfallen`} (${jeTeam("meldungen")}).` });
  if (kennzeichnungen > 0)
    r.push({
      satz: `${kennzeichnungen === 1 ? "1 Kennzeichnung als nicht aufgeboten an einem künftigen Spiel verfällt" : `${kennzeichnungen} Kennzeichnungen als nicht aufgeboten an künftigen Spielen verfallen`} (${jeTeam("kennzeichnungen")}).`,
    });
  if (ohne.length > 0)
    r.push({
      satz: `${ohne.length === 1 ? "1 Termin steht" : `${ohne.length} Termine stehen`} danach ohne verantwortliche Trainer:in da:`,
      punkte: ohne.map((t) => `${t.team}, ${datumKurz(t.datum)}, ${t.beginn} Uhr, ${t.art === "spiel" ? (t.bezeichnung ? `Spiel «${t.bezeichnung}»` : "Spiel") : "Training"}`),
    });
  if (verlassen.length > 0)
    r.push({ satz: `${verlassen.map(personText).join(", ")} ${verlassen.length === 1 ? "gehört" : "gehören"} dem Verein danach nicht mehr an.` });
  if (entfaellt > 0)
    r.push({ satz: `Bei ${entfaellt === 1 ? "1 Termin" : `${entfaellt} Terminen`} entfällt die erwartete Spielerzahl, weil das Team jetzt Spieler:innen führt.` });
  return r;
}

/** Sind alle Teams schon auf dem Stand der Option? */
export const schonUebernommen = (v: Vorschau): boolean =>
  v.hindernisse.length === 0 && v.teams.every((t) => { const u = eigentlicheAenderung(t); return !t.neu && !!u && unterschiedLeer(u); });

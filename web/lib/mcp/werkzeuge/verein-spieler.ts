import "server-only";
import { z } from "zod";
import { abgebildet, fehlschlag, ok, type KernErgebnis } from "@/lib/kern/ergebnis";
import {
  aendereSpielerImVerein,
  erneuereSpielerLinkImVerein,
  holeSpielerLinkImVerein,
  ladeSpielerTeamsImVerein,
  ladeVereinSpielerliste,
  ladeVereinTeamAnsicht,
  legeSpielerImVereinAn,
  loescheSpielerImVerein,
  nimmSpielerGemeinsamHeraus,
  setzeLinkZugestelltImVerein,
  type VereinSpieler,
} from "@/lib/kern/verein";
import {
  JS_MAX,
  LINK_PFAD,
  LINK_STAENDE,
  LINK_STAND_TEXT,
  LINK_TEXT,
  NAME_MAX,
  SPIELER_MELDUNG,
  aufzaehlung,
  jahrgangAus,
  linkErneuernSaetze,
  linkTeamsText,
  spielerName,
  spielerProblem,
} from "@/lib/spieler";
import { gleicheAngaben, nameAehnlich } from "@/lib/spieler-aehnlich";
import { VEREIN_SPIELER_MAX, linkOhneTeamText, spielerLoeschenSaetze, spielerLoeschenTitel } from "@/lib/verein";
import { BESTAETIGUNG_MODELL, StandEingabe, bestaetigung } from "@/lib/mcp/bestaetigung";
import { DATEN_HINWEIS, NUR_VERWALTUNG, TeamKurz, VereinSpielerId, VereinTeamId, alsVerwaltung } from "@/lib/mcp/werkzeuge/verein";
import { werkzeug, type Zugang } from "@/lib/mcp/werkzeug";

/**
 * Einzelne Spieler:innen des Vereins samt privatem Link führen (Epic #747,
 * Story #752) — Adapter über den Verein-Kern, für jede Spieler:in des Vereins,
 * auch ohne Team. Folgenreiches geschieht erst nach einer Bestätigung mit
 * «stand» (lib/mcp/bestaetigung.ts).
 */

const VORNAME = z.string().describe(`Vorname, 1 bis ${NAME_MAX} Zeichen.`);
const NACHNAME = z.string().describe(`Nachname, 1 bis ${NAME_MAX} Zeichen.`);
const JAHRGANG = z.number().describe("Jahrgang als vierstellige Jahreszahl, etwa 2017.");
const JS_NUMMER = z.string().describe(`J+S-Nummer, höchstens ${JS_MAX} Zeichen; leer heisst keine.`);
const LinkStandAusgabe = z.enum(LINK_STAENDE).describe("Stand des privaten Links: abgeholt, zugestellt oder offen.");

/** Eine Spieler:in des Vereins, frisch gelesen; das Recht prüft die Datenebene. */
async function findeSpieler(zugang: Zugang, spielerId: string): Promise<KernErgebnis<VereinSpieler>> {
  const verein = await alsVerwaltung(zugang);
  if (!verein.ok) return verein;
  const liste = await ladeVereinSpielerliste(zugang.supabase, zugang.userId, { vereinId: verein.wert.id });
  if (!liste.ok) return liste;
  const s = liste.wert.verwaltung ? liste.wert.spieler.find((x) => x.id === spielerId) : undefined;
  return s ? ok(s) : fehlschlag("nicht_gefunden", SPIELER_MELDUNG.SPIELER_NICHT_GEFUNDEN, { feld: "spieler_id" });
}

const mitJahrgang = (s: { vorname: string; nachname: string; jahrgang: number }) => `${spielerName(s)} (${s.jahrgang})`;
const teamsKurz = (teams: { name: string }[]) => (teams.length === 0 ? "ohne Team" : teams.map((t) => t.name).join(", "));

export const vereinSpielerAufnehmen = werkzeug({
  name: "verein_spieler_aufnehmen",
  titel: "Spieler:in in den Verein aufnehmen",
  beschreibung:
    `Nimmt eine Spieler:in ohne Team in den Verein auf, höchstens ${VEREIN_SPIELER_MAX} je Verein. Einem Team ordnest du sie ` +
    "danach mit «verein_spieler_zuordnen» zu, eine ganze Liste prüfst du mit «verein_spielerliste_pruefen» und übernimmst sie " +
    "mit «verein_spielerliste_uebernehmen». Führt der Verein schon jemanden mit diesen Angaben, weist KiFu ab und nennt die Teams. Ist jemand mit gleichem Jahrgang nur ähnlich " +
    "geschrieben, kommt zuerst eine Rückfrage (Fehlerart «regel», «feld»: «stand») mit den Bestehenden: Frag die Person, ob es " +
    `dieselbe ist, und wiederhole den Aufruf mit dem «stand» nur, wenn es eine andere ist. ${NUR_VERWALTUNG} ${DATEN_HINWEIS}`,
  nurLesen: false,
  eingabe: z.object({ vorname: VORNAME, nachname: NACHNAME, jahrgang: JAHRGANG, js_nummer: JS_NUMMER.optional(), stand: StandEingabe }),
  ausgabe: z.object({ spieler_id: z.string(), hinweis: z.string() }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    const { id: vereinId, name: vereinName } = verein.wert;
    const person = { vorname: e.vorname, nachname: e.nachname, jahrgang: e.jahrgang, jsNummer: e.js_nummer };
    // Ungültige Angaben und exakt Gleiche weist der Kern ab, mit seinen Sätzen.
    if (!spielerProblem(person)) {
      const jahrgang = jahrgangAus(e.jahrgang)!;
      const liste = await ladeVereinSpielerliste(zugang.supabase, zugang.userId, { vereinId, jahrgaenge: [jahrgang] });
      if (!liste.ok) return liste;
      const bestand = liste.wert.spieler;
      const aehnlich = bestand.some((s) => gleicheAngaben(s, person)) ? [] : bestand.filter((s) => nameAehnlich(s, person));
      if (aehnlich.length > 0) {
        const rueckfrage = bestaetigung({
          werkzeug: "verein_spieler_aufnehmen",
          userId: zugang.userId,
          eingabe: [e.vorname, e.nachname, e.jahrgang, e.js_nummer ?? null],
          folgen:
            `Im Verein «${vereinName}» wird schon ähnlich geschrieben geführt: ${aufzaehlung(aehnlich.map((s) => `${mitJahrgang(s)}, ${teamsKurz(s.teams)}`))}. ` +
            `Ist damit dieselbe Spieler:in gemeint, nimm ${mitJahrgang(person)} nicht auf. Ist es eine andere, kommt sie neu und ohne Team in den Verein.`,
          stand: e.stand,
        });
        if (rueckfrage) return rueckfrage;
      }
    }
    return abgebildet(await legeSpielerImVereinAn(zugang.supabase, zugang.userId, { ...person, vereinId, vereinName }), (w) => ({
      spieler_id: w.spielerId,
      hinweis: "Sie ist keinem Team zugeordnet. Alle Trainer:innen des Vereins sehen sie mit Namen und Jahrgang.",
    }));
  },
});

export const vereinSpielerAendern = werkzeug({
  name: "verein_spieler_aendern",
  titel: "Spieler:in des Vereins ändern",
  beschreibung:
    "Ändert Vorname, Nachname, Jahrgang oder J+S-Nummer einer Spieler:in des Vereins, auch ohne Team. Was du weglässt, bleibt; " +
    "eine leere «js_nummer» entfernt sie. Führt der Verein schon jemand anderen mit den neuen Angaben, weist KiFu ab und nennt " +
    `die Teams. ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({
    spieler_id: VereinSpielerId,
    vorname: VORNAME.optional(),
    nachname: NACHNAME.optional(),
    jahrgang: JAHRGANG.optional(),
    js_nummer: JS_NUMMER.optional(),
  }),
  ausgabe: z.object({ spieler_id: z.string(), vorname: z.string(), nachname: z.string(), jahrgang: z.number().int(), js_nummer: z.string().nullable() }),
  ausfuehren: async (e, zugang) => {
    const s = await findeSpieler(zugang, e.spieler_id);
    if (!s.ok) return s;
    const r = await aendereSpielerImVerein(zugang.supabase, zugang.userId, {
      spielerId: e.spieler_id,
      vorname: e.vorname ?? s.wert.vorname,
      nachname: e.nachname ?? s.wert.nachname,
      jahrgang: e.jahrgang ?? s.wert.jahrgang,
      jsNummer: e.js_nummer ?? s.wert.js ?? "",
    });
    if (!r.ok) return r;
    // Frisch gelesen: Die Datenebene speichert bereinigt.
    return abgebildet(await findeSpieler(zugang, e.spieler_id), (n) => ({
      spieler_id: n.id,
      vorname: n.vorname,
      nachname: n.nachname,
      jahrgang: n.jahrgang,
      js_nummer: n.js,
    }));
  },
});

export const vereinSpielerAusTeamNehmen = werkzeug({
  name: "verein_spieler_aus_team_nehmen",
  titel: "Spieler:innen aus einem Team nehmen",
  beschreibung:
    "Nimmt eine oder mehrere Spieler:innen gemeinsam aus einem Team des Vereins, alles oder nichts, mit einer Bestätigung für " +
    `alle Genannten. Sie bleiben samt privatem Link im Verein. ${BESTAETIGUNG_MODELL} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ team_id: VereinTeamId, spieler_ids: z.array(VereinSpielerId), stand: StandEingabe }),
  ausgabe: z.object({
    team: TeamKurz,
    spieler: z.array(z.object({ spieler_id: z.string(), ohne_team: z.boolean(), schnuppern_beendet: z.boolean() })),
  }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    // Zweimal höchstens: Änderte sich der Stand zwischen Lesen und Schreiben, nennt der zweite Durchgang die neuen Folgen.
    for (let versuch = 0; ; versuch++) {
      const ansicht = await ladeVereinTeamAnsicht(zugang.supabase, zugang.userId, { teamId: e.team_id });
      if (!ansicht.ok) return ansicht;
      const team = ansicht.wert;
      const ids = [...new Set(e.spieler_ids)];
      const gewaehlt = team.spieler.filter((s) => ids.includes(s.id));
      if (ids.length === 0) return fehlschlag("eingabe", "Nenne mindestens eine Spieler:in.", { feld: "spieler_ids" });
      if (gewaehlt.length < ids.length)
        return fehlschlag("nicht_gefunden", `Nicht alle Genannten sind im Team ${team.name}. Spieler-ID ohne Treffer: ${ids.filter((id) => !gewaehlt.some((s) => s.id === id)).join(", ")}.`, {
          feld: "spieler_ids",
          hinweis: "Es ist niemand herausgenommen.",
        });
      const einzeln = gewaehlt.map((s) => {
        const uebrige = s.teams.filter((t) => t.id !== team.id);
        const bleibt = uebrige.length > 0 ? `bleibt zugeordnet: ${teamsKurz(uebrige)}` : "ist danach keinem Team mehr zugeordnet";
        return `${mitJahrgang(s)} ${bleibt}${s.schnuppern ? "; das Schnuppertraining endet samt Zählung" : ""}.`;
      });
      const rueckfrage = bestaetigung({
        werkzeug: "verein_spieler_aus_team_nehmen",
        userId: zugang.userId,
        eingabe: [team.id, [...ids].sort()],
        folgen: [
          `Aus dem Team ${team.name} nehmen: ${gewaehlt.length === 1 ? "1 Spieler:in" : `${gewaehlt.length} Spieler:innen`}.`,
          ...einzeln,
          `Künftige Abmeldungen, Spiel-Meldungen und Kader in ${team.name} verfallen.`,
          `Alle Genannten bleiben im Verein «${verein.wert.name}», samt privatem Link, Kalender-Abo und Benachrichtigungen, aber ohne die Termine von ${team.name}.`,
          "Vergangene Anwesenheiten bleiben mit dem Namen stehen.",
        ].join(" "),
        lage: gewaehlt.map((s) => [s.id, s.teams.map((t) => t.id).sort()]).sort(),
        stand: e.stand,
      });
      if (rueckfrage) return rueckfrage;
      const r = await nimmSpielerGemeinsamHeraus(zugang.supabase, zugang.userId, {
        teamId: team.id,
        teams: Object.fromEntries(gewaehlt.map((s) => [s.id, s.teams.map((t) => t.id)])),
      });
      if (!r.ok) return r;
      if (r.wert.status === "geaendert") {
        if (versuch === 0) continue;
        return fehlschlag("konflikt", "Die Teams ändern sich gerade. Es ist niemand herausgenommen.", { feld: "stand", wiederholbar: true });
      }
      return ok({
        team: { id: team.id, name: team.name },
        spieler: r.wert.spieler.map((s) => ({ spieler_id: s.id, ohne_team: s.ohneTeam, schnuppern_beendet: s.schnuppernBeendet })),
      });
    }
  },
});

export const vereinSpielerLoeschen = werkzeug({
  name: "verein_spieler_loeschen",
  titel: "Spieler:in aus dem Verein löschen",
  beschreibung:
    "Löscht eine einzelne Spieler:in endgültig aus dem Verein, samt privatem Link und allen Meldungen. Soll sie nur ein Team " +
    `verlassen, nimm «verein_spieler_aus_team_nehmen». Jede Spieler:in braucht ihre eigene Bestätigung. ${BESTAETIGUNG_MODELL} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ spieler_id: VereinSpielerId, stand: StandEingabe }),
  ausgabe: z.object({ geloescht: z.string().describe("Der Name der gelöschten Spieler:in."), teams: z.array(TeamKurz).describe("Aus diesen Teams ist sie verschwunden.") }),
  ausfuehren: async (e, zugang) => {
    const s = await findeSpieler(zugang, e.spieler_id);
    if (!s.ok) return s;
    const { vorname, teams, schnuppern } = s.wert;
    const saetze = spielerLoeschenSaetze(vorname, teams.map((t) => t.name));
    const rueckfrage = bestaetigung({
      werkzeug: "verein_spieler_loeschen",
      userId: zugang.userId,
      eingabe: e.spieler_id,
      folgen: [
        `${spielerLoeschenTitel(mitJahrgang(s.wert))}?`,
        saetze.zuordnung,
        saetze.link,
        "Auch Kader-Zuteilungen, Kalender-Abo und Benachrichtigungen enden.",
        schnuppern ? "Das Schnuppertraining endet samt Zählung." : "",
        saetze.vergangen,
        "Das lässt sich nicht rückgängig machen.",
      ]
        .filter(Boolean)
        .join(" "),
      lage: teams.map((t) => t.id),
      stand: e.stand,
    });
    if (rueckfrage) return rueckfrage;
    return abgebildet(await loescheSpielerImVerein(zugang.supabase, zugang.userId, { spielerId: e.spieler_id }), (w) => ({
      geloescht: spielerName(s.wert),
      teams: w.teams,
    }));
  },
});

// ── Privater Link ───────────────────────────────────────────────────────────

const LinkAusgabe = z.object({
  spieler_id: z.string(),
  name: z.string(),
  link_stand: LinkStandAusgabe,
  url: z.string().describe("Der private Link. Ein Geheimnis: Wer ihn hat, kann diese Spieler:in ab- und anmelden."),
  teams: z.array(z.string()).describe("Die Teams, deren Termine der Link zeigt."),
  hinweis: z.string(),
});

const linkHinweis = (vorname: string, teams: { name: string; abholbar: boolean }[]) =>
  teams.length === 0 ? linkOhneTeamText(vorname) : (linkTeamsText(vorname, teams, false) ?? "");

export const vereinSpielerLinkAbrufen = werkzeug({
  name: "verein_spieler_link_abrufen",
  titel: "Privater Link einer Spieler:in des Vereins",
  beschreibung:
    "Holt den privaten Link einer Spieler:in des Vereins, auch ohne Team, damit die Person ihn der Spielervertretung (der " +
    "Spieler:in selbst oder ihren Eltern) weitergibt. Er bleibt derselbe, bis ihn jemand erneuert. Hole ihn nur auf " +
    `ausdrücklichen Wunsch und nenne ihn sonst nirgends. ${NUR_VERWALTUNG}`,
  nurLesen: true,
  eingabe: z.object({ spieler_id: VereinSpielerId }),
  ausgabe: LinkAusgabe,
  ausfuehren: async (e, zugang) => {
    const s = await findeSpieler(zugang, e.spieler_id);
    if (!s.ok) return s;
    return abgebildet(await holeSpielerLinkImVerein(zugang.supabase, zugang.userId, { spielerId: e.spieler_id }), (w) => ({
      spieler_id: e.spieler_id,
      name: spielerName(s.wert),
      link_stand: w.stand,
      url: zugang.url(LINK_PFAD, w.token),
      teams: s.wert.teams.map((t) => t.name),
      hinweis: `${LINK_TEXT.warnung} ${linkHinweis(s.wert.vorname, s.wert.teams.map((t) => ({ name: t.name, abholbar: false })))}`,
    }));
  },
});

export const vereinSpielerLinkErneuern = werkzeug({
  name: "verein_spieler_link_erneuern",
  titel: "Privaten Link einer Spieler:in des Vereins erneuern",
  beschreibung:
    "Erneuert den privaten Link einer Spieler:in des Vereins und gibt den neuen zurück, etwa wenn er missbraucht wurde. Jede " +
    `Spieler:in braucht ihre eigene Bestätigung. ${BESTAETIGUNG_MODELL} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ spieler_id: VereinSpielerId, stand: StandEingabe }),
  ausgabe: LinkAusgabe,
  ausfuehren: async (e, zugang) => {
    const s = await findeSpieler(zugang, e.spieler_id);
    if (!s.ok) return s;
    const t = await ladeSpielerTeamsImVerein(zugang.supabase, zugang.userId, { spielerId: e.spieler_id });
    if (!t.ok) return t;
    const link = await holeSpielerLinkImVerein(zugang.supabase, zugang.userId, { spielerId: e.spieler_id });
    if (!link.ok) return link;
    const { vorname } = s.wert;
    const rueckfrage = bestaetigung({
      werkzeug: "verein_spieler_link_erneuern",
      userId: zugang.userId,
      eingabe: e.spieler_id,
      folgen: [`Den privaten Link von ${mitJahrgang(s.wert)} erneuern?`, ...linkErneuernSaetze(vorname, t.wert.teams)].join(" "),
      // Der Link selbst, nur als Teil des Fingerabdrucks: Hat ihn inzwischen
      // jemand erneuert, macht ein altes Ja den neuen nicht ungültig.
      lage: [t.wert.teams.map((x) => x.id), link.wert.token],
      stand: e.stand,
    });
    if (rueckfrage) return rueckfrage;
    return abgebildet(await erneuereSpielerLinkImVerein(zugang.supabase, zugang.userId, { spielerId: e.spieler_id }), (w) => ({
      spieler_id: e.spieler_id,
      name: spielerName(s.wert),
      link_stand: "offen" as const,
      url: zugang.url(LINK_PFAD, w.token),
      teams: t.wert.teams.map((x) => x.name),
      hinweis: `${LINK_TEXT.erneuert} ${LINK_TEXT.warnung} ${linkHinweis(vorname, t.wert.teams)}`,
    }));
  },
});

export const vereinSpielerLinkZugestellt = werkzeug({
  name: "verein_spieler_link_zugestellt",
  titel: "Privaten Link als zugestellt markieren (Verein)",
  beschreibung:
    "Markiert den aktuellen privaten Link einer Spieler:in des Vereins als zugestellt («zugestellt: true») oder nimmt die " +
    "Markierung zurück, wenn ihn jemand ausserhalb von KiFu weitergegeben hat. Eine reine Markierung: KiFu verschickt nichts. " +
    `Ist der Link schon abgeholt, ändert der Aufruf nichts («geaendert»: false). ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ spieler_id: VereinSpielerId, zugestellt: z.boolean() }),
  ausgabe: z.object({ spieler_id: z.string(), link_stand: LinkStandAusgabe, geaendert: z.boolean(), hinweis: z.string() }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    return abgebildet(await setzeLinkZugestelltImVerein(zugang.supabase, zugang.userId, { spielerId: e.spieler_id, zugestellt: e.zugestellt }), (w) => ({
      spieler_id: e.spieler_id,
      link_stand: w.linkStand,
      geaendert: w.geaendert,
      hinweis: !w.geaendert
        ? LINK_STAND_TEXT.schonAbgeholt
        : e.zugestellt
          ? `${LINK_STAND_TEXT.markiert} ${LINK_STAND_TEXT.erklaerung}`
          : LINK_STAND_TEXT.zurueckgenommen,
    }));
  },
});

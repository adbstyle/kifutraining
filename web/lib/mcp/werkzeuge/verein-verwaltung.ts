import "server-only";
import { z } from "zod";
import { eigeneBildPfade } from "@/lib/fassung";
import { abgebildet, fehlschlag, ok, type KernErgebnis } from "@/lib/kern/ergebnis";
import {
  benenneTeamUm,
  benenneVereinUm,
  entferneAusTeam,
  entferneAusVerwaltung,
  findePerson,
  ladeVereinAnsicht,
  ladeVereinTeamAnsicht,
  legeTeamAn,
  loeseTeamAuf,
  nimmInVerwaltungAuf,
  nimmInsTeamAuf,
  nimmMichInsTeam,
} from "@/lib/kern/verein";
import { aufzaehlung } from "@/lib/spieler";
import { raeumeVerwaisteBilder } from "@/lib/storage-aufraeumen";
import {
  AUFNAHME_TRAGWEITE,
  PERSON_MELDUNG,
  VEREIN_MELDUNG,
  VEREIN_NAME_MAX,
  VEREIN_TEAMS_MAX,
  VEREIN_TEAM_NICHT_GEFUNDEN,
  type PersonSchritt,
} from "@/lib/verein";
import { kennung } from "@/lib/mcp/bausteine";
import { BESTAETIGUNG_MODELL, StandEingabe, bestaetigung } from "@/lib/mcp/bestaetigung";
import { NUR_VERWALTUNG, VereinTeamId, alsVerwaltung } from "@/lib/mcp/werkzeuge/verein";
import { werkzeug, type Zugang } from "@/lib/mcp/werkzeug";

/**
 * Teams, Trainer:innen und Vereinsverwaltung führen (Epic #747, Stories #753
 * und #754) — Adapter über den Verein-Kern. Den Verein gründen und löschen
 * bleibt der Anwendung vorbehalten.
 */

// ── Teams (#753) ────────────────────────────────────────────────────────────

const TeamAusgabe = z.object({ team_id: z.string(), name: z.string() });

export const vereinTeamAnlegen = werkzeug({
  name: "verein_team_anlegen",
  titel: "Team anlegen",
  beschreibung:
    `Legt ein Team im Verein an, höchstens ${VEREIN_TEAMS_MAX} je Verein und jeder Name nur einmal; eine Abweisung nennt den ` +
    "Grund. Das neue Team hat noch keine Trainer:in, auch dich nicht: Aufnehmen geht mit «verein_trainer_aufnehmen». " +
    NUR_VERWALTUNG,
  nurLesen: false,
  eingabe: z.object({ name: z.string() }),
  ausgabe: TeamAusgabe,
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    return abgebildet(await legeTeamAn(zugang.supabase, zugang.userId, { vereinId: verein.wert.id, name: e.name }), (w) => ({ team_id: w.teamId, name: w.name }));
  },
});

export const vereinTeamUmbenennen = werkzeug({
  name: "verein_team_umbenennen",
  titel: "Team umbenennen",
  beschreibung: `Benennt ein Team des Vereins um; der Name gilt für alle im Team und ist im Verein eindeutig. ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ team_id: VereinTeamId, name: z.string() }),
  ausgabe: TeamAusgabe,
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    return abgebildet(await benenneTeamUm(zugang.supabase, zugang.userId, { teamId: e.team_id, name: e.name }), (w) => ({ team_id: e.team_id, name: w.name }));
  },
});

const zahl = (n: number, eins: string, mehr: string) => `${n} ${n === 1 ? eins : mehr}`;

export const vereinTeamAufloesen = werkzeug({
  name: "verein_team_aufloesen",
  titel: "Team auflösen",
  beschreibung:
    "Löst ein Team des Vereins endgültig auf, mit seinen Trainings, Terminen, Spielen und Kadern. Die Spieler:innen bleiben " +
    `samt privatem Link im Verein. Jedes Team braucht seine eigene Bestätigung. ${BESTAETIGUNG_MODELL} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ team_id: VereinTeamId, stand: StandEingabe }),
  ausgabe: z.object({ aufgeloest: z.string().describe("Der Name des aufgelösten Teams."), spieler_bleiben: z.number().int() }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    for (let versuch = 0; ; versuch++) {
      const ansicht = await ladeVereinTeamAnsicht(zugang.supabase, zugang.userId, { teamId: e.team_id });
      if (!ansicht.ok) return ansicht;
      const { name, aufloesung: f, spielerZahl, spieler, trainer } = ansicht.wert;
      const rueckfrage = bestaetigung({
        werkzeug: "verein_team_aufloesen",
        userId: zugang.userId,
        eingabe: e.team_id,
        folgen: [
          `Das Team «${name}» auflösen?`,
          `Endgültig verloren gehen ${aufzaehlung([
            zahl(f.trainings, "Team-Training", "Team-Trainings"),
            zahl(f.termine, "Trainingstermin", "Trainingstermine"),
            zahl(f.spiele, "Spiel", "Spiele"),
            zahl(f.kader, "Kader", "Kader"),
            zahl(spielerZahl, "Zuordnung einer Spieler:in", "Zuordnungen von Spieler:innen"),
          ])}, samt Meldungen und Anwesenheiten.`,
          "Die Spieler:innen bleiben samt privatem Link im Verein; wer kein anderes Team hat, ist danach ohne Team.",
          "Persönliche Trainings der Trainer:innen bleiben erhalten, auch Kopien aus diesem Team.",
          trainer.length > 0 ? `${aufzaehlung(trainer.map((p) => p.anzeigeName))} ${trainer.length === 1 ? "verliert" : "verlieren"} den Zugriff auf das Team.` : "",
          "Ein aufgelöstes Team lässt sich nicht wiederherstellen.",
        ]
          .filter(Boolean)
          .join(" "),
        lage: [spieler.map((s) => s.id).sort(), trainer.map((p) => p.userId).sort()],
        stand: e.stand,
      });
      if (rueckfrage) return rueckfrage;
      const r = await loeseTeamAuf(zugang.supabase, zugang.userId, { teamId: e.team_id, teamname: name });
      if (!r.ok) return r;
      // Im letzten Augenblick umbenannt: neu lesen, die Rückfrage nennt den neuen Namen.
      if (r.wert.status === "name_falsch") {
        if (versuch === 0) continue;
        return fehlschlag("konflikt", "Das Team wird gerade geändert. Es ist nichts aufgelöst.", { feld: "stand", wiederholbar: true });
      }
      // Wie in der Anwendung: Mit dem Team erlischt das Recht an seinen Bildern.
      await raeumeVerwaisteBilder(eigeneBildPfade(r.wert.bilder));
      return ok({ aufgeloest: r.wert.name, spieler_bleiben: r.wert.spielerBleiben });
    }
  },
});

// ── Verein und Personen (#754) ──────────────────────────────────────────────

export const vereinUmbenennen = werkzeug({
  name: "verein_umbenennen",
  titel: "Verein umbenennen",
  beschreibung: `Ändert den Namen deines Vereins, höchstens ${VEREIN_NAME_MAX} Zeichen. ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ name: z.string() }),
  ausgabe: z.object({ name: z.string() }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    return verein.ok ? benenneVereinUm(zugang.supabase, zugang.userId, { vereinId: verein.wert.id, name: e.name }) : verein;
  },
});

const EMAIL = z.string().describe("Die E-Mail-Adresse, mit der sich die Person bei KiFu anmeldet; nie geraten, immer von der Person genannt.");
const PersonId = kennung("Kennung der Person («user_id» aus «verein_abrufen»).");

const AUFNAHME_MODELL =
  "Die Person braucht ein bestätigtes Konto bei KiFu; KiFu lädt niemanden ein und benachrichtigt niemanden. Gehört sie schon " +
  "dazu, einem anderen Verein an oder gibt es kein Konto, nennt die Abweisung den Grund. Nach zehn erfolglosen Suchen je Stunde " +
  "(die in der Anwendung zählen mit) ist die Suche gesperrt.";

/** Ein fachlicher Ausgang der Suche als Fehler am Feld «email». */
function gefunden(r: KernErgebnis<PersonSchritt>): KernErgebnis<{ anzeigeName: string }> {
  if (!r.ok) return r;
  if (r.wert.ok) return ok({ anzeigeName: r.wert.anzeigeName });
  return fehlschlag(r.wert.meldung === PERSON_MELDUNG.gebremst ? "gebremst" : "regel", r.wert.meldung, { feld: "email", hinweis: "Es ist niemand aufgenommen." });
}

const imTeamDarf = (team: string) =>
  `Als Trainer:in im Team ${team} sieht und führt die Person alles in diesem Team: Termine, Trainings, Spiele, Kader und die Spieler:innen ` +
  "samt J+S-Nummer, privatem Link und Anwesenheiten; sie kann weitere Trainer:innen aufnehmen und entfernen. Dazu sieht sie alle " +
  "Spieler:innen des Vereins mit Namen, Jahrgang und Teams.";

export const vereinTrainerAufnehmen = werkzeug({
  name: "verein_trainer_aufnehmen",
  titel: "Trainer:in in ein Team aufnehmen",
  beschreibung:
    "Nimmt eine Person anhand ihrer E-Mail-Adresse als Trainer:in in ein Team des Vereins auf. Ohne «email» nimmst du dich " +
    `selbst auf. ${AUFNAHME_MODELL} ${BESTAETIGUNG_MODELL} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ team_id: VereinTeamId, email: EMAIL.optional(), stand: StandEingabe }),
  ausgabe: z.object({ team_id: z.string(), anzeigename: z.string() }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    const { id: vereinId, name: vereinName } = verein.wert;
    const ansicht = await ladeVereinTeamAnsicht(zugang.supabase, zugang.userId, { teamId: e.team_id });
    if (!ansicht.ok) return ansicht;
    const team = ansicht.wert;
    const selbst = e.email === undefined;
    if (selbst && team.ichMitglied) return fehlschlag("regel", `Du bist schon Trainer:in im Team ${team.name}.`, { feld: "team_id" });
    const person = selbst
      ? ok({ anzeigeName: await eigenerName(zugang) })
      : gefunden(await findePerson(zugang.supabase, zugang.userId, { vereinId, teamId: team.id, email: e.email! }));
    if (!person.ok) return person;
    const { anzeigeName } = person.wert;
    const rueckfrage = bestaetigung({
      werkzeug: "verein_trainer_aufnehmen",
      userId: zugang.userId,
      eingabe: [team.id, e.email?.trim().toLowerCase() ?? null],
      folgen: selbst
        ? `Die Person selbst (${anzeigeName}) in das Team ${team.name} aufnehmen? ${imTeamDarf(team.name)}`
        : `${anzeigeName} (${e.email!.trim()}) in das Team ${team.name} aufnehmen? ${imTeamDarf(team.name)} ${AUFNAHME_TRAGWEITE.team(vereinName)}`,
      stand: e.stand,
    });
    if (rueckfrage) return rueckfrage;
    if (selbst) return abgebildet(await nimmMichInsTeam(zugang.supabase, zugang.userId, { teamId: team.id }), () => ({ team_id: team.id, anzeigename: anzeigeName }));
    return abgebildet(gefunden(await nimmInsTeamAuf(zugang.supabase, zugang.userId, { teamId: team.id, email: e.email! })), (w) => ({
      team_id: team.id,
      anzeigename: w.anzeigeName,
    }));
  },
});

async function eigenerName(zugang: Zugang): Promise<string> {
  const { data, error } = await zugang.supabase.rpc("anzeige_name", { p_user: zugang.userId });
  if (error) throw error; // → «technisch», Rohtext nur im Server-Log
  return String(data ?? "");
}

export const vereinVerwaltungAufnehmen = werkzeug({
  name: "verein_verwaltung_aufnehmen",
  titel: "Person in die Vereinsverwaltung aufnehmen",
  beschreibung:
    `Nimmt eine Person anhand ihrer E-Mail-Adresse in die Vereinsverwaltung auf. ${AUFNAHME_MODELL} ${BESTAETIGUNG_MODELL} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ email: EMAIL, stand: StandEingabe }),
  ausgabe: z.object({ anzeigename: z.string() }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    const { id: vereinId, name: vereinName } = verein.wert;
    const person = gefunden(await findePerson(zugang.supabase, zugang.userId, { vereinId, email: e.email }));
    if (!person.ok) return person;
    const rueckfrage = bestaetigung({
      werkzeug: "verein_verwaltung_aufnehmen",
      userId: zugang.userId,
      eingabe: e.email.trim().toLowerCase(),
      folgen:
        `${person.wert.anzeigeName} (${e.email.trim()}) in die Vereinsverwaltung aufnehmen? ${AUFNAHME_TRAGWEITE.verwaltung(vereinName)} ` +
        "Sie sieht alle Spieler:innen samt J+S-Nummer und privatem Link sowie die Kaderplanung, kann Teams auflösen, Personen aufnehmen " +
        "und entfernen, auch dich, und in der Anwendung den Verein löschen.",
      stand: e.stand,
    });
    if (rueckfrage) return rueckfrage;
    return abgebildet(gefunden(await nimmInVerwaltungAuf(zugang.supabase, zugang.userId, { vereinId, email: e.email })), (w) => ({ anzeigename: w.anzeigeName }));
  },
});

/** Was einer Person nach dem Entfernen bleibt — aus der Vereinsansicht. */
function bleibt(teams: string[], verwaltung: boolean, vereinName: string): string {
  const eigene = "Eigene Übungen und Trainings bleiben.";
  if (teams.length === 0 && !verwaltung)
    return `Sie gehört danach dem Verein «${vereinName}» nicht mehr an und sieht auch seine Spieler:innen nicht mehr. ${eigene}`;
  const behaelt = [
    ...(verwaltung ? ["die Vereinsverwaltung"] : []),
    ...(teams.length > 0 ? [`den Zugriff als Trainer:in auf ${teams.length === 1 ? "das Team" : "die Teams"} ${aufzaehlung(teams)}`] : []),
  ];
  return `Sie behält ${behaelt.join(" und ")}. ${eigene}`;
}

export const vereinTrainerEntfernen = werkzeug({
  name: "verein_trainer_entfernen",
  titel: "Trainer:in aus einem Team entfernen",
  beschreibung:
    "Entfernt eine Person aus einem Team des Vereins, auch dich selbst. Das Team besteht weiter, auch ohne Trainer:in. Jede " +
    `Person und jedes Team braucht eine eigene Bestätigung; KiFu benachrichtigt niemanden. ${BESTAETIGUNG_MODELL} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ team_id: VereinTeamId, user_id: PersonId, stand: StandEingabe }),
  ausgabe: z.object({ team_id: z.string(), entfernt: z.string().describe("Der Anzeigename der Person.") }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    const ansicht = await ladeVereinAnsicht(zugang.supabase, zugang.userId, { vereinId: verein.wert.id });
    if (!ansicht.ok) return ansicht;
    const team = ansicht.wert.teams.find((t) => t.id === e.team_id);
    if (!team) return fehlschlag("nicht_gefunden", VEREIN_TEAM_NICHT_GEFUNDEN, { feld: "team_id" });
    const person = team.trainer?.find((p) => p.userId === e.user_id);
    if (!person) return fehlschlag("nicht_gefunden", `Diese Person gehört nicht zum Team ${team.name}.`, { feld: "user_id" });
    const uebrige = ansicht.wert.teams.filter((t) => t.id !== team.id && t.trainer?.some((p) => p.userId === e.user_id));
    const ich = e.user_id === zugang.userId;
    const rueckfrage = bestaetigung({
      werkzeug: "verein_trainer_entfernen",
      userId: zugang.userId,
      eingabe: [e.team_id, e.user_id],
      folgen: [
        `${ich ? `Die Person selbst (${person.anzeigeName})` : `${person.anzeigeName} (${person.email})`} aus dem Team ${team.name} entfernen?`,
        "Die Person sieht Termine, Trainings, Spiele, Kader und Spieler:innen dieses Teams danach nicht mehr, und ihr Kalender-Abo dafür erlischt.",
        bleibt(uebrige.map((t) => t.name), person.istVerwaltung, ansicht.wert.name),
        team.trainer!.length === 1 ? "Das Team hat danach keine Trainer:in mehr." : "",
      ]
        .filter(Boolean)
        .join(" "),
      lage: uebrige.map((t) => t.id),
      stand: e.stand,
    });
    if (rueckfrage) return rueckfrage;
    return abgebildet(await entferneAusTeam(zugang.supabase, zugang.userId, { teamId: team.id, userId: e.user_id }), (w) => ({
      team_id: w.teamId,
      entfernt: person.anzeigeName,
    }));
  },
});

export const vereinVerwaltungEntfernen = werkzeug({
  name: "verein_verwaltung_entfernen",
  titel: "Person aus der Vereinsverwaltung entfernen",
  beschreibung:
    "Entfernt eine Person aus der Vereinsverwaltung, auch dich selbst, nie die letzte. In ihren Teams bleibt sie Trainer:in. Jede " +
    `Person braucht eine eigene Bestätigung; KiFu benachrichtigt niemanden. ${BESTAETIGUNG_MODELL} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ user_id: PersonId, stand: StandEingabe }),
  ausgabe: z.object({ entfernt: z.string().describe("Der Anzeigename der Person.") }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    const { id: vereinId, name: vereinName } = verein.wert;
    const ansicht = await ladeVereinAnsicht(zugang.supabase, zugang.userId, { vereinId });
    if (!ansicht.ok) return ansicht;
    const { verwaltung, teams } = ansicht.wert;
    const person = verwaltung.find((p) => p.userId === e.user_id);
    if (!person) return fehlschlag("nicht_gefunden", "Diese Person gehört nicht zur Vereinsverwaltung.", { feld: "user_id" });
    if (verwaltung.length === 1) return fehlschlag("regel", VEREIN_MELDUNG.LETZTE_VERWALTUNG, { feld: "user_id" });
    const name = person.anzeigeName ?? person.email ?? "Person ohne Anzeigenamen";
    const eigene = teams.filter((t) => t.trainer?.some((p) => p.userId === e.user_id));
    const rueckfrage = bestaetigung({
      werkzeug: "verein_verwaltung_entfernen",
      userId: zugang.userId,
      eingabe: e.user_id,
      folgen: [
        `${person.ich ? `Die Person selbst (${name})` : person.anzeigeName ? `${name} (${person.email})` : name} aus der Vereinsverwaltung entfernen?`,
        `Die Person verwaltet den Verein «${vereinName}» danach nicht mehr: weder Teams noch Personen, Spieler:innen ausserhalb ihrer Teams oder private Links. Ihr Recht an der Kaderplanung als Vereinsverwaltung endet.`,
        bleibt(eigene.map((t) => t.name), false, vereinName),
      ].join(" "),
      lage: eigene.map((t) => t.id),
      stand: e.stand,
    });
    if (rueckfrage) return rueckfrage;
    return abgebildet(await entferneAusVerwaltung(zugang.supabase, zugang.userId, { vereinId, userId: e.user_id }), () => ({ entfernt: name }));
  },
});


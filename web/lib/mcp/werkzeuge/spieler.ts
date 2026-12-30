import "server-only";
import { z } from "zod";
import { abgebildet, fehlschlag } from "@/lib/kern/ergebnis";
import {
  aendereSpieler,
  eigenesTeamVon,
  ladeLinkLage,
  erneuereAbholung,
  erneuereSpielerLink,
  holeSpielerLink,
  ladeSpieler,
  ladeSpielerliste,
  leseAbholung,
  nimmSpielerAuf,
  nimmSpielerAusTeam,
  schalteAbholung,
  setzeLinkZugestellt,
} from "@/lib/kern/spieler";
import { ladeVereinslage } from "@/lib/kern/konto";
import { istSpielAbweisung, setzeAbmeldung, setzeAnwesenheit, type TerminSpieler } from "@/lib/kern/abmeldungen";
import { setzeAufgebot, setzeMeldung, teilnehmerAmTermin, type SpielSpieler, type SpielTeilnehmer } from "@/lib/kern/spiele";
import { meldefristVerpasst, zaehlteBeimAnpfiff } from "@/lib/spiel";
import {
  ABHOL_PFAD,
  ABHOLUNG_TEXT,
  ABHOL_SPERRE_MINUTEN,
  ABHOL_VERSUCHE,
  EHEMALIGE_SPIELERIN,
  JS_MAX,
  LINK_PFAD,
  LINK_STAENDE,
  LINK_STAND_TEXT,
  LINK_TEXT,
  NAME_MAX,
  linkErneuernSaetze,
  linkTeamsText,
  type LinkTeam,
  SPIELER_MAX,
  teilnahmeStatus,
  type Teilnehmer,
} from "@/lib/spieler";
import { VEREIN_SPIELER_MAX } from "@/lib/verein";
import { kennung } from "@/lib/mcp/bausteine";
import { TEAM_KENNUNG_FEHLER, TERMIN_KENNUNG_FEHLER, TeamId, TerminId } from "@/lib/mcp/werkzeuge/trainings";
import { werkzeug } from "@/lib/mcp/werkzeug";
import { jetztAmTrainingsort } from "@/lib/zeit";

/**
 * Die Spielerliste eines Teams (Epic #433, Story #434) — dünne Adapter über
 * den Fachkern (lib/kern/spieler.ts), dieselben Funktionen wie die Karte
 * «Spieler:innen» im Team-Bereich.
 */

/** Aus einem Team nehmen ist nicht löschen (#589 AK 5, #752 AK 5). */
const LOESCHEN_NUR_VERWALTUNG =
  "Aus dem Verein löscht Spieler:innen nur die Vereinsverwaltung («verein_spieler_loeschen»).";

/** Was jede Beschreibung eines Spieler-Werkzeugs über das Modell sagt. */
const SPIELER_MODELL =
  "Ein Team kann eine Spielerliste führen: je Spieler:in Vorname, Nachname, Jahrgang und optional die J+S-Nummer, " +
  `höchstens ${SPIELER_MAX} je Team und ${VEREIN_SPIELER_MAX} je Verein, jedes Mitglied führt sie. Eine Spieler:in ` +
  "gehört dem Verein und kann mehreren seiner Teams zugeordnet sein; «weitere_teams» in «spielerliste_abrufen» nennt " +
  "die Namen ihrer übrigen Teams. Einem weiteren Team zuordnen kann sie nur die Vereinsverwaltung («verein_spieler_zuordnen»); " +
  "aus einem deiner Teams nimmst du sie mit «spieler_aus_team_nehmen», sie bleibt dabei im Verein. " +
  `${LOESCHEN_NUR_VERWALTUNG} Wer eine Grenze ` +
  "erreicht, weist das Aufnehmen ab; die Meldung nennt, ob die des Teams oder die des Vereins gilt, und bestehende " +
  `Einträge bleiben unverändert. Vor- und Nachname haben je 1 bis ${NAME_MAX} Zeichen, ` +
  `der Jahrgang vier Ziffern, die J+S-Nummer höchstens ${JS_MAX} Zeichen. Dieselbe Spieler:in ist im Verein nur einmal ` +
  "erfasst: Gross- und Kleinschreibung, überzählige Leerzeichen, Bindestrich gegen Leerzeichen und Apostroph-Varianten " +
  "unterscheiden nicht, Umlaute schon; zwei Gleichnamige mit gleichem Jahrgang unterscheidet ein Zusatz im Vornamen. " +
  "Steht sie schon in einem anderen Team des Vereins, nennt die Abweisung dessen Namen, steht sie in keinem, sagt " +
  "sie das; die Zuordnung klärt in beiden Fällen die Vereinsverwaltung. Die Prüfung kommt vor den Grenzen. " +
  "Sobald die Liste jemanden enthält, kommt die Spielerzahl anstehender Termine aus ihr («spielerzahl» mit Quelle " +
  "«spielerliste» in «team_plan_abrufen») und lässt sich nicht mehr von Hand festlegen; beim ersten Aufnehmen verlieren " +
  "anstehende Termine und Serien ihre erwartete Zahl. Begonnene Termine behalten den Stand bei Beginn. " +
  "Die Angaben betreffen Kinder und Jugendliche: Nenne sie nur, wo es für die Planung nötig ist.";

export const SpielerId = kennung("Kennung einer Spieler:in («id» aus «spielerliste_abrufen»).");

export const SPIELER_KENNUNG_FEHLER =
  "Fehlerart zur Spieler-Kennung: «nicht_gefunden» - keine Spieler:in eines deiner Teams (für den ganzen Verein gibt es «verein_spieler_…»): Es gibt sie nicht, sie " +
  "gehört nur fremden Teams oder keinem Team des Vereins an, oder sie wurde aus deinen Teams genommen oder aus dem " +
  "Verein gelöscht; bewusst nicht unterscheidbar. Über Spieler:innen ausserhalb deiner Teams erfährst du hier nur, was " +
  "die Abweisung einer Doppelerfassung beim Aufnehmen oder Ändern nennt, und wer an begonnenen Terminen deiner " +
  "Teams mit Namen steht («nicht_mehr_im_team»).";

const VORNAME = z.string().describe(`Vorname, 1 bis ${NAME_MAX} Zeichen.`);
const NACHNAME = z.string().describe(`Nachname, 1 bis ${NAME_MAX} Zeichen.`);
const JAHRGANG = z.number().describe("Jahrgang als vierstellige Jahreszahl, etwa 2017.");
const JS_NUMMER = z.string().describe(`J+S-Nummer, höchstens ${JS_MAX} Zeichen; leer heisst keine.`);

/** Stand des privaten Links (#657), überall mit denselben Wörtern (PC 4). */
const LinkStandAusgabe = z
  .enum(LINK_STAENDE)
  .describe(
    "Stand ihres aktuellen privaten Links, gleich in allen ihren Teams: «abgeholt» (über eine Abholadresse geholt), " +
      "«zugestellt» (als ausserhalb von KiFu weitergegeben markiert, «spieler_link_zugestellt») oder «offen».",
  );

const SpielerAusgabe = z.object({
  id: z.string(),
  vorname: z.string(),
  nachname: z.string(),
  jahrgang: z.number().int(),
  js_nummer: z.string().nullable(),
  link_stand: LinkStandAusgabe,
  kader_ids: z.array(z.string()).describe("Die Kader, denen sie angehört («kader_abrufen» nennt die Namen)."),
  weitere_teams: z
    .array(z.string())
    .describe("Die Namen ihrer übrigen Teams im Verein, auch solcher, denen du nicht angehörst; leer: nur dieses Team."),
  schnuppern: z
    .object({
      anzahl: z.number().int().nullable().describe("Die Anzahl Schnuppertrainings des Teams; null, solange keine festgelegt ist."),
      besucht: z.number().int().describe("Begonnene Trainings seit dem Einschalten, an denen sie angemeldet war."),
      angemeldet: z.number().int().describe("Kommende Trainings, für die sie angemeldet ist."),
      moeglich: z.number().int().describe("Wie viele sie über ihren Link noch dazu anmelden kann."),
    })
    .nullable()
    .describe("Nur wenn sie im Team schnuppert, sonst null."),
  mitteilungen: z
    .boolean()
    .describe(
      "true: Nach dem letzten bekannten Stand erhält mindestens ein Mobile ihrer Spielervertretung Mitteilungen zu ihren " +
        "Benachrichtigungen. Ankommen ist damit nicht gesichert; false: kein Gerät, sie sieht Neues nur am privaten Link.",
    ),
});

// ── spielerliste_abrufen ────────────────────────────────────────────────────

export const spielerlisteAbrufen = werkzeug({
  name: "spielerliste_abrufen",
  titel: "Spielerliste eines Teams",
  beschreibung:
    "Nennt die Spielerliste eines deiner Teams, nach Vorname und Nachname geordnet, mit Jahrgang und J+S-Nummer, " +
    "dazu den Verein des Teams («verein») und je Spieler:in die Namen ihrer weiteren Teams («weitere_teams», nur " +
    "Namen) und ob Mitteilungen aufs Mobile eingeschaltet sind («mitteilungen»: nur ja oder nein nach dem letzten " +
    "bekannten Stand, keine Zusicherung, dass sie ankommen; Adressen und Geräte nennt KiFu nie). Eine leere Liste heisst: Das Team plant mit der erwarteten Spielerzahl. Die Spielerliste des ganzen " +
    `Vereins liefert «verein_spieler_suchen». ${SPIELER_MODELL} ${TEAM_KENNUNG_FEHLER}`,
  nurLesen: true,
  eingabe: z.object({ team_id: TeamId }),
  ausgabe: z.object({
    team: z.object({ id: z.string(), name: z.string() }),
    verein: z.string().nullable().describe("Der Name des Vereins, dem das Team angehört."),
    anzahl: z.number().int(),
    spieler: z.array(SpielerAusgabe),
  }),
  ausfuehren: async (e, zugang) => {
    // Der Verein ist der der Person (#589 AK 1); die Anwendung braucht ihn hier nicht.
    const [liste, lage] = await Promise.all([
      ladeSpielerliste(zugang.supabase, zugang.userId, { teamId: e.team_id }),
      ladeVereinslage(zugang.supabase),
    ]);
    if (!liste.ok) return liste;
    if (!lage.ok) return lage;
    return abgebildet(liste, (w) => ({
      team: w.team,
      verein: lage.wert?.name ?? null,
      anzahl: w.spieler.length,
      spieler: w.spieler.map((s) => ({
        id: s.id,
        vorname: s.vorname,
        nachname: s.nachname,
        jahrgang: s.jahrgang,
        js_nummer: s.jsNummer,
        link_stand: s.linkStand,
        kader_ids: s.kaderIds,
        weitere_teams: s.weitereTeams,
        schnuppern: s.probe,
        mitteilungen: s.mitteilungen ?? false,
      })),
    }));
  },
});

// ── spieler_aufnehmen ───────────────────────────────────────────────────────

export const spielerAufnehmen = werkzeug({
  name: "spieler_aufnehmen",
  titel: "Spieler:in aufnehmen",
  beschreibung:
    "Nimmt eine Spieler:in in die Spielerliste eines deiner Teams auf. «ersetzte_zahlen» nennt, wie viele anstehende " +
    `Termine dabei ihre erwartete Zahl verloren (nur beim ersten Aufnehmen). ${SPIELER_MODELL} ${TEAM_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    team_id: TeamId,
    vorname: VORNAME,
    nachname: NACHNAME,
    jahrgang: JAHRGANG,
    js_nummer: JS_NUMMER.optional(),
  }),
  ausgabe: z.object({ spieler_id: z.string(), team_id: z.string(), ersetzte_zahlen: z.number().int() }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await nimmSpielerAuf(zugang.supabase, zugang.userId, {
        teamId: e.team_id,
        vorname: e.vorname,
        nachname: e.nachname,
        jahrgang: e.jahrgang,
        jsNummer: e.js_nummer,
      }),
      (w) => ({ spieler_id: w.spielerId, team_id: w.teamId, ersetzte_zahlen: w.ersetzt }),
    ),
});

// ── spieler_aendern ─────────────────────────────────────────────────────────

export const spielerAendern = werkzeug({
  name: "spieler_aendern",
  titel: "Spieler:in ändern",
  beschreibung:
    "Ändert Vorname, Nachname und Jahrgang einer Spieler:in - immer alle drei - und, falls angegeben, die J+S-Nummer " +
    "(«js_nummer» weglassen lässt sie unverändert, leer entfernt sie). Ein neuer Name gilt überall, auch an " +
    "vergangenen Terminen. Bleiben Vorname, Nachname und Jahrgang nach den Vergleichsregeln gleich, geht die Änderung " +
    `immer durch. ${SPIELER_MODELL} ${SPIELER_KENNUNG_FEHLER} ${TEAM_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    team_id: TeamId.optional().describe(
      "Das Team, in dessen Spielerliste du sie änderst («team.id» aus «spielerliste_abrufen»); ohne Angabe das " +
        "älteste ihrer Teams, dem du angehörst.",
    ),
    spieler_id: SpielerId,
    vorname: VORNAME,
    nachname: NACHNAME,
    jahrgang: JAHRGANG,
    js_nummer: JS_NUMMER.optional(),
  }),
  ausgabe: z.object({ spieler_id: z.string(), team_id: z.string() }),
  ausfuehren: async (e, zugang) => {
    let teamId = e.team_id;
    if (teamId === undefined) {
      const eigenes = await eigenesTeamVon(zugang.supabase, e.spieler_id);
      if (!eigenes.ok) return eigenes;
      teamId = eigenes.wert;
    }
    // Ohne Angabe bleibt die bisherige J+S-Nummer, gelesen aus der Liste des Teams.
    let js = e.js_nummer;
    if (js === undefined) {
      const bisher = await ladeSpieler(zugang.supabase, teamId, e.spieler_id);
      if (!bisher.ok) return bisher;
      js = bisher.wert.jsNummer ?? "";
    }
    return abgebildet(
      await aendereSpieler(zugang.supabase, zugang.userId, {
        teamId,
        spielerId: e.spieler_id,
        vorname: e.vorname,
        nachname: e.nachname,
        jahrgang: e.jahrgang,
        jsNummer: js,
      }),
      (w) => ({ spieler_id: w.spielerId, team_id: w.teamId }),
    );
  },
});

// ── spieler_aus_team_nehmen ─────────────────────────────────────────────────

export const spielerAusTeamNehmen = werkzeug({
  name: "spieler_aus_team_nehmen",
  titel: "Spieler:in aus dem Team nehmen",
  beschreibung:
    "Nimmt eine Spieler:in aus einem deiner Teams. Das löscht sie nicht: Sie bleibt samt privatem Link im Verein und in " +
    "ihren weiteren Teams; aus dem Verein löscht nur die Vereinsverwaltung («verein_spieler_loeschen»). " +
    "Im Team verfallen ihre Abmeldungen, Spiel-Meldungen und Kader für noch nicht begonnene Termine; " +
    "begonnene Termine behalten sie mit Namen («nicht_mehr_im_team»), und ihre Anwesenheit lässt sich dort weiter " +
    "nachtragen. Ist es ihr letztes Team, ist sie danach keinem Team mehr zugeordnet, und nur die Vereinsverwaltung " +
    "führt sie, ordnet sie einem Team zu oder löscht sie. Ohne «stand» ändert der Aufruf nichts: Er liefert als Rückfrage " +
    "(Fehlerart «regel», «feld»: «stand») dieselben Sätze wie die Bestätigung in der Anwendung, beim letzten deiner " +
    "Teams mit ihr dazu, dass sie danach über die Werkzeuge deiner Teams nicht mehr erreichbar ist, und im «hinweis» den «stand» " +
    "der Teams. Frag die Person, ob das so gewollt ist, und wiederhole den Aufruf dann mit diesem «stand». Hat sich die " +
    "Lage inzwischen geändert (Fehlerart «konflikt»), wurde nichts geändert; rufe dann erneut ohne «stand» auf. Ein " +
    "Team, dem du nicht angehörst oder dem sie nicht angehört, ergibt dieselbe Auskunft wie eine unbekannte " +
    `Spieler:in. ${SPIELER_MODELL} ${SPIELER_KENNUNG_FEHLER} ${TEAM_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    team_id: TeamId.describe("Das Team, aus dem sie genommen wird («team.id» aus «spielerliste_abrufen»)."),
    spieler_id: SpielerId,
    stand: z
      .string()
      .optional()
      .describe("Der «stand» aus der Rückfrage dieses Werkzeugs; ohne ihn ändert der Aufruf nichts."),
  }),
  ausgabe: z.object({
    team_id: z.string(),
    spieler_id: z.string(),
    ohne_team: z.boolean().describe("Sie ist danach keinem Team mehr zugeordnet."),
    letztes_eigenes_team: z
      .boolean()
      .describe("Sie ist danach keinem Team mehr zugeordnet, dem du angehörst: Du siehst sie nicht mehr."),
    schnuppern_beendet: z.boolean().describe("Sie schnupperte in diesem Team: Das Schnuppertraining ist samt Zählung beendet."),
  }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await nimmSpielerAusTeam(zugang.supabase, zugang.userId, { teamId: e.team_id, spielerId: e.spieler_id, stand: e.stand }),
      (w) => ({
        team_id: w.teamId,
        spieler_id: w.spielerId,
        ohne_team: w.ohneTeam,
        letztes_eigenes_team: w.letztesEigenesTeam,
        schnuppern_beendet: w.schnuppernBeendet,
      }),
    ),
});

// ── termin_spieler_abrufen (#435) ───────────────────────────────────────────

/** Was jede Beschreibung eines Abmelde-Werkzeugs über das Modell sagt. */
const ABMELDE_MODELL =
  "Jede Spieler:in der Spielerliste ist für jedes Training angemeldet, bis sie abgemeldet wird; «keine Rückmeldung» gibt " +
  "es nicht. Eine schnuppernde Spieler:in («schnuppert: true») ist umgekehrt zuerst nicht angemeldet («meldung: " +
  "abgemeldet»), bis sie angemeldet wird; Spiele gelten für sie nicht («schnuppertraining_abrufen» erklärt das Modell). Ab- und anmelden geht bis zum Beginn des Termins (Uhr am Trainingsort, Schweiz), nicht an einem " +
  "ausgefallenen. Ab Beginn gilt der Stand bei Beginn; dann tragen Mitglieder nach, wer trotz Anmeldung nicht erschienen " +
  "und wer trotz Abmeldung doch erschienen ist (termin_anwesenheit_setzen), unbefristet. Ohne Nachtrag gilt der Stand " +
  "bei Beginn als Anwesenheit - ob jemand geprüft hat, hält KiFu nicht fest. Wer aus dem Team genommen wird, steht an " +
  `begonnenen Terminen weiter mit Namen («nicht_mehr_im_team: true») und ihr Nachtrag bleibt möglich; erst wer aus dem Verein gelöscht wird, steht dort als «${EHEMALIGE_SPIELERIN}» ohne Namen. Eine Abmeldung und ein Nachtrag tragen ` +
  "keinen Grund, und KiFu benachrichtigt niemanden. Spiele (art «spiel») sind anders: Jede Spieler:in ist zuerst ohne " +
  "Meldung («meldung: null»), bis sie an- oder abgemeldet wird; danach wechselt sie nur noch zwischen angemeldet und " +
  "abgemeldet. Mitglieder (und du) melden bis zum Anpfiff, auch nach der Meldefrist; Spieler:innen und Eltern über den privaten Link nur bis zur " +
  "Meldefrist. Wer nach Ablauf der Meldefrist noch ohne Meldung ist, hat die Meldefrist verpasst («meldefrist_verpasst»): " +
  "Das Team rechnet nicht mit ihr, sie lässt sich aber bis zum Anpfiff weiter melden. Ein anderes Datum lässt alle Meldungen eines Spiels verfallen, eine andere Zeit am selben Tag nicht. " +
  "Mitglieder (und du) können eine Spieler:in für ein Spiel als nicht aufgeboten kennzeichnen (termin_aufgebot_setzen), " +
  "gleich welche Meldung sie trägt: Die Meldung bleibt darunter stehen, zählt aber nicht als angemeldet, und bis die " +
  "Kennzeichnung aufgehoben ist, nimmt das Spiel für sie keine Meldung an. Die Kennzeichnung trägt keinen Grund, " +
  "verfällt mit den Meldungen und wird beim Anpfiff mit ihnen festgehalten; Spieler:innen und Eltern sehen sie über den privaten Link. " +
  "Ab dem Anpfiff tragen Mitglieder (und du) nach, wer nicht oder doch erschienen ist (termin_anwesenheit_setzen): " +
  "Gezählt hat beim Anpfiff, wer angemeldet und nicht als nicht aufgeboten gekennzeichnet war; «nicht_erschienen» gilt " +
  "für sie, «doch_erschienen» für alle anderen. Jede Verlegung eines begonnenen Spiels lässt seine Nachträge verfallen. " +
  "Mindest- und Höchstzahl sind ein Richtwert; wie die Zahl dazu steht, beurteilst du selbst.";

/** Was die KI je Spieler:in zur Anwesenheit erhält (#475 AK 13). */
const ANWESENHEIT_BESCHREIBUNG =
  "Nachtrag ab Beginn: «nicht_erschienen» (war angemeldet, kam nicht) oder «doch_erschienen» (war abgemeldet, kam " +
  "doch); null ohne Nachtrag - dann gilt der Stand bei Beginn. An einem ausgefallenen Termin immer null.";

export const terminSpielerAbrufen = werkzeug({
  name: "termin_spieler_abrufen",
  titel: "Wer an einem Termin kommt",
  beschreibung:
    "Nennt für einen Termin, welche Spieler:innen angemeldet und welche abgemeldet sind und seit wann - an einem Spiel auch, " +
    "wer noch ohne Meldung ist -, dazu die Zahl der " +
    "angemeldeten. Trägt der Termin Kader, stehen nur die Spieler:innen da, für die er gilt, je mit den Kadern, über die er " +
    "für sie gilt. «begonnen: true» heisst, der Stand ist der bei Beginn; dazu kommen die Nachträge, wer nicht oder doch " +
    "erschienen ist, und «anwesend». " +
    `Ohne Spielerliste ist die Liste leer. ${ABMELDE_MODELL} ${TERMIN_KENNUNG_FEHLER}`,
  nurLesen: true,
  eingabe: z.object({ termin_id: TerminId }),
  ausgabe: z.object({
    termin_id: z.string(),
    art: z.enum(["training", "spiel"]),
    datum: z.string(),
    beginn: z.string(),
    ende: z.string(),
    ausgefallen: z.boolean(),
    begonnen: z.boolean(),
    angemeldet: z.number().int(),
    gesamt: z.number().int(),
    ohne_meldung: z
      .number()
      .int()
      .nullable()
      .describe("Nur an einem Spiel: wer vor Ablauf der Meldefrist noch ohne Meldung ist; danach 0. Bei Trainings null."),
    meldefrist_verpasst: z
      .number()
      .int()
      .nullable()
      .describe("Nur an einem Spiel: wer nach Ablauf der Meldefrist ohne Meldung ist - das Team rechnet nicht mit ihnen; davor 0. Bei Trainings null."),
    nicht_aufgeboten: z
      .number()
      .int()
      .nullable()
      .describe("Nur an einem Spiel: wie viele nicht aufgeboten sind; sie zählen weder als angemeldet noch abgemeldet noch ohne Meldung. Bei Trainings null."),
    mindestzahl: z.number().int().nullable().describe("Nur an einem Spiel: der Richtwert, soweit festgelegt."),
    hoechstzahl: z.number().int().nullable(),
    meldefrist: z
      .string()
      .nullable()
      .describe("Nur an einem Spiel: bis wann am privaten Link gemeldet wird, als YYYY-MM-DDTHH:MM (Uhr am Trainingsort); null ohne Frist (bis zum Anpfiff)."),
    anwesend: z
      .number()
      .int()
      .nullable()
      .describe("Ab Beginn, wer da war: die Angemeldeten ohne die nicht Erschienenen, dazu die doch Erschienenen. Vor Beginn und an einem ausgefallenen Termin null."),
    kader: z
      .array(z.object({ id: z.string().nullable(), name: z.string().nullable() }))
      .describe("Für welche Kader der Termin gilt; leer heisst für alle. id null: ein ehemaliger Kader eines begonnenen Termins."),
    nicht_betroffen: z.number().int().describe("Wie viele Spieler:innen des Teams der Termin nicht betrifft (0 an begonnenen)."),
    spieler: z.array(
      z.object({
        id: z.string().nullable().describe("Kennung der Spieler:in; null bei einer ehemaligen."),
        vorname: z.string().nullable(),
        nachname: z.string().nullable(),
        abgemeldet: z.boolean().describe("Der Stand vor Beginn bzw. bei Beginn; ein Nachtrag ändert ihn nicht."),
        meldung: z
          .enum(["angemeldet", "abgemeldet"])
          .nullable()
          .describe("Die Meldung; an einem Spiel null, solange sie ohne Meldung ist. Bei Trainings nie null."),
        nicht_aufgeboten: z
          .boolean()
          .describe("Nur an einem Spiel: als nicht aufgeboten gekennzeichnet; «meldung» ist dann die Meldung darunter. Bei Trainings false."),
        meldefrist_verpasst: z
          .boolean()
          .describe("Nur an einem Spiel: nach Ablauf der Meldefrist ohne Meldung (und nicht als nicht aufgeboten gekennzeichnet), auch wer erst danach dazukam; zählt nicht als angemeldet. Ohne Meldefrist und bei Trainings false."),
        ehemalig: z.boolean(),
        nicht_mehr_im_team: z
          .boolean()
          .describe("Aus dem Team genommen, an diesem begonnenen Termin aber mit Namen geblieben; ihre Anwesenheit lässt sich weiter nachtragen."),
        schnuppert: z.boolean().describe("Sie schnuppert: an einem Training zuerst nicht angemeldet. An Spielen nie true."),
        kader: z.array(z.string()).describe("Die Kader, über die der Termin für sie gilt; leer bei einem Termin für alle."),
        anwesenheit: z.enum(["nicht_erschienen", "doch_erschienen"]).nullable().describe(ANWESENHEIT_BESCHREIBUNG),
        zuletzt_gewechselt: z
          .string()
          .nullable()
          .describe(
            "Wann ihr Status an diesem Termin zuletzt zwischen angemeldet und abgemeldet wechselte, als YYYY-MM-DDTHH:MM " +
              "(Uhr am Trainingsort, Schweiz); an einem begonnenen Termin der letzte Wechsel vor Beginn. null: an diesem Termin " +
              "nie gewechselt (eine Verlegung oder ein Wegfall durch Kader setzt das zurück) oder eine ehemalige Spieler:in.",
          ),
      }),
    ),
  }),
  // Ein Spiel hat eigene Meldungen (#463); Zahlen ohne Bewertung (PO 2026-10-21).
  ausfuehren: async (e, zugang) =>
    abgebildet(await teilnehmerAmTermin(zugang.supabase, zugang.userId, { terminId: e.termin_id }), (w) =>
      w.art === "spiel" ? spielAusgabe(w.spiel) : trainingAusgabe(w.training),
    ),
});

/** Ein Training, wie die KI es erhält. */
function trainingAusgabe(w: TerminSpieler) {
  return {
    termin_id: w.terminId,
    art: "training" as const,
    datum: w.datum,
    beginn: w.beginn,
    ende: w.ende,
    ausgefallen: w.ausgefallen,
    begonnen: w.begonnen,
    angemeldet: w.angemeldet,
    gesamt: w.gesamt,
    ohne_meldung: null,
    meldefrist_verpasst: null,
    nicht_aufgeboten: null,
    mindestzahl: null,
    hoechstzahl: null,
    meldefrist: null,
    anwesend: w.anwesend,
    kader: w.kader,
    nicht_betroffen: w.uebrige,
    spieler: w.spieler.map(teilnehmerAusgabe),
  };
}

/** Ein Spiel, wie die KI es erhält (#463 AK 22). */
function spielAusgabe(w: SpielSpieler) {
  return {
    termin_id: w.terminId,
    art: "spiel" as const,
    datum: w.datum,
    beginn: w.beginn,
    ende: w.ende,
    ausgefallen: w.ausgefallen,
    begonnen: w.begonnen,
    angemeldet: w.angemeldet,
    gesamt: w.gesamt,
    // #496 AK 9: nach der Frist heissen sie «Meldefrist verpasst».
    ohne_meldung: w.fristAbgelaufen ? 0 : w.ohneMeldung,
    meldefrist_verpasst: w.fristAbgelaufen ? w.ohneMeldung : 0,
    nicht_aufgeboten: w.nichtAufgeboten,
    mindestzahl: w.richtwertMin,
    hoechstzahl: w.richtwertMax,
    meldefrist: w.frist,
    anwesend: w.anwesend,
    kader: w.kader,
    nicht_betroffen: w.uebrige,
    spieler: w.spieler.map((s) => spielTeilnehmerAusgabe(s, w.fristAbgelaufen)),
  };
}

function spielTeilnehmerAusgabe(s: SpielTeilnehmer, fristAbgelaufen: boolean) {
  return {
    id: s.spielerId,
    vorname: s.vorname,
    nachname: s.nachname,
    abgemeldet: s.meldung === "abgemeldet",
    meldung: s.meldung,
    nicht_aufgeboten: s.nichtAufgeboten,
    meldefrist_verpasst: meldefristVerpasst(s.meldung, s.nichtAufgeboten, fristAbgelaufen),
    ehemalig: s.ehemalig,
    nicht_mehr_im_team: s.nichtMehrImTeam,
    schnuppert: false,
    kader: s.kader,
    // #487 AK 14: der Nachtrag gegen den Stand beim Anpfiff.
    anwesenheit: s.nachgetragen
      ? zaehlteBeimAnpfiff(s.meldung, s.nichtAufgeboten)
        ? ("nicht_erschienen" as const)
        : ("doch_erschienen" as const)
      : null,
    zuletzt_gewechselt: s.gewechseltAm && jetztAmTrainingsort(new Date(s.gewechseltAm)),
  };
}

/** Eine Spieler:in, wie die KI sie erhält: der letzte Wechsel als Uhr am
 *  Trainingsort, nicht in UTC (#467 AK 12). */
export function teilnehmerAusgabe(s: Teilnehmer) {
  return {
    id: s.spielerId,
    vorname: s.vorname,
    nachname: s.nachname,
    abgemeldet: s.abgemeldet,
    meldung: s.abgemeldet ? ("abgemeldet" as const) : ("angemeldet" as const),
    nicht_aufgeboten: false,
    meldefrist_verpasst: false,
    ehemalig: s.ehemalig,
    nicht_mehr_im_team: s.nichtMehrImTeam,
    schnuppert: s.probe,
    kader: s.kader,
    anwesenheit: anwesenheitAusgabe(s),
    zuletzt_gewechselt: s.gewechseltAm && jetztAmTrainingsort(new Date(s.gewechseltAm)),
  };
}

function anwesenheitAusgabe(s: Teilnehmer): "nicht_erschienen" | "doch_erschienen" | null {
  const status = teilnahmeStatus(s);
  return status === "nicht_erschienen" || status === "doch_erschienen" ? status : null;
}

// ── termin_abmeldung_setzen (#435) ──────────────────────────────────────────

export const terminAbmeldungSetzen = werkzeug({
  name: "termin_abmeldung_setzen",
  titel: "Spieler:in ab- oder anmelden",
  beschreibung:
    "Meldet eine Spieler:in für einen Termin ab («abgemeldet: true») oder wieder an («abgemeldet: false») - an einem " +
    "Spiel ist «abgemeldet: false» die Anmeldung. " +
    "«termin_datum» und «termin_beginn» sind Datum und Beginn, wie du den Termin zuletzt gelesen hast: Wurde er " +
    "inzwischen verlegt, weist KiFu mit dem neuen Stand ab (Fehlerart «konflikt») - lies ihn dann neu und frag nach. " +
    `${ABMELDE_MODELL} ${TERMIN_KENNUNG_FEHLER} ${SPIELER_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    termin_id: TerminId,
    spieler_id: SpielerId,
    abgemeldet: z.boolean(),
    termin_datum: z.string().describe("Datum des Termins, wie zuletzt gelesen, als JJJJ-MM-TT."),
    termin_beginn: z.string().describe("Beginn des Termins, wie zuletzt gelesen, als HH:MM."),
  }),
  ausgabe: z.object({
    termin_id: z.string(),
    abgemeldet: z.boolean(),
    angemeldet: z.number().int().nullable(),
    gesamt: z.number().int().nullable(),
    hinweis: z
      .string()
      .nullable()
      .describe("Nur wenn eine schnuppernde Spieler:in damit über der Anzahl Schnuppertrainings ist: der Stand als Satz für das Mitglied."),
  }),
  ausfuehren: async (e, zugang) => {
    const gesehen = { datum: e.termin_datum, beginn: e.termin_beginn };
    const training = await setzeAbmeldung(zugang.supabase, zugang.userId, {
      terminId: e.termin_id,
      spielerId: e.spieler_id,
      abgemeldet: e.abgemeldet,
      gesehen,
    });
    // An einem Spiel die Meldung (#463 AK 22, 24): dieselben Regeln wie die
    // Oberfläche. Die Datenebene sagt, dass es eines ist — kein Vorab-Zugriff.
    if (!training.ok && istSpielAbweisung(training))
      return abgebildet(
        await setzeMeldung(zugang.supabase, zugang.userId, {
          terminId: e.termin_id,
          spielerId: e.spieler_id,
          angemeldet: !e.abgemeldet,
          gesehen,
        }),
        (w) => ({
          termin_id: w.terminId,
          abgemeldet: !w.angemeldet,
          angemeldet: w.stand?.angemeldet ?? null,
          gesamt: w.stand?.gesamt ?? null,
          hinweis: null,
        }),
      );
    return abgebildet(training, (w) => ({
      termin_id: w.terminId,
      abgemeldet: w.abgemeldet,
      angemeldet: w.stand?.angemeldet ?? null,
      gesamt: w.stand?.gesamt ?? null,
      hinweis: w.hinweis,
    }));
  },
});

// ── termin_aufgebot_setzen (#464) ───────────────────────────────────────────

export const terminAufgebotSetzen = werkzeug({
  name: "termin_aufgebot_setzen",
  titel: "Für ein Spiel nicht aufbieten",
  beschreibung:
    "Kennzeichnet eine Spieler:in für ein Spiel als nicht aufgeboten («nicht_aufgeboten: true») oder hebt das auf " +
    "(«nicht_aufgeboten: false») - etwa bei zu vielen Anmeldungen oder wenn jemand pausiert. Nur an Spielen, bis zum " +
    "Anpfiff, nicht an einem ausgefallenen, nur für wen das Spiel gilt - dieselben Bedingungen wie beim Melden. " +
    "«termin_datum» und «termin_beginn» sind Datum und Beginn, wie du das Spiel zuletzt gelesen hast: Wurde es " +
    "inzwischen verlegt, weist KiFu mit dem neuen Stand ab (Fehlerart «konflikt»). KiFu stellt kein Aufgebot zusammen " +
    `und benachrichtigt niemanden. ${ABMELDE_MODELL} ${TERMIN_KENNUNG_FEHLER} ${SPIELER_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    termin_id: TerminId,
    spieler_id: SpielerId,
    nicht_aufgeboten: z.boolean(),
    termin_datum: z.string().describe("Datum des Spiels, wie zuletzt gelesen, als JJJJ-MM-TT."),
    termin_beginn: z.string().describe("Anpfiff des Spiels, wie zuletzt gelesen, als HH:MM."),
  }),
  ausgabe: z.object({
    termin_id: z.string(),
    nicht_aufgeboten: z.boolean(),
    angemeldet: z.number().int().nullable().describe("Die Angemeldeten danach, ohne die nicht Aufgebotenen."),
    gesamt: z.number().int().nullable(),
  }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await setzeAufgebot(zugang.supabase, zugang.userId, {
        terminId: e.termin_id,
        spielerId: e.spieler_id,
        nichtAufgeboten: e.nicht_aufgeboten,
        gesehen: { datum: e.termin_datum, beginn: e.termin_beginn },
      }),
      (w) => ({
        termin_id: w.terminId,
        nicht_aufgeboten: w.nichtAufgeboten,
        angemeldet: w.stand?.angemeldet ?? null,
        gesamt: w.stand?.gesamt ?? null,
      }),
    ),
});

// ── termin_anwesenheit_setzen (#475) ────────────────────────────────────────

export const terminAnwesenheitSetzen = werkzeug({
  name: "termin_anwesenheit_setzen",
  titel: "Nachtragen, wer da war",
  beschreibung:
    "Trägt an einem begonnenen Termin nach, ob eine Spieler:in da war («da»). Gegen den Stand bei Beginn ist es ein " +
    "Nachtrag: «da: false» bei einer Angemeldeten heisst nicht erschienen, «da: true» bei einer Abgemeldeten doch " +
    "erschienen - an einem Spiel bei einer, die ohne Meldung, abgemeldet oder nicht aufgeboten war. Gleich dem Stand " +
    "bei Beginn nimmt es den Nachtrag zurück. Nur für Spieler:innen im Stand bei Beginn, " +
    "nicht vor Beginn und nicht an einem ausgefallenen Termin. «termin_datum» und «termin_beginn» sind Datum und Beginn, " +
    "wie du den Termin zuletzt gelesen hast: Wurde er inzwischen verlegt, weist KiFu mit dem neuen Stand ab (Fehlerart " +
    `«konflikt»). ${ABMELDE_MODELL} ${TERMIN_KENNUNG_FEHLER} ${SPIELER_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    termin_id: TerminId,
    spieler_id: SpielerId,
    da: z.boolean().describe("War die Spieler:in da?"),
    termin_datum: z.string().describe("Datum des Termins, wie zuletzt gelesen, als JJJJ-MM-TT."),
    termin_beginn: z.string().describe("Beginn des Termins, wie zuletzt gelesen, als HH:MM."),
  }),
  ausgabe: z.object({
    termin_id: z.string(),
    da: z.boolean(),
    anwesenheit: z.enum(["nicht_erschienen", "doch_erschienen"]).nullable().describe(ANWESENHEIT_BESCHREIBUNG),
    anwesend: z.number().int().nullable().describe("Wie viele jetzt als da gelten."),
    gesamt: z.number().int().nullable(),
  }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await setzeAnwesenheit(zugang.supabase, zugang.userId, {
        terminId: e.termin_id,
        spielerId: e.spieler_id,
        da: e.da,
        gesehen: { datum: e.termin_datum, beginn: e.termin_beginn },
      }),
      (w) => ({
        termin_id: w.terminId,
        da: w.da,
        anwesenheit: w.nachgetragen ? (w.da ? ("doch_erschienen" as const) : ("nicht_erschienen" as const)) : null,
        anwesend: w.stand?.anwesend ?? null,
        gesamt: w.stand?.gesamt ?? null,
      }),
    ),
});

// ── spieler_link_abrufen / spieler_link_erneuern (#436) ─────────────────────

/** Was jede Beschreibung eines Link-Werkzeugs über das Modell sagt. */
const LINK_MODELL =
  "Jede Spieler:in hat einen privaten Link, denselben für alle ihre Teams: Wer ihn öffnet, sieht ohne Konto Vor- und " +
  "Nachnamen dieser Spieler:in, die Namen ihrer Teams und die anstehenden Termine aller ihrer Teams, die für sie " +
  "gelten, je Termin mit seinem Team (bei Terminen mit Kadern nur die ihrer Kader, ohne einen Kader zu nennen), mit der Zahl " +
  "der Angemeldeten und derer, für die er gilt, und meldet sie bis zum Beginn ab und wieder an. An Trainings und " +
  "Spielen sieht sie den Hinweis am privaten Link, nie die Bemerkung; an einem Training seinen Treffpunkt, solange sie " +
  "angemeldet ist und es nicht begonnen hat. Spiele meldet sie an oder ab bis zur Meldefrist (ohne Frist bis zum " +
  "Anpfiff) und sieht dort Bezeichnung, Richtwert, Meldefrist, Treffpunkte und ob die Spieler:in nicht aufgeboten " +
  "ist. An einem ausgefallenen Training oder Spiel sieht sie den Grund des Ausfalls, ganz, und keinen Hinweis — " +
  "keine Namen anderer, kein Training, keine Nachträge, nichts Vergangenes. Schnuppert sie, sieht sie keine Spiele, " +
  "meldet die Spieler:in für Trainings an statt ab und das nur bis zur Anzahl Schnuppertrainings, und sieht, wie " +
  "viele noch möglich sind. Über den Link lässt sich auch ein Kalender-Abo der Termine aller ihrer Teams holen; das " +
  "kannst du weder holen noch einsehen noch widerrufen. Ein erneuerter Link gilt für alle ihre Teams, der bisherige " +
  "in keinem mehr. Ist sie keinem Team mehr zugeordnet, bleibt der Link gültig und zeigt keine Termine. KiFu " +
  "verschickt den Link nicht. Gib ihn nur der Person weiter, die ihn verlangt, und nie in einer Gruppe. " +
  `${LINK_TEXT.warnung}`;

const LinkAusgabe = z.object({
  spieler_id: z.string(),
  team_id: z.string().describe("Das älteste ihrer Teams, dem du angehörst - dort wurde der Link geholt."),
  name: z.string(),
  link_stand: LinkStandAusgabe,
  url: z.string().describe("Der private Link. Ein Geheimnis: Wer ihn hat, kann diese Spieler:in für Trainings ab- und anmelden und für Spiele melden."),
  teams: z
    .array(z.string())
    .describe("Die Namen aller ihrer Teams, auch solcher, denen du nicht angehörst: Der Link zeigt deren Termine und gilt für alle."),
  hinweis: z.string(),
});

/** Die Teams der Spieler:in als ein Satz (#589 AK 9) — derselbe wie im Link-Dialog. */
const teamsSatz = (l: { vorname: string; teams: LinkTeam[] }) => linkTeamsText(l.vorname, l.teams, false) ?? "";

export const spielerLinkAbrufen = werkzeug({
  name: "spieler_link_abrufen",
  titel: "Privater Link einer Spieler:in",
  beschreibung:
    "Holt den privaten Link einer Spieler:in, damit du ihn ihrer Spielervertretung (ihr selbst oder ihren Eltern) weitergibst. " +
    "Er bleibt derselbe, bis ihn jemand erneuert. «teams» nennt die Namen aller ihrer Teams; «hinweis» sagt, was der " +
    `Link kann und dass er die Termine aller dieser Teams zeigt. ${LINK_MODELL} ${SPIELER_KENNUNG_FEHLER}`,
  nurLesen: true,
  eingabe: z.object({ spieler_id: SpielerId }),
  ausgabe: LinkAusgabe,
  ausfuehren: async (e, zugang) => {
    const lage = await ladeLinkLage(zugang.supabase, zugang.userId, { spielerId: e.spieler_id });
    if (!lage.ok) return lage;
    return abgebildet(await holeSpielerLink(zugang.supabase, zugang.userId, { spielerId: e.spieler_id, teamId: lage.wert.teamId, person: lage.wert }), (w) => ({
      spieler_id: e.spieler_id,
      team_id: w.teamId,
      name: w.name,
      link_stand: lage.wert.stand,
      url: zugang.url(LINK_PFAD, w.token),
      teams: lage.wert.teams.map((t) => t.name),
      hinweis: `${LINK_TEXT.warnung} ${teamsSatz(lage.wert)} Ein erneuerter Link gilt für alle diese Teams.`,
    }));
  },
});

export const spielerLinkErneuern = werkzeug({
  name: "spieler_link_erneuern",
  titel: "Privaten Link einer Spieler:in erneuern",
  beschreibung:
    "Erneuert den privaten Link einer Spieler:in und gibt den neuen zurück — etwa wenn er weitergegeben oder " +
    "missbraucht wurde. Ohne «bestaetigt: true» ändert der Aufruf nichts: Er liefert als Rückfrage (Fehlerart " +
    "«regel», «feld»: «bestaetigt»), für welche Teams der neue Link gilt und der bisherige endet, mit deren Namen. " +
    "Frag die Person, ob das gemeint ist, und wiederhole den Aufruf dann mit «bestaetigt: true»; dann nennt «teams» " +
    `die Namen aller ihrer Teams. ${LINK_TEXT.erneuern} ${LINK_MODELL} ${SPIELER_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    spieler_id: SpielerId,
    bestaetigt: z.boolean().optional().describe("Erst mit «true» wird erneuert; vorher kommt die Rückfrage mit den Teams."),
  }),
  ausgabe: LinkAusgabe,
  ausfuehren: async (e, zugang) => {
    const lage = await ladeLinkLage(zugang.supabase, zugang.userId, { spielerId: e.spieler_id });
    if (!lage.ok) return lage;
    const l = lage.wert;
    if (e.bestaetigt !== true)
      return fehlschlag(
        "regel",
        [
          `Den privaten Link von ${l.name} erneuern?`,
          // Die Teamliste steht einmal (im Satz zum Link); der Rest ist `linkErneuernSaetze` ohne seine zweite Nennung.
          ...(l.teams.length === 0
            ? linkErneuernSaetze(l.vorname, l.teams)
            : [
                teamsSatz(l),
                "Der neue gilt für alle diese Teams; der bisherige Link, das Kalender-Abo und die Benachrichtigungen enden. Abmeldungen bleiben bestehen.",
                ...linkErneuernSaetze(l.vorname, l.teams).slice(1),
              ]),
        ].join(" "),
        {
          feld: "bestaetigt",
          hinweis: "Wiederhole den Aufruf mit «bestaetigt: true», wenn das so gewollt ist. Bis dahin gilt der bisherige Link.",
        },
      );
    return abgebildet(await erneuereSpielerLink(zugang.supabase, zugang.userId, { spielerId: e.spieler_id, teamId: l.teamId, person: l }), (w) => ({
      spieler_id: e.spieler_id,
      team_id: w.teamId,
      name: w.name,
      // Ein erneuerter Link ist offen (#657 PC 3).
      link_stand: "offen" as const,
      url: zugang.url(LINK_PFAD, w.token),
      teams: l.teams.map((t) => t.name),
      hinweis: `${LINK_TEXT.erneuern} ${teamsSatz(l)}`,
    }));
  },
});

// ── spieler_link_zugestellt (#657) ─────────────────────────────────────────

export const spielerLinkZugestellt = werkzeug({
  name: "spieler_link_zugestellt",
  titel: "Privaten Link als zugestellt markieren",
  beschreibung:
    "Markiert den aktuellen privaten Link einer Spieler:in als zugestellt («zugestellt: true») oder nimmt die Markierung " +
    "zurück («zugestellt: false») — wenn du oder jemand aus dem Team ihn ausserhalb von KiFu ihrer Spielervertretung " +
    "gegeben hast. Eine reine Markierung: KiFu verschickt nichts und weiss nicht, ob der Link geöffnet wurde. Nur solange " +
    "der Link nicht abgeholt ist; ist er abgeholt, ändert der Aufruf nichts und nennt «link_stand»: «abgeholt» mit " +
    "«geaendert»: false. Holt jemand den Link über eine Abholadresse, ist er abgeholt; ein erneuerter Link ist wieder " +
    "offen. Der Stand gilt in allen ihren Teams; den aktuellen nennen «spielerliste_abrufen» und «spieler_link_abrufen». " +
    `Immer eine Spieler:in je Aufruf. ${SPIELER_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    spieler_id: SpielerId,
    zugestellt: z.boolean().describe("true: als zugestellt markieren; false: die Markierung zurücknehmen."),
  }),
  ausgabe: z.object({
    spieler_id: z.string(),
    name: z.string(),
    link_stand: LinkStandAusgabe,
    geaendert: z.boolean().describe("false: Der Link war schon abgeholt, nichts geändert."),
    hinweis: z.string(),
  }),
  ausfuehren: async (e, zugang) => {
    // Der Name kommt vor dem Schreiben (wie beim Link), das Team aus derselben Lage.
    const lage = await ladeLinkLage(zugang.supabase, zugang.userId, { spielerId: e.spieler_id });
    if (!lage.ok) return lage;
    return abgebildet(
      await setzeLinkZugestellt(zugang.supabase, zugang.userId, { spielerId: e.spieler_id, zugestellt: e.zugestellt, teamId: lage.wert.teamId }),
      (w) => ({
        spieler_id: e.spieler_id,
        name: lage.wert.name,
        link_stand: w.linkStand,
        geaendert: w.geaendert,
        hinweis: !w.geaendert
          ? LINK_STAND_TEXT.schonAbgeholt
          : e.zugestellt
            ? `${LINK_STAND_TEXT.markiert} ${LINK_STAND_TEXT.erklaerung}`
            : LINK_STAND_TEXT.zurueckgenommen,
      }),
    );
  },
});

// ── Selbstabholung (#438) ───────────────────────────────────────────────────

const ABHOL_MODELL =
  "Mit der Selbstabholung holen Spieler:innen oder ihre Eltern den privaten Link selbst ab: Sie öffnen die Abholadresse eines " +
  "Teams ohne Konto und geben Vorname, Nachname und Jahrgang einer Spieler:in dieses Teams ein; passt die Eingabe (wie " +
  "die Eindeutigkeit der Liste: Gross- und Kleinschreibung, Leerzeichen, Bindestrich und Apostroph-Varianten zählen " +
  "nicht), erhalten sie ihren privaten Link - denselben, den die Abholadresse jedes ihrer Teams mit eingeschalteter Selbstabholung herausgibt -, und er " +
  "gilt als abgeholt («link_stand» in «spielerliste_abrufen», in allen ihren Teams). Nach " +
  `${ABHOL_VERSUCHE} nicht passenden Eingaben ist die ` +
  `Eingabe vom selben Anschluss ${ABHOL_SPERRE_MINUTEN} Minuten gesperrt. Die Selbstabholung ist aus, bis ein Mitglied ` +
  "sie einschaltet; aus und wieder ein gilt dieselbe Adresse. Erneuern macht die bisherige für immer ungültig. Abgeholte " +
  "Spieler-Links gelten in jedem Fall weiter; ein erneuerter Spieler-Link ist wieder offen. KiFu verschickt " +
  "die Adresse nicht.";

const AbholAusgabe = z.object({
  team_id: z.string(),
  aktiv: z.boolean(),
  url: z
    .string()
    .nullable()
    .describe(
      "Die Abholadresse. Wer sie hat und Vorname, Nachname und Jahrgang einer Spieler:in kennt, erhält deren Link. " +
        "null: Es gibt noch keine — sie entsteht beim ersten Einschalten.",
    ),
  hinweis: z.string(),
});

const abholAusgabe = (w: { teamId: string; aktiv: boolean }, url: string | null, hinweis: string) => ({
  team_id: w.teamId,
  aktiv: w.aktiv,
  url,
  hinweis,
});

export const selbstabholungAbrufen = werkzeug({
  name: "selbstabholung_abrufen",
  titel: "Selbstabholung eines Teams",
  beschreibung:
    "Nennt, ob die Selbstabholung eines deiner Teams eingeschaltet ist, und ihre Abholadresse, damit du sie weitergibst " +
    `(nur im Chat des Teams mit Spieler:innen und Eltern). Welche Links abgeholt sind, steht in «spielerliste_abrufen». ${ABHOL_MODELL} ${TEAM_KENNUNG_FEHLER}`,
  nurLesen: true,
  eingabe: z.object({ team_id: TeamId }),
  ausgabe: AbholAusgabe,
  ausfuehren: async (e, zugang) =>
    abgebildet(await leseAbholung(zugang.supabase, zugang.userId, { teamId: e.team_id }), (w) =>
      abholAusgabe(w, w.token ? zugang.url(ABHOL_PFAD, w.token) : null, w.aktiv ? ABHOLUNG_TEXT.beschreibung : ABHOLUNG_TEXT.aus),
    ),
});

export const selbstabholungSchalten = werkzeug({
  name: "selbstabholung_schalten",
  titel: "Selbstabholung ein- oder ausschalten",
  beschreibung:
    "Schaltet die Selbstabholung eines deiner Teams ein («aktiv: true») oder aus. Ausschalten stoppt neue Abholungen; " +
    `abgeholte Links gelten weiter. ${ABHOL_MODELL} ${TEAM_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({ team_id: TeamId, aktiv: z.boolean() }),
  ausgabe: AbholAusgabe,
  ausfuehren: async (e, zugang) =>
    abgebildet(await schalteAbholung(zugang.supabase, zugang.userId, { teamId: e.team_id, aktiv: e.aktiv }), (w) =>
      abholAusgabe(w, zugang.url(ABHOL_PFAD, w.token), w.aktiv ? ABHOLUNG_TEXT.beschreibung : ABHOLUNG_TEXT.ausgeschaltet),
    ),
});

export const abholadresseErneuern = werkzeug({
  name: "abholadresse_erneuern",
  titel: "Abholadresse erneuern",
  beschreibung:
    "Erneuert die Abholadresse eines deiner Teams und gibt die neue zurück — etwa wenn sie ausserhalb des Teams gelandet " +
    `ist. Frag vorher nach, ob das gemeint ist. ${ABHOLUNG_TEXT.erneuern} ${ABHOL_MODELL} ${TEAM_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({ team_id: TeamId }),
  ausgabe: AbholAusgabe,
  ausfuehren: async (e, zugang) =>
    abgebildet(await erneuereAbholung(zugang.supabase, zugang.userId, { teamId: e.team_id }), (w) =>
      abholAusgabe(w, zugang.url(ABHOL_PFAD, w.token), ABHOLUNG_TEXT.erneuern),
    ),
});

import "server-only";
import { z } from "zod";
import { kategorieStufe } from "@/lib/labels";
import { BENACHRICHTIGEN_MODELL, BENACHRICHTIGEN_TEXT, BENACHRICHTIGEN_WERKZEUG } from "@/lib/benachrichtigung";
import type { Benachrichtigt } from "@/lib/kern/benachrichtigungen";
import { abgebildet } from "@/lib/kern/ergebnis";
import { meineTeams, teamPlan } from "@/lib/kern/team";
import { aendereTrainer, setzeAbsage, teamMitglieder } from "@/lib/kern/trainer";
import { aendereMitReichweite, entferneMitReichweite, folgeDerSerie, legeSerieFest } from "@/lib/kern/serien";
import { lasseAusfallen, legeTerminFest, loeseTraining, nimmAusfallZurueck, ordneTrainingZu, type Verlassen } from "@/lib/kern/termine";
import { KI_WOCHENTAG, alsKiWochentag, alsWochentag } from "@/lib/serie";
import type { TerminZeile } from "@/lib/queries/termine-fuer";
import { Wert, kennung, wert } from "@/lib/mcp/bausteine";
import {
  FELDER_MODELL,
  FelderEingabe,
  SPIELERZAHL_MODELL,
  SpielerzahlEingabe,
  felderAusgabe,
  felderSchema,
  spielerzahlQuelleAusgabe,
  spielerzahlQuelleSchema,
  spielerzahlSchema,
} from "@/lib/termin-felder-ausgabe";
import {
  BESETZUNG_MODELL,
  BesetzungEingabe,
  TRAINER_MODELL,
  alsBesetzung,
  besetzungSchema,
  serienTrainerAusgabe,
  serienTrainerSchema,
  trainerAusgabe,
  trainerSchema,
} from "@/lib/trainer-ausgabe";
import { angezeigteSpielerzahl, noetigeTrainer } from "@/lib/besetzung";
import { spielerzahlVon } from "@/lib/spieler";
import { HINWEIS_ELTERN_MAX, KARTENLINK_MAX, TERMIN_TEXT } from "@/lib/termin";
import {
  KENNUNG_FEHLER,
  TEAM_KENNUNG_FEHLER,
  TERMIN_KENNUNG_FEHLER,
  TeamId,
  TerminId,
  TrainingId,
} from "@/lib/mcp/werkzeuge/trainings";
import { werkzeug, type Zugang } from "@/lib/mcp/werkzeug";
import { BEZEICHNUNG_MAX, RICHTWERT_MAX, RICHTWERT_MIN, TERMIN_ARTEN, TREFFPUNKTE_MAX, TREFFPUNKT_ORT_MAX } from "@/lib/spiel";
import { KaderId, KADER_KENNUNG_FEHLER } from "@/lib/mcp/werkzeuge/kader";

/**
 * Teams und Kalender (Stories #198, #322, #323, #324, #326; Felder #389,
 * erwartete Spielerzahl #390, beide an der Serie #391; Hinweis am privaten Link #590).
 *
 * Dünne Adapter über den Fachkern (lib/kern/team.ts, lib/kern/termine.ts) —
 * dieselben Funktionen wie Team-Übersicht, Trainingsplan und Termin-Dialog
 * im Team-Bereich. Team-Trainings anlegen, ins Team stellen und zu sich
 * übernehmen gehen über «training_anlegen» und «training_kopieren» mit
 * «team_id»; bearbeitet werden sie mit denselben Werkzeugen wie persönliche.
 *
 * Eingeladene Trainer:innen und die Verantwortliche (#519) sind Mitglieder des
 * Teams; ihre Kennungen nennt «team_mitglieder_abrufen» — ohne E-Mail-Adresse,
 * nur mit Anzeigename.
 *
 * Datum und Uhrzeit sind hier nur Zeichenketten: Das Format — und ob es den
 * Tag gibt — prüft der Kern (`terminProblem`, lib/termin.ts) und benennt es
 * wortgleich mit der Oberfläche.
 */

/** Was jede Beschreibung eines Termin-Werkzeugs über das Modell sagt. */
const TERMIN_MODELL =
  "Der Kalender eines Teams besteht aus Terminen: Datum, Beginn, Ende, Ort, Bemerkung, Hinweis am privaten Link, die Felder " +
  "des Platzes und die erwartete Spielerzahl, mit oder ohne Training. Einzelne Termine entstehen mit «termin_festlegen», wöchentliche Serien mit " +
  "«terminserie_festlegen»; ein Training kommt ausschliesslich durch «training_zuordnen» an einen " +
  "bestehenden Termin auf ein Datum. Ein Termin trägt höchstens " +
  "ein Training: immer eine eigene Kopie, ein Termin-Training. Es gehört dem Team, steht aber nicht " +
  "im Bestand und lebt mit seinem Termin - verliert es ihn (lösen, ersetzen, Termin entfernen, " +
  "Serienänderung), wird es gelöscht. Ältere Trainings aus dem Bestand, die einem Termin zugeordnet " +
  "sind, bleiben dabei im Bestand. Zeiten gelten am Trainingsort (Schweiz). Ein Termin kann ausfallen " +
  "(mit freiwilligem Grund); sein Training ruht dann am Termin. Ein ausgefallener nimmt kein neues " +
  "Training an und findet wieder statt, wenn er einzeln auf heute oder später verlegt wird; " +
  "«hat stattgefunden» kennt KiFu nicht. Felder und Spielerzahl " +
  "sind Angaben für deine Planung; KiFu prüft nicht, ob ein Training auf sie passt - das beurteilst du. " +
  "Jeder Termin ist ein Training oder ein Spiel («art»), festgelegt beim Erfassen und danach nicht mehr änderbar; Serien sind " +
  "immer Trainings. Ein Spiel (Meisterschafts-, Cup-, Freundschaftsspiel oder Turnier) trägt eine Bezeichnung, auf Wunsch " +
  "Mindest- und Höchstzahl an Spieler:innen als Richtwert (begrenzen keine Anmeldungen), nie ein Training, keine Felder und keine " +
  "erwartete Spielerzahl. Beginn heisst bei einem Spiel Anpfiff; ein Spiel lässt sich nur mit einem noch bevorstehenden Anpfiff " +
  "festlegen und nur auf einen solchen verlegen, und eine Verlegung beendet seinen Ausfall. Treten Mannschaften eines Turniers zu " +
  "verschiedenen Zeiten an, ist es je Mannschaft ein Spiel. " +
  `Trainings und Spiele tragen einen Hinweis am privaten Link («hinweis_eltern»): ${TERMIN_TEXT.hinweisElternSichtbar} ` +
  `${TERMIN_TEXT.bemerkungIntern} Was Spieler:innen und Eltern wissen sollen (etwa ein Zugangscode oder der Einlass), gehört in den Hinweis. ` +
  "Ein Training trägt auf Wunsch einen Treffpunkt («treffpunkt»: Uhrzeit und Ort, etwa bei den Garderoben, wenn sie nicht beim " +
  "Platz liegen) - nicht zu verwechseln mit den «treffpunkte» eines Spiels je Anreiseart. Er liegt am Tag des Trainings und nicht " +
  "nach dem Beginn; Spieler:innen und Eltern sehen ihn über den privaten Link und im Kalender-Abo, ausser das Training fällt aus, " +
  "hat begonnen oder die Spieler:in ist abgemeldet. Wird das Training verlegt, behält er seinen Abstand zum Beginn; ein geänderter Ort lässt ihn stehen.";

const ART = z.enum(TERMIN_ARTEN as ["training", "spiel"]).describe("«training» oder «spiel»; bleibt nach dem Festlegen.");
const BEZEICHNUNG = z
  .string()
  .describe(`Bezeichnung eines Spiels, 1 bis ${BEZEICHNUNG_MAX} Zeichen, etwa «Meisterschaft gegen FC Bümpliz».`);
const MELDEFRIST = z
  .string()
  .describe(
    "Meldefrist eines Spiels am privaten Link als JJJJ-MM-TTTHH:MM (Uhr am Trainingsort), vor dem Anpfiff, höchstens ein Jahr " +
      "davor. Ohne Frist melden Spieler:innen und Eltern bis zum Anpfiff. Eine Verlegung nimmt sie im selben Abstand mit.",
  );
const TREFFPUNKTE = z
  .array(
    z.object({
      anreise: z
        .string()
        .describe("«vor_ort» (am Spielort), «oev», «auto», «velo» oder «car» (Car oder Vereinsbus); je Anreiseart ein Treffpunkt."),
      zeitpunkt: z
        .string()
        .describe("Wann sich das Team trifft, als JJJJ-MM-TTTHH:MM (Uhr am Trainingsort); auch nach dem Anpfiff oder an einem anderen Tag."),
      ort: z
        .string()
        .nullable()
        .optional()
        .describe(`Wo, höchstens ${TREFFPUNKT_ORT_MAX} Zeichen; Pflicht ausser bei «vor_ort», dort weglassen (es gilt der Ort des Spiels).`),
    }),
  )
  .describe(
    `Treffpunkte eines Spiels als GANZE Liste, höchstens ${TREFFPUNKTE_MAX}, je Anreiseart einer. Spieler:innen und Eltern sehen sie ` +
      "über den privaten Link (nicht an einem ausgefallenen Spiel). Eine Verlegung nimmt sie im selben Abstand zum Anpfiff mit. Eine Rückkehr gehört " +
      "in den Hinweis am privaten Link.",
  );
/** Der Treffpunkt eines Trainings (#561) — eine Angabe aus Uhrzeit und Ort. */
const TREFFPUNKT = z
  .object({
    uhrzeit: z.string().describe("Uhrzeit als HH:MM am Tag des Trainings, nicht nach dem Beginn, etwa 17:15."),
    ort: z.string().describe(`Wo, frei formuliert, höchstens ${TREFFPUNKT_ORT_MAX} Zeichen, etwa «Garderoben Schulhaus Rain».`),
  })
  .describe(`Treffpunkt eines Trainings, nur bei «art: training». ${TERMIN_TEXT.treffpunktSichtbar}`);
const alsTreffpunkt = (t: { uhrzeit: string; ort: string } | null | undefined) =>
  t === undefined ? undefined : t === null ? null : { zeit: t.uhrzeit, ort: t.ort };
const treffpunktAusgabe = (t: { zeit: string; ort: string } | null) => (t ? { uhrzeit: t.zeit, ort: t.ort } : null);

const RICHTWERT_ZAHL = z
  .number()
  .int()
  .describe(`Ganze Zahl von ${RICHTWERT_MIN} bis ${RICHTWERT_MAX}; nur bei Spielen.`);

const DATUM = z.string().describe("Datum als JJJJ-MM-TT, etwa 2026-10-07.");
const UHRZEIT = z.string().describe("Uhrzeit als HH:MM (24 Stunden), etwa 18:30.");
const ORT = z.string().describe("Ort, frei formuliert, höchstens 100 Zeichen, etwa «Sportplatz Allmend, Feld 2».");
const BEMERKUNG = z.string().describe("Bemerkung, frei formuliert, höchstens 500 Zeichen.");
const HINWEIS_ELTERN = z
  .string()
  .describe(`Hinweis am privaten Link, frei formuliert, höchstens ${HINWEIS_ELTERN_MAX} Zeichen. ${TERMIN_TEXT.hinweisElternSichtbar}`);
const KARTENLINK_MODELL =
  `Eine vollständige Webadresse mit https://, höchstens ${KARTENLINK_MAX} Zeichen, meist ein geteilter Link aus einer ` +
  "Karten-App. Nur zusammen mit einem Ort; ändert sich der Ort ohne neuen Kartenlink, fällt der bisherige weg. " +
  TERMIN_TEXT.kartenlinkSichtbar;
const KARTENLINK = z.string().describe(`Kartenlink zum Ort. ${KARTENLINK_MODELL}`);

const Wochentage = z
  .array(z.enum(KI_WOCHENTAG))
  .min(1)
  .describe("Wochentage als «mo», «di», «mi», «do», «fr», «sa», «so».");
const Reichweite = z
  .enum(["nur_dieser", "dieser_und_folgende", "alle"])
  .describe(
    "Für Termine einer Serie Pflicht: «nur_dieser», «dieser_und_folgende» (teilt die Serie am " +
      "gewählten Termin) oder «alle» (ganze Serie, vergangene Termine eingeschlossen).",
  );
const Bestaetigt = z
  .boolean()
  .optional()
  .describe("Nur nötig, wenn «dieser_und_folgende» oder «alle» vergangene Termine erfasst oder entfallen lässt.");

/** Beim Verlegen: Abmeldungen verfallen erst nach Bestätigung (#437 AK 1, 6). */
const VERFALL_MODELL =
  "Ändern sich Datum oder Beginn eines Trainings und hat es danach noch nicht begonnen, verfallen seine Abmeldungen: " +
  "Alle Spieler:innen gelten wieder als angemeldet (auch über die Serie, auch an einem ausgefallenen Termin). " +
  "Verfallen dadurch Abmeldungen, kommt zuerst ein Fehler mit «verfallend» (Anzahl); frag nach und wiederhole den " +
  "Aufruf mit «bestaetigt: true». Ende, Ort, Bemerkung, Hinweis am privaten Link, Treffpunkt, Felder, Trainer:innen und Training lassen sie stehen. " +
  "Läge der Treffpunkt eines Trainings mit dem neuen Beginn am Vortag, entfällt er an denselben Terminen ohne Rückfrage; " +
  "«treffpunkt_entfallen» im Ergebnis nennt sie - sag es der Person. " +
  "Ebenso verfallen die Absagen der Trainer:innen (an einem Spiel nur mit einem anderen Datum); «absagen» im Fehler nennt, wie viele. " +
  "An einem Spiel verfallen die Meldungen nur mit einem anderen Datum (alle sind dann wieder ohne Meldung), samt den " +
  "Kennzeichnungen als nicht aufgeboten - auch wenn nur solche verfallen, kommt zuerst der Fehler mit «verfallend» " +
  "(davon «kennzeichnungen»); rückt die " +
  "Verlegung die Meldefrist ins Abgelaufene, kommt ebenfalls zuerst ein Fehler («frist_abgelaufen») - frag nach und " +
  "wiederhole mit «bestaetigt: true».";

const BestaetigtVerlegen = z
  .boolean()
  .optional()
  .describe(
    "Nur nötig, wenn «dieser_und_folgende» oder «alle» vergangene Termine erfasst oder entfallen lässt, oder wenn durch " +
      "die Änderung Abmeldungen verfallen.",
  );

/** Kader an Terminen und Serien (#453). */
const KADER_TERMIN_MODELL =
  "Ein Termin oder eine Serie kann Kader tragen («kader_abrufen» nennt sie): Dann gilt der Termin nur für die " +
  "Spieler:innen, die mindestens einem davon angehören, ohne Kader für alle. Nur sie zählen in «spielerzahl», stehen in " +
  "«termin_spieler_abrufen» und lassen sich dafür ab- und anmelden. Gilt ein anstehender Termin für eine Spieler:in nicht " +
  "mehr, verfällt ihre Abmeldung - dann kommt zuerst ein Fehler mit «verfallend» (Anzahl); frag nach und wiederhole mit " +
  "«bestaetigt: true». Die Kader eines begonnenen Termins ändern sich nicht mehr, auch nicht über die Serie.";

const KaderIds = z
  .array(KaderId)
  .describe("Kennungen von Kadern dieses Teams; die ganze neue Liste, [] heisst: für alle.");

const MITGLIED = kennung("Kennung eines Mitglieds aus «team_mitglieder_abrufen».");
const EINGELADENE = z
  .array(MITGLIED)
  .describe("Die eingeladenen Trainer:innen; ohne Angabe alle Mitglieder des Teams.");
const VERANTWORTLICH = MITGLIED.describe(
  "Wer vorbereitet und leitet - genau eine Person, damit eingeladen; ohne Angabe du selbst.",
);

/** Was jede Beschreibung eines Serien-Werkzeugs über das Modell sagt. */
const SERIEN_MODELL =
  "Eine Terminserie läuft wöchentlich an einem oder mehreren Wochentagen zwischen Beginn- und " +
  "Enddatum (höchstens bis zum gleichen Kalendertag im Folgejahr) und legt ihre Termine als " +
  "einzelne Termine an. Ein Termin einer Serie kann je Angabe abweichen (Datum, Zeit, Ort, " +
  "Bemerkung, Hinweis am privaten Link, Treffpunkt, Eingeladene, Verantwortung, Mindestbesetzung, Felder, erwartete Spielerzahl, Kader) und behält die Abweichung bei späteren Serienänderungen; " +
  "wer an nur einem Serientermin den Hinweis am privaten Link oder den Treffpunkt entfernt, führt ihn bewusst ohne, bis er wieder der Serie folgt; " +
  "das Datum gilt immer, wie es ist. Die Felder sind eine Angabe (die ganze Liste), die Spielerzahl eine zweite. " +
  "Wer an nur einem Serientermin Felder oder Spielerzahl entfernt, macht ihn bewusst leer: Er weicht ab und gilt " +
  "als unbekannt, bis er wieder der Serie folgt. Einzeln entfernte Termine legt keine Serienänderung wieder an.";

// ── teams_abrufen ───────────────────────────────────────────────────────────

/** Ohne Team öffnet kein Team-Werkzeug etwas (#588 AK 9); das sagt der
 *  Hinweis, statt den Assistenten an einer leeren Liste raten zu lassen
 *  (#589 AK 10). Nur für die KI: Die Anwendung hat eigene Leerzustände. */
const OHNE_TEAM_HINWEIS =
  "Du gehörst keinem Team an. Teams, Spielerlisten und Kalender stehen nur Mitgliedern eines Teams offen; " +
  "den Verein und seine Teams nennt «verein_abrufen», sofern du einem angehörst.";

/** Dazu für die Vereinsverwaltung ohne Team: ihr Verein und der Weg ins Team. */
const verwaltungOhneTeamHinweis = (verein: string) =>
  `${OHNE_TEAM_HINWEIS} Du gehörst der Vereinsverwaltung des Vereins «${verein}» an: Mit ` +
  "«verein_trainer_aufnehmen» ohne E-Mail-Adresse nimmst du dich selbst in ein Team auf.";

export const teamsAbrufen = werkzeug({
  name: "teams_abrufen",
  titel: "Meine Teams",
  beschreibung:
    "Nennt die Teams, in denen du Mitglied bist, alphabetisch mit Name, Zahl der Mitglieder und dem Namen ihres " +
    "Vereins («verein»). Eine Person gehört höchstens einem Verein an; «verein» neben der Liste nennt ihn einmal, " +
    "ohne Team nur, wenn du seiner Vereinsverwaltung angehörst, sonst null. Die «id» ist die Kennung für " +
    "«team_plan_abrufen», «trainings_suchen» (bestand: team) und für «team_id» in «training_anlegen» und " +
    "«training_kopieren». Gehörst du keinem Team an, ist die Liste leer, und «hinweis» sagt warum: Teams, " +
    "Spielerlisten und Kalender stehen nur Mitgliedern eines Teams offen; der Vereinsverwaltung sagt er dazu, wie " +
    "sie sich selbst in ein Team aufnimmt. Mit Teams ist «hinweis» null. Alle Teams des Vereins, auch solche, denen " +
    "du nicht angehörst, nennt «verein_abrufen»; Teams anlegen, umbenennen und auflösen, Trainer:innen aufnehmen und " +
    "entfernen kann nur die Vereinsverwaltung («verein_team_…», «verein_trainer_…»).",
  nurLesen: true,
  eingabe: z.object({}),
  ausgabe: z.object({
    teams: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        mitglieder: z.number().int(),
        /** Der Team-Bereich in KiFu. */
        url: z.string(),
        verein: z.string().nullable().describe("Der Name des Vereins, dem das Team angehört."),
      }),
    ),
    verein: z.string().nullable().describe("Dein Verein; ohne Team nur für die Vereinsverwaltung, sonst null."),
    hinweis: z.string().nullable().describe("Nur ohne Team: warum die Liste leer ist und was du tun kannst."),
  }),
  ausfuehren: async (_e, zugang) =>
    abgebildet(await meineTeams(zugang.supabase, zugang.userId), (w) => {
      const verein = w.verein?.name ?? null;
      const ohneTeam = w.teams.length === 0;
      return {
        // Mitglied eines Teams ist Mitglied seines Vereins, und eine Person gehört höchstens einem an.
        teams: w.teams.map((t) => ({ ...t, url: zugang.url("team", t.id), verein })),
        // AK 10: ohne Team den Verein nur der Vereinsverwaltung.
        verein: ohneTeam && !w.verein?.istVerwaltung ? null : verein,
        hinweis: !ohneTeam ? null : w.verein?.istVerwaltung ? verwaltungOhneTeamHinweis(w.verein.name) : OHNE_TEAM_HINWEIS,
      };
    }),
});

// ── team_plan_abrufen ───────────────────────────────────────────────────────

const PlanEintrag = z.object({
  /** Kennung des Termins — für «termin_aendern», «termin_entfernen», «training_zuordnen» und «training_loesen». */
  id: z.string(),
  /** Training oder Spiel (#459). */
  art: z.enum(TERMIN_ARTEN as ["training", "spiel"]),
  /** Nur bei Spielen, sonst null: Bezeichnung, Mindest- und Höchstzahl (null = nicht festgelegt). */
  bezeichnung: z.string().nullable(),
  mindestzahl: z.number().int().nullable(),
  hoechstzahl: z.number().int().nullable(),
  /** Nur bei Spielen: die Meldefrist der Eltern, «vorher» bei einem verlegten. */
  meldefrist: z.string().nullable(),
  treffpunkte: z
    .array(z.object({ anreise: z.string(), zeitpunkt: z.string(), ort: z.string().nullable() }))
    .nullable()
    .describe("Nur bei Spielen, frühester zuerst; «vor_ort» ohne eigenen Ort (es gilt der Ort des Spiels). Bei Trainings null."),
  vorher: z.object({ datum: z.string(), beginn: z.string() }).nullable().describe("Ein verlegtes Spiel: der zuletzt gültige Zeitpunkt."),
  datum: z.string(),
  beginn: z.string(),
  ende: z.string(),
  ort: z.string().nullable(),
  /** Der Kartenlink zum Ort (#533 AK 3); `null` ohne. */
  kartenlink: z.string().nullable(),
  bemerkung: z.string().nullable(),
  /** Der Hinweis am privaten Link (#590); `null` ohne. */
  hinweis_eltern: z.string().nullable(),
  treffpunkt: z
    .object({ uhrzeit: z.string(), ort: z.string() })
    .nullable()
    .describe("Nur bei Trainings: der Treffpunkt zum aktuellen Beginn (#561); null ohne."),
  /** Die Felder des Platzes (#389); `null` = unbekannt. */
  felder: felderSchema(),
  /** Die erwartete Spielerzahl (#390); `null` = unbekannt. */
  erwartete_spielerzahl: spielerzahlSchema(),
  /** Die Spielerzahl, mit der geplant wird, samt Quelle (#434 AK 12). */
  spielerzahl: spielerzahlQuelleSchema(),
  /** `null`: ein einzelner Termin ohne Serie (#324). */
  serie_id: z.string().nullable(),
  /** Die Angaben, in denen der Termin von seiner Serie abweicht; leer ohne Serie. */
  abweichungen: z.array(
    z.enum([
      "datum",
      "zeit",
      "ort",
      "bemerkung",
      "hinweis_eltern",
      "treffpunkt",
      "eingeladene",
      "verantwortung",
      "besetzung",
      "felder",
      "spielerzahl",
      "kader",
    ]),
  ),
  /** Für wen der Termin gilt (#453); leer = für alle. `id: null` ist ein ehemaliger Kader eines begonnenen Termins. */
  kader: z.array(z.object({ id: z.string().nullable(), name: z.string().nullable() })),
  /** Die Eingeladenen und wer den Termin vorbereitet und leitet (#519). */
  trainer: trainerSchema(),
  /** Die Mindestbesetzung (#521 AK 12) und wie viele Trainer:innen sie verlangt; ohne Bewertung (OoS 5). */
  mindestbesetzung: besetzungSchema(),
  noetige_trainer: z
    .number()
    .int()
    .nullable()
    .describe("Wie viele Trainer:innen die Mindestbesetzung verlangt; null ohne Mindestbesetzung oder bei unbekannter Spielerzahl."),
  /** Ein ausgefallener Termin gilt nicht als unvorbereitet; ein Training ruht an ihm (#327, PO 2026-10-06). */
  ausgefallen: z.boolean(),
  /** Freiwilliger Grund des Ausfalls; `null` ohne Angabe und bei einem Termin, der stattfindet. */
  ausfall_grund: z.string().nullable(),
  /** `null`: Der Termin trägt kein Training (#322 AK 20). */
  training: z.object({ id: z.string(), name: z.string(), stufen: z.array(Wert), url: z.string() }).nullable(),
});

function planEintrag(t: TerminZeile, zugang: Zugang) {
  return {
    id: t.id,
    art: t.art,
    bezeichnung: t.spiel?.bezeichnung ?? null,
    mindestzahl: t.spiel?.richtwertMin ?? null,
    hoechstzahl: t.spiel?.richtwertMax ?? null,
    meldefrist: t.spiel?.meldefrist ?? null,
    treffpunkte: t.spiel?.treffpunkte ?? null,
    vorher: t.spiel?.vorher ?? null,
    datum: t.datum,
    beginn: t.beginn,
    ende: t.ende,
    ort: t.ort,
    kartenlink: t.ortLink,
    bemerkung: t.bemerkung,
    hinweis_eltern: t.hinweisEltern,
    treffpunkt: treffpunktAusgabe(t.treffpunkt),
    felder: felderAusgabe(t.felder),
    erwartete_spielerzahl: t.spielerzahl,
    spielerzahl: spielerzahlQuelleAusgabe(spielerzahlVon(t)),
    serie_id: t.serie?.id ?? null,
    abweichungen: t.abweichungen,
    kader: t.kader,
    trainer: trainerAusgabe(t.trainer),
    mindestbesetzung: t.mindestbesetzung,
    noetige_trainer: noetigeTrainer(t.mindestbesetzung, angezeigteSpielerzahl(spielerzahlVon(t))),
    ausgefallen: t.ausgefallen,
    ausfall_grund: t.ausfallGrund,
    training: t.training
      ? {
          id: t.training.id,
          name: t.training.name,
          stufen: t.training.stufen.map((s) => wert(kategorieStufe, s)),
          url: zugang.url("training", t.training.id, "edit"),
        }
      : null,
  };
}

const PlanSerie = z.object({
  id: z.string(),
  wochentage: z.array(z.enum(KI_WOCHENTAG)),
  von: z.string(),
  bis: z.string(),
  beginn: z.string(),
  ende: z.string(),
  ort: z.string().nullable(),
  kartenlink: z.string().nullable(),
  bemerkung: z.string().nullable(),
  hinweis_eltern: z.string().nullable(),
  /** Der Treffpunkt, den die Serie vorgibt (#561), zu ihrem Beginn. */
  treffpunkt: z.object({ uhrzeit: z.string(), ort: z.string() }).nullable(),
  /** Wen die Serie einlädt und wer verantwortlich ist (#519). */
  trainer: serienTrainerSchema(),
  /** Die Mindestbesetzung, die die Serie vorgibt (#521). */
  mindestbesetzung: besetzungSchema(),
  /** Felder und erwartete Spielerzahl, die die Serie vorgibt (#391 AK 9). */
  felder: felderSchema(),
  erwartete_spielerzahl: spielerzahlSchema(),
  /** Die Kader, die die Serie vorgibt (#453); leer = für alle. */
  kader: z.array(z.object({ id: z.string(), name: z.string() })),
});

/** Die Serien der Einträge, eindeutig je Kennung. */
function planSerien(termine: TerminZeile[]) {
  const nachId = new Map<string, z.infer<typeof PlanSerie>>();
  for (const t of termine)
    if (t.serie && !nachId.has(t.serie.id))
      nachId.set(t.serie.id, {
        id: t.serie.id,
        wochentage: t.serie.wochentage.map(alsKiWochentag),
        von: t.serie.beginnDatum,
        bis: t.serie.endDatum,
        beginn: t.serie.beginn,
        ende: t.serie.ende,
        ort: t.serie.ort,
        kartenlink: t.serie.ortLink,
        bemerkung: t.serie.bemerkung,
        hinweis_eltern: t.serie.hinweisEltern,
        treffpunkt: treffpunktAusgabe(t.serie.treffpunkt),
        trainer: serienTrainerAusgabe(t.serie.trainer),
        mindestbesetzung: t.serie.mindestbesetzung,
        felder: felderAusgabe(t.serie.felder),
        erwartete_spielerzahl: t.serie.spielerzahl,
        kader: t.serie.kader,
      });
  return [...nachId.values()];
}

export const teamPlanAbrufen = werkzeug({
  name: "team_plan_abrufen",
  titel: "Kalender eines Teams",
  beschreibung:
    "Liefert den Kalender eines deiner Teams (Trainings und Spiele, je mit «art»), bereits geteilt wie im Team-Bereich: «kommend» (ab " +
    "heute, aufsteigend; der heutige Tag zählt ganz dazu) und «vergangen» (der jüngste zuerst). " +
    "«heute» ist der Tag, an dem geteilt wurde - gemessen am Trainingsort (Schweiz), nicht in deiner " +
    "Zeitzone; rechne nicht selbst. Jeder Eintrag nennt Datum, Beginn, Ende, Ort, Bemerkung, Hinweis am privaten Link, Treffpunkt, die Felder " +
    "des Platzes, die erwartete Spielerzahl, «spielerzahl» (die Zahl, mit der geplant wird, samt Quelle - aus der Spielerliste, " +
    "sobald das Team eine führt) und das zugeordnete Training; «training: null» heisst, der Termin trägt noch keins. Ein anstehender " +
    "Training ohne Training-Inhalt, das nicht ausgefallen ist, ist noch nicht vorbereitet; ein Spiel nie. Spiele nennen Bezeichnung, Mindest- und Höchstzahl. Termine einer Serie tragen «serie_id»; «serien» nennt Wochentage, Zeitraum, Zeit, " +
    "Ort, Bemerkung, Hinweis am privaten Link, Treffpunkt, Trainer:innen, Felder, erwartete Spielerzahl und Kader jeder Serie, «abweichungen» die Angaben, in denen ein Termin " +
    "von ihr abweicht. Jeder Eintrag nennt seine Trainer:innen und seine Kader («kader» leer: für alle); «eingrenzung» grenzt auf " +
    "deine Termine ein. " +
    `${TRAINER_MODELL} ` +
    "Ausgefallene Termine stehen mit «ausgefallen: true» und Grund im Plan. " +
    "Mit «von» und «bis» (beide eingeschlossen, höchstens bis zum gleichen Kalendertag im Folgejahr) " +
    "nur die Termine dieses Zeitraums, nach denselben Regeln für kommend und vergangen; ohne Termine eine leere Auskunft. " +
    "Den Bestand des Teams (ohne Termin-Trainings) nennt «trainings_suchen» (bestand: team). " +
    TEAM_KENNUNG_FEHLER,
  nurLesen: true,
  eingabe: z.object({
    team_id: TeamId,
    eingrenzung: z
      .enum(["dabei", "eingeladen"])
      .optional()
      .describe("«dabei»: nur Termine, an denen du dabei bist; «eingeladen»: alle, zu denen du eingeladen bist. Ohne Angabe alle."),
    nur_meine: z.boolean().optional().describe("Veraltet: wie «eingrenzung: dabei»."),
    von: DATUM.optional().describe("Erster Tag des Zeitraums (eingeschlossen); nur zusammen mit «bis»."),
    bis: DATUM.optional().describe("Letzter Tag des Zeitraums (eingeschlossen); nur zusammen mit «von»."),
  }),
  ausgabe: z.object({
    team: z.object({ id: z.string(), name: z.string() }),
    heute: z.string(),
    serien: z.array(PlanSerie),
    kommend: z.array(PlanEintrag),
    vergangen: z.array(PlanEintrag),
  }),
  ausfuehren: async (e, zugang) =>
    abgebildet(await teamPlan(zugang.supabase, zugang.userId, {
        teamId: e.team_id,
        eingrenzung: e.eingrenzung ?? (e.nur_meine ? "dabei" : undefined),
        von: e.von,
        bis: e.bis,
      }), (w) => ({
      team: w.team,
      heute: w.heute,
      serien: planSerien([...w.kommend, ...w.vergangen]),
      kommend: w.kommend.map((t) => planEintrag(t, zugang)),
      vergangen: w.vergangen.map((t) => planEintrag(t, zugang)),
    })),
});

// ── termin_festlegen ────────────────────────────────────────────────────────

/** Was ein KI-Werkzeug über die Benachrichtigung meldet (Epic #641): die Zahl
 *  der Spieler:innen (`null`, wenn nicht benachrichtigt werden sollte oder es
 *  nichts mitzuteilen gab) und — nur auf den Wegen, die direkt schreiben —
 *  einen Hinweis, wenn sie nicht entstanden ist; wortgleich zur Oberfläche. */
const BenachrichtigtAusgabe = {
  benachrichtigt: z
    .number()
    .int()
    .nullable()
    .describe("Wie viele Spieler:innen eine Benachrichtigung erhielten; null, wenn nicht benachrichtigt werden sollte oder es nichts mitzuteilen gab."),
  hinweis: z
    .string()
    .optional()
    .describe(`Nur, wenn die Benachrichtigung nicht entstanden ist: «${BENACHRICHTIGEN_TEXT.gescheitert}» Der Vorgang selbst gilt.`),
};
const benachrichtigtAus = (b: Benachrichtigt) => ({
  benachrichtigt: b.benachrichtigt ?? null,
  ...(b.benachrichtigungFehlt ? { hinweis: BENACHRICHTIGEN_TEXT.gescheitert } : {}),
});

export const terminFestlegen = werkzeug({
  name: "termin_festlegen",
  titel: "Termin festlegen",
  beschreibung:
    "Legt im Kalender eines deiner Teams einen einzelnen Termin fest: ein Training (ohne Training-Inhalt, auch in der " +
    "Vergangenheit) oder ein Spiel - «art» ist Pflicht. Datum, Beginn und Ende sind Pflicht, das Ende liegt am selben Tag nach dem " +
    "Beginn; Ort, Bemerkung, Hinweis am privaten Link und Kader sind frei. Ohne Angabe sind alle Mitglieder eingeladen und du bist verantwortlich. Ein Training trägt auf Wunsch Treffpunkt, Felder und erwartete Spielerzahl; einen Inhalt ordnest du " +
    "danach mit «training_zuordnen» zu. Ein Spiel braucht eine Bezeichnung und trägt auf Wunsch Mindest- und Höchstzahl. " +
    `${BENACHRICHTIGEN_WERKZEUG} ${TERMIN_MODELL} ${KADER_TERMIN_MODELL} ${TEAM_KENNUNG_FEHLER} ${KADER_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    team_id: TeamId,
    art: ART,
    bezeichnung: BEZEICHNUNG.optional().describe(`Pflicht bei einem Spiel, 1 bis ${BEZEICHNUNG_MAX} Zeichen; bei einem Training weglassen.`),
    mindestzahl: RICHTWERT_ZAHL.optional().describe("Mindestzahl an Spieler:innen eines Spiels; ohne Angabe nicht festgelegt."),
    hoechstzahl: RICHTWERT_ZAHL.optional().describe(
      "Höchstzahl an Spieler:innen eines Spiels; ohne Angabe nicht festgelegt. Nicht kleiner als die Mindestzahl.",
    ),
    meldefrist: MELDEFRIST.optional(),
    treffpunkte: TREFFPUNKTE.optional(),
    datum: DATUM,
    beginn: UHRZEIT.describe("Beginn als HH:MM, etwa 18:30; bei einem Spiel der Anpfiff."),
    ende: UHRZEIT.describe("Ende als HH:MM am selben Tag, etwa 20:00."),
    ort: ORT.optional(),
    kartenlink: KARTENLINK.optional(),
    bemerkung: BEMERKUNG.optional(),
    hinweis_eltern: HINWEIS_ELTERN.optional(),
    treffpunkt: TREFFPUNKT.optional(),
    felder: FelderEingabe.optional().describe(`Die Felder des Platzes; ohne Angabe ist der Platz unbekannt. ${FELDER_MODELL}`),
    erwartete_spielerzahl: SpielerzahlEingabe.optional().describe(
      `Die erwartete Spielerzahl; ohne Angabe unbekannt. ${SPIELERZAHL_MODELL}`,
    ),
    kader_ids: KaderIds.optional().describe("Für welche Kader der Termin gilt; ohne Angabe für alle."),
    eingeladene: EINGELADENE.optional(),
    verantwortlich: VERANTWORTLICH.optional(),
    mindestbesetzung: BesetzungEingabe.optional().describe(`Ohne Angabe keine. ${BESETZUNG_MODELL}`),
    benachrichtigen: z.boolean().default(true).describe(`Nur bei einem Spiel. ${BENACHRICHTIGEN_MODELL("neues_spiel")}`),
  }),
  ausgabe: z.object({ termin_id: z.string(), team_id: z.string(), ...BenachrichtigtAusgabe }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await legeTerminFest(zugang.supabase, zugang.userId, {
        teamId: e.team_id,
        art: e.art,
        bezeichnung: e.bezeichnung,
        richtwertMin: e.mindestzahl,
        richtwertMax: e.hoechstzahl,
        meldefrist: e.meldefrist,
        treffpunkte: e.treffpunkte,
        datum: e.datum,
        beginn: e.beginn,
        ende: e.ende,
        ort: e.ort,
        ortLink: e.kartenlink,
        bemerkung: e.bemerkung,
        hinweisEltern: e.hinweis_eltern,
        treffpunkt: alsTreffpunkt(e.treffpunkt),
        felder: e.felder,
        spielerzahl: e.erwartete_spielerzahl,
        kaderIds: e.kader_ids,
        eingeladene: e.eingeladene,
        verantwortlich: e.verantwortlich,
        mindestbesetzung: alsBesetzung(e.mindestbesetzung),
        // Ohne gegenteiligen Entscheid benachrichtigen (#642 AK 6) — auch wenn
        // die Eingabe nicht durch das Schema mit seinem Standard lief.
        benachrichtigen: e.benachrichtigen !== false,
      }),
      (w) => ({ termin_id: w.terminId, team_id: w.teamId, ...benachrichtigtAus(w) }),
    ),
});

// ── termin_aendern ──────────────────────────────────────────────────────────

/** `benachrichtigen` beim Ändern (#644 AK 1, 2; #645 PC 3): wirkt nur, wenn
 *  sich Datum, Zeit oder Ort ändern oder Termine wegfallen; über die Serie
 *  eine Benachrichtigung je Spieler:in. Hinweis wie im Termin-Dialog. */
const AENDERN_BENACHRICHTIGEN =
  "Nur wenn sich Datum, Zeit oder Ort eines Termins ändern (der Kartenlink allein nicht) oder Termine der Serie wegfallen; " +
  "ein ausgefallener Termin, der dadurch wieder stattfindet, meldet das; über die Serie eine Benachrichtigung je Spieler:in. " +
  BENACHRICHTIGEN_MODELL("aendern");

export const AendernEingabe = z.object({
  termin_id: TerminId,
  datum: DATUM.optional().describe("Neues Datum als JJJJ-MM-TT; ohne Angabe unverändert."),
  // `nullable`, damit ein `null` beim Kern ankommt und dort mit «Bitte Beginn
  // und Ende angeben.» abgewiesen wird, statt schon an der Eingabeprüfung
  // mit einem Typfehler zu scheitern (#322 AK 21).
  beginn: UHRZEIT.nullable().optional().describe(
    "Neuer Beginn als HH:MM; ohne Angabe unverändert. Wer die Zeit ändert, gibt Beginn UND Ende an. " +
      "Beginn und Ende lassen sich nicht leeren; «null» wird abgewiesen.",
  ),
  ende: UHRZEIT.nullable().optional().describe(
    "Neues Ende als HH:MM am selben Tag; ohne Angabe unverändert. Beginn und Ende lassen sich nicht " +
      "leeren; «null» wird abgewiesen.",
  ),
  ort: ORT.nullable().optional().describe("Neuer Ort; null leert ihn, ohne Angabe unverändert."),
  kartenlink: KARTENLINK.nullable()
    .optional()
    .describe(`Neuer Kartenlink; null entfernt ihn, ohne Angabe unverändert, solange der Ort bleibt. ${KARTENLINK_MODELL}`),
  bemerkung: BEMERKUNG.nullable().optional().describe("Neue Bemerkung; null leert sie, ohne Angabe unverändert."),
  hinweis_eltern: HINWEIS_ELTERN.nullable()
    .optional()
    .describe(`Neuer Hinweis am privaten Link; null leert ihn, ohne Angabe unverändert. ${TERMIN_TEXT.hinweisElternSichtbar}`),
  treffpunkt: TREFFPUNKT.nullable()
    .optional()
    .describe(
      "Nur bei einem Training: neuer Treffpunkt, die Uhrzeit zum neuen Beginn; null entfernt ihn, ohne Angabe unverändert " +
        "(eine Verlegung nimmt ihn im selben Abstand mit). An einem Termin einer Serie gilt «reichweite».",
    ),
  bezeichnung: BEZEICHNUNG.optional().describe("Nur bei einem Spiel: neue Bezeichnung; ohne Angabe unverändert."),
  mindestzahl: RICHTWERT_ZAHL.nullable().optional().describe("Nur bei einem Spiel: neue Mindestzahl; null entfernt sie, ohne Angabe unverändert."),
  hoechstzahl: RICHTWERT_ZAHL.nullable().optional().describe("Nur bei einem Spiel: neue Höchstzahl; null entfernt sie, ohne Angabe unverändert."),
  meldefrist: MELDEFRIST.nullable().optional().describe("Nur bei einem Spiel: neue Meldefrist als JJJJ-MM-TTTHH:MM; null entfernt sie, ohne Angabe unverändert."),
  treffpunkte: TREFFPUNKTE.nullable()
    .optional()
    .describe(
      "Nur bei einem Spiel: die Treffpunkte als GANZE neue Liste - sie ersetzt die bisherige, die Zeitpunkte gelten zum neuen " +
        "Anpfiff; null (oder []) entfernt alle, ohne Angabe unverändert (eine Verlegung nimmt sie dann im selben Abstand mit).",
    ),
  felder: FelderEingabe.nullable()
    .optional()
    .describe(
      "Die Felder des Platzes als GANZE neue Liste - sie ersetzt die bisherige; null (oder []) entfernt alle " +
        `Felder, ohne Angabe unverändert. An einem Termin einer Serie gilt «reichweite». ${FELDER_MODELL}`,
    ),
  erwartete_spielerzahl: SpielerzahlEingabe.nullable()
    .optional()
    .describe(
      "Neue erwartete Spielerzahl; null entfernt sie, ohne Angabe unverändert. An einem Termin einer Serie gilt " +
        `«reichweite». ${SPIELERZAHL_MODELL}`,
    ),
  mindestbesetzung: BesetzungEingabe.optional().describe(
    `Neue Mindestbesetzung; null entfernt sie, ohne Angabe unverändert. An einem Termin einer Serie gilt «reichweite». ${BESETZUNG_MODELL}`,
  ),
  kader_ids: KaderIds.optional().describe(
    "Für welche Kader der Termin gilt, als GANZE neue Liste; [] heisst für alle, ohne Angabe unverändert. An einem " +
      "Termin einer Serie gilt «reichweite».",
  ),
  reichweite: Reichweite.optional(),
  wochentage: Wochentage.optional().describe("Neue Wochentage der Serie (nur mit «dieser_und_folgende» oder «alle»)."),
  von: DATUM.optional().describe(
    "Neues Beginndatum der Serie (nur mit «dieser_und_folgende» oder «alle»; bei «dieser_und_folgende» frühestens am gewählten Termin).",
  ),
  bis: DATUM.optional().describe("Neues Enddatum der Serie (nur mit «dieser_und_folgende» oder «alle»)."),
  bestaetigt: BestaetigtVerlegen,
  benachrichtigen: z.boolean().default(true).describe(AENDERN_BENACHRICHTIGEN),
});

const EntfallenMitTraining = z.array(
  z.object({
    termin_id: z.string(),
    datum: z.string(),
    training: z.object({
      id: z.string(),
      name: z.string(),
      geloescht: z.boolean().describe("true: ein Termin-Training, das mit dem Termin gelöscht wurde; false: bleibt im Bestand."),
    }),
  }),
);

type Folge = { entfallend: { terminId: string; datum: string; training: { id: string; name: string; terminTraining: boolean } }[] } | null;

/** Die entfallenen Termine mit Training — Termin-Trainings gehen mit, die übrigen bleiben im Bestand. */
const entfallenMitTraining = (serie: Folge) =>
  (serie?.entfallend ?? []).map((x) => ({
    termin_id: x.terminId,
    datum: x.datum,
    training: { id: x.training.id, name: x.training.name, geloescht: x.training.terminTraining },
  }));

/** Was mit dem Training geschah, das einen Termin verliess. */
const VerlassenSchema = z
  .object({
    id: z.string(),
    geloescht: z.boolean().describe("true: ein Termin-Training, das gelöscht wurde; false: bleibt im Bestand des Teams."),
  })
  .nullable();
const verlassenAus = (v: Verlassen) => (v ? { id: v.trainingId, geloescht: v.geloescht } : null);

export const terminAendern = werkzeug({
  name: "termin_aendern",
  titel: "Termin ändern",
  beschreibung:
    "Ändert Datum, Zeit, Ort, Bemerkung, Hinweis am privaten Link, Treffpunkt, die Felder, die erwartete Spielerzahl oder die Kader eines Termins, bei einem Spiel auch " +
    "Bezeichnung, Mindest- und Höchstzahl - nur, was du mitgibst; die Art bleibt. Beginn und Ende " +
    "lassen sich nicht leeren; ändert sich die Zeit, braucht der Termin danach beide. Das " +
    "zugeordnete Training bleibt dasselbe. Für einen Termin einer Serie ist «reichweite» Pflicht; " +
    "das Datum ändert nur «nur_dieser», Wochentage und Zeitraum nur «dieser_und_folgende» oder " +
    "«alle». Das Ergebnis nennt entfallene Termine mit Training; Termin-Trainings gehen mit ihnen, " +
    `andere bleiben im Bestand. ${BENACHRICHTIGEN_WERKZEUG} ${VERFALL_MODELL} ${KADER_TERMIN_MODELL} ${SERIEN_MODELL} ${TERMIN_MODELL} ${TERMIN_KENNUNG_FEHLER} ${KADER_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: AendernEingabe,
  ausgabe: z.object({
    termin_id: z.string(),
    serie_id: z.string().nullable().describe("Bei «dieser_und_folgende» die neue Teilserie."),
    entfallen_mit_training: EntfallenMitTraining,
    abmeldungen_verfallen: z.number().int().describe("Wie viele Abmeldungen die Änderung verfallen liess."),
    kartenlink_entfallen: z
      .boolean()
      .describe("Der Kartenlink fiel weg, weil sich der Ort ohne neuen Kartenlink änderte."),
    treffpunkt_entfallen: z
      .array(z.string())
      .describe("Die Daten der Termine, deren Treffpunkt mit dem neuen Beginn am Vortag läge und darum entfiel; leer ohne."),
    ...BenachrichtigtAusgabe,
  }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await aendereMitReichweite(zugang.supabase, zugang.userId, {
        terminId: e.termin_id,
        datum: e.datum,
        beginn: e.beginn,
        ende: e.ende,
        ort: e.ort,
        ortLink: e.kartenlink,
        bemerkung: e.bemerkung,
        hinweisEltern: e.hinweis_eltern,
        treffpunkt: alsTreffpunkt(e.treffpunkt),
        felder: e.felder,
        spielerzahl: e.erwartete_spielerzahl,
        mindestbesetzung: alsBesetzung(e.mindestbesetzung),
        bezeichnung: e.bezeichnung,
        richtwertMin: e.mindestzahl,
        richtwertMax: e.hoechstzahl,
        meldefrist: e.meldefrist,
        treffpunkte: e.treffpunkte,
        kaderIds: e.kader_ids,
        reichweite: e.reichweite,
        wochentage: e.wochentage?.map(alsWochentag),
        von: e.von,
        bis: e.bis,
        bestaetigt: e.bestaetigt,
        // Ohne gegenteiligen Entscheid benachrichtigen (#644 AK 1, 2).
        benachrichtigen: e.benachrichtigen !== false,
      }),
      (w) => ({
        termin_id: w.terminId,
        serie_id: w.serie?.serieId ?? null,
        entfallen_mit_training: entfallenMitTraining(w.serie),
        abmeldungen_verfallen: w.abmeldungenVerfallen,
        kartenlink_entfallen: w.kartenlinkEntfallen,
        treffpunkt_entfallen: w.treffpunktEntfallen,
        ...benachrichtigtAus(w),
      }),
    ),
});

// ── termin_entfernen ────────────────────────────────────────────────────────

export const terminEntfernen = werkzeug({
  name: "termin_entfernen",
  titel: "Termin entfernen",
  beschreibung:
    "Entfernt einen Termin. Sein Termin-Training geht mit ihm; ein älteres Training aus dem " +
    "Bestand bleibt dort («training»). Ein ganzes Team-Training löscht «training_loeschen»; sein " +
    "Termin bleibt dann ohne Training bestehen. Für einen Termin einer Serie ist «reichweite» " +
    "Pflicht; bei «dieser_und_folgende» oder «alle» nennt das Ergebnis die entfallenen Termine mit " +
    "Training. Erfasst «dieser_und_folgende» oder «alle» " +
    "auch vergangene Termine, wird die Serie nur mit «bestaetigt: true» entfernt; ohne diese " +
    "Bestätigung nennt das Ergebnis, was entfiele. Ein einzelner Termin oder «nur_dieser» wird " +
    "sofort entfernt - ein Spiel mit Meldungen oder Kennzeichnungen als nicht aufgeboten erst mit «bestaetigt: true»; ohne " +
    "nennt der Fehler, wie viele verschwinden («verschwindend», davon «kennzeichnungen»). " +
    "Über die Serie erhält jede Spieler:in eine einzige Benachrichtigung mit den Terminen, die für sie wegfallen. " +
    `${BENACHRICHTIGEN_WERKZEUG} ${SERIEN_MODELL} ${TERMIN_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    termin_id: TerminId,
    reichweite: Reichweite.optional(),
    bestaetigt: Bestaetigt,
    benachrichtigen: z.boolean().default(true).describe(BENACHRICHTIGEN_MODELL("entfernen")),
  }),
  ausgabe: z.object({
    training: VerlassenSchema,
    entfallen_mit_training: EntfallenMitTraining,
    benachrichtigt: z
      .number()
      .int()
      .nullable()
      .describe("Wie viele Spieler:innen eine Benachrichtigung erhielten; null, wenn nicht benachrichtigt werden sollte."),
  }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await entferneMitReichweite(zugang.supabase, zugang.userId, {
        terminId: e.termin_id,
        reichweite: e.reichweite,
        bestaetigt: e.bestaetigt,
        // Ohne gegenteiligen Entscheid benachrichtigen (#645 AK 1).
        benachrichtigen: e.benachrichtigen !== false,
      }),
      (w) => ({
        training: verlassenAus(w.training),
        entfallen_mit_training: entfallenMitTraining(w.serie),
        benachrichtigt: w.benachrichtigt ?? null,
      }),
    ),
});

// ── terminserie_festlegen ───────────────────────────────────────────────────

export const terminserieFestlegen = werkzeug({
  name: "terminserie_festlegen",
  titel: "Terminserie festlegen",
  beschreibung:
    "Legt für eines deiner Teams eine wöchentliche Terminserie fest: je gewähltem Wochentag " +
    "zwischen «von» und «bis» (beide eingeschlossen) einen Termin ohne Training mit Beginn, Ende, " +
    "Ort, Bemerkung, Hinweis am privaten Link, Treffpunkt, Eingeladenen, Verantwortlicher, Feldern, erwarteter Spielerzahl und Kadern der Serie - auch ganz oder teilweise in " +
    "der Vergangenheit. Bestehende " +
    "Termine an denselben Tagen bleiben daneben stehen. Ohne Angabe sind alle Mitglieder eingeladen und du bist verantwortlich. " +
    `${SERIEN_MODELL} ${KADER_TERMIN_MODELL} ${TEAM_KENNUNG_FEHLER} ${KADER_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    team_id: TeamId,
    wochentage: Wochentage,
    von: DATUM.describe("Beginndatum als JJJJ-MM-TT."),
    bis: DATUM.describe("Enddatum als JJJJ-MM-TT, spätestens am gleichen Kalendertag im Folgejahr."),
    beginn: UHRZEIT,
    ende: UHRZEIT,
    ort: ORT.optional(),
    kartenlink: KARTENLINK.optional(),
    bemerkung: BEMERKUNG.optional(),
    hinweis_eltern: HINWEIS_ELTERN.optional(),
    treffpunkt: TREFFPUNKT.optional().describe(`Der Treffpunkt jedes Termins der Serie; ohne Angabe keiner. ${TERMIN_TEXT.treffpunktSichtbar}`),
    eingeladene: EINGELADENE.optional(),
    verantwortlich: VERANTWORTLICH.optional(),
    mindestbesetzung: BesetzungEingabe.optional().describe(`Die Mindestbesetzung jedes Termins der Serie; ohne Angabe keine. ${BESETZUNG_MODELL}`),
    felder: FelderEingabe.optional().describe(`Die Felder jedes Termins der Serie; ohne Angabe unbekannt. ${FELDER_MODELL}`),
    erwartete_spielerzahl: SpielerzahlEingabe.optional().describe(
      `Die erwartete Spielerzahl jedes Termins der Serie; ohne Angabe unbekannt. ${SPIELERZAHL_MODELL}`,
    ),
    kader_ids: KaderIds.optional().describe("Für welche Kader jeder Termin der Serie gilt; ohne Angabe für alle."),
  }),
  ausgabe: z.object({ serie_id: z.string(), termine: z.number().int() }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await legeSerieFest(zugang.supabase, zugang.userId, {
        teamId: e.team_id,
        wochentage: e.wochentage.map(alsWochentag),
        von: e.von,
        bis: e.bis,
        beginn: e.beginn,
        ende: e.ende,
        ort: e.ort,
        ortLink: e.kartenlink,
        bemerkung: e.bemerkung,
        hinweisEltern: e.hinweis_eltern,
        treffpunkt: alsTreffpunkt(e.treffpunkt),
        eingeladene: e.eingeladene,
        verantwortlich: e.verantwortlich,
        mindestbesetzung: alsBesetzung(e.mindestbesetzung),
        felder: e.felder,
        spielerzahl: e.erwartete_spielerzahl,
        kaderIds: e.kader_ids,
      }),
      (w) => ({ serie_id: w.serieId, termine: w.termine }),
    ),
});

// ── termin_der_serie_folgen ─────────────────────────────────────────────────

export const terminDerSerieFolgen = werkzeug({
  name: "termin_der_serie_folgen",
  titel: "Termin wieder der Serie folgen lassen",
  beschreibung:
    "Lässt abweichende Angaben eines Serientermins wieder seiner Serie folgen: Zeit, Ort, " +
    "Bemerkung, Hinweis am privaten Link («hinweis_eltern»), Treffpunkt («treffpunkt»), Eingeladene, Verantwortung, Mindestbesetzung («besetzung»), Felder, erwartete Spielerzahl («spielerzahl») oder Kader übernehmen die Werte der Serie und folgen ihr bei künftigen Änderungen. Das Datum " +
    `lässt sich nicht zurücksetzen («datum» wird abgewiesen). ${BENACHRICHTIGEN_WERKZEUG} ${VERFALL_MODELL} ${KADER_TERMIN_MODELL} ${TERMIN_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    termin_id: TerminId,
    angaben: z
      .array(
        z.enum([
          "zeit",
          "ort",
          "bemerkung",
          "hinweis_eltern",
          "treffpunkt",
          "eingeladene",
          "verantwortung",
          "besetzung",
          "felder",
          "spielerzahl",
          "kader",
          "datum",
        ]),
      )
      .min(1),
    bestaetigt: z.boolean().optional().describe("Nur nötig, wenn mit «zeit» oder «kader» Abmeldungen verfallen."),
    benachrichtigen: z
      .boolean()
      .default(true)
      .describe(`Nur wenn der Termin mit «zeit» oder «ort» eine andere Zeit oder einen anderen Ort erhält. ${BENACHRICHTIGEN_MODELL("aendern")}`),
  }),
  ausgabe: z.object({
    termin_id: z.string(),
    abmeldungen_verfallen: z.number().int().describe("Wie viele Abmeldungen wegen der Kader verfielen."),
    kartenlink_entfallen: z
      .boolean()
      .describe("Mit «ort» fiel der eigene Kartenlink des Termins weg; es gilt der der Serie."),
    treffpunkt_entfallen: z
      .boolean()
      .describe("Mit «zeit» fiel der eigene Treffpunkt weg, weil er mit dem Beginn der Serie am Vortag läge."),
    benachrichtigt: z
      .number()
      .int()
      .nullable()
      .describe("Wie viele Spieler:innen eine Benachrichtigung erhielten; null, wenn nicht benachrichtigt werden sollte."),
  }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await folgeDerSerie(zugang.supabase, zugang.userId, {
        terminId: e.termin_id,
        angaben: e.angaben,
        bestaetigt: e.bestaetigt ? true : undefined,
        treffpunktWeg: true,
        // Ohne gegenteiligen Entscheid benachrichtigen (#644 AK 1).
        benachrichtigen: e.benachrichtigen !== false,
      }),
      (w) => ({
        termin_id: w.terminId,
        abmeldungen_verfallen: w.verfallen,
        kartenlink_entfallen: w.kartenlinkEntfallen,
        treffpunkt_entfallen: w.treffpunktEntfallen,
        benachrichtigt: w.benachrichtigt ?? null,
      }),
    ),
});

// ── training_zuordnen ───────────────────────────────────────────────────────

export const trainingZuordnen = werkzeug({
  name: "training_zuordnen",
  titel: "Training einem Termin zuordnen",
  beschreibung:
    "Ordnet einem Termin ein Training zu: Der Termin bekommt immer eine eigene Kopie als " +
    "Termin-Training; die Quelle bleibt unverändert, und in den Bestand des Teams kommt nichts. " +
    "Quelle kann ein Training aus dem Bestand desselben Teams, das Training eines anderen Termins " +
    "oder ein eigenes persönliches Training sein (jeder Altersstufe, Entwurf oder in der Community). " +
    "Trainings eines anderen Teams lassen sich nicht zuordnen. Trägt der Termin schon eins, wird es " +
    "ersetzt («ersetzt»): ein Termin-Training wird dabei gelöscht, ein älteres Training aus dem " +
    "Bestand bleibt dort. Scheitert die Zuordnung, entfernt KiFu die Kopie wieder; «hinweis» sagt, " +
    `ob etwas stehen blieb. ${TERMIN_MODELL} ${TERMIN_KENNUNG_FEHLER} ` +
    KENNUNG_FEHLER,
  nurLesen: false,
  eingabe: z.object({ termin_id: TerminId, training_id: TrainingId }),
  ausgabe: z.object({
    termin_id: z.string(),
    training_id: z.string().describe("Das Termin-Training, das jetzt am Termin steht - die neu entstandene Kopie."),
    ersetzt: VerlassenSchema.describe("Das Training, das der Termin vorher trug; null, wenn er frei war."),
    url: z.string(),
  }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await ordneTrainingZu(zugang.supabase, zugang.userId, { terminId: e.termin_id, trainingId: e.training_id }),
      (w) => ({
        termin_id: w.terminId,
        training_id: w.trainingId,
        ersetzt: verlassenAus(w.ersetzt),
        url: zugang.url("training", w.trainingId, "edit"),
      }),
    ),
});

// ── training_loesen ─────────────────────────────────────────────────────────

export const trainingLoesen = werkzeug({
  name: "training_loesen",
  titel: "Training vom Termin lösen",
  beschreibung:
    "Löst das Training von seinem Termin: Der Termin bleibt ohne Training im Kalender. Ein " +
    "Termin-Training wird dabei gelöscht, ein älteres Training aus dem Bestand bleibt dort. " +
    TERMIN_KENNUNG_FEHLER,
  nurLesen: false,
  eingabe: z.object({ termin_id: TerminId }),
  ausgabe: z.object({ training: VerlassenSchema }),
  ausfuehren: async (e, zugang) =>
    abgebildet(await loeseTraining(zugang.supabase, zugang.userId, { terminId: e.termin_id }), (w) => ({
      training: verlassenAus(w.training),
    })),
});

// ── termin_ausfallen_lassen ─────────────────────────────────────────────────

export const terminAusfallenLassen = werkzeug({
  name: "termin_ausfallen_lassen",
  titel: "Termin ausfallen lassen",
  beschreibung:
    "Markiert einen Termin als ausgefallen - wie ein abgesagter Kalendereintrag - oder ändert den " +
    "Grund eines schon ausgefallenen. Ohne «grund» bleibt ein vorhandener Grund stehen; «grund»: " +
    `null (oder leer) leert ihn. ${TERMIN_TEXT.grundSichtbar} Trägt der Termin ein Training, ruht es am Termin und ist wieder da, ` +
    "wenn der Ausfall zurückgenommen wird. Ein ausgefallener Termin gilt nicht als unvorbereitet " +
    `und nimmt kein neues Training an. Einzeln auf heute oder später verlegt, findet er wieder statt. ${BENACHRICHTIGEN_WERKZEUG} ${TERMIN_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    termin_id: TerminId,
    grund: BEMERKUNG.nullable()
      .optional()
      .describe("Grund, frei, höchstens 500 Zeichen. Weggelassen: ein vorhandener Grund bleibt. null: leert ihn."),
    benachrichtigen: z
      .boolean()
      .default(true)
      .describe(`Nur beim Ausfallen lassen; den Grund eines schon ausgefallenen ändern bleibt still. ${BENACHRICHTIGEN_MODELL("ausfall")}`),
  }),
  ausgabe: z.object({ termin_id: z.string(), ...BenachrichtigtAusgabe }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await lasseAusfallen(zugang.supabase, zugang.userId, {
        terminId: e.termin_id,
        grund: e.grund,
        // Ohne gegenteiligen Entscheid benachrichtigen (#643 AK 1).
        benachrichtigen: e.benachrichtigen !== false,
      }),
      (w) => ({ termin_id: w.terminId, ...benachrichtigtAus(w) }),
    ),
});

// ── termin_ausfall_zuruecknehmen ────────────────────────────────────────────

export const terminAusfallZuruecknehmen = werkzeug({
  name: "termin_ausfall_zuruecknehmen",
  titel: "Ausfall zurücknehmen",
  beschreibung:
    "Nimmt den Ausfall eines Termins zurück: Er ist danach wieder ein normaler Termin ohne Grund; " +
    `ein Training, das am Termin ruhte, ist wieder da. ${BENACHRICHTIGEN_WERKZEUG} ${TERMIN_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    termin_id: TerminId,
    benachrichtigen: z.boolean().default(true).describe(BENACHRICHTIGEN_MODELL("ruecknahme")),
  }),
  ausgabe: z.object({ termin_id: z.string(), ...BenachrichtigtAusgabe }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      // Ohne gegenteiligen Entscheid benachrichtigen (#643 AK 1).
      await nimmAusfallZurueck(zugang.supabase, zugang.userId, { terminId: e.termin_id, benachrichtigen: e.benachrichtigen !== false }),
      (w) => ({ termin_id: w.terminId, ...benachrichtigtAus(w) }),
    ),
});

// ── team_mitglieder_abrufen ─────────────────────────────────────────────────

export const teamMitgliederAbrufen = werkzeug({
  name: "team_mitglieder_abrufen",
  titel: "Mitglieder eines Teams",
  beschreibung:
    "Nennt die Mitglieder (Trainer:innen) eines deiner Teams mit Anzeigename, E-Mail-Adresse und Kennung, wie der Team-Bereich. " +
    "«ich» markiert dich selbst. Die Kennungen brauchst du für «eingeladene» und «verantwortlich» in " +
    `«termin_festlegen» und «terminserie_festlegen» und für «termin_trainer_aendern». ${TEAM_KENNUNG_FEHLER}`,
  nurLesen: true,
  eingabe: z.object({ team_id: TeamId }),
  ausgabe: z.object({
    mitglieder: z.array(z.object({ id: z.string(), anzeigename: z.string(), email: z.string(), ich: z.boolean() })),
  }),
  ausfuehren: async (e, zugang) => teamMitglieder(zugang.supabase, zugang.userId, { teamId: e.team_id }),
});

// ── termin_trainer_aendern ──────────────────────────────────────────────────

export const terminTrainerAendern = werkzeug({
  name: "termin_trainer_aendern",
  titel: "Trainer:innen eines Termins ändern",
  beschreibung:
    "Lädt Trainer:innen zu einem Termin ein, lädt sie aus oder gibt die Verantwortung weiter - ohne dass jemand " +
    "zustimmen muss, auch an begonnenen und vergangenen Terminen. Neu einladen lassen sich nur aktuelle Mitglieder. " +
    "Ausladen wirkt immer, auch bei der Verantwortlichen: Der Termin ist danach ohne Verantwortliche:n. Wer " +
    "«verantwortlich» wird, ist damit eingeladen; dieselbe Person lässt sich nicht gleichzeitig ausladen. Für einen " +
    "Termin einer Serie ist «reichweite» Pflicht; «dieser_und_folgende» und «alle» geben jedem erfassten Termin dieselben " +
    "Eingeladenen (die des gewählten Termins mit deiner Änderung) bzw. dieselbe Verantwortliche, ausser Terminen, die bei " +
    "dieser Angabe abweichen; «dieser_und_folgende» teilt dabei die Serie. Einträge gelöschter Konten entfernt " +
    `«ohne_namen_entfernen» nur bei «nur_dieser» oder einem einzelnen Termin. ${TRAINER_MODELL} ${SERIEN_MODELL} ` +
    TERMIN_KENNUNG_FEHLER,
  nurLesen: false,
  eingabe: z.object({
    termin_id: TerminId,
    einladen: z.array(MITGLIED).optional().describe("Mitglieder, die dazukommen."),
    ausladen: z.array(MITGLIED).optional().describe("Eingeladene, die wegfallen - auch die Verantwortliche."),
    verantwortlich: VERANTWORTLICH.optional().describe("Wer neu verantwortlich ist; ohne Angabe unverändert."),
    ohne_namen_entfernen: z
      .boolean()
      .optional()
      .describe("true entfernt Einträge gelöschter Konten; nur bei nur_dieser oder einem einzelnen Termin."),
    reichweite: Reichweite.optional(),
    bestaetigt: Bestaetigt,
  }),
  ausgabe: z.object({ termin_id: z.string(), serie_id: z.string().nullable() }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await aendereTrainer(zugang.supabase, zugang.userId, {
        terminId: e.termin_id,
        einladen: e.einladen,
        ausladen: e.ausladen,
        ohneNamenEntfernen: e.ohne_namen_entfernen,
        verantwortlich: e.verantwortlich,
        reichweite: e.reichweite,
        bestaetigt: e.bestaetigt,
      }),
      (w) => ({ termin_id: w.terminId, serie_id: w.serie?.serieId ?? null }),
    ),
});

// ── termin_trainer_absagen ──────────────────────────────────────────────────

export const terminTrainerAbsagen = werkzeug({
  name: "termin_trainer_absagen",
  titel: "Trainer:in absagen oder wieder zusagen",
  beschreibung:
    "Sagt eine eingeladene Trainer:in - dich oder eine andere - für einen einzelnen Termin ab («abgesagt: true») oder " +
    "wieder zu («abgesagt: false»), auch an einem Termin einer Serie immer nur für diesen. Nur bis zum Beginn bzw. " +
    "Anpfiff und nie an einem ausgefallenen Termin. Die Verantwortliche kann erst absagen, wenn eine andere Trainer:in, " +
    "die dabei ist, übernimmt («uebernimmt») - ausser niemand sonst ist dabei; dann ist der Termin danach ohne " +
    "Verantwortliche:n. Wird ein Termin verlegt, verfallen seine Absagen (ein Training bei neuem Datum oder Beginn, ein " +
    `Spiel bei neuem Datum). ${TRAINER_MODELL} ${TERMIN_KENNUNG_FEHLER}`,
  nurLesen: false,
  eingabe: z.object({
    termin_id: TerminId,
    trainer_id: MITGLIED.describe("Kennung der eingeladenen Trainer:in, die absagt oder wieder zusagt."),
    abgesagt: z.boolean(),
    uebernimmt: MITGLIED.optional().describe(
      "Nur wenn die Verantwortliche absagt: wer die Verantwortung übernimmt - eine andere Eingeladene, die dabei ist.",
    ),
  }),
  ausgabe: z.object({ termin_id: z.string() }),
  ausfuehren: async (e, zugang) =>
    abgebildet(
      await setzeAbsage(zugang.supabase, zugang.userId, {
        terminId: e.termin_id,
        userId: e.trainer_id,
        abgesagt: e.abgesagt,
        uebernimmt: e.uebernimmt,
      }),
      (w) => ({ termin_id: w.terminId }),
    ),
});

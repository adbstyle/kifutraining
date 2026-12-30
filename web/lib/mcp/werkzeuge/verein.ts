import "server-only";
import { z } from "zod";
import { fehlschlag, ok, type KernErgebnis } from "@/lib/kern/ergebnis";
import { ladeVereinslage } from "@/lib/kern/konto";
import { ladeVereinAnsicht, ladeVereinbarung, ladeVereinSpielerliste, type VereinSpieler, type VereinSpielerMitglied } from "@/lib/kern/verein";
import { LINK_STAENDE, SPIELER_MAX } from "@/lib/spieler";
import { VEREIN_SPIELER_MAX, VEREIN_TEAMS_MAX, vereinbarungLage } from "@/lib/verein";
import { kennung } from "@/lib/mcp/bausteine";
import { werkzeug, type Zugang } from "@/lib/mcp/werkzeug";

/**
 * Der Verein über den KI-Assistenten (Epic #747, Story #750): Verein, Teams
 * und Spielerbestand abrufen — dünne Adapter über den Verein-Kern
 * (lib/kern/verein.ts), dieselben Funktionen wie der Bereich «Verein». Was
 * eine Person sieht und darf, entscheidet je Aufruf die Datenebene.
 *
 * Kein Werkzeug nimmt den Verein als Eingabe: Eine Person gehört höchstens
 * einem an, und den liest jeder Aufruf frisch.
 */

/** Was jede Beschreibung eines Vereins-Werkzeugs über die Rechte sagt. */
export const NUR_VERWALTUNG =
  "Nur für die Vereinsverwaltung deines Vereins (sonst Fehlerart «keine_rechte»); es gelten deine Rechte im Moment des Aufrufs.";

export const DATEN_HINWEIS = "Die Angaben betreffen Kinder und Jugendliche: Nenne sie nur, wo es für die Aufgabe nötig ist.";

/** Der Verein der Person, frisch gelesen. */
export async function meinVerein(zugang: Zugang): Promise<KernErgebnis<{ id: string; name: string; istVerwaltung: boolean }>> {
  const lage = await ladeVereinslage(zugang.supabase);
  if (!lage.ok) return lage;
  return lage.wert
    ? ok(lage.wert)
    : fehlschlag("nicht_gefunden", "Du gehörst keinem Verein an.", {
        hinweis:
          "Einen Verein gründen kann die Person nur in der Anwendung; in einen bestehenden nehmen sie seine Vereinsverwaltung oder die Trainer:innen eines Teams auf.",
      });
}

/** Der Verein der Person, wenn sie seiner Verwaltung angehört. Das letzte Wort
 *  hat die Datenebene; hier steht nur der verständliche Satz. */
export async function alsVerwaltung(zugang: Zugang): Promise<KernErgebnis<{ id: string; name: string }>> {
  const v = await meinVerein(zugang);
  if (!v.ok) return v;
  return v.wert.istVerwaltung ? ok(v.wert) : fehlschlag("keine_rechte", "Das kann nur die Vereinsverwaltung deines Vereins.");
}

export const VereinTeamId = kennung("Kennung eines Teams deines Vereins («id» aus «verein_abrufen»).");
export const VereinSpielerId = kennung("Kennung einer Spieler:in deines Vereins («id» aus «verein_spieler_suchen»).");

/** Ein Team, wie es an einer Spieler:in steht. */
export const TeamKurz = z.object({ id: z.string(), name: z.string() });

// ── verein_abrufen ──────────────────────────────────────────────────────────

const PersonAusgabe = z.object({
  user_id: z.string(),
  anzeigename: z.string().nullable(),
  email: z.string(),
  ich: z.boolean(),
});

export const vereinAbrufen = werkzeug({
  name: "verein_abrufen",
  titel: "Mein Verein",
  beschreibung:
    "Nennt deinen Verein mit den Anzeigenamen seiner Vereinsverwaltung und allen Teams («mitglied»: du bist dort " +
    "Trainer:in). Gehörst du der Vereinsverwaltung an («ist_verwaltung»), kommt «verwaltungsangaben» dazu: jede Person " +
    "der Verwaltung mit E-Mail-Adresse und ihren Teams, je Team die Trainer:innen mit E-Mail-Adresse und die Zahl der " +
    "Spieler:innen, die Zahlen des Vereins mit ihrer Höchstzahl und der Stand der Vereinbarung zur Auftragsbearbeitung. " +
    "Sonst ist es null, und die Trainer:innen deiner eigenen Teams nennt «team_mitglieder_abrufen». Termine, Trainings " +
    "und Kader eines Teams siehst du nur als Trainer:in dieses Teams, auch als Vereinsverwaltung. Die Spieler:innen " +
    "liefert «verein_spieler_suchen».",
  nurLesen: true,
  eingabe: z.object({}),
  ausgabe: z.object({
    name: z.string(),
    ist_verwaltung: z.boolean(),
    verwaltung: z.array(z.string()).describe("Die Anzeigenamen der Vereinsverwaltung."),
    teams: z.array(z.object({ id: z.string(), name: z.string(), mitglied: z.boolean() })),
    verwaltungsangaben: z
      .object({
        verwaltung: z.array(PersonAusgabe.extend({ teams: z.array(TeamKurz).describe("Teams, in denen sie Trainer:in ist.") })),
        teams: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            spieler: z.number().int().describe(`Zugeordnete Spieler:innen, höchstens ${SPIELER_MAX} je Team.`),
            trainer: z.array(PersonAusgabe).describe("Leer: Das Team hat noch keine Trainer:in."),
          }),
        ),
        anzahl_teams: z.number().int(),
        hoechstens_teams: z.number().int(),
        anzahl_spieler: z.number().int(),
        hoechstens_spieler: z.number().int(),
        spieler_ohne_team: z.number().int(),
        vereinbarung: z
          .object({
            geltende_fassung: z.string(),
            zugestimmt: z.object({ fassung: z.string(), am: z.string() }).nullable().describe("null: keine Zustimmung festgehalten."),
            stand: z.enum(["aktuell", "neue_fassung", "ohne"]).describe("«neue_fassung»: Seit der Zustimmung gilt eine neuere."),
          })
          .describe("Die Zustimmung des Vereins zur Vereinbarung zur Auftragsbearbeitung."),
      })
      .nullable(),
  }),
  ausfuehren: async (_e, zugang) => {
    const verein = await meinVerein(zugang);
    if (!verein.ok) return verein;
    const { id: vereinId, istVerwaltung } = verein.wert;
    const [ansicht, vereinbarung] = await Promise.all([
      ladeVereinAnsicht(zugang.supabase, zugang.userId, { vereinId }),
      istVerwaltung ? ladeVereinbarung(zugang.supabase, zugang.userId, { vereinId }) : null,
    ]);
    if (!ansicht.ok) return ansicht;
    if (vereinbarung && !vereinbarung.ok) return vereinbarung;
    const a = ansicht.wert;
    const kopf = {
      name: a.name,
      ist_verwaltung: istVerwaltung,
      verwaltung: a.verwaltung.map((v) => v.anzeigeName ?? "ohne Anzeigenamen"),
      teams: a.teams.map((t) => ({ id: t.id, name: t.name, mitglied: t.istMitglied })),
    };
    if (!vereinbarung) return ok({ ...kopf, verwaltungsangaben: null });
    const { geltend, zustimmung } = vereinbarung.wert;
    return ok({
      ...kopf,
      verwaltungsangaben: {
        verwaltung: a.verwaltung.map((v) => ({
          user_id: v.userId ?? "",
          anzeigename: v.anzeigeName,
          email: v.email ?? "",
          ich: v.ich,
          teams: a.teams.filter((t) => t.trainer?.some((p) => p.userId === v.userId)).map((t) => ({ id: t.id, name: t.name })),
        })),
        teams: a.teams.map((t) => ({
          id: t.id,
          name: t.name,
          spieler: t.spielerZahl ?? 0,
          trainer: (t.trainer ?? []).map((p) => ({
            user_id: p.userId,
            anzeigename: p.anzeigeName,
            email: p.email,
            ich: p.userId === zugang.userId,
          })),
        })),
        anzahl_teams: a.teams.length,
        hoechstens_teams: VEREIN_TEAMS_MAX,
        anzahl_spieler: a.spielerZahl ?? 0,
        hoechstens_spieler: VEREIN_SPIELER_MAX,
        spieler_ohne_team: a.spielerOhneTeam ?? 0,
        vereinbarung: { geltende_fassung: geltend, zugestimmt: zustimmung, stand: vereinbarungLage(geltend, zustimmung?.fassung ?? null) },
      },
    });
  },
});

// ── verein_spieler_suchen ───────────────────────────────────────────────────

const SCHRITT = 200;

const verwaltungsAngaben = (s: VereinSpieler) => ({
  js_nummer: s.js,
  link_stand: s.linkStand,
  schnuppern: s.schnuppern ? { team_id: s.schnuppern.teamId, anzahl: s.schnuppern.anzahl, besucht: s.schnuppern.besucht } : null,
});

export const vereinSpielerSuchen = werkzeug({
  name: "verein_spieler_suchen",
  titel: "Spieler:innen des Vereins",
  beschreibung:
    "Nennt die Spieler:innen deines ganzen Vereins mit Jahrgang und allen ihren Teams, nach Vorname und Nachname geordnet, " +
    "auf Wunsch eingegrenzt. Mehrere Teams und «ohne_team» gelten zusammen als ODER, mehrere Jahrgänge ebenso; Suche, " +
    "Teams und Jahrgänge als UND. «treffer» ist die Zahl aller passenden; sind es mehr als «limit», holst du die weiteren " +
    "mit «versatz». Nur für die Vereinsverwaltung stehen je Spieler:in dazu J+S-Nummer, Stand des privaten Links und " +
    `Schnuppertraining. ${DATEN_HINWEIS}`,
  nurLesen: true,
  eingabe: z.object({
    suche: z.string().optional().describe("Teil von «Vorname Nachname», ohne Rücksicht auf Gross-/Kleinschreibung und Akzente."),
    team_ids: z.array(VereinTeamId).optional(),
    ohne_team: z.boolean().optional().describe("true: auch (ohne «team_ids»: nur) Spieler:innen, die keinem Team zugeordnet sind."),
    jahrgaenge: z.array(z.number().int()).optional().describe("Vierstellige Jahrgänge, etwa 2017."),
    limit: z.number().int().min(1).max(VEREIN_SPIELER_MAX).default(SCHRITT),
    versatz: z.number().int().min(0).default(0).describe("So viele Treffer überspringen."),
  }),
  ausgabe: z.object({
    treffer: z.number().int(),
    gesamt: z.number().int().describe("Alle Spieler:innen des Vereins, ohne Eingrenzung."),
    ohne_team: z.number().int().describe("Davon keinem Team zugeordnet."),
    jahrgaenge: z.array(z.number().int()).describe("Alle Jahrgänge, die im Verein vorkommen."),
    spieler: z.array(
      z.object({
        id: z.string(),
        vorname: z.string(),
        nachname: z.string(),
        jahrgang: z.number().int(),
        teams: z.array(TeamKurz).describe("Leer: keinem Team zugeordnet."),
        js_nummer: z.string().nullable().optional(),
        link_stand: z.enum(LINK_STAENDE).optional().describe("Stand des privaten Links: abgeholt, zugestellt oder offen."),
        schnuppern: z
          .object({
            team_id: z.string(),
            anzahl: z.number().int().nullable().describe("Die festgelegte Anzahl Schnuppertrainings des Teams."),
            besucht: z.number().int(),
          })
          .nullable()
          .optional(),
      }),
    ),
  }),
  ausfuehren: async (e, zugang) => {
    const verein = await meinVerein(zugang);
    if (!verein.ok) return verein;
    const r = await ladeVereinSpielerliste(zugang.supabase, zugang.userId, {
      vereinId: verein.wert.id,
      suche: e.suche,
      teamIds: e.team_ids,
      ohneTeam: e.ohne_team,
      jahrgaenge: e.jahrgaenge,
    });
    if (!r.ok) return r;
    const w = r.wert;
    const teil = <T,>(liste: T[]) => liste.slice(e.versatz, e.versatz + e.limit);
    const angaben = (s: VereinSpielerMitglied) => ({ id: s.id, vorname: s.vorname, nachname: s.nachname, jahrgang: s.jahrgang, teams: s.teams });
    return ok({
      treffer: w.spieler.length,
      gesamt: w.gesamt,
      ohne_team: w.ohneTeam,
      jahrgaenge: w.jahrgaenge,
      spieler: w.verwaltung ? teil(w.spieler).map((s) => ({ ...angaben(s), ...verwaltungsAngaben(s) })) : teil(w.spieler).map(angaben),
    });
  },
});

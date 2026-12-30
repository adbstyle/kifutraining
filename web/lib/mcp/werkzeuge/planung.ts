import "server-only";
import { z } from "zod";
import { istUuid } from "@/lib/kennung";
import { PLANUNG_UEBERHOLT_FELD, ladePlanung } from "@/lib/kern/planung";
import { fehlschlag, ok, type KernErgebnis, type KernFehler } from "@/lib/kern/ergebnis";
import { PLANUNG_MELDUNG, jahrgangPasst, saisonText, vergleiche, type Abweichung, type PlanOption, type PlanPerson, type PlanTeam, type Planung } from "@/lib/planung";
import { kennung } from "@/lib/mcp/bausteine";
import { DATEN_HINWEIS, meinVerein } from "@/lib/mcp/werkzeuge/verein";
import { werkzeug, type Zugang } from "@/lib/mcp/werkzeug";

/**
 * Die Kaderplanung des Vereins über den KI-Assistenten lesen (Epic #747, Story
 * #755), dazu, was die bearbeitenden Werkzeuge (planung-bearbeiten.ts,
 * planung-verwaltung.ts) teilen. Was eine Person sieht, entscheidet die
 * Datenebene: Wer nur freigegebene Optionen sehen darf, erhält ohne eine
 * solche dieselbe Auskunft, ob es eine Planung gibt oder nicht (AK 8).
 */

export const OptionId = kennung("Kennung einer Option der Planung («id» aus «planung_abrufen»).");
export const GeplantesTeamId = kennung("Kennung eines geplanten Teams («id» aus «planung_option_abrufen»), nicht die des bestehenden Teams.");
export const GeplanterKaderId = kennung("Kennung eines geplanten Kaders («id» aus «planung_option_abrufen»).");
export const PersonId = z
  .string()
  .refine((k) => /^[stp]:/.test(k) && istUuid(k.slice(2)), "Keine Kennung einer Person der Planung.")
  .describe("Eine Person der Planung («person_id» aus «planung_option_abrufen»).");

/** Wer die Planung bearbeitet, für die Beschreibungen. */
export const NUR_BEARBEITENDE =
  "Nur für die Vereinsverwaltung und die Bearbeitenden der Planung (sonst Fehlerart «keine_rechte»). An den heutigen Teams, " +
  "Spieler:innen, Trainer:innen und Kadern ändert sich nichts.";

const OHNE_PLANUNG = {
  verwaltung: "Der Verein hat noch keine Kaderplanung. Beginnen lässt sie sich mit «planung_anlegen».",
  sonst: "Hier gibt es noch nichts zu sehen. Sobald die Vereinsverwaltung eine Option für die Trainer:innen freigibt, steht sie hier.",
};
export const OPTION_UNBEKANNT = "Diese Option gibt es nicht, oder sie ist für dich nicht sichtbar.";

/** Die Planung mit den Einzelheiten der gewünschten Optionen; ohne Angabe die
 *  aller sichtbaren. Eine unbekannte oder unsichtbare Option ist ein Fehler. */
export async function lesePlanung(zugang: Zugang, optionen?: string[]): Promise<KernErgebnis<{ vereinId: string; planung: Planung }>> {
  const verein = await meinVerein(zugang);
  if (!verein.ok) return verein;
  const vereinId = verein.wert.id;
  let r = await ladePlanung(zugang.supabase, { vereinId, optionen: optionen ?? [] });
  if (!r.ok) return r;
  if (!optionen && r.wert.planung && r.wert.planung.optionen.length > 1) {
    r = await ladePlanung(zugang.supabase, { vereinId, optionen: r.wert.planung.optionen.map((o) => o.id) });
    if (!r.ok) return r;
  }
  const { rolle, planung } = r.wert;
  if (!planung) return fehlschlag("nicht_gefunden", rolle === "verwaltung" ? OHNE_PLANUNG.verwaltung : OHNE_PLANUNG.sonst);
  // Ohne gültigen Wunsch liefert die Datenebene still die erste Option.
  if (optionen?.some((id) => !planung.details.some((d) => d.id === id))) return fehlschlag("nicht_gefunden", OPTION_UNBEKANNT);
  return ok({ vereinId, planung });
}

/** Dasselbe zum Bearbeiten. Wer das nicht darf, erfährt nur das. */
export async function lesePlanungZumBearbeiten(zugang: Zugang, optionen?: string[]): Promise<KernErgebnis<{ vereinId: string; planung: Planung }>> {
  const verein = await meinVerein(zugang);
  if (!verein.ok) return verein;
  const rolle = await ladePlanung(zugang.supabase, { vereinId: verein.wert.id, optionen: [] });
  if (!rolle.ok) return rolle;
  if (rolle.wert.rolle === "ansicht") return fehlschlag("keine_rechte", "Das können nur die Vereinsverwaltung und die Bearbeitenden der Kaderplanung.");
  return lesePlanung(zugang, optionen);
}

/** Die Fehler der Planung in den Worten des KI-Wegs: Es gibt keine offene
 *  Seite, die neu lädt. */
export function alsKiFehler(f: KernFehler): KernFehler {
  if (f.feld !== PLANUNG_UEBERHOLT_FELD) return f;
  if (f.meldung === PLANUNG_MELDUNG.PLANUNG_BESTEHT_SCHON) return fehlschlag("regel", f.meldung);
  if (f.meldung === PLANUNG_MELDUNG.PLANUNG_UEBERHOLT)
    return fehlschlag("konflikt", "Die Planung hat sich inzwischen geändert.", {
      hinweis: "Es ist nichts geändert. Rufe die Option mit «planung_option_abrufen» neu ab.",
    });
  return fehlschlag(f.art, f.meldung);
}
export const planungKi = <T, W>(r: KernErgebnis<T>, f: (w: T) => W): KernErgebnis<W> => (r.ok ? ok(f(r.wert)) : alsKiFehler(r));

/** Was eine Bestätigung zu geplanten Teams meint: ihre ganze Besetzung samt
 *  Kadern, dazu alle Einträge und wer aufhört. Für die «lage» in `bestaetigung`:
 *  Baut jemand die Planung inzwischen um, gilt das alte Ja nicht mehr. */
export function planungsInhalt(planung: Planung, teams: PlanTeam[]) {
  const sortiert = (x: string[]) => [...x].sort();
  return [
    teams.map((t) => [t.id, t.name, t.kategorie, sortiert(t.personen), t.kader.map((k) => [k.id, k.name, sortiert(k.personen)])]),
    planung.personen
      .filter((p) => p.platzhalter || p.hoertAuf)
      .map((p) => JSON.stringify([p.k, p.name, p.jahrgang, p.hoertAuf]))
      .sort(),
  ];
}

export const personMitJahrgang = (p: Pick<PlanPerson, "name" | "jahrgang">) => (p.jahrgang === null ? p.name : `${p.name} (${p.jahrgang})`);

// ── planung_abrufen ─────────────────────────────────────────────────────────

const OptionKopf = z.object({
  id: z.string(),
  name: z.string(),
  freigegeben: z.boolean().optional().describe("Nur für Vereinsverwaltung und Bearbeitende: Sehen alle Trainer:innen des Vereins diese Option?"),
});
const optionKopf = (planung: Planung, o: PlanOption) => ({
  id: o.id,
  name: o.name,
  ...(planung.rolle === "ansicht" ? {} : { freigegeben: o.freigegeben }),
});

export const planungAbrufen = werkzeug({
  name: "planung_abrufen",
  titel: "Kaderplanung des Vereins",
  beschreibung:
    "Nennt die Kaderplanung deines Vereins für die nächste Saison: ihre Saison, die für dich sichtbaren Optionen (Entwürfe der " +
    "Einteilung) und die Jahrgänge je Alterskategorie in dieser Saison. Vereinsverwaltung und Bearbeitende («rolle») sehen alle " +
    "Optionen, die übrigen Trainer:innen nur freigegebene. «bearbeitende» steht nur für die Vereinsverwaltung da. Den Inhalt " +
    "einer Option liefert «planung_option_abrufen». Ohne sichtbare Option ist «planung» null, und «hinweis» sagt, was gilt.",
  nurLesen: true,
  eingabe: z.object({}),
  ausgabe: z.object({
    rolle: z.enum(["verwaltung", "bearbeitung", "ansicht"]).describe("Was du an der Planung darfst: alles, bearbeiten oder nur ansehen."),
    planung: z
      .object({
        saison: z.string().describe("Etwa «2027/28»."),
        optionen: z.array(OptionKopf.extend({ teams: z.number().int().describe("Anzahl geplanter Teams.") })),
        kategorien: z.array(z.object({ kategorie: z.string(), jahrgaenge: z.array(z.number().int()) })),
        bearbeitende: z.array(z.object({ user_id: z.string(), name: z.string(), email: z.string().optional() })).optional(),
      })
      .nullable(),
    hinweis: z.string().nullable(),
  }),
  ausfuehren: async (_e, zugang) => {
    const verein = await meinVerein(zugang);
    if (!verein.ok) return verein;
    const r = await ladePlanung(zugang.supabase, { vereinId: verein.wert.id, optionen: [] });
    if (!r.ok) return r;
    const { rolle, planung } = r.wert;
    if (!planung) return ok({ rolle, planung: null, hinweis: rolle === "verwaltung" ? OHNE_PLANUNG.verwaltung : OHNE_PLANUNG.sonst });
    const nach = new Map(planung.personen.map((p) => [p.k, p]));
    return ok({
      rolle,
      planung: {
        saison: saisonText(planung.saison),
        optionen: planung.optionen.map((o) => ({ ...optionKopf(planung, o), teams: o.teams })),
        kategorien: Object.entries(planung.kategorien).map(([kategorie, jahrgaenge]) => ({ kategorie, jahrgaenge })),
        ...(planung.bearbeitende
          ? { bearbeitende: planung.bearbeitende.map((k) => ({ user_id: k.slice(2), name: nach.get(k)?.name ?? "", ...(nach.get(k)?.email ? { email: nach.get(k)!.email } : {}) })) }
          : {}),
      },
      hinweis: null,
    });
  },
});

// ── planung_option_abrufen ──────────────────────────────────────────────────

const STATUS = ["hoert_auf", "nicht_erfasst", "vakant", "nicht_im_verein"] as const;
const PersonAusgabe = z.object({
  person_id: z.string(),
  name: z.string(),
  jahrgang: z.number().int().optional(),
  status: z
    .array(z.enum(STATUS))
    .optional()
    .describe("Fehlt ohne Besonderheit. «hoert_auf»: hört auf; «nicht_erfasst»: Spieler:in ohne Eintrag im Verein; «vakant»: gesuchte Trainer:in; «nicht_im_verein»: hat den Verein verlassen."),
  heute: z.array(z.string()).optional().describe("Die Teams, denen sie heute angehört; fehlt ohne Team."),
  auch_geplant_in: z.array(z.string()).optional().describe("Weitere geplante Teams dieser Option, in denen sie steht."),
  jahrgang_passt_nicht: z.literal(true).optional().describe("Ihr Jahrgang gehört nicht zur Alterskategorie des geplanten Teams."),
  email: z.string().optional().describe("Nur für die Vereinsverwaltung."),
});

function status(p: PlanPerson): (typeof STATUS)[number][] {
  return [
    ...(p.hoertAuf ? (["hoert_auf"] as const) : []),
    ...(p.platzhalter ? [p.art === "spieler" ? ("nicht_erfasst" as const) : ("vakant" as const)] : []),
    ...(p.imVerein ? [] : (["nicht_im_verein"] as const)),
  ];
}

/** Eine Person, wie sie in Option und Team steht; Leeres fehlt, damit auch ein
 *  grosser Verein in eine Antwort passt. */
function personAus(planung: Planung, teams: PlanTeam[], team: PlanTeam | null) {
  const heuteName = new Map(planung.teamsHeute.map((t) => [t.id, t.name]));
  const geplant = new Map<string, PlanTeam[]>();
  for (const t of teams) for (const k of t.personen) geplant.set(k, [...(geplant.get(k) ?? []), t]);
  return (p: PlanPerson) => {
    const st = status(p);
    const heute = p.heute.map((id) => heuteName.get(id) ?? "").filter(Boolean);
    const auch = (geplant.get(p.k) ?? []).filter((t) => t.id !== team?.id).map((t) => t.name);
    return {
      person_id: p.k,
      name: p.name,
      ...(p.jahrgang === null ? {} : { jahrgang: p.jahrgang }),
      ...(st.length > 0 ? { status: st } : {}),
      ...(heute.length > 0 ? { heute } : {}),
      ...(auch.length > 0 ? { auch_geplant_in: auch } : {}),
      ...(team && !jahrgangPasst(p, team) ? { jahrgang_passt_nicht: true as const } : {}),
      ...(p.email ? { email: p.email } : {}),
    };
  };
}

export const planungOptionAbrufen = werkzeug({
  name: "planung_option_abrufen",
  titel: "Option der Kaderplanung",
  beschreibung:
    "Nennt eine Option der Kaderplanung: je geplantes Team Alterskategorie, passende Jahrgänge, Spieler:innen, Trainer:innen und " +
    "Kader, dazu alle Personen des Vereins in keinem geplanten Team und die bestehenden Teams, die nicht in der Option stehen. Bei " +
    "jeder Person steht, was von Belang ist: ob sie aufhört, nicht erfasst, gesucht oder nicht mehr im Verein ist, ob ihr Jahrgang " +
    "nicht passt und welchen weiteren Teams sie angehört. Mit «geplante_team_ids» kommen nur diese Teams. KiFu schlägt keine " +
    `Einteilung vor. ${DATEN_HINWEIS}`,
  nurLesen: true,
  eingabe: z.object({ option_id: OptionId, geplante_team_ids: z.array(GeplantesTeamId).optional() }),
  ausgabe: z.object({
    option: OptionKopf,
    saison: z.string(),
    teams: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        bestehendes_team_id: z.string().nullable().describe("null: ein neues Team."),
        kategorie: z.string().nullable(),
        jahrgaenge: z.array(z.number().int()).describe("Die zur Alterskategorie passenden Jahrgänge."),
        spieler: z.array(PersonAusgabe),
        trainer: z.array(PersonAusgabe),
        kader: z.array(z.object({ id: z.string(), name: z.string(), person_ids: z.array(z.string()) })),
      }),
    ),
    in_keinem_team: z.object({ spieler: z.array(PersonAusgabe), trainer: z.array(PersonAusgabe) }).optional(),
    nicht_geplante_teams: z.array(z.object({ team_id: z.string(), name: z.string() })).optional(),
  }),
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanung(zugang, [e.option_id]);
    if (!r.ok) return r;
    const { planung } = r.wert;
    const { teams } = planung.details.find((d) => d.id === e.option_id)!;
    const nach = new Map(planung.personen.map((p) => [p.k, p]));
    const wahl = e.geplante_team_ids ? teams.filter((t) => e.geplante_team_ids!.includes(t.id)) : teams;
    if (e.geplante_team_ids && wahl.length < new Set(e.geplante_team_ids).size)
      return fehlschlag("nicht_gefunden", "Nicht alle genannten Teams stehen in dieser Option.", { feld: "geplante_team_ids" });
    const verteilt = new Set(teams.flatMap((t) => t.personen));
    const frei = planung.personen.filter((p) => p.imVerein && !verteilt.has(p.k));
    const ohneTeam = personAus(planung, teams, null);
    const geplant = new Set(teams.map((t) => t.teamId));
    return ok({
      option: optionKopf(planung, planung.optionen.find((o) => o.id === e.option_id)!),
      saison: saisonText(planung.saison),
      teams: wahl.map((t) => {
        const aus = personAus(planung, teams, t);
        const personen = t.personen.map((k) => nach.get(k)!);
        return {
          id: t.id,
          name: t.name,
          bestehendes_team_id: t.teamId,
          kategorie: t.kategorie,
          jahrgaenge: t.jahrgaenge,
          spieler: personen.filter((p) => p.art === "spieler").map(aus),
          trainer: personen.filter((p) => p.art === "trainer").map(aus),
          kader: t.kader.map((k) => ({ id: k.id, name: k.name, person_ids: k.personen })),
        };
      }),
      ...(e.geplante_team_ids
        ? {}
        : {
            in_keinem_team: { spieler: frei.filter((p) => p.art === "spieler").map(ohneTeam), trainer: frei.filter((p) => p.art === "trainer").map(ohneTeam) },
            nicht_geplante_teams: planung.teamsHeute.filter((t) => !geplant.has(t.id)).map((t) => ({ team_id: t.id, name: t.name })),
          }),
    });
  },
});

// ── planung_optionen_vergleichen ────────────────────────────────────────────

const AbweichungAusgabe = z.object({ nur_in_a: z.array(z.string()), nur_in_b: z.array(z.string()) });

export const planungOptionenVergleichen = werkzeug({
  name: "planung_optionen_vergleichen",
  titel: "Zwei Optionen vergleichen",
  beschreibung:
    "Nennt die Unterschiede zwischen zwei Optionen der Kaderplanung, Team für Team: Teams, die nur in einer stehen, andere Namen " +
    "und Alterskategorien und welche Spieler:innen, Trainer:innen und Kader nur in A oder nur in B vorkommen. Was gleich ist, " +
    "steht nur unter «gleiche_teams».",
  nurLesen: true,
  eingabe: z.object({ option_a_id: OptionId, option_b_id: OptionId }),
  ausgabe: z.object({
    option_a: z.string(),
    option_b: z.string(),
    unterschiede: z.array(
      z.object({
        team: z.string(),
        nur_in: z.enum(["a", "b"]).nullable().describe("Das Team steht nur in dieser Option."),
        angaben: z.array(z.string()).describe("Andere Angaben, jeweils A statt B."),
        spieler: AbweichungAusgabe,
        trainer: AbweichungAusgabe,
        kader: z.array(AbweichungAusgabe.extend({ name: z.string(), nur_in: z.enum(["a", "b"]).nullable(), name_in_a: z.string().nullable().describe("Wenn er in A anders heisst.") })),
      }),
    ),
    gleiche_teams: z.array(z.string()),
  }),
  ausfuehren: async (e, zugang) => {
    if (e.option_a_id === e.option_b_id) return fehlschlag("eingabe", "Nenne zwei verschiedene Optionen.", { feld: "option_b_id" });
    const r = await lesePlanung(zugang, [e.option_a_id, e.option_b_id]);
    if (!r.ok) return r;
    const { planung } = r.wert;
    const teams = (id: string) => planung.details.find((d) => d.id === id)!.teams;
    const name = (id: string) => planung.optionen.find((o) => o.id === id)!.name;
    const nach = new Map(planung.personen.map((p) => [p.k, p]));
    const namen = (x: Abweichung) => ({
      nur_in_a: x.nurA.map((k) => personMitJahrgang(nach.get(k)!)),
      nur_in_b: x.nurB.map((k) => personMitJahrgang(nach.get(k)!)),
    });
    const v = vergleiche(teams(e.option_a_id), teams(e.option_b_id), (k) => nach.get(k)?.art === "trainer");
    return ok({
      option_a: name(e.option_a_id),
      option_b: name(e.option_b_id),
      unterschiede: v
        .filter((t) => !t.gleich)
        .map((t) => ({
          team: t.name,
          nur_in: t.nur ?? null,
          angaben: t.angaben,
          spieler: namen(t.spieler),
          trainer: namen(t.trainer),
          kader: t.kader.map((k) => ({ name: k.name, nur_in: k.nur ?? null, name_in_a: k.frueher ?? null, ...namen(k.personen) })),
        })),
      gleiche_teams: v.filter((t) => t.gleich).map((t) => t.name),
    });
  },
});

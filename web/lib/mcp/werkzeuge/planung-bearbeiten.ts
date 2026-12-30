import "server-only";
import { z } from "zod";
import * as kern from "@/lib/kern/planung";
import { fehlschlag, ok, type KernErgebnis, type KernFehler } from "@/lib/kern/ergebnis";
import {
  PLANUNG_KADER_MAX,
  PLANUNG_KADER_NAME_MAX,
  PLANUNG_KATEGORIEN,
  PLANUNG_MELDUNG,
  PLANUNG_NAME_MAX,
  aenderungZwischen,
  ausKaderNehmen,
  herausnehmen,
  jahrgangPasst,
  platzhalterText,
  saisonAuswahl,
  saisonText,
  spielerZahl,
  zuteilen,
  type Auswahl,
  type PlanPerson,
  type PlanTeam,
  type Planung,
} from "@/lib/planung";
import { aufzaehlung, bereinigeName, jahrgangAus } from "@/lib/spieler";
import { BESTAETIGUNG_MODELL, StandEingabe, bestaetigung } from "@/lib/mcp/bestaetigung";
import {
  GeplanterKaderId,
  GeplantesTeamId,
  NUR_BEARBEITENDE,
  OptionId,
  PersonId,
  alsKiFehler,
  lesePlanungZumBearbeiten,
  personMitJahrgang,
  planungKi,
  planungsInhalt,
} from "@/lib/mcp/werkzeuge/planung";
import { NUR_VERWALTUNG, VereinTeamId, alsVerwaltung } from "@/lib/mcp/werkzeuge/verein";
import { werkzeug } from "@/lib/mcp/werkzeug";

/**
 * Die Kaderplanung über den KI-Assistenten bearbeiten (Epic #747, Story #756).
 * Die Regeln des Zuteilens stehen in lib/planung.ts, dieselben wie am Brett;
 * hier wird nur abgewiesen, was das Brett gar nicht anbietet.
 */

const SAISON = z.number().int().describe("Das Kalenderjahr, in dem die Saison beginnt: 2027 heisst 2027/28.");
const NAME = z.string().describe(`1 bis ${PLANUNG_NAME_MAX} Zeichen.`);
const KADER_NAME = z.string().describe(`1 bis ${PLANUNG_KADER_NAME_MAX} Zeichen, im geplanten Team eindeutig.`);
const Kategorie = z.enum(PLANUNG_KATEGORIEN).nullable().describe("Alterskategorie; sie bestimmt mit der Saison die passenden Jahrgänge. null: noch nicht bestimmt.");
const Erledigt = z.object({ hinweis: z.string() });

function nameUngueltig(name: string, max: number, feld = "name"): KernFehler | null {
  const n = bereinigeName(name).length;
  return n >= 1 && n <= max ? null : fehlschlag("eingabe", `Der Name hat 1 bis ${max} Zeichen.`, { feld });
}
function saisonUngueltig(saison: number, gewaehlt?: number): KernFehler | null {
  const wahl = saisonAuswahl(new Date(), gewaehlt);
  return wahl.includes(saison) ? null : fehlschlag("regel", `Möglich sind ${aufzaehlung(wahl.map((s) => `${s} (${saisonText(s)})`))}.`, { feld: "saison" });
}

const alleTeams = (p: Planung) => p.details.flatMap((d) => d.teams.map((team) => ({ team, option: p.optionen.find((o) => o.id === d.id)! })));
function findeTeam(p: Planung, id: string): KernErgebnis<{ team: PlanTeam; option: { id: string; name: string } }> {
  const t = alleTeams(p).find((x) => x.team.id === id);
  return t ? ok(t) : fehlschlag("nicht_gefunden", "Dieses geplante Team gibt es nicht.", { feld: "geplantes_team_id" });
}
const optionName = (p: Planung, id: string) => p.optionen.find((o) => o.id === id)!.name;

// ── Planung und Optionen ────────────────────────────────────────────────────

export const planungAnlegen = werkzeug({
  name: "planung_anlegen",
  titel: "Kaderplanung beginnen",
  beschreibung:
    "Beginnt die Kaderplanung des Vereins für eine Saison. Alle heutigen Teams kommen mit Spieler:innen, Trainer:innen und Kadern " +
    `in die erste Option. Ein Verein hat höchstens eine Planung. ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ saison: SAISON, option_name: NAME.default("Option A") }),
  ausgabe: z.object({ option_id: z.string(), saison: z.string() }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    const problem = saisonUngueltig(e.saison) ?? nameUngueltig(e.option_name, PLANUNG_NAME_MAX, "option_name");
    if (problem) return problem;
    return planungKi(await kern.legePlanungAn(zugang.supabase, verein.wert.id, e.option_name, e.saison), (w) => ({ option_id: w.option, saison: saisonText(e.saison) }));
  },
});

export const planungLoeschen = werkzeug({
  name: "planung_loeschen",
  titel: "Ganze Kaderplanung löschen",
  beschreibung: `Löscht die ganze Kaderplanung des Vereins endgültig, mit allen Optionen. ${BESTAETIGUNG_MODELL} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ stand: StandEingabe }),
  ausgabe: Erledigt,
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    const r = await lesePlanungZumBearbeiten(zugang);
    if (!r.ok) return r;
    const { planung, vereinId } = r.wert;
    const rueckfrage = bestaetigung({
      werkzeug: "planung_loeschen",
      userId: zugang.userId,
      eingabe: vereinId,
      folgen:
        `Die ganze Kaderplanung ${saisonText(planung.saison)} löschen? ${planung.optionen.length === 1 ? "Die Option" : `Alle ${planung.optionen.length} Optionen`} ` +
        `(${aufzaehlung(planung.optionen.map((o) => o.name))}), nicht erfasste Spieler:innen, gesuchte Trainer:innen und die Angaben, wer aufhört, werden ` +
        "endgültig gelöscht. Die Teams des Vereins und ihre Besetzung bleiben, wie sie sind.",
      lage: [planung.optionen.map((o) => o.id), planungsInhalt(planung, planung.details.flatMap((d) => d.teams))],
      stand: e.stand,
    });
    if (rueckfrage) return rueckfrage;
    return planungKi(await kern.loeschePlanung(zugang.supabase, vereinId), () => ({ hinweis: "Die Kaderplanung ist gelöscht." }));
  },
});

export const planungSaisonSetzen = werkzeug({
  name: "planung_saison_setzen",
  titel: "Saison der Planung ändern",
  beschreibung:
    "Ändert die Saison der Kaderplanung, für alle Optionen. Die geplanten Teams behalten ihre Alterskategorie, die passenden " +
    `Jahrgänge ändern sich. ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ saison: SAISON }),
  ausgabe: z.object({ saison: z.string() }),
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanungZumBearbeiten(zugang);
    if (!r.ok) return r;
    const problem = saisonUngueltig(e.saison, r.wert.planung.saison);
    if (problem) return problem;
    return planungKi(await kern.setzeSaison(zugang.supabase, r.wert.vereinId, e.saison), () => ({ saison: saisonText(e.saison) }));
  },
});

export const planungOptionAnlegen = werkzeug({
  name: "planung_option_anlegen",
  titel: "Option anlegen",
  beschreibung:
    "Legt eine weitere Option der Kaderplanung an: mit «von_option_id» als Kopie einer anderen, sonst vom heutigen Stand aus, mit " +
    `allen heutigen Teams oder nur denen aus «team_ids» (eine leere Liste: ohne Teams). ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ name: NAME, von_option_id: OptionId.optional(), team_ids: z.array(VereinTeamId).optional() }),
  ausgabe: z.object({ option_id: z.string() }),
  ausfuehren: async (e, zugang) => {
    if (e.von_option_id && e.team_ids) return fehlschlag("eingabe", "Nenne entweder «von_option_id» oder «team_ids».", { feld: "team_ids" });
    const problem = nameUngueltig(e.name, PLANUNG_NAME_MAX);
    if (problem) return problem;
    const r = await lesePlanungZumBearbeiten(zugang, e.von_option_id ? [e.von_option_id] : undefined);
    if (!r.ok) return r;
    const heute = r.wert.planung.teamsHeute.map((t) => t.id);
    if (e.team_ids?.some((id) => !heute.includes(id))) return fehlschlag("nicht_gefunden", "Nicht alle genannten Teams gehören zu deinem Verein.", { feld: "team_ids" });
    const von = e.von_option_id ? { von: e.von_option_id } : { teams: e.team_ids ?? heute };
    return planungKi(await kern.legeOptionAn(zugang.supabase, r.wert.vereinId, e.name, von), (w) => ({ option_id: w.option }));
  },
});

export const planungOptionUmbenennen = werkzeug({
  name: "planung_option_umbenennen",
  titel: "Option umbenennen",
  beschreibung: `Benennt eine Option der Kaderplanung um. ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ option_id: OptionId, name: NAME }),
  ausgabe: z.object({ option_id: z.string(), name: z.string() }),
  ausfuehren: async (e, zugang) => {
    const problem = nameUngueltig(e.name, PLANUNG_NAME_MAX);
    if (problem) return problem;
    const r = await lesePlanungZumBearbeiten(zugang, [e.option_id]);
    if (!r.ok) return r;
    return planungKi(await kern.benenneOptionUm(zugang.supabase, e.option_id, e.name), () => ({ option_id: e.option_id, name: bereinigeName(e.name) }));
  },
});

export const planungOptionLoeschen = werkzeug({
  name: "planung_option_loeschen",
  titel: "Option löschen",
  beschreibung:
    "Löscht eine Option der Kaderplanung endgültig, nie die letzte. Jede Option braucht ihre eigene Bestätigung. " +
    `${BESTAETIGUNG_MODELL} ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ option_id: OptionId, stand: StandEingabe }),
  ausgabe: Erledigt,
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanungZumBearbeiten(zugang, [e.option_id]);
    if (!r.ok) return r;
    const { planung } = r.wert;
    if (planung.optionen.length === 1) return fehlschlag("regel", PLANUNG_MELDUNG.PLANUNG_LETZTE_OPTION, { feld: "option_id" });
    const { teams } = planung.details.find((d) => d.id === e.option_id)!;
    const name = optionName(planung, e.option_id);
    const rueckfrage = bestaetigung({
      werkzeug: "planung_option_loeschen",
      userId: zugang.userId,
      eingabe: e.option_id,
      folgen:
        `${name} löschen? Die Option mit ihren geplanten Teams (${teams.length}) wird endgültig gelöscht. Die anderen Optionen und die Teams des ` +
        "Vereins bleiben, wie sie sind.",
      lage: planungsInhalt(planung, teams),
      stand: e.stand,
    });
    if (rueckfrage) return rueckfrage;
    return planungKi(await kern.loescheOption(zugang.supabase, e.option_id), () => ({ hinweis: `${name} ist gelöscht.` }));
  },
});

export const planungHeutigenStandHolen = werkzeug({
  name: "planung_heutigen_stand_holen",
  titel: "Alle heutigen Teams in eine Option holen",
  beschreibung: `Holt alle heutigen Teams samt Spieler:innen, Trainer:innen und Kadern auf einmal in eine Option, die noch keine geplanten Teams hat. ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ option_id: OptionId }),
  ausgabe: z.object({ teams: z.number().int() }),
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanungZumBearbeiten(zugang, [e.option_id]);
    if (!r.ok) return r;
    const { planung } = r.wert;
    if (planung.details.find((d) => d.id === e.option_id)!.teams.length > 0)
      return fehlschlag("regel", "Das geht nur in einer Option ohne geplante Teams.", {
        feld: "option_id",
        hinweis: "Einzelne Teams nimmst du mit «planung_team_anlegen» auf; eine neue Option vom heutigen Stand legt «planung_option_anlegen» an.",
      });
    return planungKi(await kern.holeHeutigenStand(zugang.supabase, e.option_id), () => ({ teams: planung.teamsHeute.length }));
  },
});

// ── Geplante Teams und Kader ────────────────────────────────────────────────

export const planungTeamAnlegen = werkzeug({
  name: "planung_team_anlegen",
  titel: "Team in eine Option aufnehmen",
  beschreibung:
    "Nimmt ein Team in eine Option auf: mit «team_id» ein bestehendes samt heutiger Besetzung und Kadern (Name und Alterskategorie " +
    `wie heute, wenn du nichts angibst), sonst ein neues, leeres mit «name». In einer Option ist jeder Teamname eindeutig. ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ option_id: OptionId, team_id: VereinTeamId.optional(), name: NAME.optional(), kategorie: Kategorie.optional() }),
  ausgabe: z.object({ geplantes_team_id: z.string(), name: z.string(), kategorie: z.string().nullable() }),
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanungZumBearbeiten(zugang, [e.option_id]);
    if (!r.ok) return r;
    const heute = e.team_id ? r.wert.planung.teamsHeute.find((t) => t.id === e.team_id) : null;
    if (heute === undefined) return fehlschlag("nicht_gefunden", "Dieses Team gehört nicht zu deinem Verein.", { feld: "team_id" });
    const name = e.name ?? heute?.name;
    if (name === undefined) return fehlschlag("eingabe", "Ein neues Team braucht einen Namen.", { feld: "name" });
    const problem = nameUngueltig(name, PLANUNG_NAME_MAX);
    if (problem) return problem;
    const kategorie = e.kategorie !== undefined ? e.kategorie : (heute?.kategorie ?? null);
    return planungKi(await kern.legeGeplantesTeamAn(zugang.supabase, e.option_id, e.team_id ?? null, { name, kategorie }), (w) => ({
      geplantes_team_id: w.team,
      name: bereinigeName(name),
      kategorie,
    }));
  },
});

export const planungTeamAendern = werkzeug({
  name: "planung_team_aendern",
  titel: "Geplantes Team ändern",
  beschreibung:
    "Ändert Name, Alterskategorie oder Platz in der Reihenfolge eines geplanten Teams, nur in seiner Option. Was du weglässt, bleibt. " +
    NUR_BEARBEITENDE,
  nurLesen: false,
  eingabe: z.object({
    geplantes_team_id: GeplantesTeamId,
    name: NAME.optional(),
    kategorie: Kategorie.optional(),
    position: z.number().int().min(1).optional().describe("Neuer Platz in der Option, ab 1."),
  }),
  ausgabe: z.object({ geplantes_team_id: z.string(), name: z.string(), kategorie: z.string().nullable() }),
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanungZumBearbeiten(zugang);
    if (!r.ok) return r;
    const t = findeTeam(r.wert.planung, e.geplantes_team_id);
    if (!t.ok) return t;
    const name = e.name ?? t.wert.team.name;
    const kategorie = e.kategorie !== undefined ? e.kategorie : t.wert.team.kategorie;
    const problem = nameUngueltig(name, PLANUNG_NAME_MAX);
    if (problem) return problem;
    const angaben = e.name !== undefined || e.kategorie !== undefined;
    if (angaben) {
      const a = await kern.aendereGeplantesTeam(zugang.supabase, e.geplantes_team_id, { name, kategorie });
      if (!a.ok) return alsKiFehler(a);
    }
    if (e.position !== undefined) {
      const v = await kern.verschiebeGeplantesTeam(zugang.supabase, e.geplantes_team_id, e.position);
      if (!v.ok) {
        const f = alsKiFehler(v);
        // Zwei Schritte: Der erste ist schon gespeichert.
        return angaben ? { ...f, hinweis: "Name und Alterskategorie sind gespeichert, der neue Platz nicht. Rufe die Option neu ab." } : f;
      }
    }
    return ok({ geplantes_team_id: e.geplantes_team_id, name: bereinigeName(name), kategorie });
  },
});

export const planungKaderAnlegen = werkzeug({
  name: "planung_kader_anlegen",
  titel: "Geplanten Kader anlegen",
  beschreibung: `Legt in einem geplanten Team einen Kader an, höchstens ${PLANUNG_KADER_MAX} je Team. Spieler:innen teilt «planung_besetzung_aendern» zu. ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ geplantes_team_id: GeplantesTeamId, name: KADER_NAME }),
  ausgabe: z.object({ kader_id: z.string() }),
  ausfuehren: async (e, zugang) => {
    const problem = nameUngueltig(e.name, PLANUNG_KADER_NAME_MAX);
    if (problem) return problem;
    const r = await lesePlanungZumBearbeiten(zugang);
    if (!r.ok) return r;
    const t = findeTeam(r.wert.planung, e.geplantes_team_id);
    if (!t.ok) return t;
    return planungKi(await kern.legeGeplantenKaderAn(zugang.supabase, e.geplantes_team_id, e.name), (w) => ({ kader_id: w.kader }));
  },
});

export const planungKaderUmbenennen = werkzeug({
  name: "planung_kader_umbenennen",
  titel: "Geplanten Kader umbenennen",
  beschreibung: `Benennt einen geplanten Kader um, nur in seiner Option. ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ kader_id: GeplanterKaderId, name: KADER_NAME }),
  ausgabe: z.object({ kader_id: z.string(), name: z.string() }),
  ausfuehren: async (e, zugang) => {
    const problem = nameUngueltig(e.name, PLANUNG_KADER_NAME_MAX);
    if (problem) return problem;
    const r = await lesePlanungZumBearbeiten(zugang);
    if (!r.ok) return r;
    if (!alleTeams(r.wert.planung).some((x) => x.team.kader.some((k) => k.id === e.kader_id)))
      return fehlschlag("nicht_gefunden", "Diesen geplanten Kader gibt es nicht.", { feld: "kader_id" });
    return planungKi(await kern.benenneGeplantenKaderUm(zugang.supabase, e.kader_id, e.name), () => ({ kader_id: e.kader_id, name: bereinigeName(e.name) }));
  },
});

// ── Personen zuteilen ───────────────────────────────────────────────────────

const AKTIONEN = ["zuteilen", "verschieben", "herausnehmen", "aus_kader_nehmen"] as const;

export const planungBesetzungAendern = werkzeug({
  name: "planung_besetzung_aendern",
  titel: "Personen in der Planung zuteilen",
  beschreibung:
    "Teilt eine oder mehrere Personen in einer Option zu, alle gemeinsam oder niemanden. «aktion»: «zuteilen» stellt sie zusätzlich " +
    "ins Ziel, ihre bisherigen geplanten Teams bleiben; «verschieben» nimmt sie dafür aus dem bisherigen Team samt dessen Kadern " +
    "(innerhalb desselben Teams nur aus dem Kader, ohne «ziel_kader_id» aus allen); «herausnehmen» nimmt sie aus dem geplanten Team; " +
    "«aus_kader_nehmen» nur aus einem Kader (je Person mit «von_kader_id»), im Team bleiben sie. Das Ziel ist «ziel_team_id», für Spieler:innen auf Wunsch mit " +
    "«ziel_kader_id». Steht eine Person in mehreren geplanten Teams, nennst du mit «von_team_id», aus welchem sie geht. " +
    NUR_BEARBEITENDE,
  nurLesen: false,
  eingabe: z.object({
    option_id: OptionId,
    aktion: z.enum(AKTIONEN),
    personen: z
      .array(z.object({ person_id: PersonId, von_team_id: GeplantesTeamId.optional(), von_kader_id: GeplanterKaderId.optional() }))
      .min(1),
    ziel_team_id: GeplantesTeamId.optional(),
    ziel_kader_id: GeplanterKaderId.optional(),
  }),
  ausgabe: z.object({
    geaendert: z.boolean().describe("false: Alles war schon so."),
    personen: z.array(
      z.object({
        person_id: z.string(),
        name: z.string(),
        teams: z.array(z.object({ name: z.string(), kader: z.array(z.string()) })).describe("Ihre geplanten Teams in dieser Option danach."),
      }),
    ),
    jahrgang_passt_nicht: z.array(z.string()).describe("Von den Genannten: Jahrgang gehört nicht zur Alterskategorie des Zielteams. Nur ein Hinweis."),
  }),
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanungZumBearbeiten(zugang, [e.option_id]);
    if (!r.ok) return r;
    const { planung } = r.wert;
    const { teams } = planung.details.find((d) => d.id === e.option_id)!;
    const nach = new Map(planung.personen.map((p) => [p.k, p]));
    const nein = (meldung: string, feld: string, art: "eingabe" | "regel" | "nicht_gefunden" = "regel") => fehlschlag(art, meldung, { feld, hinweis: "Es ist nichts geändert." });

    const mitZiel = e.aktion === "zuteilen" || e.aktion === "verschieben";
    if (!mitZiel && (e.ziel_team_id || e.ziel_kader_id)) return nein("Diese Aktion hat kein Ziel.", "ziel_team_id", "eingabe");
    const ziel = mitZiel ? teams.find((t) => t.id === e.ziel_team_id) : undefined;
    if (mitZiel && !ziel) return nein("Das Zielteam steht nicht in dieser Option.", "ziel_team_id", e.ziel_team_id ? "nicht_gefunden" : "eingabe");
    if (e.ziel_kader_id && !ziel?.kader.some((k) => k.id === e.ziel_kader_id)) return nein("Diesen Kader hat das Zielteam nicht.", "ziel_kader_id", "nicht_gefunden");

    const auswahl: Auswahl[] = [];
    for (const { person_id: k, von_team_id, von_kader_id } of e.personen) {
      const p = nach.get(k);
      if (!p) return nein(`Die Person ${k} gehört nicht zur Planung.`, "personen", "nicht_gefunden");
      if (p.art === "trainer" && (e.ziel_kader_id || von_kader_id)) return nein(`${p.name} ist Trainer:in. Ein Kader gilt nur für Spieler:innen.`, "personen");
      const steht = teams.filter((t) => t.personen.includes(k));
      if (!p.imVerein && steht.length === 0) return nein(`${p.name} ist nicht mehr im Verein.`, "personen");
      if (e.aktion === "zuteilen") {
        auswahl.push({ k, art: p.art, von: null });
        continue;
      }
      const von = von_kader_id
        ? steht.find((t) => t.kader.some((x) => x.id === von_kader_id && x.personen.includes(k)))
        : von_team_id
          ? steht.find((t) => t.id === von_team_id)
          : steht.length === 1
            ? steht[0]
            : undefined;
      if ((von_team_id && von?.id !== von_team_id) || (von_kader_id && !von)) return nein(`${p.name} steht nicht dort, wo du es angibst.`, "personen", "nicht_gefunden");
      if (!von && steht.length > 1)
        return nein(`${p.name} steht in mehreren geplanten Teams: ${aufzaehlung(steht.map((t) => t.name))}. Nenne mit «von_team_id», aus welchem die Person geht.`, "personen");
      if (e.aktion === "aus_kader_nehmen" && !von_kader_id) return nein("Nenne je Person mit «von_kader_id» den Kader.", "personen", "eingabe");
      if (!von && e.aktion === "herausnehmen") return nein(`${p.name} steht in keinem geplanten Team dieser Option.`, "personen");
      // Innerhalb des Teams in einen Kader: ersetzt den, aus dem sie kommt.
      let kader = von_kader_id ?? null;
      if (e.aktion === "verschieben" && von && von === ziel && e.ziel_kader_id && !kader) {
        const andere = von.kader.filter((x) => x.id !== e.ziel_kader_id && x.personen.includes(k));
        if (andere.length > 1) return nein(`${p.name} ist in mehreren Kadern: ${aufzaehlung(andere.map((x) => x.name))}. Nenne mit «von_kader_id», aus welchem die Person geht.`, "personen");
        kader = andere[0]?.id ?? null;
      }
      auswahl.push({ k, art: p.art, von: von ? { team: von.id, kader } : null });
    }

    const rang = new Map(planung.personen.map((p, i) => [p.k, i]));
    const neu =
      e.aktion === "herausnehmen"
        ? herausnehmen(teams, auswahl, rang)
        : e.aktion === "aus_kader_nehmen"
          ? ausKaderNehmen(teams, auswahl, rang)
          : zuteilen(teams, auswahl, { team: ziel!.id, kader: e.ziel_kader_id ?? null }, e.aktion === "zuteilen" ? "dazu" : "verschieben", rang);
    const aenderung = aenderungZwischen(teams, neu);
    if (aenderung) {
      const a = await kern.aendereBesetzung(zugang.supabase, e.option_id, aenderung);
      if (!a.ok) return alsKiFehler(a);
    }
    const genannte = [...new Set(e.personen.map((x) => x.person_id))].map((k) => nach.get(k)!);
    return ok({
      geaendert: aenderung !== null,
      personen: genannte.map((p) => ({
        person_id: p.k,
        name: p.name,
        teams: neu.filter((t) => t.personen.includes(p.k)).map((t) => ({ name: t.name, kader: t.kader.filter((x) => x.personen.includes(p.k)).map((x) => x.name) })),
      })),
      jahrgang_passt_nicht: ziel ? genannte.filter((p) => !jahrgangPasst(p, ziel)).map(personMitJahrgang) : [],
    });
  },
});

// ── Platzhalter und «hört auf» ──────────────────────────────────────────────

const BEZEICHNUNG = z.string().describe(`Name oder Bezeichnung, 1 bis ${PLANUNG_NAME_MAX} Zeichen.`);
const JAHRGANG = z.number().nullable().describe("Jahrgang als vierstellige Jahreszahl, nur für Spieler:innen; null: unbekannt.");

function platzhalterUngueltig(art: PlanPerson["art"], bezeichnung: string, jahrgang: number | null): KernFehler | null {
  const problem = nameUngueltig(bezeichnung, PLANUNG_NAME_MAX, "bezeichnung");
  if (problem) return problem;
  if (jahrgang === null) return null;
  if (art === "trainer") return fehlschlag("regel", "Eine gesuchte Trainer:in hat keinen Jahrgang.", { feld: "jahrgang" });
  return jahrgangAus(jahrgang) === null ? fehlschlag("eingabe", "Der Jahrgang ist eine vierstellige Jahreszahl.", { feld: "jahrgang" }) : null;
}

export const planungPlatzhalterAnlegen = werkzeug({
  name: "planung_platzhalter_anlegen",
  titel: "Nicht erfasste Spieler:in oder gesuchte Trainer:in aufnehmen",
  beschreibung:
    "Nimmt eine Spieler:in, die der Verein noch nicht erfasst hat («spieler»), oder eine gesuchte Trainer:in («trainer») in die " +
    "Planung auf, für alle Optionen. Zuteilen lässt sie sich danach wie andere Personen. Beim Übernehmen einer Option kommt sie " +
    `nicht in den Verein. ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ art: z.enum(["spieler", "trainer"]), bezeichnung: BEZEICHNUNG, jahrgang: JAHRGANG.optional() }),
  ausgabe: z.object({ person_id: z.string() }),
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanungZumBearbeiten(zugang);
    if (!r.ok) return r;
    const problem = platzhalterUngueltig(e.art, e.bezeichnung, e.jahrgang ?? null);
    if (problem) return problem;
    return planungKi(await kern.legePlatzhalterAn(zugang.supabase, r.wert.vereinId, e.art, e.bezeichnung, e.jahrgang ?? null), (w) => ({ person_id: w.k }));
  },
});

const keinPlatzhalter = (feld: string) => fehlschlag("nicht_gefunden", "Das ist keine nicht erfasste Spieler:in oder gesuchte Trainer:in dieser Planung.", { feld });

export const planungPlatzhalterAendern = werkzeug({
  name: "planung_platzhalter_aendern",
  titel: "Nicht erfasste Spieler:in oder gesuchte Trainer:in ändern",
  beschreibung: `Ändert Bezeichnung oder Jahrgang einer nicht erfassten Spieler:in oder gesuchten Trainer:in, in allen Optionen. Was du weglässt, bleibt. ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ person_id: PersonId, bezeichnung: BEZEICHNUNG.optional(), jahrgang: JAHRGANG.optional() }),
  ausgabe: z.object({ person_id: z.string(), bezeichnung: z.string(), jahrgang: z.number().int().nullable() }),
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanungZumBearbeiten(zugang);
    if (!r.ok) return r;
    const p = r.wert.planung.personen.find((x) => x.k === e.person_id && x.platzhalter);
    if (!p) return keinPlatzhalter("person_id");
    const bezeichnung = e.bezeichnung ?? p.name;
    const jahrgang = e.jahrgang !== undefined ? e.jahrgang : p.jahrgang;
    const problem = platzhalterUngueltig(p.art, bezeichnung, jahrgang);
    if (problem) return problem;
    return planungKi(await kern.aenderePlatzhalter(zugang.supabase, r.wert.vereinId, p.k, bezeichnung, jahrgang), () => ({
      person_id: p.k,
      bezeichnung: bereinigeName(bezeichnung),
      jahrgang,
    }));
  },
});

export const planungHoertAufSetzen = werkzeug({
  name: "planung_hoert_auf_setzen",
  titel: "Festhalten, dass jemand aufhört",
  beschreibung:
    "Hält fest, dass eine Spieler:in oder Trainer:in des Vereins aufhört («hoert_auf»: true), oder nimmt das zurück, für alle " +
    "Optionen. Wer aufhört, bleibt in den geplanten Teams stehen und kommt beim Übernehmen einer Option nicht mit. Die " +
    `übrigen Trainer:innen sehen die Angabe, sobald eine Option freigegeben ist. ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({ person_id: PersonId, hoert_auf: z.boolean() }),
  ausgabe: z.object({ person_id: z.string(), name: z.string(), hoert_auf: z.boolean() }),
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanungZumBearbeiten(zugang);
    if (!r.ok) return r;
    const p = r.wert.planung.personen.find((x) => x.k === e.person_id);
    if (!p) return fehlschlag("nicht_gefunden", "Diese Person gehört nicht zur Planung.", { feld: "person_id" });
    if (p.platzhalter) return fehlschlag("regel", `${p.name} ist ${platzhalterText(p.art)} und kann nicht aufhören.`, { feld: "person_id", hinweis: "Entfernen geht mit «planung_entfernen»." });
    return planungKi(await kern.setzeHoertAuf(zugang.supabase, r.wert.vereinId, p.k, e.hoert_auf), () => ({ person_id: p.k, name: p.name, hoert_auf: e.hoert_auf }));
  },
});

// ── Entfernen ───────────────────────────────────────────────────────────────

export const planungEntfernen = werkzeug({
  name: "planung_entfernen",
  titel: "Geplante Teams, Kader und Platzhalter entfernen",
  beschreibung:
    "Entfernt geplante Teams aus ihrer Option, geplante Kader und nicht erfasste Spieler:innen oder gesuchte Trainer:innen " +
    "(«person_ids», aus allen Optionen), alle Genannten gemeinsam mit einer Bestätigung oder nichts. Personen des Vereins nimmst " +
    `du mit «planung_besetzung_aendern» aus einem Team. ${BESTAETIGUNG_MODELL} ${NUR_BEARBEITENDE}`,
  nurLesen: false,
  eingabe: z.object({
    geplante_team_ids: z.array(GeplantesTeamId).default([]),
    kader_ids: z.array(GeplanterKaderId).default([]),
    person_ids: z.array(PersonId).default([]),
    stand: StandEingabe,
  }),
  ausgabe: z.object({ entfernt: z.array(z.string()) }),
  ausfuehren: async (e, zugang) => {
    const r = await lesePlanungZumBearbeiten(zugang);
    if (!r.ok) return r;
    const { planung, vereinId } = r.wert;
    const [teamIds, kaderIds, personIds] = [e.geplante_team_ids, e.kader_ids, e.person_ids].map((x) => [...new Set(x)].sort());
    if (teamIds.length + kaderIds.length + personIds.length === 0) return fehlschlag("eingabe", "Nenne, was du entfernen willst.", { feld: "geplante_team_ids" });
    const alle = alleTeams(planung);
    const nach = new Map(planung.personen.map((p) => [p.k, p]));
    const saetze: string[] = [];
    const entfernt: string[] = [];
    for (const id of teamIds) {
      const x = alle.find((y) => y.team.id === id);
      if (!x) return fehlschlag("nicht_gefunden", "Nicht alle genannten geplanten Teams gibt es.", { feld: "geplante_team_ids" });
      const spieler = x.team.personen.filter((k) => nach.get(k)?.art === "spieler").length;
      const trainer = x.team.personen.length - spieler;
      saetze.push(
        `${x.team.name} aus ${x.option.name}: Die geplante Besetzung (${spielerZahl(spieler)}, ${trainer} Trainer:in${trainer === 1 ? "" : "nen"}) und die geplanten Kader (${x.team.kader.length}) ` +
          `gehen in dieser Option verloren.${x.team.teamId ? " Am bestehenden Team ändert sich nichts." : ""}`,
      );
      entfernt.push(`${x.team.name} aus ${x.option.name}`);
    }
    for (const id of kaderIds) {
      const x = alle.find((y) => y.team.kader.some((k) => k.id === id));
      if (!x) return fehlschlag("nicht_gefunden", "Nicht alle genannten geplanten Kader gibt es.", { feld: "kader_ids" });
      const kader = x.team.kader.find((k) => k.id === id)!;
      saetze.push(`Kader ${kader.name} in ${x.team.name} (${x.option.name}): ${spielerZahl(kader.personen.length)} darin ${kader.personen.length === 1 ? "bleibt" : "bleiben"} im geplanten Team.`);
      entfernt.push(`Kader ${kader.name} in ${x.team.name} (${x.option.name})`);
    }
    for (const k of personIds) {
      const p = nach.get(k);
      if (!p?.platzhalter) return keinPlatzhalter("person_ids");
      const steht = alle.filter((y) => y.team.personen.includes(k)).map((y) => `${y.team.name} (${y.option.name})`);
      saetze.push(`${personMitJahrgang(p)}, ${platzhalterText(p.art)}: Der Eintrag verschwindet aus allen Optionen${steht.length > 0 ? `, geplant in ${aufzaehlung(steht)}` : ""}.`);
      entfernt.push(personMitJahrgang(p));
    }
    const rueckfrage = bestaetigung({
      werkzeug: "planung_entfernen",
      userId: zugang.userId,
      eingabe: [teamIds, kaderIds, personIds],
      folgen: `Aus der Kaderplanung entfernen? ${saetze.join(" ")} Das lässt sich nicht rückgängig machen.`,
      lage: planungsInhalt(planung, alle.map((x) => x.team).filter((t) => teamIds.includes(t.id) || t.kader.some((k) => kaderIds.includes(k.id)))),
      stand: e.stand,
    });
    if (rueckfrage) return rueckfrage;
    return planungKi(await kern.entferneGeplantes(zugang.supabase, vereinId, { teams: teamIds, kader: kaderIds, platzhalter: personIds }), () => ({ entfernt }));
  },
});

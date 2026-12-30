import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { istUuid } from "@/lib/kennung";
import { ausDbFehler, fehlschlag, ok, type KernErgebnis, type KernFehler } from "@/lib/kern/ergebnis";
import {
  PLANUNG_MELDUNG,
  PLANUNG_NEU_LADEN,
  planungAus,
  type Besetzungsaenderung,
  type PersonArt,
  type Planung,
  type PlanungMarker,
  type PlanungRoh,
  type Vorschau,
} from "@/lib/planung";

/**
 * Die Kaderplanung des Vereins (Epic #731), nur über RPCs (`verein_planung_*`):
 * Sie prüfen die Rolle und halten die Vereinssperre. Aufrufer sind die Actions
 * der Anwendung und die Planungs-Werkzeuge des KI-Assistenten (Epic #747;
 * Wächter in `check:planung`).
 */

/** Feld eines Fehlers, nach dem die offene Seite überholt ist und neu lädt. */
export const PLANUNG_UEBERHOLT_FELD = "planung";

function planungFehler(e: { message: string; code?: string }): KernFehler {
  const marker = (Object.keys(PLANUNG_MELDUNG) as PlanungMarker[]).find((m) => e.message.includes(m));
  if (!marker) return ausDbFehler(e);
  return PLANUNG_NEU_LADEN.includes(marker)
    ? fehlschlag("nicht_gefunden", PLANUNG_MELDUNG[marker], { feld: PLANUNG_UEBERHOLT_FELD })
    : fehlschlag("regel", PLANUNG_MELDUNG[marker], { feld: marker.startsWith("PLANUNG_NAME_") ? "name" : undefined });
}

async function rufe<T = null>(supabase: SupabaseClient, rpc: string, args: Record<string, unknown>): Promise<KernErgebnis<T>> {
  const { data, error } = await supabase.rpc(rpc, args);
  return error ? planungFehler(error) : ok(data as T);
}

/** Die Planung samt den Einzelheiten der gewünschten Optionen; `null`, wenn es
 *  keine gibt oder die Person keine sehen darf. `rolle` steht immer dabei. */
export async function ladePlanung(
  supabase: SupabaseClient,
  e: { vereinId: string; optionen: string[] },
): Promise<KernErgebnis<{ rolle: Planung["rolle"]; planung: Planung | null }>> {
  const r = await rufe<PlanungRoh>(supabase, "verein_planung_lesen", { p_verein: e.vereinId, p_optionen: e.optionen.filter(istUuid) });
  return r.ok ? ok({ rolle: r.wert.rolle, planung: planungAus(r.wert) }) : r;
}

export const legePlanungAn = (s: SupabaseClient, vereinId: string, name: string, saison: number) =>
  rufe<{ option: string }>(s, "verein_planung_anlegen", { p_verein: vereinId, p_name: name, p_saison: saison });
export const setzeSaison = (s: SupabaseClient, vereinId: string, saison: number) =>
  rufe(s, "verein_planung_saison_setzen", { p_verein: vereinId, p_saison: saison });
/** Alle heutigen Teams samt Besetzung in eine Option holen, die noch keine hat. */
export const holeHeutigenStand = (s: SupabaseClient, option: string) => rufe(s, "verein_planung_heute_holen", { p_option: option });
export const loeschePlanung = (s: SupabaseClient, vereinId: string) => rufe(s, "verein_planung_loeschen", { p_verein: vereinId });

export type OptionVon = { von: string } | { teams: string[] };
export const legeOptionAn = (s: SupabaseClient, vereinId: string, name: string, von: OptionVon) =>
  rufe<{ option: string }>(s, "verein_planung_option_anlegen", {
    p_verein: vereinId,
    p_name: name,
    p_von: "von" in von ? von.von : null,
    p_teams: "teams" in von ? von.teams : null,
  });
export const benenneOptionUm = (s: SupabaseClient, option: string, name: string) =>
  rufe(s, "verein_planung_option_umbenennen", { p_option: option, p_name: name });
export const loescheOption = (s: SupabaseClient, option: string) => rufe(s, "verein_planung_option_loeschen", { p_option: option });
export const gibOptionFrei = (s: SupabaseClient, vereinId: string, option: string, frei: boolean) =>
  rufe(s, "verein_planung_option_freigeben", { p_verein: vereinId, p_option: option, p_freigegeben: frei });
export const setzeBearbeitende = (s: SupabaseClient, vereinId: string, user: string, bearbeitet: boolean) =>
  rufe(s, "verein_planung_bearbeitende_setzen", { p_verein: vereinId, p_user: user, p_bearbeitet: bearbeitet });

export type TeamAngaben = { name: string; kategorie: string | null };
export const legeGeplantesTeamAn = (s: SupabaseClient, option: string, teamId: string | null, a: TeamAngaben) =>
  rufe<{ team: string }>(s, "verein_planung_team_anlegen", {
    p_option: option, p_team: teamId, p_name: a.name, p_kategorie: a.kategorie,
  });
export const aendereGeplantesTeam = (s: SupabaseClient, team: string, a: TeamAngaben) =>
  rufe(s, "verein_planung_team_aendern", { p_planungsteam: team, p_name: a.name, p_kategorie: a.kategorie });
export const entferneGeplantesTeam = (s: SupabaseClient, team: string) => rufe(s, "verein_planung_team_entfernen", { p_planungsteam: team });
export const verschiebeGeplantesTeam = (s: SupabaseClient, team: string, position: number) =>
  rufe(s, "verein_planung_team_verschieben", { p_planungsteam: team, p_position: position });

export const aendereBesetzung = (s: SupabaseClient, option: string, a: Besetzungsaenderung) =>
  rufe(s, "verein_planung_besetzung_aendern", {
    p_option: option, p_weg: a.weg, p_dazu: a.dazu, p_kader_weg: a.kaderWeg, p_kader_dazu: a.kaderDazu,
  });
export const legeGeplantenKaderAn = (s: SupabaseClient, team: string, name: string) =>
  rufe<{ kader: string }>(s, "verein_planung_kader_anlegen", { p_planungsteam: team, p_name: name });
export const benenneGeplantenKaderUm = (s: SupabaseClient, kader: string, name: string) =>
  rufe(s, "verein_planung_kader_umbenennen", { p_kader: kader, p_name: name });
export const entferneGeplantenKader = (s: SupabaseClient, kader: string) => rufe(s, "verein_planung_kader_entfernen", { p_kader: kader });

export const legePlatzhalterAn = (s: SupabaseClient, vereinId: string, art: PersonArt, bezeichnung: string, jahrgang: number | null) =>
  rufe<{ k: string }>(s, "verein_planung_platzhalter_anlegen", {
    p_verein: vereinId, p_art: art, p_bezeichnung: bezeichnung, p_jahrgang: jahrgang,
  });
export const aenderePlatzhalter = (s: SupabaseClient, vereinId: string, k: string, bezeichnung: string, jahrgang: number | null) =>
  rufe(s, "verein_planung_platzhalter_aendern", { p_verein: vereinId, p_schluessel: k, p_bezeichnung: bezeichnung, p_jahrgang: jahrgang });
export const entfernePlatzhalter = (s: SupabaseClient, vereinId: string, k: string) =>
  rufe(s, "verein_planung_platzhalter_entfernen", { p_verein: vereinId, p_schluessel: k });
/** Geplante Teams, Kader und Platzhalter gemeinsam entfernen, alles oder nichts (#756). */
export const entferneGeplantes = (s: SupabaseClient, vereinId: string, a: { teams: string[]; kader: string[]; platzhalter: string[] }) =>
  rufe(s, "verein_planung_entfernen", { p_verein: vereinId, p_teams: a.teams, p_kader: a.kader, p_platzhalter: a.platzhalter });
export const setzeHoertAuf = (s: SupabaseClient, vereinId: string, k: string, hoertAuf: boolean) =>
  rufe(s, "verein_planung_hoert_auf", { p_verein: vereinId, p_schluessel: k, p_hoert_auf: hoertAuf });

export const ladeVorschau = (s: SupabaseClient, vereinId: string, option: string) =>
  rufe<Vorschau>(s, "verein_planung_vorschau", { p_verein: vereinId, p_option: option });
/** `geaendert`: Die Folgen sind nicht mehr die gezeigten; nichts ist geschehen. */
export const uebernimmOption = (s: SupabaseClient, vereinId: string, option: string, stand: string) =>
  rufe<{ status: "uebernommen" | "geaendert" }>(s, "verein_planung_uebernehmen", { p_verein: vereinId, p_option: option, p_stand: stand });

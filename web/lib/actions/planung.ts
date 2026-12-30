"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { NICHT_ANGEMELDET, angemeldet } from "@/lib/actions/adapter";
import * as kern from "@/lib/kern/planung";
import type { KernErgebnis } from "@/lib/kern/ergebnis";
import type { Besetzungsaenderung, PersonArt } from "@/lib/planung";
import { revalidiereAlleTeams, revalidiereMitgliedschaften, revalidiereVerein } from "@/lib/revalidate";

/**
 * Die Kaderplanung (Epic #731) — dünne Adapter über `lib/kern/planung.ts`; die
 * Datenebene prüft die Rolle. Planen ändert nichts am laufenden Betrieb, darum
 * wird hier nichts neu validiert: Das Board zeigt jede Änderung sofort selbst
 * und lädt die Seite gezielt nach. Nur das Übernehmen trifft alles.
 */

export type PlanungAntwort<T = null> = { ok: true; wert: T } | { ok: false; error: string; feld?: string };

async function mit<T>(tue: (s: SupabaseClient) => Promise<KernErgebnis<T>>): Promise<PlanungAntwort<T>> {
  const a = await angemeldet();
  if (!a) return { ok: false, error: NICHT_ANGEMELDET };
  const r = await tue(a.supabase);
  return r.ok ? { ok: true, wert: r.wert } : { ok: false, error: r.meldung, feld: r.feld };
}

export const legePlanungAnAktion = async (vereinId: string, name: string, saison: number) =>
  mit((s) => kern.legePlanungAn(s, vereinId, name, saison));
export const setzeSaisonAktion = async (vereinId: string, saison: number) => mit((s) => kern.setzeSaison(s, vereinId, saison));
export const holeHeutigenStandAktion = async (option: string) => mit((s) => kern.holeHeutigenStand(s, option));
export const loeschePlanungAktion = async (vereinId: string) => mit((s) => kern.loeschePlanung(s, vereinId));

export const legeOptionAnAktion = async (vereinId: string, name: string, von: kern.OptionVon) =>
  mit((s) => kern.legeOptionAn(s, vereinId, name, von));
export const benenneOptionUmAktion = async (option: string, name: string) => mit((s) => kern.benenneOptionUm(s, option, name));
export const loescheOptionAktion = async (option: string) => mit((s) => kern.loescheOption(s, option));
export const gibOptionFreiAktion = async (vereinId: string, option: string, frei: boolean) =>
  mit((s) => kern.gibOptionFrei(s, vereinId, option, frei));
export const setzeBearbeitendeAktion = async (vereinId: string, user: string, bearbeitet: boolean) =>
  mit((s) => kern.setzeBearbeitende(s, vereinId, user, bearbeitet));

export const legeGeplantesTeamAnAktion = async (option: string, teamId: string | null, a: kern.TeamAngaben) =>
  mit((s) => kern.legeGeplantesTeamAn(s, option, teamId, a));
export const aendereGeplantesTeamAktion = async (team: string, a: kern.TeamAngaben) => mit((s) => kern.aendereGeplantesTeam(s, team, a));
export const entferneGeplantesTeamAktion = async (team: string) => mit((s) => kern.entferneGeplantesTeam(s, team));
export const verschiebeGeplantesTeamAktion = async (team: string, position: number) =>
  mit((s) => kern.verschiebeGeplantesTeam(s, team, position));

export const aendereBesetzungAktion = async (option: string, a: Besetzungsaenderung) => mit((s) => kern.aendereBesetzung(s, option, a));
export const legeGeplantenKaderAnAktion = async (team: string, name: string) => mit((s) => kern.legeGeplantenKaderAn(s, team, name));
export const benenneGeplantenKaderUmAktion = async (kader: string, name: string) => mit((s) => kern.benenneGeplantenKaderUm(s, kader, name));
export const entferneGeplantenKaderAktion = async (kader: string) => mit((s) => kern.entferneGeplantenKader(s, kader));

export const legePlatzhalterAnAktion = async (vereinId: string, art: PersonArt, bezeichnung: string, jahrgang: number | null) =>
  mit((s) => kern.legePlatzhalterAn(s, vereinId, art, bezeichnung, jahrgang));
export const aenderePlatzhalterAktion = async (vereinId: string, k: string, bezeichnung: string, jahrgang: number | null) =>
  mit((s) => kern.aenderePlatzhalter(s, vereinId, k, bezeichnung, jahrgang));
export const entfernePlatzhalterAktion = async (vereinId: string, k: string) => mit((s) => kern.entfernePlatzhalter(s, vereinId, k));
export const setzeHoertAufAktion = async (vereinId: string, k: string, hoertAuf: boolean) =>
  mit((s) => kern.setzeHoertAuf(s, vereinId, k, hoertAuf));

/** Die Option übernehmen (#739): trifft Teams, Mitgliedschaften und Spieler:innen
 *  des ganzen Vereins, auch die eigenen Teams in der Seitenleiste. */
export async function uebernimmOptionAktion(vereinId: string, option: string, stand: string) {
  const r = await mit((s) => kern.uebernimmOption(s, vereinId, option, stand));
  if (r.ok && r.wert.status === "uebernommen") {
    revalidiereVerein();
    revalidiereAlleTeams();
    revalidiereMitgliedschaften();
  }
  return r;
}

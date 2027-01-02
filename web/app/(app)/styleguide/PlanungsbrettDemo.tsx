"use client";

import { TeamKarte, type Sicht } from "@/components/verein/planung/TeamKarte";
import type { PlanPerson, PlanTeam } from "@/lib/planung";

const nichts = () => {};
const person = (k: string, name: string, jahrgang: number | null, rest: Partial<PlanPerson> = {}): PlanPerson => ({
  k, art: "spieler", name, jahrgang, platzhalter: false, hoertAuf: false, heute: [], imVerein: true, ...rest,
});
const PERSONEN = [
  person("t:1", "Anna Keller", null, { art: "trainer" }),
  person("p:1", "Assistenz Eb", null, { art: "trainer", platzhalter: true }),
  person("s:1", "Lena Muster", 2016),
  person("s:2", "Noah Beispiel", 2015),
  person("s:3", "Mia Vorlage", 2016, { hoertAuf: true }),
  person("p:2", "Torhüter:in", null, { platzhalter: true }),
];
const kader = (id: string, name: string, personen: string[]) => ({ id, herkunft: id, name, personen });
const TEAM: PlanTeam = {
  id: "eb", herkunft: "eb", teamId: "eb", name: "Eb", kategorie: "E", jahrgaenge: [2016, 2017],
  personen: PERSONEN.map((p) => p.k),
  kader: [kader("rot", "Rot", ["s:1", "s:2"]), kader("blau", "Blau", ["s:1", "s:3"])],
};
const SICHT: Sicht = {
  personen: new Map(PERSONEN.map((p) => [p.k, p])),
  gefiltert: false,
  spieler: true,
  trainer: true,
  zeigt: () => true,
  aktionen: { waehle: nichts, waehleAlle: nichts, oeffne: nichts, ziehe: nichts, losgelassen: nichts },
  auch: (k) => (k === "t:1" ? "auch in Ea" : ""),
  naeheres: (k, _t, kd) => (k === "s:1" ? `auch im Kader ${kd === "rot" ? "Blau" : "Rot"}` : ""),
};
const AKTIONEN = {
  bearbeite: nichts, entferne: nichts, verschiebe: nichts, neuerKader: nichts, benenneKader: nichts, entferneKader: nichts,
  zieheTeam: nichts, losgelassen: nichts, nimmt: () => false, legeAb: nichts,
};

/** Die echte Karte des Planungsbretts mit erfundenen Personen; ohne Wirkung. */
export function PlanungsbrettDemo() {
  return (
    <div className="overflow-x-auto p-3">
      <TeamKarte team={TEAM} platz={0} anzahl={1} sicht={SICHT} wahl={"s:2|eb|rot"} aktionen={AKTIONEN} />
    </div>
  );
}

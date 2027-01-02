// Prüft die Kaderplanung (Epic #731): die reinen Regeln in lib/planung.ts an
// kleinen Beispielen, ihre Zwillinge in der Datenbank und die Wächter um den
// Kern. Was die Datenbank selbst zusichert, prüft
// supabase/tests/kaderplanung.sql.
//
//   npm run check:planung
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  KEIN_FILTER,
  PLANUNG_KADER_MAX,
  PLANUNG_KADER_NAME_MAX,
  PLANUNG_KATEGORIEN,
  PLANUNG_MELDUNG,
  PLANUNG_NAME_MAX,
  aenderungZwischen,
  ausKaderNehmen,
  auswahlAbgleichen,
  eingegrenzteTeams,
  herausnehmen,
  grundText,
  hindernisText,
  jahrgaengeText,
  jahrgangPasst,
  jahrgangsAuswahl,
  laufendeSaison,
  ohneKader,
  planungAus,
  saisonAuswahl,
  saisonText,
  schonUebernommen,
  trifft,
  vergleiche,
  zurueckstellen,
  zuteilen,
  type Hindernis,
  type PlanPerson,
  type PlanTeam,
  type Unterschied,
  type VorschauTeam,
} from "../lib/planung";

const WEB = resolve(fileURLToPath(import.meta.url), "../..");
const migration = (name: string) => readFileSync(join(WEB, "../supabase/migrations", name), "utf8");
const SQL = migration("20261226100000_kaderplanung.sql") + migration("20261226130000_kaderplanung_saison.sql");

let gelaufen = 0;
let gescheitert = 0;
function pruefe(was: string, fn: () => void) {
  try {
    fn();
    gelaufen++;
    console.log(`✓ ${was}`);
  } catch (fehler) {
    gescheitert++;
    console.error(`✗ ${was}`);
    console.error(`  ${fehler instanceof Error ? fehler.message : String(fehler)}`);
  }
}

const team = (id: string, personen: string[], kader: Record<string, string[]> = {}, rest: Partial<PlanTeam> = {}): PlanTeam => ({
  id, herkunft: `h-${id}`, teamId: null, name: id, kategorie: "E", jahrgaenge: [2016], personen,
  kader: Object.entries(kader).map(([n, p]) => ({ id: `${id}-${n}`, herkunft: `h-${id}-${n}`, name: n, personen: p })), ...rest,
});
const rang = new Map(["s:1", "s:2", "s:3", "t:1"].map((k, i) => [k, i]));
const stand = () => [team("A", ["s:1", "s:2", "t:1"], { rot: ["s:1"], blau: ["s:1", "s:2"] }), team("B", ["s:3"], { gelb: [] })];
const s = (k: string, t: string | null, kader: string | null = null) => ({ k, art: "spieler" as const, von: t ? { team: t, kader } : null });
const kurz = (teams: PlanTeam[]) => Object.fromEntries(teams.map((t) => [t.id, [t.personen.join(), ...t.kader.map((k) => `${k.name}=${k.personen.join()}`)].join(" ")]));

pruefe("Verschieben in ein anderes Team nimmt die Person samt Kadern mit weg (#734 AK 3)", () => {
  const neu = zuteilen(stand(), [s("s:1", "A", "A-rot")], { team: "B", kader: "B-gelb" }, "verschieben", rang);
  assert.deepEqual(kurz(neu), { A: "s:2,t:1 rot= blau=s:2", B: "s:1,s:3 gelb=s:1" });
});
pruefe("Zusätzlich zuteilen lässt den alten Ort stehen (#734 AK 4)", () => {
  const alt = stand();
  const neu = zuteilen(alt, [s("s:1", "A", "A-rot")], { team: "B", kader: null }, "dazu", rang);
  assert.deepEqual(kurz(neu), { A: "s:1,s:2,t:1 rot=s:1 blau=s:1,s:2", B: "s:1,s:3 gelb=" });
  assert.equal(neu[0], alt[0], "das unberührte Team bleibt dasselbe Objekt");
});
pruefe("Innerhalb des Teams wechselt nur der Kader; «ohne Kader» leert alle (#735 AK 6 bis 8)", () => {
  assert.equal(kurz(zuteilen(stand(), [s("s:2", "A", "A-blau")], { team: "A", kader: "A-rot" }, "verschieben", rang)).A, "s:1,s:2,t:1 rot=s:1,s:2 blau=s:1");
  assert.equal(kurz(zuteilen(stand(), [s("s:1", "A", "A-rot")], { team: "A", kader: null }, "verschieben", rang)).A, "s:1,s:2,t:1 rot= blau=s:2");
  assert.equal(kurz(ausKaderNehmen(stand(), [s("s:1", "A", "A-rot")], rang)).A, "s:1,s:2,t:1 rot= blau=s:1,s:2");
  assert.deepEqual(ohneKader(stand()[0], ["s:1", "s:2", "s:3"]), ["s:3"]);
});
pruefe("Trainer:innen gehören zum Team, nie zu einem Kader (#735 OoS 1)", () => {
  const neu = zuteilen(stand(), [{ k: "t:1", art: "trainer", von: { team: "A", kader: null } }], { team: "B", kader: "B-gelb" }, "verschieben", rang);
  assert.deepEqual(kurz(neu), { A: "s:1,s:2 rot=s:1 blau=s:1,s:2", B: "s:3,t:1 gelb=" });
});
pruefe("Mehrere aufs Mal, auch aus keinem Team; Herausnehmen leert Team und Kader", () => {
  const neu = zuteilen(stand(), [s("s:3", "B"), s("s:9", null)], { team: "A", kader: null }, "verschieben", new Map([...rang, ["s:9", 9]]));
  assert.deepEqual(kurz(neu), { A: "s:1,s:2,s:3,t:1,s:9 rot=s:1 blau=s:1,s:2", B: " gelb=" });
  assert.equal(kurz(herausnehmen(stand(), [s("s:1", "A", "A-rot")], rang)).A, "s:2,t:1 rot= blau=s:2");
  assert.equal(aenderungZwischen(stand(), zuteilen(stand(), [s("s:9", null)], { team: "weg", kader: null }, "dazu", rang)), null, "ein verschwundenes Ziel ändert nichts");
});
pruefe("Rückgängig stellt nur die genannten Personen zurück, samt Kadern", () => {
  const alt = stand();
  const neu = zuteilen(alt, [s("s:1", "A", "A-rot")], { team: "B", kader: "B-gelb" }, "verschieben", rang);
  assert.deepEqual(kurz(zurueckstellen(neu, alt, ["s:1"], rang)), kurz(alt));
  // Was seither geschah, bleibt: s:3 ist inzwischen auch in A.
  const spaeter = zuteilen(neu, [s("s:3", "B")], { team: "A", kader: null }, "dazu", rang);
  assert.deepEqual(kurz(zurueckstellen(spaeter, alt, ["s:1"], rang)), { A: "s:1,s:2,s:3,t:1 rot=s:1 blau=s:1,s:2", B: "s:3 gelb=" });
  assert.deepEqual(kurz(zurueckstellen([neu[1]], alt, ["s:1"], rang)), { B: "s:3 gelb=" }, "ein weggefallenes Team bleibt weg");
  // Team C und Kader «neu» gab es vorher noch nicht: s:1 bleibt dort.
  const dazu: PlanTeam[] = [
    { ...neu[0], personen: [...neu[0].personen, "s:1"], kader: [...neu[0].kader, { ...neu[0].kader[0], id: "A-neu", name: "neu", personen: ["s:1"] }] },
    neu[1],
    { ...neu[1], id: "C", name: "C", personen: ["s:1"], kader: [] },
  ];
  const danach = zurueckstellen(dazu, alt, ["s:1"], rang);
  assert.deepEqual(danach[2].personen, ["s:1"], "ein neues Team bleibt unberührt");
  assert.deepEqual(danach[0].kader.find((k) => k.id === "A-neu")?.personen, ["s:1"], "ein neuer Kader bleibt unberührt");
});
pruefe("An die Datenebene geht nur der Unterschied", () => {
  const alt = stand();
  assert.equal(aenderungZwischen(alt, alt), null);
  assert.deepEqual(aenderungZwischen(alt, zuteilen(alt, [s("s:1", "A", "A-rot")], { team: "B", kader: "B-gelb" }, "verschieben", rang)), {
    weg: [["A", "s:1"]], dazu: [["B", "s:1"]], kaderWeg: [], kaderDazu: [["B-gelb", "s:1"]],
  });
  assert.deepEqual(aenderungZwischen(alt, ausKaderNehmen(alt, [s("s:1", "A", "A-rot")], rang)), { weg: [], dazu: [], kaderWeg: [["A-rot", "s:1"]], kaderDazu: [] });
});

pruefe("Die Auswahl verliert, was am Brett nicht mehr steht", () => {
  const da = (...ks: string[]) => ks.map((k) => ({ k, imVerein: k !== "t:ex" }));
  const alle = da("s:1", "s:2", "s:3", "s:9", "t:1", "t:ex");
  const map = (...l: ReturnType<typeof s>[]) => new Map(l.map((a, i) => [String(i), a]));
  const bleibt = (l: ReturnType<typeof s>[], teams = stand(), sichtbar = alle) => [...auswahlAbgleichen(map(...l), teams, sichtbar).values()].map((a) => a.k);
  const gut = map(s("s:1", "A", "A-rot"), s("s:3", "B"), s("s:9", null));
  assert.equal(auswahlAbgleichen(gut, stand(), alle), gut, "Gültiges bleibt dieselbe Map");
  assert.deepEqual(bleibt([s("s:1", "A", "A-rot"), s("s:1", "A", "A-blau")], ausKaderNehmen(stand(), [s("s:1", "A", "A-rot")], rang)), ["s:1"], "aus dem Kader genommen");
  assert.deepEqual(bleibt([s("s:3", "weg"), s("s:3", "B", "weg"), s("s:2", "B")]), [], "Team, Kader oder Zuteilung weg");
  assert.deepEqual(bleibt([s("s:1", null)]), [], "inzwischen zugeteilt");
  assert.deepEqual(bleibt([s("s:1", "A")]), [], "steht nicht unter «Ohne Kader»");
  assert.deepEqual(bleibt([s("s:3", "B")], stand(), da("s:1")), [], "gelöscht oder ausgeblendet");
  const t = { k: "t:1", art: "trainer" as const, von: { team: "A", kader: null } };
  assert.equal(auswahlAbgleichen(new Map([["x", t]]), stand(), alle).size, 1, "Trainer:in in einem Team mit Kadern");
  const ex = { k: "t:ex", art: "trainer" as const, von: null };
  assert.equal(auswahlAbgleichen(new Map([["x", ex]]), stand(), alle).size, 0, "nicht mehr im Verein und nur anderswo geplant");
});
pruefe("Nach ausgebliebener Antwort erkennt die Seite, ob übernommen ist", () => {
  const leer: Unterschied = { name: null, spieler_dazu: [], spieler_weg: [], spieler_geloescht: 0, trainer_dazu: [], trainer_weg: [], trainer_geloescht: 0, kader_dazu: [], kader_weg: [], kader_geaendert: [] };
  const v = (t: Partial<VorschauTeam>) => ({ stand: "x", hindernisse: [], teams: [{ name: "A", neu: false, geaendert: null, nicht_uebernommen: [], unterschied: leer, ...t }] });
  assert.ok(schonUebernommen(v({})));
  assert.ok(!schonUebernommen(v({ neu: true })));
  assert.ok(!schonUebernommen(v({ unterschied: { ...leer, name: "B" } })));
  assert.ok(!schonUebernommen(v({ unterschied: undefined })));
});

const person = (p: Partial<PlanPerson>): PlanPerson => ({ k: "s:1", art: "spieler", name: "X", jahrgang: 2016, platzhalter: false, hoertAuf: false, heute: [], imVerein: true, ...p });
pruefe("Eingrenzen auf Teams: Reihenfolge der Option, ohne gültige Wahl alle", () => {
  const drei = [team("A", []), team("B", []), team("C", [])];
  const ids = (wahl: string[]) => eingegrenzteTeams(drei, wahl).map((t) => t.id);
  assert.deepEqual(ids([]), ["A", "B", "C"]);
  assert.deepEqual(ids(["C", "A"]), ["A", "C"]);
  assert.deepEqual(ids(["B", "weg"]), ["B"]);
  assert.deepEqual(ids(["weg"]), ["A", "B", "C"]);
});
pruefe("Filter und Jahrgangshinweis (#734 AK 8 und 9, #736 AK 7)", () => {
  assert.ok(trifft(person({}), KEIN_FILTER));
  assert.ok(trifft(person({}), { ...KEIN_FILTER, jahrgaenge: [2015, 2016] }));
  assert.ok(!trifft(person({ art: "trainer", jahrgang: null }), { ...KEIN_FILTER, jahrgaenge: [2016] }));
  assert.ok(!trifft(person({}), { ...KEIN_FILTER, status: ["hoert_auf"] }));
  assert.ok(!trifft(person({ hoertAuf: true }), { ...KEIN_FILTER, status: ["hoert_auf"], art: "trainer" }));
  const vakant = person({ k: "p:1", art: "trainer", jahrgang: null, platzhalter: true });
  const offen = person({ k: "p:2", platzhalter: true });
  assert.ok(trifft(vakant, { ...KEIN_FILTER, status: ["vakant"] }) && !trifft(offen, { ...KEIN_FILTER, status: ["vakant"] }));
  assert.ok(trifft(offen, { ...KEIN_FILTER, status: ["nicht_erfasst"] }) && !trifft(vakant, { ...KEIN_FILTER, status: ["nicht_erfasst"] }));
  // Mehrere Status gelten als «oder», mit den anderen Filtern als «und».
  const mehrere = { ...KEIN_FILTER, status: ["hoert_auf", "vakant"] as const };
  assert.ok([person({ hoertAuf: true }), vakant].every((p) => trifft(p, { ...mehrere, status: [...mehrere.status] })));
  assert.ok(!trifft(offen, { ...mehrere, status: [...mehrere.status] }));
  assert.ok(!trifft(vakant, { ...KEIN_FILTER, status: ["vakant"], jahrgaenge: [2016] }));
  // Die Suche: Teilwörter in beliebiger Reihenfolge, ohne Gross/Klein und Akzente.
  const zoe = person({ name: "Zoé Müller" });
  for (const suche of ["zoe", "MUL", "müller zoé", "oé mü"]) assert.ok(trifft(zoe, { ...KEIN_FILTER, suche }), suche);
  assert.ok(!trifft(zoe, { ...KEIN_FILTER, suche: "zoe meier" }));
  assert.ok(!trifft(zoe, { ...KEIN_FILTER, suche: "zoe", art: "trainer" }));
  assert.ok(jahrgangPasst(person({}), team("A", [])));
  assert.ok(!jahrgangPasst(person({ jahrgang: 2014 }), team("A", [])));
  assert.ok(jahrgangPasst(person({ jahrgang: null }), team("A", [])));
  assert.ok(jahrgangPasst(person({}), team("A", [], {}, { kategorie: null, jahrgaenge: [] })), "ohne Alterskategorie kein Hinweis");
});
pruefe("Jahrgänge in Worten und zur Auswahl", () => {
  assert.equal(jahrgaengeText([2019, 2015, 2017, 2016]), "2015–2017, 2019");
  assert.equal(jahrgaengeText([2016, 2015]), "2015, 2016");
  const w = jahrgangsAuswahl(2026, [2001, null, 2016]);
  assert.equal(w[0], 2022);
  assert.equal(w.at(-1), 2001);
  assert.equal(new Set(w).size, w.length);
});
pruefe("Vergleich: gleiche Teams über die Herkunft, Kader über Herkunft oder Namen (#737 AK 5 und 6)", () => {
  const b = stand();
  b[0] = { ...b[0], name: "A neu", personen: ["s:1", "s:2"], kader: [{ ...b[0].kader[0], name: "grün" }, { ...b[0].kader[1], herkunft: "anders", personen: ["s:2"] }] };
  b[1] = team("C", []);
  const v = vergleiche(stand(), b, (k) => k.startsWith("t:"));
  assert.deepEqual(v.map((x) => [x.name, x.nur ?? "", x.gleich]), [["A", "", false], ["B", "a", false], ["C", "b", false]]);
  assert.deepEqual(v[0].angaben, ["Name: A statt A neu"]);
  assert.deepEqual(v[0].trainer, { nurA: ["t:1"], nurB: [] });
  assert.deepEqual(v[0].spieler, { nurA: [], nurB: [] });
  assert.deepEqual(v[0].kader.map((k) => [k.name, k.frueher, k.personen.nurA]), [["grün", "rot", []], ["blau", undefined, ["s:1"]]]);
  assert.ok(vergleiche(stand(), stand(), () => false).every((x) => x.gleich));
});
pruefe("Die Antwort der Datenebene: Personen nach Namen, Zuteilungen in derselben Folge", () => {
  const p = planungAus({
    rolle: "ansicht", planung: "p", saison: 2027, kategorien: { E: [2017, 2018] }, optionen: [{ id: "o", name: "Option A", freigegeben: true, teams: 1 }],
    spieler: [{ k: "s:2", v: "Zoé", n: "A", j: 2016 }, { k: "s:1", v: "Änne", n: "B", j: 2016, ha: true }],
    trainer: [{ k: "t:1", name: "Mo", im_verein: false }],
    details: [{ id: "o", teams: [{ ...team("A", ["s:2", "t:1", "s:1", "s:weg"]), team: null } as never] }],
  });
  assert.deepEqual(p?.personen.map((x) => x.k), ["s:1", "t:1", "s:2"]);
  assert.deepEqual(p?.details[0].teams[0].personen, ["s:1", "t:1", "s:2"]);
  assert.deepEqual(p?.details[0].teams[0].jahrgaenge, [2017, 2018], "aus Kategorie und Saison");
  assert.equal(p?.personen[1].email, undefined);
  assert.equal(planungAus({ rolle: "ansicht", planung: null }), null);
});

// ── Zwillinge in der Datenbank ──────────────────────────────────────────────
const funktion = (name: string) => {
  // Die letzte Fassung gilt.
  const von = Math.max(SQL.lastIndexOf(`create function ${name}(`), SQL.lastIndexOf(`create or replace function ${name}(`));
  assert.ok(von >= 0, `${name} fehlt in der Migration`);
  const n = SQL.slice(von).search(/\ncreate (or replace )?function/);
  return SQL.slice(von, n < 0 ? undefined : von + n);
};
pruefe("Kategorien, Grenzen und Längen stimmen mit der Migration überein", () => {
  const sql = [...funktion("planung_kategorien").matchAll(/'([A-G]|FF-\d+)'/g)].map((m) => m[1]);
  assert.deepEqual(sql, [...PLANUNG_KATEGORIEN]);
  assert.match(funktion("planung_kader_grenze"), new RegExp(`>= ${PLANUNG_KADER_MAX} then`));
  for (const [c, max] of [["pt_name", PLANUNG_NAME_MAX], ["po_name", PLANUNG_NAME_MAX], ["pp_bezeichnung", PLANUNG_NAME_MAX], ["pk_name", PLANUNG_KADER_NAME_MAX]] as const)
    assert.match(SQL, new RegExp(`constraint ${c}\\s+check \\([^;]*?between 1 and ${max}\\)`), c);
});
pruefe("Jeder Marker der Migration hat einen Satz, und keiner ist verwaist", () => {
  const sql = new Set([...SQL.matchAll(/raise exception '(PLANUNG_\w+)'/g)].map((m) => m[1]));
  assert.deepEqual([...sql].sort(), Object.keys(PLANUNG_MELDUNG).sort());
});
pruefe("Jedes Hindernis beim Übernehmen hat einen Satz", () => {
  const arten = new Set([...funktion("planung_uebernehmen_kern").matchAll(/'art',\s*'(\w+)'/g)].map((m) => m[1]));
  assert.equal(arten.size, 8, `nur ${arten.size} Hindernisse gefunden`);
  const p = [{ id: "1", name: "Ada", jahrgang: 2016 }];
  for (const art of arten) {
    const text = hindernisText({ art, teams: ["Ea", "Eb"], personen: p, zahl: 31, kader: "Rot" } as Hindernis);
    assert.ok(typeof text === "string" && text.length > 10 && !/undefined|null/.test(text), `${art}: ${text}`);
  }
});

pruefe("Jeder Grund, warum jemand nicht mitkommt, hat ein eigenes Wort (#739 AK 8)", () => {
  assert.equal(grundText({ grund: "hoert_auf", art: "trainer", name: "x" }), "hört auf");
  assert.equal(grundText({ grund: "nicht_im_verein", art: "trainer", name: "x" }), "nicht mehr im Verein");
  assert.equal(grundText({ grund: "platzhalter", art: "spieler", name: "x" }), "nicht erfasst");
});
pruefe("Die Saison beginnt am 1. Juli, Zürcher Zeit; zur Wahl stehen drei und die gewählte (#733 AK 2)", () => {
  assert.equal(laufendeSaison(new Date("2026-12-26T12:00:00Z")), 2026);
  assert.equal(laufendeSaison(new Date("2027-06-30T21:59:00Z")), 2026);
  assert.equal(laufendeSaison(new Date("2027-06-30T22:01:00Z")), 2027);
  assert.deepEqual(saisonAuswahl(new Date("2026-12-26T12:00:00Z")), [2026, 2027, 2028]);
  assert.deepEqual(saisonAuswahl(new Date("2026-12-26T12:00:00Z"), 2025), [2025, 2026, 2027, 2028]);
  assert.equal(saisonText(2027), "2027/28");
  assert.equal(saisonText(2099), "2099/00");
});

// ── Wächter ─────────────────────────────────────────────────────────────────
const quelldateien = (ordner: string): string[] =>
  readdirSync(ordner, { withFileTypes: true }).flatMap((e) => {
    const p = join(ordner, e.name);
    return e.isDirectory() ? quelldateien(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
pruefe("Die Planung gehört zum Bereich «Verein»: nichts davon am Team-Ort, im KI-Weg nur in den Planungs-Werkzeugen (AP §4, #747)", () => {
  const treffer = ["lib/mcp", "components/team", "app/(app)/team"]
    .flatMap((o) => quelldateien(join(WEB, o)))
    .filter((d) => !/lib\/mcp\/werkzeuge\/planung(-\w+)?\.ts$/.test(d) || /verein_planung/.test(readFileSync(d, "utf8")))
    .filter((d) => /verein_planung|(kern|actions)\/planung["']/.test(readFileSync(d, "utf8")))
    .map((d) => relative(WEB, d));
  assert.deepEqual(treffer, []);
  const kerne = quelldateien(join(WEB, "lib/kern")).filter((d) => !d.endsWith("kern/planung.ts") && /verein_planung|kern\/planung["']/.test(readFileSync(d, "utf8")));
  assert.deepEqual(kerne, []);
});
console.log(`\n${gelaufen} Prüfungen bestanden${gescheitert ? `, ${gescheitert} gescheitert` : ""}.`);
if (gescheitert) process.exit(1);

import "server-only";
import { z } from "zod";
import { fehlschlag, ok, type KernErgebnis } from "@/lib/kern/ergebnis";
import { importiereInVerein, ladeVereinAnsicht, ladeVereinSpielerliste, ordneSpielerZu, pruefeVereinImport, type VereinSpielerMitglied } from "@/lib/kern/verein";
import { NAME_MAX, SPIELER_MAX, bereinigeName, jahrgangAus, spielerProblem } from "@/lib/spieler";
import { nameAehnlich } from "@/lib/spieler-aehnlich";
import { IMPORT_TEXT, IMPORT_ZEILEN_MAX, erwartetVon, importErgebnisText, jsAus, type ImportEintrag, type ImportVorschau } from "@/lib/spieler-import";
import { SCHNUPPERN_ZUORDNEN_HINWEIS, VEREIN_SPIELER_MAX, VEREIN_TEAM_NICHT_GEFUNDEN, erwarteteZahlWeggefallenText } from "@/lib/verein";
import { StandEingabe, standVon } from "@/lib/mcp/bestaetigung";
import { DATEN_HINWEIS, NUR_VERWALTUNG, TeamKurz, VereinSpielerId, VereinTeamId, alsVerwaltung } from "@/lib/mcp/werkzeuge/verein";
import { werkzeug, type Zugang } from "@/lib/mcp/werkzeug";

/**
 * Eine ganze Spielerliste in den Verein übernehmen und Spieler:innen Teams
 * zuordnen (Epic #747, Story #751). Prüfen und Übernehmen laufen über dieselbe
 * RPC wie der Import aus einer Datei (#585); dazu kommt hier, was nur der
 * KI-Weg kennt: ähnlich geschriebene Namen. Weil nichts zwischengespeichert
 * wird, kommt die Liste beim Übernehmen noch einmal; der «stand» stellt sicher,
 * dass es dieselbe ist und das Ergebnis der Prüfung noch gilt.
 */

const ListeEingabe = {
  eintraege: z
    .array(
      z.object({
        vorname: z.string(),
        nachname: z.string(),
        jahrgang: z.number().nullable().describe("Vierstelliger Jahrgang, etwa 2017; null, wenn er in der Unterlage fehlt."),
        js_nummer: z.string().nullable().optional().describe("Nur Ziffern; weglassen, wenn die Unterlage keine nennt."),
      }),
    )
    .describe(`Die Liste, höchstens ${IMPORT_ZEILEN_MAX} Einträge. «eintrag» in Antwort und Eingabe ist die Position darin, ab 1.`),
  dieselben: z
    .array(z.object({ eintrag: z.number().int(), spieler_id: VereinSpielerId }))
    .optional()
    .describe("Nach Rückfrage bei der Person: Einträge aus «aehnlich», die eine bestehende Spieler:in meinen, mit deren «spieler_id»."),
  andere: z.array(z.number().int()).optional().describe("Nach Rückfrage bei der Person: Einträge aus «aehnlich», die eine andere, neue Spieler:in meinen."),
};

type Eingabe = {
  eintraege: { vorname: string; nachname: string; jahrgang: number | null; js_nummer?: string | null }[];
  dieselben?: { eintrag: number; spieler_id: string }[];
  andere?: number[];
};

const Person = z.object({ eintrag: z.number().int(), vorname: z.string(), nachname: z.string(), jahrgang: z.number().int() });
const Bestehend = Person.extend({ teams: z.array(TeamKurz).describe("Ihre Teams im Verein; leer: keinem zugeordnet.") });

const Aehnlich = z.array(
  Person.extend({
    bestehende: z.array(
      z.object({ spieler_id: z.string(), vorname: z.string(), nachname: z.string(), jahrgang: z.number().int(), teams: z.array(TeamKurz) }),
    ),
  }),
);

const PruefungAusgabe = z.object({
  neu: z.array(Person.extend({ js_nummer: z.string().nullable() })).describe("Kommen ohne Team neu in den Verein."),
  js_aenderungen: z.array(Bestehend.extend({ js_nummer_bisher: z.string().nullable(), js_nummer_neu: z.string().nullable() })),
  unveraendert: z.array(Bestehend).describe("Werden schon mit diesen Angaben im Verein geführt."),
  mehrfach: z.array(Bestehend).describe("Mehrere Einträge im Verein tragen diese Angaben; KiFu ändert keinen davon."),
  aehnlich: Aehnlich.describe("Neue (auch in «neu»), die einer Bestehenden mit gleichem Jahrgang ähnlich geschrieben sind und noch nicht festgelegt wurden."),
  als_andere: Aehnlich.describe(
    "Neue, die mit «andere» als neue Spieler:innen festgelegt sind, mit allen ähnlich geschriebenen Bestehenden von jetzt. Steht dort jemand, nach dem du die Person noch nicht gefragt hast, frag erneut.",
  ),
  ausgelassen: z.array(z.object({ eintrag: z.number().int(), name: z.string(), grund: z.string() })),
  hinweise: z.array(z.string()),
  bestand: z.number().int().describe("So viele Spieler:innen führt der Verein jetzt."),
  bestand_danach: z.number().int(),
  ueber_grenze: z.number().int().describe(`Um so viele läge der Verein über der Grenze von ${VEREIN_SPIELER_MAX}; 0: passt.`),
  stand: z.string().nullable().describe("Für «verein_spielerliste_uebernehmen»; null, solange sich die Liste nicht übernehmen lässt."),
  naechster_schritt: z.string(),
});
type Pruefung = z.infer<typeof PruefungAusgabe>;

const VORLEGEN =
  "Lege der Person das Ergebnis vor und hole ihre Zustimmung ein, bevor du übernimmst. Sag ihr dabei: Alle Trainer:innen des " +
  "Vereins sehen die Neuen mit Namen und Jahrgang, und aus dem Verein löschen lassen sie sich danach nur einzeln. " +
  "Spieler:innen, die in der Liste fehlen, bleiben im Verein.";

const ANDERE_NENNEN =
  "Nenne der Person zu jedem Eintrag in «als_andere» die Bestehenden und frag nach, falls sie zu jemandem davon noch nicht entschieden hat.";

/** Die Prüfung samt dem, was die Übernahme dafür an die Datenebene schickt. */
async function pruefe(
  zugang: Zugang,
  vereinId: string,
  e: Eingabe,
): Promise<KernErgebnis<{ pruefung: Pruefung; zeilen: ImportEintrag[]; vorschau: ImportVorschau }>> {
  if (e.eintraege.length === 0) return fehlschlag("eingabe", "Die Liste ist leer.", { feld: "eintraege" });
  if (e.eintraege.length > IMPORT_ZEILEN_MAX) return fehlschlag("regel", `Eine Liste darf höchstens ${IMPORT_ZEILEN_MAX} Einträge haben.`, { feld: "eintraege" });
  const liste = await ladeVereinSpielerliste(zugang.supabase, zugang.userId, { vereinId });
  if (!liste.ok) return liste;

  const ausgelassen: Pruefung["ausgelassen"] = [];
  const hinweise: string[] = [];
  const bestand: VereinSpielerMitglied[] = liste.wert.spieler;
  const dieselben = new Map((e.dieselben ?? []).map((d) => [d.eintrag, d.spieler_id]));
  const andere = new Set(e.andere ?? []);

  // Wie beim Import aus einer Datei: Ungültiges fällt mit Grund weg, eine
  // unlesbare J+S-Nummer nur für sich.
  const gueltig: ImportEintrag[] = [];
  e.eintraege.forEach((x, i) => {
    const zeile = i + 1;
    const name = `${bereinigeName(x.vorname)} ${bereinigeName(x.nachname)}`.trim();
    const problem = spielerProblem({ vorname: x.vorname, nachname: x.nachname, jahrgang: x.jahrgang ?? "" });
    if (problem) return void ausgelassen.push({ eintrag: zeile, name, grund: problem.text });
    const js = jsAus(x.js_nummer ?? "");
    if (js.ungueltig) hinweise.push(`Eintrag ${zeile} (${name}): ${IMPORT_TEXT.js((x.js_nummer ?? "").trim())}`);
    gueltig.push({ zeile, vorname: bereinigeName(x.vorname), nachname: bereinigeName(x.nachname), jahrgang: jahrgangAus(x.jahrgang!)!, jsNummer: js.wert });
  });

  const ohneEintrag = [...new Set([...dieselben.keys(), ...andere])].filter((n) => !gueltig.some((z) => z.zeile === n));
  if (ohneEintrag.length > 0) hinweise.push(`«dieselben» und «andere» nennen Einträge, die es nicht gibt oder die ausgelassen sind: ${ohneEintrag.join(", ")}.`);

  // «Dieselbe»: Der Eintrag trägt fortan die Angaben der Bestehenden. Damit
  // erkennt ihn die Datenebene wieder, der Name bleibt, und nur eine
  // abweichende J+S-Nummer ändert sich (#751 PC 3).
  const kandidaten = (z: ImportEintrag) => bestand.filter((s) => nameAehnlich(z, s));
  const zeilen = gueltig.map((z) => {
    const id = dieselben.get(z.zeile);
    if (id === undefined) return z;
    const s = kandidaten(z).find((k) => k.id === id);
    if (!s) {
      hinweise.push(`Eintrag ${z.zeile} (${z.vorname} ${z.nachname}): Die unter «dieselben» genannte Spieler:in passt nicht (mehr) dazu; der Eintrag gilt als nicht festgelegt.`);
      return z;
    }
    return { ...z, vorname: s.vorname, nachname: s.nachname };
  });

  const leer: ImportVorschau = { bestand: liste.wert.gesamt, ueber: 0, neu: [], js: [], gleich: [], mehrfach: [] };
  const v = zeilen.length === 0 ? ok(leer) : await pruefeVereinImport(zugang.supabase, zugang.userId, { vereinId, zeilen });
  if (!v.ok) return v;
  const vorschau = v.wert;

  const nachZeile = new Map(zeilen.map((z) => [z.zeile, z]));
  const person = (zeile: number) => {
    const z = nachZeile.get(zeile)!;
    return { eintrag: zeile, vorname: z.vorname, nachname: z.nachname, jahrgang: z.jahrgang };
  };
  const eingeordnet = new Set([...vorschau.neu, ...[...vorschau.js, ...vorschau.gleich, ...vorschau.mehrfach].map((x) => x.zeile)]);
  for (const z of zeilen)
    if (!eingeordnet.has(z.zeile))
      ausgelassen.push({ eintrag: z.zeile, name: `${z.vorname} ${z.nachname}`, grund: "Dieselbe Spieler:in steht weiter unten in der Liste noch einmal; es gilt der spätere Eintrag." });
  ausgelassen.sort((a, b) => a.eintrag - b.eintrag);

  const mitAehnlichen = vorschau.neu
    .map((zeile) => ({
      ...person(zeile),
      bestehende: kandidaten(nachZeile.get(zeile)!).map((s) => ({ spieler_id: s.id, vorname: s.vorname, nachname: s.nachname, jahrgang: s.jahrgang, teams: s.teams })),
    }))
    .filter((x) => x.bestehende.length > 0);
  const aehnlich = mitAehnlichen.filter((x) => !andere.has(x.eintrag));
  const alsAndere = mitAehnlichen.filter((x) => andere.has(x.eintrag));

  const zuTun = vorschau.neu.length + vorschau.js.length;
  const uebernehmbar = zuTun > 0 && vorschau.ueber === 0 && aehnlich.length === 0;
  const stand = uebernehmbar ? standVon("verein_spielerliste", zugang.userId, zeilen, alsAndere.map((x) => [x.eintrag, x.bestehende.map((b) => b.spieler_id).sort()]), erwartetVon(vorschau)) : null;
  return ok({
    zeilen,
    vorschau,
    pruefung: {
      neu: vorschau.neu.map((zeile) => ({ ...person(zeile), js_nummer: nachZeile.get(zeile)!.jsNummer })),
      js_aenderungen: vorschau.js.map((x) => ({ ...person(x.zeile), teams: x.teams, js_nummer_bisher: x.alt, js_nummer_neu: nachZeile.get(x.zeile)!.jsNummer })),
      unveraendert: vorschau.gleich.map((x) => ({ ...person(x.zeile), teams: x.teams })),
      mehrfach: vorschau.mehrfach.map((x) => ({ ...person(x.zeile), teams: x.teams })),
      aehnlich,
      als_andere: alsAndere,
      ausgelassen,
      hinweise,
      bestand: vorschau.bestand,
      bestand_danach: vorschau.bestand + vorschau.neu.length,
      ueber_grenze: vorschau.ueber,
      stand,
      naechster_schritt:
        aehnlich.length > 0
          ? "Frag die Person für jeden Eintrag in «aehnlich», ob er eine der Bestehenden meint, und prüfe die Liste danach erneut mit «dieselben» und «andere»."
          : vorschau.ueber > 0
            ? `So lässt sich die Liste nicht übernehmen: Der Verein hätte ${vorschau.ueber} Spieler:in${vorschau.ueber === 1 ? "" : "nen"} zu viel. Höchstens ${VEREIN_SPIELER_MAX} sind möglich.`
            : zuTun === 0
              ? (vorschau.mehrfach.length + ausgelassen.length === 0 ? IMPORT_TEXT.nichtsZuTun : ["Es gibt nichts zu übernehmen.", vorschau.mehrfach.length > 0 ? IMPORT_TEXT.nichtsZuTunMehrfach : ""].filter(Boolean).join(" "))
              : `${alsAndere.length > 0 ? `${ANDERE_NENNEN} ` : ""}${VORLEGEN}`,
    },
  });
}

export const vereinSpielerlistePruefen = werkzeug({
  name: "verein_spielerliste_pruefen",
  titel: "Spielerliste für den Verein prüfen",
  beschreibung:
    "Prüft eine Liste von Spieler:innen gegen den ganzen Spielerbestand deines Vereins, ohne etwas zu ändern: wer neu ist, " +
    "wer schon geführt wird und in welchen Teams, bei wem sich die J+S-Nummer ändert, wer mehrfach geführt wird, wer nur " +
    "ähnlich geschrieben ist, was ausgelassen wird und wie viele der Verein danach führt. Bestehende erkennt KiFu an " +
    "Vorname, Nachname und Jahrgang. Eine Datei nimmt KiFu hier nicht entgegen: Lies die Angaben selbst aus der Unterlage " +
    `der Person, je Name höchstens ${NAME_MAX} Zeichen, und erfinde keine. Übernommen wird mit «verein_spielerliste_uebernehmen». ${NUR_VERWALTUNG} ${DATEN_HINWEIS}`,
  nurLesen: true,
  eingabe: z.object(ListeEingabe),
  ausgabe: PruefungAusgabe,
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    const r = await pruefe(zugang, verein.wert.id, e);
    return r.ok ? ok(r.wert.pruefung) : r;
  },
});

export const vereinSpielerlisteUebernehmen = werkzeug({
  name: "verein_spielerliste_uebernehmen",
  titel: "Geprüfte Spielerliste übernehmen",
  beschreibung:
    "Übernimmt eine mit «verein_spielerliste_pruefen» geprüfte Liste als Ganzes: Neue kommen ohne Team in den Verein, " +
    "abweichende J+S-Nummern werden ersetzt, wer in der Liste fehlt, bleibt. Erst aufrufen, wenn die Person dem Ergebnis der " +
    "Prüfung zugestimmt hat, mit genau derselben Liste, denselben Festlegungen («dieselben», «andere») und dem «stand» der " +
    "Prüfung. Gilt das Ergebnis nicht mehr («uebernommen»: false), ist nichts geändert, und «pruefung» nennt das neue: Lege es " +
    `der Person erneut vor. Einem Team ordnest du sie danach mit «verein_spieler_zuordnen» zu. ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ ...ListeEingabe, stand: StandEingabe.describe("Der «stand» aus «verein_spielerliste_pruefen».") }),
  ausgabe: z.object({
    uebernommen: z.boolean(),
    neu: z.number().int(),
    js_nummern_geaendert: z.number().int(),
    hinweis: z.string(),
    pruefung: PruefungAusgabe.nullable().describe("Nur wenn nichts übernommen wurde: das Ergebnis von jetzt."),
  }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    const vereinId = verein.wert.id;
    if (!e.stand)
      return fehlschlag("regel", "Lass die Liste zuerst mit «verein_spielerliste_pruefen» prüfen und lege der Person das Ergebnis vor.", {
        feld: "stand",
        hinweis: "Es ist nichts übernommen.",
      });
    const veraltet = (pruefung: Pruefung) =>
      ok({ uebernommen: false, neu: 0, js_nummern_geaendert: 0, hinweis: `Es ist nichts übernommen. ${pruefung.stand ? `Das Ergebnis der Prüfung gilt nicht mehr oder die Liste ist eine andere.${pruefung.als_andere.length > 0 ? ` ${ANDERE_NENNEN}` : ""}` : pruefung.naechster_schritt}`, pruefung });
    const p = await pruefe(zugang, vereinId, e);
    if (!p.ok) return p;
    if (p.wert.pruefung.stand !== e.stand.trim()) return veraltet(p.wert.pruefung);
    const r = await importiereInVerein(zugang.supabase, zugang.userId, { vereinId, zeilen: p.wert.zeilen, erwartet: erwartetVon(p.wert.vorschau) });
    if (!r.ok) return r;
    if (r.wert.status === "veraltet") {
      const neu = await pruefe(zugang, vereinId, e);
      return neu.ok ? veraltet(neu.wert.pruefung) : neu;
    }
    return ok({ uebernommen: true, neu: r.wert.neu, js_nummern_geaendert: r.wert.js, hinweis: importErgebnisText(r.wert, "mit «verein_spieler_zuordnen»"), pruefung: null });
  },
});

export const vereinSpielerZuordnen = werkzeug({
  name: "verein_spieler_zuordnen",
  titel: "Spieler:innen einem Team zuordnen",
  beschreibung:
    "Ordnet eine oder mehrere Spieler:innen des Vereins gemeinsam einem Team zu, alles oder nichts; ihre bisherigen Teams " +
    "bleiben. Ist jemand schon im Team, führt es jemanden mit gleichen Angaben, schnuppert jemand oder hätte das Team mehr als " +
    `${SPIELER_MAX} Spieler:innen, ist niemand zugeordnet, und die Meldung nennt die Betroffenen und den Grund. «schnuppern» ` +
    "ordnet eine einzelne Spieler:in ohne Team zum Schnuppern zu, nur in ein Team mit festgelegter Anzahl Schnuppertrainings. " +
    `${SCHNUPPERN_ZUORDNEN_HINWEIS} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({
    team_id: VereinTeamId,
    spieler_ids: z.array(VereinSpielerId),
    schnuppern: z.boolean().optional(),
  }),
  ausgabe: z.object({
    team: TeamKurz,
    zugeordnet: z.number().int(),
    ersetzte_zahlen: z.number().int().describe("An so vielen anstehenden Terminen fiel die erwartete Spielerzahl weg."),
    hinweis: z.string().nullable(),
  }),
  ausfuehren: async (e, zugang) => {
    const verein = await alsVerwaltung(zugang);
    if (!verein.ok) return verein;
    if (e.spieler_ids.length === 0) return fehlschlag("eingabe", "Nenne mindestens eine Spieler:in.", { feld: "spieler_ids" });
    const ansicht = await ladeVereinAnsicht(zugang.supabase, zugang.userId, { vereinId: verein.wert.id });
    if (!ansicht.ok) return ansicht;
    const team = ansicht.wert.teams.find((t) => t.id === e.team_id);
    if (!team) return fehlschlag("nicht_gefunden", VEREIN_TEAM_NICHT_GEFUNDEN, { feld: "team_id" });
    const r = await ordneSpielerZu(zugang.supabase, zugang.userId, { teamId: team.id, teamName: team.name, spielerIds: e.spieler_ids, schnuppern: e.schnuppern });
    // Bei einem technischen Fehler ist offen, ob die Zuordnung ankam.
    if (!r.ok)
      return { ...r, hinweis: r.art === "technisch" ? "Ob jemand zugeordnet ist, ist offen. Sieh mit «verein_spieler_suchen» nach, bevor du es wiederholst." : "Es ist niemand zugeordnet." };
    return ok({
      team: { id: team.id, name: team.name },
      zugeordnet: r.wert.anzahl,
      ersetzte_zahlen: r.wert.ersetzt,
      hinweis: r.wert.ersetzt > 0 ? erwarteteZahlWeggefallenText(r.wert.ersetzt) : null,
    });
  },
});

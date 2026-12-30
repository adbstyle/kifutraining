import "server-only";
import { z } from "zod";
import * as kern from "@/lib/kern/planung";
import { fehlschlag, ok, type KernErgebnis } from "@/lib/kern/ergebnis";
import {
  aenderungsZeilen,
  eigentlicheAenderung,
  grundText,
  hindernisText,
  personText,
  schonUebernommen,
  uebernommenText,
  unterschiedLeer,
  verlustSaetze,
  type PlanPerson,
  type PlanTeam,
  type Unterschied,
  type VorschauTeam,
} from "@/lib/planung";
import { kennung } from "@/lib/mcp/bausteine";
import { BESTAETIGUNG_MODELL, StandEingabe, bestaetigung } from "@/lib/mcp/bestaetigung";
import { OptionId, alsKiFehler, lesePlanung, personMitJahrgang, planungKi, planungsInhalt } from "@/lib/mcp/werkzeuge/planung";
import { NUR_VERWALTUNG, alsVerwaltung } from "@/lib/mcp/werkzeuge/verein";
import { werkzeug, type Zugang } from "@/lib/mcp/werkzeug";

/**
 * Bearbeitende bestimmen, Optionen freigeben und übernehmen über den
 * KI-Assistenten (Epic #747, Story #757), nur für die Vereinsverwaltung. Die
 * Vorschau und das Übernehmen kommen aus derselben RPC wie in der Anwendung:
 * Übernommen wird genau der geprüfte «stand», sonst nichts.
 */

/** Die Planung für die Vereinsverwaltung. */
async function verwaltetePlanung(zugang: Zugang, optionen?: string[]) {
  const verein = await alsVerwaltung(zugang);
  return verein.ok ? lesePlanung(zugang, optionen) : verein;
}

export const planungBearbeitendeSetzen = werkzeug({
  name: "planung_bearbeitende_setzen",
  titel: "Bearbeitende der Planung bestimmen",
  beschreibung:
    "Bestimmt eine Trainer:in des Vereins als Bearbeitende der Kaderplanung («bearbeitet»: true) oder nimmt das zurück. " +
    "Bearbeitende sehen und ändern alle Optionen, auch nicht freigegebene; freigeben, übernehmen, die Planung löschen und " +
    `Bearbeitende bestimmen kann nur die Vereinsverwaltung. KiFu benachrichtigt niemanden. ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ user_id: kennung("Kennung der Person («user_id» einer Trainer:in aus «verein_abrufen»)."), bearbeitet: z.boolean() }),
  ausgabe: z.object({ user_id: z.string(), name: z.string(), bearbeitet: z.boolean() }),
  ausfuehren: async (e, zugang) => {
    const r = await verwaltetePlanung(zugang);
    if (!r.ok) return r;
    const { planung, vereinId } = r.wert;
    const p = planung.personen.find((x) => x.k === `t:${e.user_id}`);
    if (!p || (e.bearbeitet && !p.imVerein)) return fehlschlag("nicht_gefunden", "Diese Person ist keine Trainer:in deines Vereins.", { feld: "user_id" });
    if (e.bearbeitet && p.verwaltung) return fehlschlag("regel", `${p.name} gehört zur Vereinsverwaltung und bearbeitet die Planung ohnehin.`, { feld: "user_id" });
    return planungKi(await kern.setzeBearbeitende(zugang.supabase, vereinId, e.user_id, e.bearbeitet), () => ({ user_id: e.user_id, name: p.name, bearbeitet: e.bearbeitet }));
  },
});

export const planungOptionFreigeben = werkzeug({
  name: "planung_option_freigeben",
  titel: "Option freigeben",
  beschreibung:
    "Gibt eine Option für alle Trainer:innen des Vereins zum Ansehen frei («freigegeben»: true) oder nimmt die Freigabe zurück " +
    "(false). Das Zurücknehmen wirkt sofort, ohne Rückfrage. KiFu benachrichtigt niemanden. Beim Freigeben gilt: " +
    `${BESTAETIGUNG_MODELL} ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ option_id: OptionId, freigegeben: z.boolean(), stand: StandEingabe }),
  ausgabe: z.object({ option: z.string(), freigegeben: z.boolean(), geaendert: z.boolean() }),
  ausfuehren: async (e, zugang) => {
    const r = await verwaltetePlanung(zugang, [e.option_id]);
    if (!r.ok) return r;
    const { planung, vereinId } = r.wert;
    const option = planung.optionen.find((o) => o.id === e.option_id)!;
    const antwort = (geaendert: boolean) => ({ option: option.name, freigegeben: e.freigegeben, geaendert });
    if (option.freigegeben === e.freigegeben) return ok(antwort(false));
    const rueckfrage = e.freigegeben
      ? bestaetigung({
          werkzeug: "planung_option_freigeben",
          userId: zugang.userId,
          eingabe: e.option_id,
          folgen:
            `${option.name} freigeben? Danach sehen alle Trainer:innen des Vereins diese Option: die geplanten Teams mit Spieler:innen, ` +
            "Trainer:innen und Kadern, nicht erfasste Spieler:innen und gesuchte Trainer:innen darin und wer im Verein aufhört. " +
            "Die Freigabe lässt sich zurücknehmen.",
          lage: planungsInhalt(planung, planung.details.find((d) => d.id === e.option_id)!.teams),
          stand: e.stand,
        })
      : null;
    if (rueckfrage) return rueckfrage;
    return planungKi(await kern.gibOptionFrei(zugang.supabase, vereinId, e.option_id, e.freigegeben), () => antwort(true));
  },
});

// ── Übernehmen ──────────────────────────────────────────────────────────────

const Zeilen = z.array(z.string());
const PruefungAusgabe = z.object({
  option: z.string(),
  schon_uebernommen: z.boolean().describe("true: Alle geplanten Teams sind schon auf dem Stand der Option, es gibt nichts zu tun."),
  hindernisse: Zeilen.describe("Solange hier etwas steht, lässt sich die Option nicht übernehmen."),
  geht_verloren: Zeilen,
  teams: z.array(
    z.object({
      team: z.string(),
      neu: z.boolean().describe("Das Team entsteht neu im Verein."),
      unveraendert: z.boolean(),
      spieler_danach: z.number().int().nullable(),
      trainer_danach: z.number().int().nullable(),
      aenderungen: Zeilen.describe("Was hinzukommt und wegfällt."),
      bleiben: Zeilen.describe("Wer und welche Kader bestehen bleiben."),
      nicht_uebernommen: Zeilen.describe("Wer in der Option steht, aber nicht mitkommt, mit Grund."),
      ausserhalb_geaendert: Zeilen.describe("Was sich ausserhalb der Planung geändert hat, seit die Besetzung hineinkam oder zuletzt übernommen wurde. Übernommen wird, was in der Option steht."),
    }),
  ),
  stand: z.string().nullable().describe("Für «planung_option_uebernehmen»; null, solange Hindernisse bestehen oder nichts zu tun ist."),
  naechster_schritt: z.string(),
});
type Pruefung = z.infer<typeof PruefungAusgabe>;

const alsZeilen = (u: Unterschied) => aenderungsZeilen(u).map(([titel, text]) => `${titel}: ${text}`);

function teamFolgen(t: VorschauTeam, geplant: PlanTeam | undefined, nach: Map<string, PlanPerson>): Pruefung["teams"][number] {
  const u = eigentlicheAenderung(t);
  // Wer schon im Team ist und bleibt: in der Option, kommt mit und kommt nicht erst dazu.
  const dazu = new Set([...(u?.spieler_dazu ?? []), ...(u?.trainer_dazu ?? [])].map((p) => p.id));
  const bleibende = (art: PlanPerson["art"]) =>
    (geplant?.personen ?? [])
      .map((k) => nach.get(k)!)
      .filter((p) => p.art === art && !p.platzhalter && !p.hoertAuf && p.imVerein && !dazu.has(p.k.slice(2)))
      .map(personMitJahrgang)
      .join(", ");
  const kaderNeu = new Set([...(u?.kader_dazu ?? []).map((k) => k.name)]);
  const kaderBleiben = [...(geplant?.kader ?? []).filter((k) => !kaderNeu.has(k.name)).map((k) => k.name), ...(t.kader_bleiben ?? []).map((k) => `${k} (nicht in der Option)`)];
  const zeile = (titel: string, text: string) => (text ? [`${titel}: ${text}`] : []);
  return {
    team: t.name,
    neu: t.neu,
    unveraendert: !t.neu && !!u && unterschiedLeer(u),
    spieler_danach: t.spieler ?? null,
    trainer_danach: t.trainer ?? null,
    aenderungen: [
      ...(u?.name && !t.neu ? [`Neuer Name: ${t.name} statt ${u.name}`] : []),
      ...(u ? alsZeilen(u) : []),
      ...zeile("Schnuppern endet", (t.schnuppern_endet ?? []).map(personText).join(", ")),
    ],
    bleiben: u ? [...zeile("Spieler:innen", bleibende("spieler")), ...zeile("Trainer:innen", bleibende("trainer")), ...zeile("Kader", kaderBleiben.join(", "))] : [],
    nicht_uebernommen: t.nicht_uebernommen.map((p) => `${p.name} (${grundText(p)})`),
    ausserhalb_geaendert: t.geaendert ? [...(t.geaendert.name ? [`Hiess «${t.geaendert.name}»`] : []), ...alsZeilen(t.geaendert)] : [],
  };
}

async function pruefeUebernahme(zugang: Zugang, optionId: string): Promise<KernErgebnis<{ vereinId: string; pruefung: Pruefung }>> {
  const r = await verwaltetePlanung(zugang, [optionId]);
  if (!r.ok) return r;
  const { planung, vereinId } = r.wert;
  const vorschau = await kern.ladeVorschau(zugang.supabase, vereinId, optionId);
  if (!vorschau.ok) return alsKiFehler(vorschau);
  const v = vorschau.wert;
  const { name } = planung.optionen.find((o) => o.id === optionId)!;
  const geplant = new Map(planung.details.find((d) => d.id === optionId)!.teams.map((t) => [t.name, t]));
  const nach = new Map(planung.personen.map((p) => [p.k, p]));
  const gesperrt = v.hindernisse.length > 0;
  const schon = schonUebernommen(v);
  return ok({
    vereinId,
    pruefung: {
      option: name,
      schon_uebernommen: schon,
      hindernisse: v.hindernisse.map(hindernisText),
      geht_verloren: gesperrt ? [] : verlustSaetze(v).map(({ satz, punkte }) => (punkte ? `${satz} ${punkte.join("; ")}.` : satz)),
      teams: v.teams.map((t) => teamFolgen(t, geplant.get(t.name), nach)),
      stand: gesperrt || schon ? null : v.stand,
      naechster_schritt: gesperrt
        ? `${name} lässt sich noch nicht übernehmen. Nenne der Person die Hindernisse.`
        : schon
          ? `Die Teams des Vereins haben schon die Besetzung aus ${name}.`
          : `Lege der Person diese Folgen vor und hole ihre Zustimmung ein, bevor du übernimmst. Sag ihr dabei: Termine und Team-Trainings bleiben, ` +
            "nicht geplante Teams ändern sich nicht, und rückgängig machen lässt es sich nicht.",
    },
  });
}

export const planungUebernahmePruefen = werkzeug({
  name: "planung_uebernahme_pruefen",
  titel: "Folgen des Übernehmens prüfen",
  beschreibung:
    "Nennt, was das Übernehmen einer Option an den Teams des Vereins ändern würde, ohne etwas zu ändern: Hindernisse, je Team wer " +
    "und was hinzukommt, wegfällt oder bleibt, was verloren geht und was sich ausserhalb der Planung geändert hat. Übernommen wird " +
    "mit «planung_option_uebernehmen». «schon_uebernommen» zeigt nach einem Verbindungsabbruch, ob das Übernehmen gelungen ist. " +
    NUR_VERWALTUNG,
  nurLesen: true,
  eingabe: z.object({ option_id: OptionId }),
  ausgabe: PruefungAusgabe,
  ausfuehren: async (e, zugang) => {
    const r = await pruefeUebernahme(zugang, e.option_id);
    return r.ok ? ok(r.wert.pruefung) : r;
  },
});

export const planungOptionUebernehmen = werkzeug({
  name: "planung_option_uebernehmen",
  titel: "Option übernehmen",
  beschreibung:
    "Bringt die Teams des Vereins auf den Stand einer Option: Name, Spieler:innen, Trainer:innen und Kader, neue Teams entstehen. " +
    "Unwiderruflich; KiFu benachrichtigt niemanden. Erst aufrufen, wenn die Person den Folgen aus «planung_uebernahme_pruefen» " +
    "zugestimmt hat, mit deren «stand». Gelten die Folgen nicht mehr («uebernommen»: false), ist nichts geändert, und «pruefung» " +
    `nennt die neuen: Lege sie der Person erneut vor. Bleibt die Antwort aus, prüfe erneut, statt zu wiederholen. ${NUR_VERWALTUNG}`,
  nurLesen: false,
  eingabe: z.object({ option_id: OptionId, stand: StandEingabe.describe("Der «stand» aus «planung_uebernahme_pruefen».") }),
  ausgabe: z.object({ uebernommen: z.boolean(), hinweis: z.string(), pruefung: PruefungAusgabe.nullable().describe("Nur wenn nichts übernommen wurde: die Folgen von jetzt.") }),
  ausfuehren: async (e, zugang) => {
    const r = await verwaltetePlanung(zugang, [e.option_id]);
    if (!r.ok) return r;
    if (!e.stand)
      return fehlschlag("regel", "Lass die Folgen zuerst mit «planung_uebernahme_pruefen» prüfen und lege sie der Person vor.", { feld: "stand", hinweis: "Es ist nichts übernommen." });
    const u = await kern.uebernimmOption(zugang.supabase, r.wert.vereinId, e.option_id, e.stand.trim());
    if (!u.ok) return alsKiFehler(u);
    const { name } = r.wert.planung.optionen.find((o) => o.id === e.option_id)!;
    if (u.wert.status === "uebernommen")
      return ok({ uebernommen: true, hinweis: uebernommenText(name), pruefung: null });
    const neu = await pruefeUebernahme(zugang, e.option_id);
    if (!neu.ok) return neu;
    const { pruefung } = neu.wert;
    return ok({ uebernommen: false, hinweis: `Es ist nichts geändert. ${pruefung.stand ? "Die geprüften Folgen gelten nicht mehr." : pruefung.naechster_schritt}`, pruefung });
  },
});


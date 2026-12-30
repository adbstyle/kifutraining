// Prüft die Vereins- und Planungs-Werkzeuge des KI-Assistenten ECHT gegen die
// Datenbank (Epic #747): aufgerufen wie vom Server registriert, je Konto mit
// dessen Token. Rechte, Folgen, Bestätigung mit «stand» und die Wirkung.
// Dass ein Token mit `client_id` (KI-Zugang) die RPCs erreicht, prüft
// `supabase/tests/ortspruefung.sql`.
//
//   npm run check:ki-verein
//
// Läuft gegen den lokalen Stack bzw. im PR-Check gegen die Wegwerf-DB. Die drei
// Variablen SUPABASE_URL, SUPABASE_ANON_KEY und SUPABASE_SERVICE_ROLE_KEY
// kommen aus der Umgebung. Legt eigene Vereine und Konten an und räumt sie ab.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"])
  if (!process.env[k]) throw new Error(`${k} fehlt`);

async function lauf() {
  const { WERKZEUGE } = await import("../lib/mcp/server");
  const { createBearerClient } = await import("../lib/supabase/bearer");
  const URL_ = process.env.SUPABASE_URL!;
  const admin: SupabaseClient = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  type Ergebnis = { isError?: boolean; content: { text: string }[]; structuredContent?: Record<string, unknown> };
  type Aufruf = (args: unknown, ctx: unknown) => Promise<Ergebnis>;
  type Schema = { parse: (x: unknown) => unknown };
  const werkzeuge = new Map<string, { aufruf: Aufruf; eingabe: Schema; ausgabe: Schema }>();
  for (const w of WERKZEUGE)
    w.registriere({
      registerTool: (name: string, def: { inputSchema: Schema; outputSchema: Schema }, aufruf: Aufruf) =>
        werkzeuge.set(name, { aufruf, eingabe: def.inputSchema, ausgabe: def.outputSchema }),
    } as never);

  type Konto = { id: string; email: string; token: string; supabase: SupabaseClient };
  const konten: string[] = [];
  const vereine: string[] = [];
  async function konto(name: string): Promise<Konto> {
    const email = `ki-verein-${randomBytes(6).toString("hex")}@test.local`;
    const password = randomBytes(12).toString("base64url");
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    konten.push(data.user.id);
    const p = await admin.from("profiles").upsert({ user_id: data.user.id, display_name: name });
    if (p.error) throw p.error;
    const anon = createClient(URL_, process.env.SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { data: s, error: e2 } = await anon.auth.signInWithPassword({ email, password });
    if (e2) throw e2;
    const token = s.session!.access_token;
    return { id: data.user.id, email, token, supabase: createBearerClient(token) };
  }
  async function verein(name: string, verwaltung: Konto): Promise<string> {
    const { data, error } = await admin.from("vereine").insert({ name }).select("id").single();
    if (error) throw error;
    vereine.push(data.id);
    const r = await admin.from("verein_verwaltung").insert({ verein_id: data.id, user_id: verwaltung.id });
    if (r.error) throw r.error;
    return data.id as string;
  }

  /** Ein Aufruf wie über den Server: Eingabe und Ausgabe gehen durch ihre Schemas. */
  async function ki(k: Konto, name: string, args: Record<string, unknown> = {}): Promise<Ergebnis> {
    const w = werkzeuge.get(name);
    assert.ok(w, `Werkzeug ${name} nicht registriert`);
    const r = await w.aufruf(w.eingabe.parse(args), {
      http: { authInfo: { token: k.token, clientId: "ki-verein", scopes: [], extra: { userId: k.id, origin: "http://localhost:3000" } } },
    });
    if (!r.isError) w.ausgabe.parse(r.structuredContent);
    return r;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- die Formen prüft das Ausgabeschema
  async function gut(k: Konto, name: string, args: Record<string, unknown> = {}): Promise<any> {
    const r = await ki(k, name, args);
    assert.ok(!r.isError, `${name}: erwartet Erfolg, bekam ${r.content[0]?.text}`);
    return r.structuredContent;
  }
  type Fehler = { art: string; meldung: string; feld?: string; hinweis?: string };
  async function schlecht(k: Konto, name: string, args: Record<string, unknown>, art: string, meldung?: string | RegExp): Promise<Fehler> {
    const r = await ki(k, name, args);
    assert.equal(r.isError, true, `${name}: erwartet Fehler, bekam ${r.content[0]?.text}`);
    const f = (r.structuredContent as { fehler: Fehler }).fehler;
    assert.equal(f.art, art, `${name}: ${f.meldung}`);
    if (typeof meldung === "string") assert.equal(f.meldung, meldung);
    else if (meldung) assert.match(f.meldung, meldung);
    return f;
  }
  const standAus = (hinweis?: string) => /stand: «([^»]+)»/.exec(hinweis ?? "")?.[1] ?? assert.fail(`kein stand in ${hinweis}`);
  /** Die Rückfrage holen: nichts geändert, Folgen und «stand». */
  async function frage(k: Konto, name: string, args: Record<string, unknown>, ...folgen: RegExp[]): Promise<string> {
    const f = await schlecht(k, name, args, "regel");
    assert.equal(f.feld, "stand", f.meldung);
    assert.match(f.hinweis ?? "", /Es ist nichts geändert\. Lege der Person diese Folgen vor und hole ihre Zustimmung ein/);
    for (const re of folgen) assert.match(f.meldung, re);
    return standAus(f.hinweis);
  }

  let gelaufen = 0;
  async function pruefe(was: string, fn: () => Promise<void>) {
    await fn();
    gelaufen++;
    console.log(`✓ ${was}`);
  }

  try {
    const [v, t, fremd, ohne] = await Promise.all([konto("Vera Verwaltung"), konto("Tim Trainer"), konto("Frida Fremd"), konto("Otto Ohne")]);
    const vid = await verein("KI-Verein", v);
    const fremdVid = await verein("KI-Fremdverein", fremd);
    const team = async (name: string, vereinId = vid) => {
      const { data, error } = await admin.from("teams").insert({ name, verein_id: vereinId }).select("id").single();
      if (error) throw error;
      return data.id as string;
    };
    const f1 = await team("F1");
    const e1 = await team("E1");
    const fremdTeam = await team("X1", fremdVid);
    assert.equal((await admin.from("team_members").insert({ team_id: f1, user_id: t.id })).error, null);
    const spieler = async (vorname: string, nachname: string, jahrgang: number, js: string | null, teams: string[], vereinId = vid) => {
      const { data, error } = await admin.from("spieler").insert({ verein_id: vereinId, vorname, nachname, jahrgang, js_nummer: js }).select("id").single();
      if (error) throw error;
      for (const x of teams) {
        const r = await admin.from("team_spieler").insert({ team_id: x, spieler_id: data.id, verein_id: vereinId });
        if (r.error) throw r.error;
      }
      return data.id as string;
    };
    const lena = await spieler("Lena", "Müller", 2016, "111", [f1, e1]);
    const noah = await spieler("Noah", "Keller", 2015, null, [f1]);
    const mia = await spieler("Mia", "Weber", 2016, null, []);
    const xaver = await spieler("Xaver", "Fremd", 2016, null, [fremdTeam], fremdVid);

    // ── Story 1 (#750) ──────────────────────────────────────────────────────
    await pruefe("#750 AK 1, 4–6: verein_abrufen — Mitglied ohne, Verwaltung mit Adressen, Zahlen und Vereinbarung", async () => {
      const m = await gut(t, "verein_abrufen");
      assert.deepEqual(m, {
        name: "KI-Verein",
        ist_verwaltung: false,
        verwaltung: ["Vera Verwaltung"],
        teams: [
          { id: e1, name: "E1", mitglied: false },
          { id: f1, name: "F1", mitglied: true },
        ],
        verwaltungsangaben: null,
      });
      assert.ok(!JSON.stringify(m).includes("@"), "keine Adresse für Mitglieder");
      const w = (await gut(v, "verein_abrufen")).verwaltungsangaben;
      assert.deepEqual(w.verwaltung, [{ user_id: v.id, anzeigename: "Vera Verwaltung", email: v.email, ich: true, teams: [] }]);
      const f = w.teams.find((x: { id: string }) => x.id === f1);
      assert.deepEqual(f, { id: f1, name: "F1", spieler: 2, trainer: [{ user_id: t.id, anzeigename: "Tim Trainer", email: t.email, ich: false }] });
      assert.deepEqual([w.anzahl_teams, w.hoechstens_teams, w.anzahl_spieler, w.hoechstens_spieler, w.spieler_ohne_team], [2, 30, 3, 1000, 1]);
      assert.deepEqual([w.vereinbarung.zugestimmt, w.vereinbarung.stand], [null, "ohne"]);
      const eigene = await gut(t, "team_mitglieder_abrufen", { team_id: f1 });
      assert.deepEqual(eigene.mitglieder, [{ id: t.id, anzeigename: "Tim Trainer", email: t.email, ich: true }]);
      await schlecht(t, "team_mitglieder_abrufen", { team_id: e1 }, "nicht_gefunden");
    });

    await pruefe("#750 AK 2, 3: verein_spieler_suchen — Eingrenzung, Schritte, Angaben nur für die Verwaltung", async () => {
      const m = await gut(t, "verein_spieler_suchen");
      assert.deepEqual([m.treffer, m.gesamt, m.ohne_team, m.jahrgaenge], [3, 3, 1, [2015, 2016]]);
      assert.deepEqual(m.spieler[0], { id: lena, vorname: "Lena", nachname: "Müller", jahrgang: 2016, teams: [{ id: e1, name: "E1" }, { id: f1, name: "F1" }] });
      const w = await gut(v, "verein_spieler_suchen");
      assert.deepEqual(
        w.spieler.map((s: Record<string, unknown>) => [s.vorname, s.js_nummer, s.link_stand, s.schnuppern]),
        [["Lena", "111", "offen", null], ["Mia", null, "offen", null], ["Noah", null, "offen", null]],
      );
      const namen = async (a: Record<string, unknown>) => (await gut(t, "verein_spieler_suchen", a)).spieler.map((s: { vorname: string }) => s.vorname);
      assert.deepEqual(await namen({ suche: "mull" }), ["Lena"]);
      assert.deepEqual(await namen({ team_ids: [f1] }), ["Lena", "Noah"]);
      assert.deepEqual(await namen({ ohne_team: true }), ["Mia"]);
      assert.deepEqual(await namen({ team_ids: [e1], ohne_team: true, jahrgaenge: [2016] }), ["Lena", "Mia"]);
      assert.deepEqual(await namen({ limit: 1, versatz: 1 }), ["Mia"]);
      assert.deepEqual(await namen({ suche: "Xaver" }), [], "nie aus einem anderen Verein");
    });

    await pruefe("#750 AK 7: ohne Verein nichts; das Recht gilt im Moment der Anfrage, für denselben Zugang", async () => {
      await schlecht(ohne, "verein_abrufen", {}, "nicht_gefunden", "Du gehörst keinem Verein an.");
      await schlecht(ohne, "verein_spieler_suchen", {}, "nicht_gefunden");
      await admin.from("verein_verwaltung").insert({ verein_id: vid, user_id: t.id });
      assert.equal((await gut(t, "verein_abrufen")).ist_verwaltung, true);
      await admin.from("verein_verwaltung").delete().eq("user_id", t.id);
      assert.equal((await gut(t, "verein_abrufen")).verwaltungsangaben, null);
    });

    // ── Story 2 (#751) ──────────────────────────────────────────────────────
    const e = (vorname: string, nachname: string, jahrgang: number | null, js_nummer?: string) => ({ vorname, nachname, jahrgang, js_nummer });
    await pruefe("#751 AK 1–6, PC 1–4, 6: Liste prüfen, Ähnliche festlegen, übernehmen — nur mit gültigem «stand»", async () => {
      await schlecht(t, "verein_spielerliste_pruefen", { eintraege: [e("A", "B", 2016)] }, "keine_rechte");
      await schlecht(v, "verein_spielerliste_pruefen", { eintraege: [] }, "eingabe");
      const eintraege = [
        e("Lena", "Mueller", 2016, "222"), // 1 ähnlich → dieselbe
        e("Noah", "Keller", 2015), // 2 unverändert
        e("Mya", "Weber", 2016), // 3 ähnlich → andere
        e("Neu", "Person", 2014, "x1"), // 4 neu, J+S unlesbar
        e("Ohne", "Jahrgang", null), // 5 ausgelassen
        e("Dop", "Pelt", 2014), // 6 von 7 überstimmt
        e("Dop", "Pelt", 2014, "9"), // 7
      ];
      const p = await gut(v, "verein_spielerliste_pruefen", { eintraege });
      assert.deepEqual(p.aehnlich.map((x: { eintrag: number; bestehende: { spieler_id: string }[] }) => [x.eintrag, x.bestehende.map((b) => b.spieler_id)]), [[1, [lena]], [3, [mia]]]);
      assert.equal(p.aehnlich[0].bestehende[0].teams.length, 2);
      assert.deepEqual(p.unveraendert.map((x: { eintrag: number; teams: { name: string }[] }) => [x.eintrag, x.teams.map((y) => y.name)]), [[2, ["F1"]]]);
      assert.deepEqual(p.ausgelassen.map((x: { eintrag: number }) => x.eintrag), [5, 6]);
      assert.match(p.hinweise.join(" "), /Eintrag 4 \(Neu Person\)/);
      assert.equal(p.stand, null);
      const wahl = { eintraege, dieselben: [{ eintrag: 1, spieler_id: lena }], andere: [3] };
      const q = await gut(v, "verein_spielerliste_pruefen", wahl);
      assert.deepEqual([q.aehnlich, q.bestand, q.bestand_danach, q.ueber_grenze], [[], 3, 6, 0]);
      assert.deepEqual(q.neu.map((x: { eintrag: number }) => x.eintrag), [3, 4, 7]);
      assert.deepEqual(q.js_aenderungen.map((x: { nachname: string; js_nummer_bisher: string; js_nummer_neu: string }) => [x.nachname, x.js_nummer_bisher, x.js_nummer_neu]), [["Müller", "111", "222"]]);
      assert.match(q.naechster_schritt, /Zustimmung.*Namen und Jahrgang.*nur einzeln/s);
      // Eine unpassende Festlegung gilt nicht.
      const falsch = await gut(v, "verein_spielerliste_pruefen", { ...wahl, dieselben: [{ eintrag: 1, spieler_id: noah }] });
      assert.deepEqual([falsch.stand, falsch.aehnlich.length], [null, 1]);
      await schlecht(v, "verein_spielerliste_uebernehmen", wahl, "regel");
      // Eine andere Liste mit demselben Stand: nichts übernommen.
      const andere = await gut(v, "verein_spielerliste_uebernehmen", { ...wahl, eintraege: eintraege.slice(0, 6), stand: q.stand });
      assert.equal(andere.uebernommen, false);
      // Inzwischen kam jemand dazu, der das Ergebnis ändert: neues Ergebnis statt Übernahme.
      const zwischen = await spieler("Neu", "Person", 2014, null, []);
      const veraltet = await gut(v, "verein_spielerliste_uebernehmen", { ...wahl, stand: q.stand });
      assert.equal(veraltet.uebernommen, false);
      assert.deepEqual(veraltet.pruefung.unveraendert.map((x: { eintrag: number }) => x.eintrag), [2, 4]);
      const r = await gut(v, "verein_spielerliste_uebernehmen", { ...wahl, stand: veraltet.pruefung.stand });
      assert.deepEqual([r.uebernommen, r.neu, r.js_nummern_geaendert, r.pruefung], [true, 2, 1, null]);
      const { data } = await admin.from("spieler").select("vorname, nachname, js_nummer").eq("verein_id", vid).order("vorname");
      assert.deepEqual(data!.map((x) => [x.vorname, x.nachname, x.js_nummer]), [["Dop", "Pelt", "9"], ["Lena", "Müller", "222"], ["Mia", "Weber", null], ["Mya", "Weber", null], ["Neu", "Person", null], ["Noah", "Keller", null]]);
      const nochmal = await gut(v, "verein_spielerliste_pruefen", { eintraege: eintraege.slice(1, 2) });
      assert.equal(nochmal.stand, null, "nichts zu tun, nichts zu übernehmen");
      await admin.from("spieler").delete().eq("id", zwischen);
    });

    await pruefe("#751 AK 7–9, PC 5, 7: zuordnen — gemeinsam, alles oder nichts, Schnuppern", async () => {
      const morgen = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
      const g = await team("G1");
      const tt = await admin.from("training_termine").insert({ team_id: g, datum: morgen, beginn: "18:00", ende: "19:00", erwartete_spielerzahl: 12 }).select("id");
      if (tt.error) throw tt.error;
      await schlecht(t, "verein_spieler_zuordnen", { team_id: f1, spieler_ids: [mia] }, "keine_rechte");
      await schlecht(v, "verein_spieler_zuordnen", { team_id: fremdTeam, spieler_ids: [mia] }, "nicht_gefunden");
      const nein = await schlecht(v, "verein_spieler_zuordnen", { team_id: f1, spieler_ids: [mia, lena] }, "regel", /Lena Müller/);
      assert.match(nein.hinweis!, /niemand zugeordnet/);
      assert.equal((await gut(v, "verein_spieler_suchen", { suche: "Mia" })).spieler[0].teams.length, 0);
      const r = await gut(v, "verein_spieler_zuordnen", { team_id: g, spieler_ids: [mia, noah] });
      assert.deepEqual([r.zugeordnet, r.ersetzte_zahlen], [2, 1]);
      assert.match(r.hinweis, /erwartete Spielerzahl weggefallen/);
      const noahTeams = (await gut(v, "verein_spieler_suchen", { suche: "Noah" })).spieler[0].teams.map((x: { name: string }) => x.name);
      assert.deepEqual(noahTeams, ["F1", "G1"], "bisherige Teams bleiben");
      await schlecht(v, "verein_spieler_zuordnen", { team_id: g, spieler_ids: [lena, xaver] }, "nicht_gefunden");
    });

    // ── Story 3 (#752) ──────────────────────────────────────────────────────
    await pruefe("#752 AK 1–4: aufnehmen und ändern — Dublette abgewiesen, Ähnliche mit Rückfrage", async () => {
      const args = { vorname: "Lena", nachname: "Mueller", jahrgang: 2016 };
      await schlecht(t, "verein_spieler_aufnehmen", args, "keine_rechte");
      const doppelt = await schlecht(v, "verein_spieler_aufnehmen", { vorname: "lena", nachname: "Müller", jahrgang: 2016 }, "regel");
      assert.notEqual(doppelt.feld, "stand");
      assert.match(doppelt.meldung, /F1/);
      const stand = await frage(v, "verein_spieler_aufnehmen", args, /Lena Müller \(2016\), E1, F1/, /dieselbe/);
      const n = await gut(v, "verein_spieler_aufnehmen", { ...args, stand });
      const direkt = await gut(v, "verein_spieler_aufnehmen", { vorname: "Zoe", nachname: "Ganzanders", jahrgang: 2013, js_nummer: "5" });
      const g = await gut(v, "verein_spieler_aendern", { spieler_id: direkt.spieler_id, vorname: " Zoé ", js_nummer: "" });
      assert.deepEqual(g, { spieler_id: direkt.spieler_id, vorname: "Zoé", nachname: "Ganzanders", jahrgang: 2013, js_nummer: null });
      await schlecht(v, "verein_spieler_aendern", { spieler_id: xaver, vorname: "X" }, "nicht_gefunden");
      await schlecht(v, "verein_spieler_aendern", { spieler_id: n.spieler_id, nachname: "Müller" }, "regel", /F1/);
    });

    await pruefe("#752 AK 5–7, PC 1–4: mehrere herausnehmen mit einer, löschen nur einzeln mit eigener Bestätigung", async () => {
      const args = { team_id: f1, spieler_ids: [lena, noah] };
      await schlecht(t, "verein_spieler_aus_team_nehmen", args, "keine_rechte");
      await schlecht(v, "verein_spieler_aus_team_nehmen", { team_id: f1, spieler_ids: [mia] }, "nicht_gefunden");
      const alt = await frage(v, "verein_spieler_aus_team_nehmen", args, /Lena Müller \(2016\) bleibt zugeordnet: E1/, /Noah Keller/, /Kader in F1 verfallen/, /bleiben im Verein/);
      await gut(v, "verein_spieler_zuordnen", { team_id: e1, spieler_ids: [noah] });
      const k = await schlecht(v, "verein_spieler_aus_team_nehmen", { ...args, stand: alt }, "konflikt", /Noah Keller \(2015\) bleibt zugeordnet: E1, G1/);
      const r = await gut(v, "verein_spieler_aus_team_nehmen", { ...args, spieler_ids: [noah, lena], stand: standAus(k.hinweis) });
      assert.equal(r.spieler.length, 2);
      assert.equal((await gut(v, "verein_abrufen")).verwaltungsangaben.teams.find((x: { id: string }) => x.id === f1).spieler, 0);

      await schlecht(t, "verein_spieler_loeschen", { spieler_id: noah }, "keine_rechte");
      const s1 = await frage(v, "verein_spieler_loeschen", { spieler_id: noah }, /Noah Keller \(2015\)/, /E1/, /nicht rückgängig/);
      await schlecht(v, "verein_spieler_loeschen", { spieler_id: mia, stand: s1 }, "konflikt", /Mia/);
      assert.deepEqual((await gut(v, "verein_spieler_loeschen", { spieler_id: noah, stand: s1 })).geloescht, "Noah Keller");
      await schlecht(v, "verein_spieler_loeschen", { spieler_id: noah }, "nicht_gefunden");
    });

    await pruefe("#752 AK 8, 9, PC 5: privater Link — abrufen, erneuern mit Bestätigung, zugestellt", async () => {
      await schlecht(t, "verein_spieler_link_abrufen", { spieler_id: mia }, "keine_rechte");
      const a = await gut(v, "verein_spieler_link_abrufen", { spieler_id: mia });
      assert.match(a.url, /^http:\/\/localhost:3000\/abmelden\//);
      const z = await gut(v, "verein_spieler_link_zugestellt", { spieler_id: mia, zugestellt: true });
      assert.deepEqual([z.link_stand, z.geaendert], ["zugestellt", true]);
      const stand = await frage(v, "verein_spieler_link_erneuern", { spieler_id: mia }, /Mia Weber/, /G1/);
      assert.equal((await gut(v, "verein_spieler_link_abrufen", { spieler_id: mia })).url, a.url);
      const n = await gut(v, "verein_spieler_link_erneuern", { spieler_id: mia, stand });
      assert.notEqual(n.url, a.url);
      const nachher = await gut(v, "verein_spieler_link_abrufen", { spieler_id: mia });
      assert.deepEqual([nachher.url, nachher.link_stand], [n.url, "offen"]);
    });

    // ── Story 4 (#753) ──────────────────────────────────────────────────────
    await pruefe("#753: Team anlegen, umbenennen, auflösen mit Zahlen und Bestätigung", async () => {
      await schlecht(t, "verein_team_anlegen", { name: "D9" }, "keine_rechte");
      await schlecht(v, "verein_team_anlegen", { name: "f1" }, "regel");
      await schlecht(v, "verein_team_anlegen", { name: "  " }, "eingabe");
      const n = await gut(v, "verein_team_anlegen", { name: "D9" });
      assert.deepEqual((await gut(v, "verein_abrufen")).verwaltungsangaben.teams.find((x: { id: string }) => x.id === n.team_id).trainer, []);
      await schlecht(t, "verein_team_umbenennen", { team_id: n.team_id, name: "D7" }, "keine_rechte");
      assert.equal((await gut(v, "verein_team_umbenennen", { team_id: n.team_id, name: "D7" })).name, "D7");
      await schlecht(v, "verein_team_umbenennen", { team_id: fremdTeam, name: "D1" }, "nicht_gefunden");
      await gut(v, "verein_spieler_zuordnen", { team_id: n.team_id, spieler_ids: [mia] });
      const s1 = await frage(v, "verein_team_aufloesen", { team_id: n.team_id }, /«D7»/, /0 Trainings, 0 Termine, 0 Spiele, 0 Kader und 1 Zuordnung/, /bleiben samt privatem Link im Verein/, /nicht wiederherstellen/);
      await gut(v, "verein_team_umbenennen", { team_id: n.team_id, name: "D8" });
      const k = await schlecht(v, "verein_team_aufloesen", { team_id: n.team_id, stand: s1 }, "konflikt", /«D8»/);
      assert.deepEqual(await gut(v, "verein_team_aufloesen", { team_id: n.team_id, stand: standAus(k.hinweis) }), { aufgeloest: "D8", spieler_bleiben: 1 });
      assert.equal((await gut(v, "verein_spieler_suchen", { suche: "Mia" })).treffer, 1);
    });

    // ── Story 5 (#754) ──────────────────────────────────────────────────────
    await pruefe("#754: Trainer:innen aufnehmen und entfernen — mit Bestätigung, auch sich selbst", async () => {
      await schlecht(t, "verein_trainer_aufnehmen", { team_id: e1, email: ohne.email }, "keine_rechte");
      await schlecht(v, "verein_trainer_aufnehmen", { team_id: f1, email: t.email }, "regel", "Diese Person ist bereits im Team.");
      await schlecht(v, "verein_trainer_aufnehmen", { team_id: f1, email: fremd.email }, "regel", /gehört schon einem Verein an/);
      const args = { team_id: e1, email: ohne.email };
      const s1 = await frage(v, "verein_trainer_aufnehmen", args, /Otto Ohne/, /Team E1/, /gehört damit zum Verein «KI-Verein»/, /privatem Link/);
      await schlecht(ohne, "verein_abrufen", {}, "nicht_gefunden");
      assert.equal((await gut(v, "verein_trainer_aufnehmen", { ...args, stand: s1 })).anzeigename, "Otto Ohne");
      assert.deepEqual((await gut(ohne, "verein_abrufen")).teams.filter((x: { mitglied: boolean }) => x.mitglied).map((x: { name: string }) => x.name), ["E1"]);
      const s2 = await frage(v, "verein_trainer_aufnehmen", { team_id: e1 }, /Dich selbst \(Vera Verwaltung\)/);
      await gut(v, "verein_trainer_aufnehmen", { team_id: e1, stand: s2 });
      await schlecht(v, "verein_trainer_aufnehmen", { team_id: e1 }, "regel", /schon Trainer:in/);
      const s3 = await frage(v, "verein_trainer_entfernen", { team_id: e1, user_id: v.id }, /Dich selbst/, /behält die Vereinsverwaltung/);
      await gut(v, "verein_trainer_entfernen", { team_id: e1, user_id: v.id, stand: s3 });
      const s4 = await frage(v, "verein_trainer_entfernen", { team_id: e1, user_id: ohne.id }, /Otto Ohne/, /nicht mehr an/, /keine Trainer:in mehr/);
      await gut(v, "verein_trainer_entfernen", { team_id: e1, user_id: ohne.id, stand: s4 });
      await schlecht(ohne, "verein_abrufen", {}, "nicht_gefunden");
      await schlecht(v, "verein_trainer_entfernen", { team_id: e1, user_id: ohne.id }, "nicht_gefunden");
    });

    await pruefe("#754: Vereinsverwaltung aufnehmen, entfernen (nie die letzte) und Verein umbenennen", async () => {
      await schlecht(t, "verein_verwaltung_aufnehmen", { email: t.email }, "keine_rechte");
      await schlecht(v, "verein_verwaltung_aufnehmen", { email: v.email }, "regel", /schon zur Vereinsverwaltung/);
      await schlecht(v, "verein_verwaltung_entfernen", { user_id: v.id }, "regel");
      const s1 = await frage(v, "verein_verwaltung_aufnehmen", { email: t.email }, /Tim Trainer/, /verwaltet Teams, Spieler:innen und den Verein mit/);
      await gut(v, "verein_verwaltung_aufnehmen", { email: t.email, stand: s1 });
      const s2 = await frage(t, "verein_verwaltung_entfernen", { user_id: t.id }, /Dich selbst/, /das Team F1/);
      await gut(t, "verein_verwaltung_entfernen", { user_id: t.id, stand: s2 });
      assert.equal((await gut(t, "verein_abrufen")).ist_verwaltung, false);
      await schlecht(t, "verein_umbenennen", { name: "Neu" }, "keine_rechte");
      assert.equal((await gut(v, "verein_umbenennen", { name: "KI-Verein neu" })).name, "KI-Verein neu");
    });

    void randomUUID;
  } finally {
    for (const id of vereine) {
      await admin.from("teams").delete().eq("verein_id", id);
      await admin.from("spieler").delete().eq("verein_id", id);
      const r = await admin.from("vereine").delete().eq("id", id);
      if (r.error) console.error(`[aufräumen] Verein: ${r.error.message}`);
    }
    for (const id of konten) {
      const r = await admin.auth.admin.deleteUser(id);
      if (r.error) console.error(`[aufräumen] Konto: ${r.error.message}`);
    }
  }
  console.log(`\n${gelaufen} Prüfungen bestanden.`);
}

lauf().catch((e) => {
  console.error(e);
  process.exit(1);
});

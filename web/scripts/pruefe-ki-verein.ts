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
import { randomBytes } from "node:crypto";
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
      http: { authInfo: { token: k.token, clientId: "ki-verein", scopes: [], extra: { userId: k.id, origin: "http://localhost:3000", zugestimmt: true } } },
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
      // Inzwischen kam eine weitere Ähnliche zu einem mit «andere» festgelegten Eintrag dazu: nichts übernommen, sie steht da.
      const maya = await spieler("Maya", "Weber", 2016, null, []);
      const aehnlicher = await gut(v, "verein_spielerliste_uebernehmen", { ...wahl, stand: q.stand });
      assert.deepEqual([aehnlicher.uebernommen, aehnlicher.pruefung.neu.length], [false, 3]);
      assert.deepEqual(aehnlicher.pruefung.als_andere.map((x: { eintrag: number; bestehende: { spieler_id: string }[] }) => [x.eintrag, x.bestehende.map((b) => b.spieler_id).sort()]), [[3, [mia, maya].sort()]]);
      for (const text of [aehnlicher.hinweis, aehnlicher.pruefung.naechster_schritt]) assert.match(text, /«als_andere» die Bestehenden und frag nach/);
      await admin.from("spieler").delete().eq("id", maya);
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
      // Der gebrauchte «stand» erneuert nicht nochmals: Der Link ist jetzt ein anderer.
      const nochmals = await schlecht(v, "verein_spieler_link_erneuern", { spieler_id: mia, stand }, "konflikt");
      assert.ok(!JSON.stringify(nochmals).includes(n.url.split("/").pop()));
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
      const s1 = await frage(v, "verein_team_aufloesen", { team_id: n.team_id }, /«D7»/, /0 Team-Trainings, 0 Trainingstermine, 0 Spiele, 0 Kader und 1 Zuordnung/, /bleiben samt privatem Link im Verein/, /nicht wiederherstellen/);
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
      const s2 = await frage(v, "verein_trainer_aufnehmen", { team_id: e1 }, /Die Person selbst \(Vera Verwaltung\)/);
      await gut(v, "verein_trainer_aufnehmen", { team_id: e1, stand: s2 });
      await schlecht(v, "verein_trainer_aufnehmen", { team_id: e1 }, "regel", /schon Trainer:in/);
      const s3 = await frage(v, "verein_trainer_entfernen", { team_id: e1, user_id: v.id }, /Die Person selbst/, /behält die Vereinsverwaltung/);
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
      const s2 = await frage(t, "verein_verwaltung_entfernen", { user_id: t.id }, /Die Person selbst/, /das Team F1/);
      await gut(t, "verein_verwaltung_entfernen", { user_id: t.id, stand: s2 });
      assert.equal((await gut(t, "verein_abrufen")).ist_verwaltung, false);
      await schlecht(t, "verein_umbenennen", { name: "Neu" }, "keine_rechte");
      assert.equal((await gut(v, "verein_umbenennen", { name: "KI-Verein neu" })).name, "KI-Verein neu");
    });

    // ── Stories 6 bis 8 (#755–#757): eigener Verein mit bekannter Besetzung ───
    const [pv, pt, pb] = await Promise.all([konto("Paula Verwaltung"), konto("Theo Trainer"), konto("Bea Bearbeitung")]);
    const pvid = await verein("KI-Planungsverein", pv);
    const c = await team("C", pvid);
    const d = await team("Da", pvid);
    for (const [team_id, user_id] of [[c, pt.id], [d, pb.id]]) assert.equal((await admin.from("team_members").insert({ team_id, user_id })).error, null);
    const cSpieler: string[] = [];
    for (const [vor, j] of [["Ada", 2013], ["Ben", 2013], ["Cem", 2014], ["Dea", 2014]] as const) cSpieler.push(await spieler(vor, "Test", j, null, [c], pvid));
    const [ada, ben, cem, dea] = cSpieler.map((id) => `s:${id}`);
    const eli = `s:${await spieler("Eli", "Test", 2016, null, [d], pvid)}`;
    const frei = `s:${await spieler("Frei", "Test", 2015, null, [], pvid)}`;
    type P = { person_id: string; name: string; status?: string[]; auch_geplant_in?: string[]; jahrgang_passt_nicht?: true; heute?: string[]; email?: string };
    type T = { id: string; name: string; kategorie: string | null; jahrgaenge: number[]; spieler: P[]; trainer: P[]; kader: { id: string; name: string; person_ids: string[] }[] };
    const lies = async (k: Konto, option_id: string) => {
      const o = await gut(k, "planung_option_abrufen", { option_id });
      return { ...o, team: (name: string): T => o.teams.find((x: T) => x.name === name) ?? assert.fail(`Team ${name} fehlt`) } as {
        option: { name: string; freigegeben?: boolean }; teams: T[]; in_keinem_team: { spieler: P[]; trainer: P[] }; nicht_geplante_teams: { name: string }[]; team: (n: string) => T;
      };
    };
    let optA = "";
    const heuteStand = async () => {
      const [ts, tm, te, ka] = await Promise.all([
        admin.from("team_spieler").select("team_id, spieler_id").eq("verein_id", pvid).order("team_id").order("spieler_id"),
        admin.from("team_members").select("team_id, user_id").in("team_id", [c, d]).order("user_id"),
        admin.from("teams").select("id, name").eq("verein_id", pvid).order("id"),
        admin.from("kader").select("id, name").in("team_id", [c, d]).order("id"),
      ]);
      return JSON.stringify([ts.data, tm.data, te.data, ka.data]);
    };
    const vorPlanung = await heuteStand();

    await pruefe("#756 AK 1, 2, 9; #755 AK 1, 8: Planung beginnen, ohne freigegebene Option dieselbe Auskunft wie ohne Planung", async () => {
      const ohnePlanung = await gut(pt, "planung_abrufen");
      assert.equal(ohnePlanung.planung, null);
      const leer = await gut(pv, "planung_abrufen");
      assert.match(leer.hinweis, /planung_anlegen/);
      await schlecht(pt, "planung_anlegen", { saison: 2027 }, "keine_rechte");
      await schlecht(pv, "planung_anlegen", { saison: 1999 }, "regel", /Möglich sind/);
      optA = (await gut(pv, "planung_anlegen", { saison: 2027 })).option_id;
      await schlecht(pv, "planung_anlegen", { saison: 2027 }, "regel", "Der Verein hat schon eine Planung.");
      assert.deepEqual(await gut(pt, "planung_abrufen"), ohnePlanung, "Trainer:innen erfahren nichts von der Planung");
      await schlecht(pt, "planung_option_abrufen", { option_id: optA }, "nicht_gefunden", ohnePlanung.hinweis);
      await schlecht(pt, "planung_option_anlegen", { name: "X" }, "keine_rechte");
      const p = await gut(pv, "planung_abrufen");
      assert.deepEqual([p.rolle, p.planung.saison, p.planung.optionen, p.planung.bearbeitende], ["verwaltung", "2027/28", [{ id: optA, name: "Option A", freigegeben: false, teams: 2 }], []]);
      await schlecht(v, "planung_option_abrufen", { option_id: optA }, "nicht_gefunden");
      await schlecht(ohne, "planung_abrufen", {}, "nicht_gefunden");
    });

    await pruefe("#757 AK 1; #755 AK 4, 6, 7: Bearbeitende bestimmen — sie sehen alle Optionen, aber keine Adressen", async () => {
      await schlecht(pt, "planung_bearbeitende_setzen", { user_id: pb.id, bearbeitet: true }, "keine_rechte");
      await schlecht(pv, "planung_bearbeitende_setzen", { user_id: t.id, bearbeitet: true }, "nicht_gefunden");
      await schlecht(pv, "planung_bearbeitende_setzen", { user_id: pv.id, bearbeitet: true }, "regel");
      await gut(pv, "planung_bearbeitende_setzen", { user_id: pb.id, bearbeitet: true });
      assert.deepEqual((await gut(pv, "planung_abrufen")).planung.bearbeitende, [{ user_id: pb.id, name: "Bea Bearbeitung", email: pb.email }]);
      const b = await gut(pb, "planung_abrufen");
      assert.deepEqual([b.rolle, b.planung.optionen[0].freigegeben, "bearbeitende" in b.planung], ["bearbeitung", false, false]);
      assert.ok(!JSON.stringify(await lies(pb, optA)).includes("@"));
      assert.equal((await lies(pv, optA)).team("C").trainer[0].email, pt.email);
      await schlecht(pb, "planung_option_freigeben", { option_id: optA, freigegeben: true }, "keine_rechte");
      await schlecht(pb, "planung_uebernahme_pruefen", { option_id: optA }, "keine_rechte");
      await schlecht(pb, "planung_loeschen", {}, "keine_rechte");
    });

    await pruefe("#756 AK 3, 5–7, 9; #755 AK 2, 3: Teams, Personen, Kader und Platzhalter bearbeiten", async () => {
      const c1 = (await lies(pb, optA)).team("C");
      const d1 = (await lies(pb, optA)).team("Da");
      await gut(pb, "planung_team_aendern", { geplantes_team_id: c1.id, kategorie: "C" });
      await schlecht(pb, "planung_team_aendern", { geplantes_team_id: d1.id, name: "c" }, "regel", /schon ein anderes Team/);
      const neu = await gut(pb, "planung_team_anlegen", { option_id: optA, name: "Ea", kategorie: "E" });
      await schlecht(pb, "planung_team_anlegen", { option_id: optA, team_id: c }, "regel", "Dieses Team ist schon in der Option.");
      await schlecht(pb, "planung_team_anlegen", { option_id: optA }, "eingabe");
      await gut(pb, "planung_team_aendern", { geplantes_team_id: neu.geplantes_team_id, position: 1 });
      assert.equal((await lies(pb, optA)).teams[0].name, "Ea");

      const setze = (aktion: string, personen: unknown[], mehr = {}) => ({ option_id: optA, aktion, personen, ...mehr });
      const ids = (x: P[]) => x.map((p) => p.person_id).sort();
      // Alle gemeinsam oder niemand.
      await schlecht(pb, "planung_besetzung_aendern", setze("zuteilen", [{ person_id: frei }, { person_id: `s:${xaver}` }], { ziel_team_id: d1.id }), "nicht_gefunden");
      assert.deepEqual(ids((await lies(pb, optA)).team("Da").spieler), [eli]);
      await schlecht(pt, "planung_besetzung_aendern", setze("zuteilen", [{ person_id: frei }], { ziel_team_id: d1.id }), "keine_rechte");
      const z = await gut(pb, "planung_besetzung_aendern", setze("verschieben", [{ person_id: cem }, { person_id: frei }], { ziel_team_id: d1.id }));
      assert.deepEqual([z.geaendert, z.personen.map((p: { teams: { name: string }[] }) => p.teams.map((x) => x.name))], [true, [["Da"], ["Da"]]]);
      const dazu = await gut(pb, "planung_besetzung_aendern", setze("zuteilen", [{ person_id: eli }], { ziel_team_id: neu.geplantes_team_id }));
      assert.deepEqual(dazu.personen[0].teams.map((x: { name: string }) => x.name), ["Ea", "Da"]);
      assert.equal((await gut(pb, "planung_besetzung_aendern", setze("zuteilen", [{ person_id: eli }], { ziel_team_id: neu.geplantes_team_id }))).geaendert, false);
      await schlecht(pb, "planung_besetzung_aendern", setze("herausnehmen", [{ person_id: eli }]), "regel", /mehreren geplanten Teams: Ea und Da/);
      await gut(pb, "planung_besetzung_aendern", setze("herausnehmen", [{ person_id: eli, von_team_id: neu.geplantes_team_id }]));
      const falsch = await gut(pb, "planung_besetzung_aendern", setze("zuteilen", [{ person_id: eli }], { ziel_team_id: c1.id }));
      assert.deepEqual(falsch.jahrgang_passt_nicht, ["Eli Test (2016)"]);
      const eliC = (await lies(pb, optA)).team("C").spieler.find((p) => p.person_id === eli)!;
      assert.deepEqual([eliC.jahrgang_passt_nicht, eliC.auch_geplant_in, eliC.heute], [true, ["Da"], ["Da"]]);
      await gut(pb, "planung_besetzung_aendern", setze("herausnehmen", [{ person_id: eli, von_team_id: c1.id }]));

      const blau = (await gut(pb, "planung_kader_anlegen", { geplantes_team_id: c1.id, name: "Blau" })).kader_id;
      const rot = (await gut(pb, "planung_kader_anlegen", { geplantes_team_id: c1.id, name: "Rot" })).kader_id;
      await schlecht(pb, "planung_kader_anlegen", { geplantes_team_id: c1.id, name: "blau" }, "regel", /anderer Kader/);
      await gut(pb, "planung_kader_umbenennen", { kader_id: rot, name: "Grün" });
      await gut(pb, "planung_besetzung_aendern", setze("zuteilen", [{ person_id: ada }, { person_id: ben }], { ziel_team_id: c1.id, ziel_kader_id: blau }));
      await gut(pb, "planung_besetzung_aendern", setze("verschieben", [{ person_id: ben }], { ziel_team_id: c1.id, ziel_kader_id: rot }));
      let kader = (await lies(pb, optA)).team("C").kader;
      assert.deepEqual(kader.map((k) => [k.name, k.person_ids]), [["Blau", [ada]], ["Grün", [ben]]]);
      await gut(pb, "planung_besetzung_aendern", setze("aus_kader_nehmen", [{ person_id: ben, von_kader_id: rot }]));
      kader = (await lies(pb, optA)).team("C").kader;
      assert.deepEqual(kader[1].person_ids, []);
      await schlecht(pb, "planung_besetzung_aendern", setze("zuteilen", [{ person_id: `t:${pt.id}` }], { ziel_team_id: c1.id, ziel_kader_id: blau }), "regel", /Trainer:in/);
      const im = await lies(pb, optA);
      assert.deepEqual(im.team("C").spieler.map((p) => p.name), ["Ada Test", "Ben Test", "Dea Test"], "aus dem Kader, nicht aus dem Team");

      const s1 = (await gut(pb, "planung_platzhalter_anlegen", { art: "spieler", bezeichnung: "Neuer Goalie", jahrgang: 2013 })).person_id;
      const t1 = (await gut(pb, "planung_platzhalter_anlegen", { art: "trainer", bezeichnung: "Trainer:in E" })).person_id;
      await schlecht(pb, "planung_platzhalter_anlegen", { art: "trainer", bezeichnung: "X", jahrgang: 2000 }, "regel");
      await gut(pb, "planung_platzhalter_aendern", { person_id: s1, jahrgang: 2014 });
      await schlecht(pb, "planung_platzhalter_aendern", { person_id: ada, bezeichnung: "X" }, "nicht_gefunden");
      await gut(pb, "planung_besetzung_aendern", setze("zuteilen", [{ person_id: s1 }], { ziel_team_id: c1.id }));
      await gut(pb, "planung_hoert_auf_setzen", { person_id: dea, hoert_auf: true });
      await schlecht(pb, "planung_hoert_auf_setzen", { person_id: t1, hoert_auf: true }, "regel");
      const l = await lies(pb, optA);
      assert.deepEqual(l.team("C").spieler.map((p) => [p.name, p.status]), [["Ada Test", undefined], ["Ben Test", undefined], ["Dea Test", ["hoert_auf"]], ["Neuer Goalie", ["nicht_erfasst"]]]);
      assert.deepEqual(l.in_keinem_team.trainer.map((p) => [p.name, p.status]), [["Paula Verwaltung", undefined], ["Trainer:in E", ["vakant"]]]);
    });

    await pruefe("#756 AK 2, 4, 8; #755 AK 5: Optionen kopieren, vergleichen, gemeinsam entfernen und löschen — je mit Bestätigung", async () => {
      await schlecht(pb, "planung_option_loeschen", { option_id: optA }, "regel", /letzte Option/);
      const b = (await gut(pb, "planung_option_anlegen", { name: "Option B", von_option_id: optA })).option_id;
      await schlecht(pb, "planung_option_anlegen", { name: "option b" }, "regel");
      const eb = (await lies(pb, b)).team("Ea");
      const cb = (await lies(pb, b)).team("C");
      const gleich = await gut(pb, "planung_optionen_vergleichen", { option_a_id: optA, option_b_id: b });
      assert.deepEqual([gleich.unterschiede, gleich.gleiche_teams], [[], ["Ea", "Da", "C"]]);
      const args = { geplante_team_ids: [eb.id], kader_ids: [cb.kader[1].id] };
      await schlecht(pt, "planung_entfernen", args, "keine_rechte");
      await gut(pb, "planung_besetzung_aendern", { option_id: b, aktion: "zuteilen", personen: [{ person_id: ada }], ziel_team_id: eb.id });
      const stand = await frage(pb, "planung_entfernen", args, /Ea aus Option B/, /Kader Grün in C \(Option B\)/);
      await schlecht(pb, "planung_entfernen", { ...args, kader_ids: [cb.kader[0].id], stand }, "konflikt");
      // Ein Tausch bei gleicher Anzahl: Das alte Ja gilt nicht mehr.
      const andere = cb.spieler.find((x: { person_id: string }) => x.person_id !== ada)!.person_id;
      await gut(pb, "planung_besetzung_aendern", { option_id: b, aktion: "herausnehmen", personen: [{ person_id: ada, von_team_id: eb.id }] });
      await gut(pb, "planung_besetzung_aendern", { option_id: b, aktion: "zuteilen", personen: [{ person_id: andere }], ziel_team_id: eb.id });
      await schlecht(pb, "planung_entfernen", { ...args, stand }, "konflikt", /1 Spieler:in, 0 Trainer:innen/);
      assert.equal((await gut(pb, "planung_entfernen", { ...args, stand: await frage(pb, "planung_entfernen", args) })).entfernt.length, 2);
      await gut(pb, "planung_besetzung_aendern", { option_id: b, aktion: "verschieben", personen: [{ person_id: ada }], ziel_team_id: (await lies(pb, b)).team("Da").id });
      const u = await gut(pb, "planung_optionen_vergleichen", { option_a_id: optA, option_b_id: b });
      assert.deepEqual(u.unterschiede.map((x: { team: string; nur_in: string | null; spieler: unknown }) => [x.team, x.nur_in, x.spieler]), [
        ["Ea", "a", { nur_in_a: [], nur_in_b: [] }],
        ["Da", null, { nur_in_a: [], nur_in_b: ["Ada Test (2013)"] }],
        ["C", null, { nur_in_a: ["Ada Test (2013)"], nur_in_b: [] }],
      ]);
      await gut(pb, "planung_option_umbenennen", { option_id: b, name: "Variante" });
      const alt = await frage(pb, "planung_option_loeschen", { option_id: b }, /Variante löschen\?/);
      await gut(pb, "planung_besetzung_aendern", { option_id: b, aktion: "herausnehmen", personen: [{ person_id: ada }] });
      const s2 = standAus((await schlecht(pb, "planung_option_loeschen", { option_id: b, stand: alt }, "konflikt")).hinweis);
      await gut(pb, "planung_option_loeschen", { option_id: b, stand: s2 });
      await schlecht(pb, "planung_option_abrufen", { option_id: b }, "nicht_gefunden");
      const leer = (await gut(pb, "planung_option_anlegen", { name: "Leer", team_ids: [] })).option_id;
      assert.equal((await gut(pb, "planung_heutigen_stand_holen", { option_id: leer })).teams, 2);
      await schlecht(pb, "planung_heutigen_stand_holen", { option_id: leer }, "regel");
      const s3 = await frage(pb, "planung_option_loeschen", { option_id: leer });
      await gut(pb, "planung_option_loeschen", { option_id: leer, stand: s3 });
      assert.equal((await gut(pb, "planung_saison_setzen", { saison: 2028 })).saison, "2028/29");
      await gut(pb, "planung_saison_setzen", { saison: 2027 });
      assert.equal(await heuteStand(), vorPlanung, "PC 1: das Bearbeiten ändert nichts an den heutigen Teams");
    });

    await pruefe("#757 AK 2, 3; #755 AK 1: freigeben nur mit Bestätigung, zurücknehmen ohne", async () => {
      const args = { option_id: optA, freigegeben: true };
      const stand = await frage(pv, "planung_option_freigeben", args, /Option A freigeben\?/, /alle Trainer:innen des Vereins/, /wer im Verein aufhört/);
      assert.equal((await gut(pt, "planung_abrufen")).planung, null);
      const da = (await lies(pv, optA)).team("Da");
      const raus = { option_id: optA, personen: [{ person_id: da.spieler[0].person_id, von_team_id: da.id }] };
      await gut(pv, "planung_besetzung_aendern", { ...raus, aktion: "herausnehmen" });
      const neu = await schlecht(pv, "planung_option_freigeben", { ...args, stand }, "konflikt");
      await gut(pv, "planung_option_freigeben", { ...args, stand: standAus(neu.hinweis) });
      await gut(pv, "planung_besetzung_aendern", { option_id: optA, aktion: "zuteilen", personen: [{ person_id: da.spieler[0].person_id }], ziel_team_id: da.id });
      const o = await gut(pt, "planung_abrufen");
      assert.deepEqual([o.rolle, o.planung.optionen], ["ansicht", [{ id: optA, name: "Option A", teams: 3 }]]);
      assert.ok(!JSON.stringify(await lies(pt, optA)).includes("@"));
      await schlecht(pt, "planung_option_umbenennen", { option_id: optA, name: "X" }, "keine_rechte");
      assert.equal((await gut(pv, "planung_option_freigeben", { option_id: optA, freigegeben: false })).geaendert, true);
      assert.equal((await gut(pt, "planung_abrufen")).planung, null);
    });

    await pruefe("#757 AK 4–6, PC 1–3: übernehmen — Hindernis, Folgen, geänderte Lage, Wirkung", async () => {
      const args = { option_id: optA };
      const l = await lies(pv, optA);
      const leer = (await gut(pv, "planung_option_anlegen", { name: "Leer", team_ids: [] })).option_id;
      const h = await gut(pv, "planung_uebernahme_pruefen", { option_id: leer });
      assert.deepEqual([h.stand, h.hindernisse], [null, ["Die Option hat keine geplanten Teams."]]);
      await schlecht(pv, "planung_option_uebernehmen", args, "regel");
      const p = await gut(pv, "planung_uebernahme_pruefen", args);
      assert.deepEqual([p.schon_uebernommen, p.hindernisse], [false, []]);
      type F = { team: string; neu: boolean; aenderungen: string[]; bleiben: string[]; nicht_uebernommen: string[]; ausserhalb_geaendert: string[] };
      const folge = (x: { teams: F[] }, name: string) => x.teams.find((y) => y.team === name)!;
      assert.equal(folge(p, "Ea").neu, true);
      assert.deepEqual(folge(p, "C").nicht_uebernommen, ["Neuer Goalie (nicht erfasst)", "Dea Test (hört auf)"]);
      assert.deepEqual(folge(p, "C").bleiben, ["Spieler:innen: Ada Test (2013), Ben Test (2013)", "Trainer:innen: Theo Trainer"]);
      assert.ok(folge(p, "C").aenderungen.includes("Spieler:innen weg: Cem Test (2014), Dea Test (2014)"), JSON.stringify(folge(p, "C")));
      assert.deepEqual(folge(p, "Da").aenderungen, ["Spieler:innen dazu: Cem Test (2014), Frei Test (2015)"]);
      await schlecht(pt, "planung_option_uebernehmen", { ...args, stand: p.stand }, "keine_rechte");
      // Ausserhalb der Planung geändert: nichts übernommen, neue Folgen.
      await spieler("Gil", "Test", 2016, null, [d], pvid);
      const vorher = await heuteStand();
      const alt = await gut(pv, "planung_option_uebernehmen", { ...args, stand: p.stand });
      assert.equal(alt.uebernommen, false);
      assert.deepEqual(folge(alt.pruefung, "Da").ausserhalb_geaendert, ["Spieler:innen dazu: Gil Test (2016)"]);
      assert.equal(await heuteStand(), vorher);
      const u = await gut(pv, "planung_option_uebernehmen", { ...args, stand: alt.pruefung.stand });
      assert.deepEqual([u.uebernommen, u.pruefung], [true, null]);
      const nachher = await gut(pv, "planung_uebernahme_pruefen", args);
      assert.deepEqual([nachher.schon_uebernommen, nachher.stand], [true, null]);
      const da = (await gut(pv, "verein_abrufen")).verwaltungsangaben.teams.find((x: { name: string }) => x.name === "Da");
      assert.equal(da.spieler, l.team("Da").spieler.length);

      const s4 = await frage(pv, "planung_loeschen", {}, /Alle 2 Optionen \(Option A und Leer\)/);
      await gut(pv, "planung_team_anlegen", { option_id: leer, name: "Nachzügler" });
      const s5 = standAus((await schlecht(pv, "planung_loeschen", { stand: s4 }, "konflikt")).hinweis);
      await gut(pv, "planung_loeschen", { stand: s5 });
      assert.equal((await gut(pv, "planung_abrufen")).planung, null);
      await schlecht(pv, "planung_option_anlegen", { name: "X" }, "nicht_gefunden", /noch keine Kaderplanung/);
    });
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

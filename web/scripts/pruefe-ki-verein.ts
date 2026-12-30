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

    void [noah, mia, xaver, frage, randomUUID];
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

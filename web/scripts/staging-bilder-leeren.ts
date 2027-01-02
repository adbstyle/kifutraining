// Löscht alle Dateien im Bucket «exercise-images» der Testumgebung. Teil von
// .github/workflows/seed-staging.yml (Schalter «leeren»).
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (Staging). Das Skript
// läuft nur gegen das feste Staging-Projekt.
import { createClient } from "@supabase/supabase-js";

const STAGING_URL = "https://lcxxfugtuazsqcahrqou.supabase.co";
const BUCKET = "exercise-images";

const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url !== STAGING_URL || !key) {
  console.error(`SUPABASE_URL muss ${STAGING_URL} sein und SUPABASE_SERVICE_ROLE_KEY gesetzt. Abbruch.`);
  process.exit(1);
}

const bucket = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }).storage.from(BUCKET);

/** Alle Pfade im Bucket: list() ist nicht rekursiv, Einträge ohne id sind Ordner. */
async function pfade(ordner = ""): Promise<string[]> {
  const gefunden: string[] = [];
  for (let offset = 0; ; ) {
    const { data, error } = await bucket.list(ordner, { limit: 1000, offset });
    if (error) throw new Error(`Auflisten von '${ordner}' fehlgeschlagen: ${error.message}`);
    if (data.length === 0) return gefunden;
    for (const eintrag of data) {
      const pfad = ordner ? `${ordner}/${eintrag.name}` : eintrag.name;
      gefunden.push(...(eintrag.id ? [pfad] : await pfade(pfad)));
    }
    offset += data.length;
  }
}

async function main() {
  const alle = await pfade();
  for (let i = 0; i < alle.length; i += 100) {
    const { error } = await bucket.remove(alle.slice(i, i + 100));
    if (error) throw new Error(`Löschen fehlgeschlagen: ${error.message}`);
  }
  const rest = await pfade();
  if (rest.length > 0) throw new Error(`${rest.length} Dateien sind noch da.`);
  console.log(`${alle.length} Dateien gelöscht.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

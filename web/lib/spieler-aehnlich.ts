// Ähnlich geschriebene Namen im Spielerbestand (Epic #747, Stories #751 AK 4
// und #752 AK 4): der Hinweis, dass eine neue Spieler:in vielleicht schon im
// Verein geführt wird, etwa «Lena Mueller» neben «Lena Müller». Nur ein
// Hinweis — ob es dieselbe ist, legt die Person fest. Was GLEICH ist,
// entscheidet allein die Datenebene (`spieler_text_schluessel`).
//
// REIN: keine Server-Importe — `check:kern` lädt diese Datei mit tsx.
import { bereinigeName } from "@/lib/spieler";

type Name = { vorname: string; nachname: string; jahrgang: number };

/** TS-Zwilling von `spieler_text_schluessel`: gleicher Schlüssel, gleiche
 *  Angabe. Nur um eine exakt Gleiche nicht zusätzlich als «ähnlich» zu nennen. */
function schluessel(s: string): string {
  return bereinigeName(s)
    .replace(/[’‘ʼ´′`]/g, "'")
    .replace(/[-‐‑‒–—−]/g, " ")
    .replace(/ +/g, " ")
    .trim()
    .toLowerCase();
}

export function gleicheAngaben(a: Name, b: Name): boolean {
  return a.jahrgang === b.jahrgang && schluessel(a.vorname) === schluessel(b.vorname) && schluessel(a.nachname) === schluessel(b.nachname);
}

/** Die Wörter eines Namensteils ohne Akzente; ue/oe/ae zählen wie ü/ö/ä. */
function woerter(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/([aou])e/g, "$1")
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
}

/** Editierdistanz (Levenshtein) zweier Wörter. */
function abstand(a: string, b: string): number {
  let zeile = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const neu = [i];
    for (let j = 1; j <= b.length; j++)
      neu[j] = Math.min(zeile[j] + 1, neu[j - 1] + 1, zeile[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    zeile = neu;
  }
  return zeile[b.length];
}

/** Zwei Vor- bzw. Nachnamen: gleich geschrieben, ein Tippfehler auseinander
 *  (zwei bei mehr als fünf Buchstaben), abgekürzt («Alex»/«Alexander») oder
 *  einer trägt einen Namen mehr («Anna»/«Anna Lena»). */
function teilAehnlich(a: string[], b: string[]): boolean {
  const x = a.join("");
  const y = b.join("");
  if (!x || !y) return false;
  if (x === y) return true;
  const [kurz, lang] = x.length <= y.length ? [x, y] : [y, x];
  if (kurz.length >= 3 && lang.startsWith(kurz)) return true;
  const [wenige, viele] = a.length <= b.length ? [a, b] : [b, a];
  if (wenige.join("").length >= 3 && wenige.every((w) => viele.includes(w))) return true;
  return abstand(x, y) <= (kurz.length > 5 ? 2 : 1);
}

/** Dieselbe Spieler:in könnte gemeint sein: gleicher Jahrgang, Vor- und
 *  Nachname je ähnlich — auch vertauscht. */
export function nameAehnlich(a: Name, b: Name): boolean {
  if (a.jahrgang !== b.jahrgang) return false;
  const [av, an, bv, bn] = [a.vorname, a.nachname, b.vorname, b.nachname].map(woerter);
  return (teilAehnlich(av, bv) && teilAehnlich(an, bn)) || (teilAehnlich(av, bn) && teilAehnlich(an, bv));
}

// Grenzen für die Grösse einer Anfrage am KI-Endpoint (app/api/mcp/route.ts).
// Beide liegen weit über dem grössten Aufruf, den KiFu kennt: eine
// Spielerliste mit 1000 Einträgen (`VEREIN_SPIELER_MAX`) oder ein
// Feld-Diagramm mit 300 Elementen (`MAX_ELEMENTE`).

/** Höchstens so viele Bytes je Anfrage. */
export const KI_ANFRAGE_BYTES_MAX = 1024 * 1024;

/** Höchstens so viele Listeneinträge und Felder je Werkzeugaufruf. Das SDK
 *  zählt, bevor es die Eingabe prüft. `mcp-handler` reicht die Option durch,
 *  sein Typ kennt sie noch nicht — darum als Objekt zum Aufspreizen.
 *  `check:ki-zugang` prüft die Wirkung am echten Handler. */
export const KI_EINGABE_GRENZE = { maxToolInputElements: 20_000 };

/**
 * Weist eine zu grosse Anfrage ab, bevor sie jemand als JSON liest. Gezählt
 * wird der Inhalt, nicht nur die angekündigte Länge.
 */
export async function groessenAbweisung(req: Request): Promise<Response | null> {
  if (req.method !== "POST" || !req.body) return null;
  if (Number(req.headers.get("content-length")) > KI_ANFRAGE_BYTES_MAX) return zuGross();
  const leser = req.clone().body!.getReader();
  let bytes = 0;
  for (;;) {
    const { done, value } = await leser.read();
    if (done) return null;
    bytes += value.byteLength;
    if (bytes > KI_ANFRAGE_BYTES_MAX) {
      // Nicht abwarten: Der andere Zweig des Klons bleibt ungelesen.
      void leser.cancel().catch(() => {});
      return zuGross();
    }
  }
}

function zuGross(): Response {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "Die Anfrage ist zu gross." }, id: null },
    { status: 413 },
  );
}

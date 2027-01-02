import { createMcpHandler, withMcpAuth } from "mcp-handler";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { verifiziereZugang } from "@/lib/supabase/bearer";
import { oeffentlicherOriginAus } from "@/lib/origin";
import { registriereWerkzeuge } from "@/lib/mcp/server";
import { MCP_PFAD } from "@/lib/mcp/pfad";
import { KEIN_ABO, aboAbweisung } from "@/lib/mcp/abo";
import { KI_EINGABE_GRENZE, groessenAbweisung } from "@/lib/mcp/grenzen";
import type { ZugangExtra } from "@/lib/mcp/werkzeug";
import { APP_VERSION } from "@/lib/version";

/**
 * Der KI-Endpoint (Story #142): MCP über Streamable HTTP, zustandslos.
 *
 * Ein gewöhnlicher Route Handler auf Vercel — kein eigener Prozess, kein
 * Redis, keine MCP-Session. Jeder Aufruf trägt ein OAuth-Access-Token von
 * Supabase Auth; `withMcpAuth` beantwortet fehlende oder ungültige Tokens mit
 * 401 + `WWW-Authenticate … resource_metadata=…` (RFC 9728, PC 8), worauf der
 * Client die Anmeldung startet.
 *
 * Die Token-Prüfung verweigert NUR ungültige Zugänge; warum die
 * Aufruf-Begrenzung nicht hier sitzt, steht in lib/mcp/werkzeug.ts.
 */
export const dynamic = "force-dynamic";

// Werkzeugaufrufe dauern Sekundenbruchteile. Die Grenze deckelt jede künftig
// offen gehaltene Antwort (etwa einen Abo-Stream, siehe lib/mcp/abo.ts) weit
// unter dem Projekt-Standard von 300 s.
export const maxDuration = 60;

// Kein Änderungs-Abo — warum, steht in lib/mcp/abo.ts.
const mcp = createMcpHandler((server) => registriereWerkzeuge(server), {
  serverInfo: { name: "ki-fu", version: APP_VERSION },
  ...KEIN_ABO,
  ...KI_EINGABE_GRENZE,
});
// Erst die Grösse: Auch die Abo-Abweisung liest den Inhalt.
const mcpMitGrenzen = async (req: Request) =>
  (await groessenAbweisung(req)) ?? (await aboAbweisung(req)) ?? mcp(req);

async function pruefeToken(token: string | undefined, origin: string): Promise<AuthInfo | undefined> {
  if (!token) return undefined;
  const zugang = await verifiziereZugang(token);
  if (!zugang) return undefined;
  const extra: ZugangExtra = { userId: zugang.userId, origin, zugestimmt: zugang.zugestimmt };
  return {
    token,
    clientId: zugang.clientId,
    // Supabase Auth kennt keine Scopes; die Grenze ist der Werkzeugsatz.
    scopes: [],
    expiresAt: zugang.expiresAt,
    extra,
  };
}

// Je Request gebaut, mit EINMAL berechnetem Origin: `resource_metadata` nennt
// so denselben Origin wie die Metadaten-Route und die `url`-Felder der
// Werkzeuge. mcp-handler hängt den Pfad an den Origin an.
function handler(req: Request): Promise<Response> {
  const origin = oeffentlicherOriginAus(req);
  return withMcpAuth(mcpMitGrenzen, (_req, token) => pruefeToken(token, origin), {
    required: true,
    resourceMetadataPath: `/.well-known/oauth-protected-resource${MCP_PFAD}`,
    resourceUrl: origin,
  })(req);
}

export { handler as GET, handler as POST, handler as DELETE };

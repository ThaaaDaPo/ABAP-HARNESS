// Bis 2026-12-13 standen die MCP-Server in der Datenbank (Tabelle mcp_server). Beim ersten Start danach
// schreibt die App die eigenen – nicht den eingebauten ADT-MCP – nach mcp.json und löscht die Tabelle
// (E-139). Regeln je Tool und die Zuordnung zu Agenten hängen am Schlüssel und bleiben deshalb gültig.
import type { McpArt, McpServerDaten } from "../../gemeinsam/typen.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { ergaenzeDatei } from "./mcp-datei.ts";

interface AlteZeile {
  schluessel: string;
  name: string;
  befehl: string;
  argumente: string;
  umgebung: string;
  arbeitsordner: string;
  art?: McpArt;
  url?: string;
  kopfzeilen?: string;
  eingebaut?: number;
}

export function uebernimmServerAusDatenbank(db: Datenbank, datei: string): void {
  const tabelle = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'mcp_server'`).get();
  if (!tabelle) return;

  const zeilen = db.prepare(`SELECT * FROM mcp_server ORDER BY erstellt_am`).all() as unknown as AlteZeile[];
  const eigene: McpServerDaten[] = zeilen
    .filter((z) => z.eingebaut !== 1)
    .map((z) => ({
      schluessel: z.schluessel,
      name: z.name,
      art: z.art ?? "stdio",
      befehl: z.befehl,
      argumente: JSON.parse(z.argumente),
      umgebung: JSON.parse(z.umgebung),
      arbeitsordner: z.arbeitsordner,
      url: z.url ?? "",
      kopfzeilen: JSON.parse(z.kopfzeilen ?? "{}"),
    }));
  const eingetragen = ergaenzeDatei(datei, eigene);
  // Lässt sich die Datei nicht ergänzen (kein gültiges JSON), bleibt die Tabelle für den nächsten Start.
  if (eingetragen === null) return;
  if (eingetragen.length > 0) console.log(`MCP-Server aus der Datenbank nach ${datei} übernommen: ${eingetragen.join(", ")}`);
  db.exec(`DROP TABLE mcp_server`);
}

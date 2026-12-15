// Verwaltung der MCP-Server: mcp.json speichern und einlesen, Tools auslesen, Regeln setzen.
import path from "node:path";
import type { McpServerDaten, McpUebersicht, ToolRegel, Umgebung } from "../../gemeinsam/typen.ts";
import { setzeWorkspaceEin } from "../arbeitsordner/arbeitsordner.ts";
import { holeAlleAgenten } from "../agenten/agenten-ordner.ts";
import * as regeln from "../agenten/tool-regeln.ts";
import { projektOrdner } from "../einstellungen.ts";
import { Fehler } from "../fehler.ts";
import { eingebautServer } from "../../gemeinsam/eingebaut.ts";
import { einrichtungServer } from "../../gemeinsam/einrichter.ts";
import { skriptServer } from "../instructions/skript-werkzeug.ts";
import { leseDateiText, speichereDatei } from "./mcp-datei.ts";
import { McpVerbindung, type StartAngaben } from "./mcp-verbindung.ts";
import * as liste from "./server-liste.ts";

/** Alles, was die MCP-Seite zeigt: die Datei und alle Server mit den Agenten, die sie benutzen. */
export function holeUebersicht(): McpUebersicht {
  const alleAgenten = holeAlleAgenten();
  return {
    datei: liste.mcpDatei(),
    text: leseDateiText(liste.mcpDatei()),
    meldungen: liste.holeDateiMeldungen(),
    server: liste.holeAlleServer().map((server) => ({
      ...server,
      agenten: alleAgenten.filter((a) => a.mcpServer.includes(server.schluessel)).map((a) => a.name),
    })),
  };
}

/**
 * Womit der Server gestartet bzw. wie er erreicht wird. Ohne Arbeitsordner gilt der Projektordner.
 * `workspaceOrdner`: Arbeitsordner der Aufgabe, für die der Server läuft – er ersetzt {workspace}.
 */
export function startAngaben(server: McpServerDaten, workspaceOrdner: string): StartAngaben {
  const art = server.art ?? "stdio";
  if (art !== "stdio") return { art, url: server.url ?? "", kopfzeilen: server.kopfzeilen ?? {} };
  const ein = (text: string) => setzeWorkspaceEin(text, workspaceOrdner);
  return {
    art,
    befehl: server.befehl,
    argumente: server.argumente.map(ein),
    umgebung: Object.fromEntries(Object.entries(server.umgebung).map(([name, wert]) => [name, ein(wert)])),
    arbeitsordner: path.resolve(projektOrdner, ein(server.arbeitsordner) || "."),
  };
}

/** Text aus dem Editor der MCP-Seite speichern, einlesen und die Tools geänderter Server auslesen. */
export async function speichere(text: string, workspaceOrdner: string): Promise<void> {
  speichereDatei(liste.mcpDatei(), text);
  await ladeNeu(workspaceOrdner);
}

/** mcp.json neu einlesen (auch nach Änderungen außerhalb der App) und neue oder geänderte Server auslesen. */
export async function ladeNeu(workspaceOrdner: string): Promise<void> {
  liste.ladeDatei();
  await leseVeralteteTools(workspaceOrdner);
}

/** Beim Start und nach Änderungen: Tools aller Server auslesen, die noch keinen aktuellen Stand haben. */
export async function leseVeralteteTools(workspaceOrdner: string): Promise<void> {
  const veraltet = liste.holeAlleServer().filter((s) => liste.toolsVeraltet(s));
  await Promise.all(veraltet.map((s) => leseTools(s.schluessel, workspaceOrdner)));
}

/**
 * Startet den Server kurz (bzw. verbindet sich), liest seine Tools und merkt sie sich. Fehler werden am
 * Server vermerkt. `workspaceOrdner`: Ersatz für {workspace} – beim Auslesen der gemeinsame Workspace.
 */
export async function leseTools(schluessel: string, workspaceOrdner: string): Promise<void> {
  const server = liste.holeServer(schluessel);
  if (!server) throw new Fehler(404, "Server nicht gefunden");

  let verbindung: McpVerbindung | null = null;
  try {
    verbindung = await McpVerbindung.oeffne(startAngaben(server, workspaceOrdner));
    liste.merkeTools(server, await verbindung.listeTools());
  } catch (fehler) {
    liste.merkeLeseFehler(server, (fehler as Error).message);
  } finally {
    verbindung?.schliesse();
  }
}

/**
 * Setzt die Regel eines Agenten für ein Tool oder (tool = "*") die Standardregel – im Chat oder für geplante
 * Aufgaben/Workflows (umgebung "hintergrund"). "standard" entfernt die eigene Regel; bei der Standardregel des
 * Hintergrunds heißt das „wie im Chat“.
 */
export function setzeRegel(agentId: string, server: string, tool: string, regel: ToolRegel | "standard", umgebung: Umgebung = "chat"): void {
  // „skills“ ist kein MCP-Server, sondern die Regel für skript_ausfuehren; „eingebaut“ die Werkzeuge der App,
  // „einrichtung“ die des Einrichters
  if (!liste.holeServer(server) && server !== skriptServer && server !== eingebautServer && server !== einrichtungServer) throw new Fehler(404, "Server nicht gefunden");
  if (regel === "standard") {
    if (tool === regeln.standardTool && umgebung === "chat") throw new Fehler(400, "Die Standardregel braucht einen Wert.");
    regeln.entferneRegel(agentId, server, tool, umgebung);
  } else {
    regeln.setzeRegel(agentId, server, tool, regel, umgebung);
  }
}

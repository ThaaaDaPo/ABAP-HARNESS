// Verwaltung der MCP-Server: eintragen, ändern, Tools auslesen, Regeln setzen.
import path from "node:path";
import type { McpArt, McpServer, McpServerDaten, ToolRegel } from "../../gemeinsam/typen.ts";
import { setzeWorkspaceEin } from "../arbeitsordner/arbeitsordner.ts";
import { holeAlleAgenten } from "../datenbank/agenten.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import * as gespeichert from "../datenbank/mcp-server.ts";
import * as regeln from "../datenbank/tool-regeln.ts";
import { projektOrdner } from "../einstellungen.ts";
import { Fehler } from "../fehler.ts";
import { McpVerbindung, type StartAngaben } from "./mcp-verbindung.ts";

/**
 * Kein Bindestrich erlaubt: Copilot nennt die Tools "<schlüssel>-<tool>", und das Gateway
 * trennt am ersten Bindestrich. Kurz und klein, weil der Schlüssel in jedem Tool-Namen steht.
 */
const schluesselMuster = /^[a-z][a-z0-9_]{0,29}$/;

/** Alle Server mit den Agenten, die sie benutzen – so, wie die MCP-Seite sie braucht. */
export function holeServerUebersicht(db: Datenbank): McpServer[] {
  const alleAgenten = holeAlleAgenten(db);
  return gespeichert.holeAlleServer(db).map((server) => ({
    ...server,
    agenten: alleAgenten.filter((a) => a.mcpServer.includes(server.schluessel)).map((a) => a.name),
  }));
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

const arten: McpArt[] = ["stdio", "http", "sse"];

/** "NAME=wert"-Paare aus dem Formular als saubere Liste */
const alsTexte = (roh: unknown): Record<string, string> => Object.fromEntries(Object.entries(roh ?? {}).map(([k, v]) => [String(k).trim(), String(v)]));

/** Prüft, was aus dem Formular kommt, und macht daraus saubere Serverdaten. */
export function pruefeEingabe(roh: any): McpServerDaten {
  const art: McpArt = arten.includes(roh?.art) ? roh.art : "stdio";
  const daten: McpServerDaten = {
    schluessel: String(roh?.schluessel ?? "").trim(),
    name: String(roh?.name ?? "").trim(),
    art,
    befehl: art === "stdio" ? String(roh?.befehl ?? "").trim() : "",
    argumente: art === "stdio" && Array.isArray(roh?.argumente) ? roh.argumente.map(String) : [],
    umgebung: art === "stdio" ? alsTexte(roh?.umgebung) : {},
    arbeitsordner: art === "stdio" ? String(roh?.arbeitsordner ?? "").trim() : "",
    url: art === "stdio" ? "" : String(roh?.url ?? "").trim(),
    kopfzeilen: art === "stdio" ? {} : alsTexte(roh?.kopfzeilen),
  };
  if (!schluesselMuster.test(daten.schluessel)) {
    throw new Fehler(400, "Der Schlüssel muss mit einem Kleinbuchstaben beginnen und darf nur Kleinbuchstaben, Ziffern und _ enthalten (kein Bindestrich), z. B. jira.");
  }
  if (!daten.name) throw new Fehler(400, "Bitte einen Namen angeben.");
  if (art === "stdio" && !daten.befehl) throw new Fehler(400, "Bitte den Startbefehl angeben, z. B. node oder npx.");
  if (art !== "stdio") {
    let adresse: URL;
    try {
      adresse = new URL(daten.url!);
    } catch {
      throw new Fehler(400, "Bitte die vollständige Adresse des Servers angeben, z. B. https://mcp.firma.de/mcp");
    }
    if (adresse.protocol !== "https:" && adresse.protocol !== "http:") throw new Fehler(400, "Die Adresse muss mit https:// oder http:// beginnen.");
  }
  return daten;
}

export function legeAn(db: Datenbank, daten: McpServerDaten): void {
  if (gespeichert.holeServer(db, daten.schluessel)) {
    throw new Fehler(409, `Es gibt schon einen Server mit dem Schlüssel ${daten.schluessel}.`);
  }
  gespeichert.legeServerAn(db, daten);
}

export function aendere(db: Datenbank, daten: McpServerDaten): void {
  if (!gespeichert.holeServer(db, daten.schluessel)) throw new Fehler(404, "Server nicht gefunden");
  gespeichert.aendereServer(db, daten);
}

/**
 * Startet den Server kurz (bzw. verbindet sich), liest seine Tools und speichert sie. Fehler werden am
 * Server vermerkt. `workspaceOrdner`: Ersatz für {workspace} – beim Auslesen der gemeinsame Workspace.
 */
export async function leseTools(db: Datenbank, schluessel: string, workspaceOrdner: string): Promise<void> {
  const server = gespeichert.holeServer(db, schluessel);
  if (!server) throw new Fehler(404, "Server nicht gefunden");

  let verbindung: McpVerbindung | null = null;
  try {
    verbindung = await McpVerbindung.oeffne(startAngaben(server, workspaceOrdner));
    gespeichert.speichereTools(db, schluessel, await verbindung.listeTools());
  } catch (fehler) {
    gespeichert.speichereLeseFehler(db, schluessel, (fehler as Error).message);
  } finally {
    verbindung?.schliesse();
  }
}

/** Setzt die Regel eines Agenten für ein Tool oder (tool = "*") die Standardregel. "standard" entfernt die eigene Regel. */
export function setzeRegel(db: Datenbank, agentId: string, server: string, tool: string, regel: ToolRegel | "standard"): void {
  if (!gespeichert.holeServer(db, server)) throw new Fehler(404, "Server nicht gefunden");
  if (regel === "standard") {
    if (tool === regeln.standardTool) throw new Fehler(400, "Die Standardregel braucht einen Wert.");
    regeln.entferneRegel(db, agentId, server, tool);
  } else {
    regeln.setzeRegel(db, agentId, server, tool, regel);
  }
}

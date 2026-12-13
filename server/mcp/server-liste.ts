// Die MCP-Server der App. Nichts davon steht in der Datenbank (bis 2026-12-13 schon, E-139):
// - eingebaute (ADT): setzt die App bei jedem Start selbst (adt-einrichten.ts)
// - eigene: aus der Datei mcp.json im Datenordner (Format siehe mcp-datei.ts)
// Die Tools liest die App beim Start und nach jeder Änderung aus und hält sie nur im Speicher.
// Es gibt die Liste einmal je Prozess, wie die Server-Prozesse selbst.
import fs from "node:fs";
import type { McpServerDaten, McpTool } from "../../gemeinsam/typen.ts";
import { leseDateiText, werteAus } from "./mcp-datei.ts";

/** Ein Server, wie die App ihn kennt – ohne Regeln (die stehen in der Datei des Agenten, E-146). */
export interface EingetragenerServer extends McpServerDaten {
  tools: McpTool[];
  toolsGelesenAm: string | null;
  leseFehler: string | null;
  /** Von der App mitgebracht (ADT): Startbefehl setzt die App selbst, steht nicht in mcp.json */
  eingebaut: boolean;
}

interface ToolStand {
  tools: McpTool[];
  gelesenAm: string | null;
  fehler: string | null;
  /** Mit welchen Angaben ausgelesen wurde – ändern sie sich in der Datei, ist der Stand veraltet. */
  gelesenMit: string;
}

let datei = "";
/** Wann die Datei zuletzt eingelesen wurde (Änderungszeit), um Änderungen von außen zu bemerken */
let gelesenStand = "";
let ausDatei: McpServerDaten[] = [];
let dateiMeldungen: string[] = [];
const eingebaute = new Map<string, McpServerDaten>();
const toolStaende = new Map<string, ToolStand>();

/** Beim Start (und in Tests): diese Datei benutzen und einlesen. Vergisst alles Bisherige. */
export function richteMcpEin(pfad: string): void {
  datei = pfad;
  eingebaute.clear();
  toolStaende.clear();
  ladeDatei();
}

export function mcpDatei(): string {
  return datei;
}

/** Liest mcp.json (neu) ein. Fehlt sie, gibt es keine eigenen Server. */
export function ladeDatei(): void {
  const auswertung = werteAus(leseDateiText(datei));
  ausDatei = auswertung.server;
  dateiMeldungen = auswertung.meldungen;
  gelesenStand = aenderungsStand();
  // Tools von Servern, die nicht mehr in der Datei stehen, braucht niemand mehr
  for (const schluessel of toolStaende.keys()) if (!holeServer(schluessel)) toolStaende.delete(schluessel);
}

/** Hat jemand die Datei außerhalb der App geändert, seit sie eingelesen wurde? */
export function dateiGeaendert(): boolean {
  return aenderungsStand() !== gelesenStand;
}

function aenderungsStand(): string {
  return datei && fs.existsSync(datei) ? String(fs.statSync(datei).mtimeMs) : "";
}

export function setzeEingebautenServer(daten: McpServerDaten): void {
  eingebaute.set(daten.schluessel, daten);
}

/** Was an mcp.json nicht stimmt – auch Einträge, deren Name schon ein eingebauter Server hat. */
export function holeDateiMeldungen(): string[] {
  const doppelt = ausDatei.filter((s) => eingebaute.has(s.schluessel)).map((s) => `${s.schluessel}: Den Namen hat schon ein eingebauter Server – bitte anders nennen.`);
  return [...dateiMeldungen, ...doppelt];
}

/** Eingebaute zuerst, dann die aus mcp.json in ihrer Reihenfolge. */
export function holeAlleServer(): EingetragenerServer[] {
  const eigene = ausDatei.filter((s) => !eingebaute.has(s.schluessel));
  return [
    ...[...eingebaute.values()].map((s) => mitTools(s, true)),
    ...eigene.map((s) => mitTools(s, false)),
  ];
}

export function holeServer(schluessel: string): EingetragenerServer | null {
  return holeAlleServer().find((s) => s.schluessel === schluessel) ?? null;
}

function mitTools(daten: McpServerDaten, eingebaut: boolean): EingetragenerServer {
  const stand = toolStaende.get(daten.schluessel);
  return { ...daten, tools: stand?.tools ?? [], toolsGelesenAm: stand?.gelesenAm ?? null, leseFehler: stand?.fehler ?? null, eingebaut };
}

/** Noch nie ausgelesen, oder die Angaben in der Datei haben sich seitdem geändert */
export function toolsVeraltet(server: McpServerDaten): boolean {
  return toolStaende.get(server.schluessel)?.gelesenMit !== angaben(server);
}

export function merkeTools(server: McpServerDaten, tools: McpTool[]): void {
  toolStaende.set(server.schluessel, { tools, gelesenAm: new Date().toISOString(), fehler: null, gelesenMit: angaben(server) });
}

/** Die zuletzt gelesenen Tools bleiben, damit ein kurzer Ausfall nicht alle Regeln verdeckt. */
export function merkeLeseFehler(server: McpServerDaten, fehler: string): void {
  const bisher = toolStaende.get(server.schluessel);
  toolStaende.set(server.schluessel, { tools: bisher?.tools ?? [], gelesenAm: bisher?.gelesenAm ?? null, fehler, gelesenMit: angaben(server) });
}

/** Nur was Start bzw. Verbindung bestimmt – nicht Tools oder Anzeigename */
const angaben = (s: McpServerDaten) => JSON.stringify([s.art ?? "stdio", s.befehl, s.argumente, s.umgebung, s.arbeitsordner, s.url ?? "", s.kopfzeilen ?? {}]);

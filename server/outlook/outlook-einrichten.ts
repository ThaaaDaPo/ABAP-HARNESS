// Meldet den Outlook-MCP (mcp/outlook/) als eingebauten Server an (steht nicht in mcp.json) und schreibt die
// Zugangsdatei, über die er seine Einstellung bei der App holt. Läuft bei jedem Start der App – wie beim ADT-MCP
// (adt-einrichten.ts): Startbefehl aktuell, neuer Schlüssel, Tools neu auslesen.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { McpServerDaten } from "../../gemeinsam/typen.ts";
import { workspacePlatzhalter } from "../arbeitsordner/arbeitsordner.ts";
import { projektOrdner, type Einstellungen } from "../einstellungen.ts";
import { leseTools } from "../mcp/mcp-dienst.ts";
import { setzeEingebautenServer } from "../mcp/server-liste.ts";
import { nodeMitTypeScript } from "../mcp/stellvertreter.ts";

/** So heißen seine Tools für den Agenten: outlook-mails_suchen, outlook-mail_senden … */
export const outlookSchluessel = "outlook";

export function outlookOrdner(einstellungen: Einstellungen): string {
  return path.join(einstellungen.datenOrdner, "outlook");
}

/** Gibt den Schlüssel zurück, den die interne Route verlangt. */
export async function richteOutlookEin(einstellungen: Einstellungen): Promise<string> {
  const ordner = outlookOrdner(einstellungen);
  fs.mkdirSync(ordner, { recursive: true });
  const zugangsDatei = path.join(ordner, "zugang.json");
  const schluessel = randomBytes(24).toString("hex");
  fs.writeFileSync(zugangsDatei, JSON.stringify({ adresse: `http://127.0.0.1:${einstellungen.port}`, schluessel }), { mode: 0o600 });

  const daten: McpServerDaten = {
    schluessel: outlookSchluessel,
    name: "Outlook (E-Mail, Kalender)",
    befehl: process.execPath,
    // {workspace}: Arbeitsordner der Aufgabe – Anhänge kommen von dort und werden dort gespeichert
    argumente: [...nodeMitTypeScript, path.join(projektOrdner, "mcp", "outlook", "server.ts"), "--zugang", zugangsDatei, "--workspace", workspacePlatzhalter],
    umgebung: {},
    arbeitsordner: "",
  };
  setzeEingebautenServer(daten);
  await leseTools(outlookSchluessel, einstellungen.workspaceOrdner);
  return schluessel;
}

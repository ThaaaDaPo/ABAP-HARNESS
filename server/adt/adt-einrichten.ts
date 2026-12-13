// Meldet den ADT-MCP (mcp/adt/) als eingebauten Server an (steht nicht in mcp.json) und schreibt die
// Zugangsdatei, über die er Konfiguration und SSO-Cookie bei der App holt. Läuft bei jedem Start der App:
// - Startbefehl immer aktuell (Pfad zu Node und zum Projekt können sich ändern)
// - neuer Schlüssel für den Zugang, damit nur die eigenen ADT-MCP-Prozesse das Cookie bekommen
// - Tools neu auslesen (sie können sich mit einer neuen Version der App ändern)
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { McpServerDaten } from "../../gemeinsam/typen.ts";
import { workspacePlatzhalter } from "../arbeitsordner/arbeitsordner.ts";
import { projektOrdner, type Einstellungen } from "../einstellungen.ts";
import { leseTools } from "../mcp/mcp-dienst.ts";
import { setzeEingebautenServer } from "../mcp/server-liste.ts";
import { nodeMitTypeScript } from "../mcp/stellvertreter.ts";

/** So heißen seine Tools für den Agenten: adt-auschecken, adt-speichern … */
export const adtSchluessel = "adt";

export function adtOrdner(einstellungen: Einstellungen): string {
  return path.join(einstellungen.datenOrdner, "adt");
}

/** Gibt den Schlüssel zurück, den die internen Routen verlangen. */
export async function richteAdtEin(einstellungen: Einstellungen): Promise<string> {
  const ordner = adtOrdner(einstellungen);
  fs.mkdirSync(ordner, { recursive: true });
  const zugangsDatei = path.join(ordner, "zugang.json");
  const schluessel = randomBytes(24).toString("hex");
  // Nur für den eigenen Benutzer lesbar (unter Windows ohne Wirkung; dort schützt das Benutzerprofil)
  fs.writeFileSync(zugangsDatei, JSON.stringify({ adresse: `http://127.0.0.1:${einstellungen.port}`, schluessel }), { mode: 0o600 });

  const daten: McpServerDaten = {
    schluessel: adtSchluessel,
    name: "ADT (ABAP entwickeln)",
    // Derselbe Node, mit dem die App läuft – mit vollem Pfad, unabhängig von PATH
    befehl: process.execPath,
    // {workspace}: Arbeitsordner der Aufgabe – ausgecheckte Quelltexte und Änderungssätze liegen je Aufgabe
    argumente: [...nodeMitTypeScript, path.join(projektOrdner, "mcp", "adt", "server.ts"), "--zugang", zugangsDatei, "--workspace", workspacePlatzhalter],
    umgebung: {},
    arbeitsordner: "",
  };
  // Heißt ein Server in mcp.json auch so, gilt der eingebaute; die MCP-Seite zeigt das an.
  setzeEingebautenServer(daten);
  await leseTools(adtSchluessel, einstellungen.workspaceOrdner);
  return schluessel;
}

// Die Datei mcp.json: eigene MCP-Server im Format von GitHub Copilot (Eclipse, VS Code). Beispiel:
//
//   {
//     "servers": {
//       "jira":   { "type": "stdio", "command": "npx", "args": ["-y", "jira-mcp"], "env": { "TOKEN": "…" } },
//       "github": { "type": "http", "url": "https://api.githubcopilot.com/mcp/", "headers": { "Authorization": "Bearer …" } }
//     }
//   }
//
// Statt "servers" geht auch "mcpServers" (Copilot CLI). Ohne "type" gilt: mit "url" http, sonst stdio.
// Der Name des Servers ist zugleich sein Schlüssel – Copilot nennt die Tools "<name>-<tool>".
import fs from "node:fs";
import type { McpArt, McpServerDaten } from "../../gemeinsam/typen.ts";
import { Fehler } from "../fehler.ts";
import { eingebautServer } from "../../gemeinsam/eingebaut.ts";
import { einrichtungServer } from "../../gemeinsam/einrichter.ts";
import { skriptServer } from "../instructions/skript-werkzeug.ts";

/**
 * Kein Bindestrich erlaubt: Copilot nennt die Tools "<schlüssel>-<tool>", und das Gateway
 * trennt am ersten Bindestrich. Kurz und klein, weil der Schlüssel in jedem Tool-Namen steht.
 */
const schluesselMuster = /^[a-z][a-z0-9_]{0,29}$/;

export interface DateiAuswertung {
  /** Die Einträge, die sich benutzen lassen */
  server: McpServerDaten[];
  /** Was nicht stimmt: JSON-Fehler oder einzelne Einträge, die deshalb nicht benutzt werden */
  meldungen: string[];
}

/** Inhalt der Datei; fehlt sie, ist sie leer. */
export function leseDateiText(datei: string): string {
  return datei && fs.existsSync(datei) ? fs.readFileSync(datei, "utf8") : "";
}

/** Prüft den Text der Datei. Ein leerer Text heißt: keine eigenen Server. */
export function werteAus(text: string): DateiAuswertung {
  if (!text.trim()) return { server: [], meldungen: [] };
  let inhalt: any;
  try {
    inhalt = JSON.parse(text);
  } catch (fehler) {
    return { server: [], meldungen: [`Kein gültiges JSON: ${(fehler as Error).message}`] };
  }
  const eintraege = inhalt?.servers ?? inhalt?.mcpServers;
  if (!istObjekt(eintraege)) return { server: [], meldungen: [`Es fehlt "servers": { … } mit einem Eintrag je Server.`] };

  const ergebnis: DateiAuswertung = { server: [], meldungen: [] };
  for (const [schluessel, eintrag] of Object.entries(eintraege)) {
    try {
      ergebnis.server.push(alsServer(schluessel, eintrag));
    } catch (fehler) {
      ergebnis.meldungen.push(`${schluessel}: ${(fehler as Error).message}`);
    }
  }
  return ergebnis;
}

function alsServer(schluessel: string, eintrag: any): McpServerDaten {
  if (!schluesselMuster.test(schluessel)) {
    const vorschlag = schluessel.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^[^a-z]+/, "").slice(0, 30);
    throw new Error(
      `Der Name muss mit einem Kleinbuchstaben beginnen und darf nur Kleinbuchstaben, Ziffern und _ enthalten (kein Bindestrich, höchstens 30 Zeichen)${vorschlag ? `, z. B. "${vorschlag}"` : ""}.`,
    );
  }
  // Unter diesem Schlüssel stehen die Regeln des Werkzeugs skript_ausfuehren (Skripte aus Skills)
  if (schluessel === skriptServer) throw new Error(`Der Name "${skriptServer}" ist für die Skripte aus Skills reserviert – bitte einen anderen wählen.`);
  // … und unter diesem die der eingebauten Werkzeuge (E-162)
  if (schluessel === eingebautServer) throw new Error(`Der Name "${eingebautServer}" ist für die eingebauten Werkzeuge reserviert – bitte einen anderen wählen.`);
  if (schluessel === einrichtungServer) throw new Error(`Der Name "${einrichtungServer}" ist für die Werkzeuge des Einrichters reserviert – bitte einen anderen wählen.`);
  if (!istObjekt(eintrag)) throw new Error("Der Eintrag muss ein Objekt { … } sein.");
  const art = leseArt(eintrag);
  const leer = { schluessel, name: schluessel, art, befehl: "", argumente: [], umgebung: {}, arbeitsordner: "", url: "", kopfzeilen: {} };

  if (art !== "stdio") {
    const url = String(eintrag.url ?? "").trim();
    let adresse: URL;
    try {
      adresse = new URL(url);
    } catch {
      throw new Error(`Bitte unter "url" die vollständige Adresse angeben, z. B. https://mcp.firma.de/mcp`);
    }
    if (adresse.protocol !== "https:" && adresse.protocol !== "http:") throw new Error(`"url" muss mit https:// oder http:// beginnen.`);
    return { ...leer, url, kopfzeilen: texte(eintrag.headers, "headers") };
  }

  const befehl = String(eintrag.command ?? "").trim();
  if (!befehl) throw new Error(`Bitte unter "command" den Startbefehl angeben, z. B. node oder npx.`);
  if (eintrag.args !== undefined && !Array.isArray(eintrag.args)) throw new Error(`"args" muss eine Liste sein, z. B. ["-y", "paket"].`);
  return {
    ...leer,
    befehl,
    argumente: (eintrag.args ?? []).map(String),
    umgebung: texte(eintrag.env, "env"),
    arbeitsordner: String(eintrag.cwd ?? "").trim(),
  };
}

function leseArt(eintrag: any): McpArt {
  const typ = eintrag.type;
  if (typ === undefined) return eintrag.url !== undefined ? "http" : "stdio";
  // "local" schreibt die Copilot CLI für stdio
  if (typ === "stdio" || typ === "local") return "stdio";
  if (typ === "http" || typ === "sse") return typ;
  throw new Error(`"type" muss "stdio", "http" oder "sse" sein, nicht "${typ}".`);
}

function texte(wert: unknown, feld: string): Record<string, string> {
  if (wert === undefined) return {};
  if (!istObjekt(wert)) throw new Error(`"${feld}" muss ein Objekt sein, z. B. { "NAME": "wert" }.`);
  return Object.fromEntries(Object.entries(wert).map(([name, inhalt]) => [name, String(inhalt)]));
}

function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return typeof wert === "object" && wert !== null && !Array.isArray(wert);
}

/** Ein Server als Eintrag der Datei – Felder ohne Inhalt fallen weg. */
export function alsDateiEintrag(server: McpServerDaten): Record<string, unknown> {
  const art = server.art ?? "stdio";
  const nurWennGefuellt = (feld: string, wert: Record<string, string> | undefined) => (wert && Object.keys(wert).length > 0 ? { [feld]: wert } : {});
  if (art !== "stdio") return { type: art, url: server.url, ...nurWennGefuellt("headers", server.kopfzeilen) };
  return {
    type: "stdio",
    command: server.befehl,
    args: server.argumente,
    ...nurWennGefuellt("env", server.umgebung),
    ...(server.arbeitsordner ? { cwd: server.arbeitsordner } : {}),
  };
}

/**
 * Speichert den Text aus dem Editor der MCP-Seite. Nur wenn alles stimmt: Ein Tippfehler soll nicht
 * erst beim nächsten Start auffallen.
 */
export function speichereDatei(datei: string, text: string): void {
  const { meldungen } = werteAus(text);
  if (meldungen.length > 0) throw new Fehler(400, `Nicht gespeichert:\n${meldungen.join("\n")}`);
  fs.writeFileSync(datei, text.endsWith("\n") || !text ? text : `${text}\n`);
}

/**
 * Trägt Server in die Datei ein, die dort noch nicht stehen; was schon drinsteht, bleibt unverändert.
 * Für die Stellvertreter beim ersten Start und die Übernahme aus der Datenbank. Gibt zurück, was
 * eingetragen wurde – oder null, wenn die Datei kein gültiges JSON ist (dann bleibt sie, wie sie ist).
 */
export function ergaenzeDatei(datei: string, server: McpServerDaten[]): string[] | null {
  const text = leseDateiText(datei);
  let inhalt: any = { servers: {} };
  if (text.trim()) {
    try {
      inhalt = JSON.parse(text);
    } catch {
      console.warn(`${datei} ist kein gültiges JSON – ${server.map((s) => s.schluessel).join(", ")} nicht eingetragen.`);
      return null;
    }
  }
  // Die Datei benutzt vielleicht "mcpServers" – dann dort ergänzen
  const feld = istObjekt(inhalt.mcpServers) && !istObjekt(inhalt.servers) ? "mcpServers" : "servers";
  if (!istObjekt(inhalt[feld])) inhalt[feld] = {};
  const neu = server.filter((s) => !(s.schluessel in inhalt[feld]));
  if (neu.length === 0) return [];
  for (const s of neu) inhalt[feld][s.schluessel] = alsDateiEintrag(s);
  fs.writeFileSync(datei, `${JSON.stringify(inhalt, null, 2)}\n`);
  return neu.map((s) => s.schluessel);
}

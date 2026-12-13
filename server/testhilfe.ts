// Gemeinsamer Aufbau für Tests von Chat, Warteschlange und Postfach: frische Datenbank im
// Temp-Ordner, Jira-Stellvertreter in mcp.json eingetragen (Standardregel Freigabe) und eine Test-Laufzeit,
// die statt eines Modells ein vorgegebenes Verhalten abspielt.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import type { McpServerDaten, ModellInfo } from "../gemeinsam/typen.ts";
import { richteStandardAgentenEin } from "./agenten/agenten-dienst.ts";
import { richteAgentenOrdnerEin } from "./agenten/agenten-ordner.ts";
import { ChatDienst } from "./chat/chat-dienst.ts";
import { holeAufgabe } from "./datenbank/aufgaben.ts";
import { oeffneDatenbank } from "./datenbank/datenbank.ts";
import { setzeRegel, standardTool } from "./agenten/tool-regeln.ts";
import type { Einstellungen } from "./einstellungen.ts";
import type { AgentenLaufzeit, EreignisEmpfaenger, SitzungsEinstellungen } from "./laufzeit/laufzeit.ts";
import { McpAufrufer } from "./mcp/mcp-aufrufer.ts";
import { ergaenzeDatei } from "./mcp/mcp-datei.ts";
import { richteMcpEin } from "./mcp/server-liste.ts";
import { PostfachDienst } from "./postfach/postfach-dienst.ts";

/**
 * Was der Test-Agent bei einer Nachricht tut. Bekommt Gateway und Plattform-Tools wie ein echter Agent
 * und kann Ereignisse melden (z. B. Verbrauch).
 */
export type Verhalten = (text: string, sitzung: SitzungsEinstellungen, melde: EreignisEmpfaenger) => Promise<void> | void;

const aufrufer = new McpAufrufer();
after(() => aufrufer.schliesseAlle());

export const testModelle: ModellInfo[] = [
  { id: "klein", name: "Klein", denkStufen: [], standardDenkStufe: null, kontextStandard: 1000, langerKontext: false, kontextLang: null, multiplikator: null, preise: null, preiseLang: null },
  { id: "gross", name: "Groß", denkStufen: ["low", "high"], standardDenkStufe: "low", kontextStandard: 2000, langerKontext: true, kontextLang: 9000, multiplikator: null, preise: null, preiseLang: null },
];

/**
 * `ordner`: dieselbe Datenbank noch einmal öffnen – so lässt sich ein Neustart der App nachstellen.
 */
export function aufbauen(verhalten: Verhalten = () => {}, ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-test-"))) {
  const db = oeffneDatenbank(ordner);
  richteTestMcpEin(ordner, [jiraStellvertreter]);
  const einstellungen = {
    agent: { name: "Test", auftrag: "" },
    modell: "",
    workspaceOrdner: path.join(ordner, "workspace"),
    instructionsOrdner: path.join(ordner, "instructions"),
  } as Einstellungen;
  fs.mkdirSync(einstellungen.instructionsOrdner, { recursive: true });
  // Wie beim Start der App: Agenten als Dateien, Standard-Agent mit allen eingetragenen Servern
  richteAgentenOrdnerEin(path.join(einstellungen.instructionsOrdner, "agents"));
  richteStandardAgentenEin(einstellungen);
  setzeRegel("standard", "jira", standardTool, "freigabe");

  /** Jede Nachricht, die beim Agenten ankommt, in dieser Reihenfolge */
  const gesendet: string[] = [];
  /** Die Bilder, die mit jeder Nachricht ans Modell gingen (gleiche Reihenfolge wie gesendet) */
  const gesendeteBilder: string[][] = [];
  /** Mit welchen Einstellungen Sitzungen gestartet oder fortgesetzt wurden */
  const sitzungsStarts: SitzungsEinstellungen[] = [];
  /** Gelöschte Sitzungen */
  const geloescht: string[] = [];
  /** Wie oft ein Lauf abgebrochen wurde */
  let abbrueche = 0;
  let zaehler = 0;

  const laufzeit: AgentenLaufzeit = {
    name: "simulation",
    starte: async (einstellungen, empfaenger) => sitzung(`sitzung-${++zaehler}`, einstellungen, empfaenger),
    setzeFort: async (id, einstellungen, empfaenger) => sitzung(id, einstellungen, empfaenger),
    loescheSitzung: async (id) => void geloescht.push(id),
    modelle: async () => testModelle,
    anmeldung: async () => ({ angemeldet: null, text: "Test" }),
    beenden: async () => {},
  };
  function sitzung(id: string, einstellungen: SitzungsEinstellungen, empfaenger: EreignisEmpfaenger) {
    sitzungsStarts.push(einstellungen);
    return {
      id,
      sende: async (text: string, bilder: string[] = []) => {
        gesendet.push(text);
        gesendeteBilder.push(bilder);
        await verhalten(text, einstellungen, empfaenger);
      },
      abbrechen: async () => void abbrueche++,
      trennen: async () => {},
    };
  }

  const chat = new ChatDienst(db, laufzeit, einstellungen);
  const postfach = new PostfachDienst(db, chat, aufrufer);
  const status = (id: string) => holeAufgabe(db, id)?.status;
  return { db, ordner, einstellungen, laufzeit, chat, postfach, aufrufer, gesendet, gesendeteBilder, sitzungsStarts, geloescht, status, abbrueche: () => abbrueche };
}

export const jiraStellvertreter: McpServerDaten = {
  schluessel: "jira",
  name: "jira",
  befehl: process.execPath,
  argumente: ["--experimental-strip-types", "--disable-warning=ExperimentalWarning", "mcp/stellvertreter-jira-confluence/server.ts"],
  umgebung: {},
  arbeitsordner: "",
};

/** mcp.json im Ordner mit diesen Servern (ergänzt, was fehlt) und die App darauf einstellen – wie beim Start. */
export function richteTestMcpEin(ordner: string, server: McpServerDaten[]): string {
  const datei = path.join(ordner, "mcp.json");
  ergaenzeDatei(datei, server);
  richteMcpEin(datei);
  return datei;
}

/** Wartet, bis die Bedingung erfüllt ist (die Läufe laufen im Hintergrund). Standard: höchstens 2 s. */
export async function warteBis(bedingung: () => boolean, hoechstensMs = 2000): Promise<void> {
  for (let i = 0; i < hoechstensMs / 10 && !bedingung(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(bedingung(), "Bedingung nicht erreicht");
}

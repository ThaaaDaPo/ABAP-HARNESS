// Outlook-MCP: E-Mails, Kalender und Aufgaben über das klassische Outlook (COM), eingebaut wie der ADT-MCP.
// Die App trägt ihn selbst ein und startet ihn (Seite MCP-Server → Outlook) – Copilot je Sitzung, die App
// selbst zum Auslesen der Tools.
//
// Start: node --experimental-strip-types mcp/outlook/server.ts --zugang <datei> [--workspace <ordner>]
// --workspace: Arbeitsordner der Aufgabe (Anhänge zum Senden kommen von dort, gespeicherte landen dort).
// Die Einstellung (Übungspostfach oder Outlook) holt er bei jedem Aufruf bei der App, damit ein Umschalten
// auch in schon laufenden Prozessen sofort gilt.
import type { OutlookLaufzeitKonfiguration } from "../../gemeinsam/typen.ts";
import { frageApp, zugangsDateiAusArgumenten } from "../gemeinsam/app-anfrage.ts";
import { starteMcpServer } from "../gemeinsam/mini-server.ts";
import type { OutlookKontext } from "./eingaben.ts";
import type { OutlookGegenstelle } from "./gegenstelle.ts";
import { OutlookComGegenstelle } from "./outlook-gegenstelle.ts";
import { SimulierteGegenstelle } from "./simulierte-gegenstelle.ts";
import { erstelleWerkzeuge } from "./werkzeuge.ts";

const zugangsDatei = zugangsDateiAusArgumenten("Der Outlook-MCP");
const workspaceStelle = process.argv.indexOf("--workspace");
const eigenerWorkspace = workspaceStelle >= 0 ? process.argv[workspaceStelle + 1] : undefined;

/** Die aufgebaute Gegenstelle und die Einstellung, mit der sie gebaut wurde */
let aktuell: { schluessel: string; gegenstelle: OutlookGegenstelle } | null = null;

async function holeKontext(): Promise<OutlookKontext> {
  const konfiguration = await frageApp<OutlookLaufzeitKonfiguration>(zugangsDatei, "GET", "/api/outlook/intern/konfiguration");
  const schluessel = `${konfiguration.gegenstelle}|${konfiguration.simulationsDatei}`;
  if (aktuell?.schluessel !== schluessel) {
    // Umgeschaltet: die alte Gegenstelle (ggf. ihr PowerShell-Prozess) wird nicht mehr gebraucht
    void aktuell?.gegenstelle.beenden().catch(() => {});
    const gegenstelle = konfiguration.gegenstelle === "outlook" ? new OutlookComGegenstelle() : new SimulierteGegenstelle(konfiguration.simulationsDatei);
    aktuell = { schluessel, gegenstelle };
  }
  return { gegenstelle: aktuell.gegenstelle, arbeitsordner: eigenerWorkspace || konfiguration.workspaceOrdner };
}

starteMcpServer("abap-harness-outlook", erstelleWerkzeuge(holeKontext), async () => {
  await aktuell?.gegenstelle.beenden();
});

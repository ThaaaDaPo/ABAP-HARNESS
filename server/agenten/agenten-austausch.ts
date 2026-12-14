// Import und Export von Agenten (E-145): eine *.agent.md, wie GitHub Copilot in Eclipse und VS Code sie
// schreibt (ältere Dateien heißen *.chatmode.md – die gehen auch).
//
// Beim Import bleibt nur, was die App kennt (Antwort David): tools: nur MCP-Server dieser App, Modell nur aus
// der Liste von Copilot, Instructions/Skills/Workflows/Agenten nur, wenn es sie gibt. Was wegfällt, meldet der
// Import zurück – die Seite zeigt es an. Andere Schlüssel (handoffs, argument-hint …) bleiben in der Datei stehen,
// so kommen sie beim Export wieder mit.
import fs from "node:fs";
import type { ModellInfo } from "../../gemeinsam/typen.ts";
import { eingebautServer } from "../../gemeinsam/eingebaut.ts";
import { skriptServer } from "../../gemeinsam/skills.ts";
import { Fehler } from "../fehler.ts";
import { alsName } from "../instructions/austausch.ts";
import { holeAlleServer } from "../mcp/server-liste.ts";
import { leseAgent, ohneVorsatz, regelSchluessel, schreibeAgent, serverVon, standardTool, type Regeln } from "./agent-datei.ts";
import { dateiVon, holeAgent, holeAlleAgenten, kennungsMuster } from "./agenten-ordner.ts";

export type AgentImportErgebnis =
  /** `verworfen`: was die App nicht kennt und deshalb nicht übernommen hat, z. B. "tools: edit" */
  | { art: "importiert"; id: string; verworfen: string[] }
  /** Gibt es schon – der Import lief nicht. Mit `ersetzen` noch einmal schicken. */
  | { art: "konflikt"; meldung: string };

/** Was es in der App gibt – nur das übernimmt der Import */
export interface Bekanntes {
  modelle: ModellInfo[];
  instructions: string[];
  skills: string[];
  workflows: string[];
}

const endung = /\.(agent|chatmode)\.md$|\.md$/i;

/** Die Datei zum Herunterladen: so, wie sie im Ordner liegt */
export function exportiereAgent(id: string): { dateiname: string; daten: Buffer } {
  const datei = dateiVon(id);
  if (!datei || !fs.existsSync(datei)) throw new Fehler(404, "Agent nicht gefunden");
  return { dateiname: `${id}.agent.md`, daten: fs.readFileSync(datei) };
}

/** Modell aus Eclipse/VS Code: dort steht meist der Anzeigename, z. B. "Claude Sonnet 4.5 (copilot)" */
function findeModell(wert: string, modelle: ModellInfo[]): ModellInfo | undefined {
  const klein = wert.toLowerCase().replace(/\s*\((copilot|preview)\)\s*$/i, "").trim();
  return modelle.find((m) => m.id.toLowerCase() === klein || m.name.toLowerCase() === klein);
}

export function importiereAgent(
  datei: { pfad: string; daten: Buffer },
  bekannt: Bekanntes,
  optionen: { ersetzen?: boolean; name?: string } = {},
): AgentImportErgebnis {
  const dateiname = datei.pfad.split(/[\\/]/).pop() ?? "";
  if (!endung.test(dateiname)) throw new Fehler(400, "Importieren lässt sich eine .agent.md (oder .md) aus Eclipse, VS Code oder dieser App.");
  const id = alsName(optionen.name?.trim() || dateiname.replace(endung, ""));
  if (!kennungsMuster.test(id)) throw new Fehler(400, "Aus dem Dateinamen lässt sich keine Kennung bilden. Bitte unter anderem Namen importieren.");
  if (holeAgent(id) && !optionen.ersetzen) return { art: "konflikt", meldung: `Den Agenten ${id} gibt es schon.` };

  const text = datei.daten.toString("utf8");
  const server = holeAlleServer();
  const gelesen = leseAgent(text, id, server.map((s) => s.schluessel));
  const { daten } = gelesen;
  const verworfen: string[] = [];
  const nurBekannte = (art: string, werte: string[], vorhanden: string[]) =>
    werte.filter((w) => vorhanden.includes(w) || void verworfen.push(`${art}: ${w}`));

  // tools: Copilot-Werkzeuge (edit, search …) und unbekannte Server fallen weg
  const toolsVon = (s: string) => server.find((x) => x.schluessel === s)?.tools.map((t) => t.name) ?? [];
  const bekannteServer = server.map((s) => s.schluessel);
  const eintraege = (gelesen.tools ?? []).filter((t) => {
    const s = serverVon(t);
    const tool = s ? t.slice(s.length + 1) : "";
    const gueltig = s !== null && bekannteServer.includes(s) && (tool === standardTool || toolsVon(s).length === 0 || toolsVon(s).includes(tool));
    if (!gueltig) verworfen.push(`tools: ${t}`);
    return gueltig;
  });
  daten.mcpServer = gelesen.tools === null ? bekannteServer : [...new Set(eintraege.map((t) => serverVon(t)!))];

  // Regeln: aus dieser App (regeln:) übernehmen, soweit es den Server gibt. Aus Eclipse/VS Code gibt es keine –
  // stehen dort nur einzelne Tools eines Servers, verbietet die App die übrigen; sonst gilt „Freigabe nötig“.
  const regeln: Regeln = {};
  if (gelesen.mitRegeln) {
    for (const [schluessel, regel] of Object.entries(gelesen.regeln)) {
      const s = serverVon(ohneVorsatz(schluessel))!;
      if (bekannteServer.includes(s) || s === skriptServer || s === eingebautServer) regeln[schluessel] = regel;
      else verworfen.push(`${schluessel === ohneVorsatz(schluessel) ? "regeln" : "regeln-hintergrund"}: ${ohneVorsatz(schluessel)}`);
    }
  } else {
    for (const s of daten.mcpServer) {
      const genannt = eintraege.filter((t) => serverVon(t) === s).map((t) => t.slice(s.length + 1));
      if (genannt.includes(standardTool)) continue;
      for (const tool of toolsVon(s)) if (!genannt.includes(tool)) regeln[regelSchluessel(s, tool)] = "verbieten";
    }
  }

  // Modell: nur, wenn Copilot es anbietet; Thinking Effort und langer Kontext nur, wenn das Modell sie kann
  const wahl = daten.modellWahl;
  const modell = wahl.modell ? findeModell(wahl.modell, bekannt.modelle) : undefined;
  if (wahl.modell && !modell) verworfen.push(`model: ${wahl.modell}`);
  daten.modellWahl = {
    modell: modell?.id ?? "",
    denkaufwand: modell?.denkStufen.includes(wahl.denkaufwand) ? wahl.denkaufwand : "",
    kontext: modell?.langerKontext && wahl.kontext === "lang" ? "lang" : "standard",
  };

  const agenten = holeAlleAgenten().map((a) => a.id);
  daten.instructions = nurBekannte("instructions", daten.instructions, bekannt.instructions);
  daten.skills = nurBekannte("skills", daten.skills, bekannt.skills);
  daten.workflows = nurBekannte("workflows", daten.workflows, bekannt.workflows);
  daten.beauftragt = nurBekannte("beauftragt", daten.beauftragt, agenten);

  fs.writeFileSync(dateiVon(id)!, schreibeAgent(text, daten, regeln, toolsVon), "utf8");
  return { art: "importiert", id, verworfen };
}

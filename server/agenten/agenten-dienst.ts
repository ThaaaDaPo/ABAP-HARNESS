// Verwaltung der Agenten: Standard-Agent beim ersten Start, Eingaben prüfen, anlegen, kopieren, löschen.
import { alleEingebauten, eingebautServer, nurLesendeEingebaute } from "../../gemeinsam/eingebaut.ts";
import { einrichterId, einrichtungServer, nurDirekt, nurLesendeEinrichtung } from "../../gemeinsam/einrichter.ts";
import { einrichtungsBeschreibungen } from "../einrichter/einrichter-werkzeuge.ts";
import type { Agent, AgentDaten, ServerRegeln } from "../../gemeinsam/typen.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeAlleServer } from "../mcp/server-liste.ts";
import type { Einstellungen } from "../einstellungen.ts";
import { Fehler } from "../fehler.ts";
import { skriptBeschreibung, skriptServer, skriptTool } from "../instructions/skript-werkzeug.ts";
import { eingebauteBeschreibungen } from "../postfach/plattform-tools.ts";
import { sprachAgentId } from "../sprache/sprach-agent.ts";
import { leseAgent, maxAuftraegeGrenze, standardAuftraege, type Regeln } from "./agent-datei.ts";
import * as agenten from "./agenten-ordner.ts";
import { holeRegeln, kopiereRegeln } from "./tool-regeln.ts";

export { maxAuftraegeGrenze, standardAuftraege };

/**
 * Beim ersten Start entsteht aus einstellungen.json der Agent "standard" (standard.agent.md) mit allen
 * eingetragenen MCP-Servern. Danach liest die App agent und modell aus einstellungen.json nicht mehr.
 * Agenten aus der Datenbank (bis 2026-12-13) hat aus-datenbank.ts vorher schon als Dateien abgelegt.
 */
export function richteStandardAgentenEin(einstellungen: Einstellungen, regeln: Regeln = {}): void {
  if (agenten.holeAgent(agenten.standardAgentId)) return;
  agenten.legeAgentAn(
    {
      name: einstellungen.agent.name,
      beschreibung: "",
      auftrag: einstellungen.agent.auftrag,
      modellWahl: { modell: einstellungen.modell, denkaufwand: "", kontext: "standard" },
      mcpServer: holeAlleServer().map((s) => s.schluessel),
      instructions: [],
      skills: [],
      workflows: [],
      beauftragt: [],
      maxAuftraege: standardAuftraege,
    },
    agenten.standardAgentId,
    regeln,
  );
}

const zeichenketten = (wert: unknown): string[] => (Array.isArray(wert) ? [...new Set(wert.map(String))] : []);

/**
 * Prüft, was aus dem Formular kommt. Das Modell prüft der Chat-Dienst (er kennt die Laufzeit).
 * `id`: der Agent, der gespeichert wird – er darf sich nicht selbst beauftragen.
 */
export function pruefeEingabe(roh: any, id?: string): AgentDaten {
  const daten: AgentDaten = {
    name: String(roh?.name ?? "").trim(),
    beschreibung: String(roh?.beschreibung ?? "").trim(),
    auftrag: String(roh?.auftrag ?? "").trim(),
    modellWahl: {
      modell: String(roh?.modellWahl?.modell ?? ""),
      denkaufwand: String(roh?.modellWahl?.denkaufwand ?? ""),
      kontext: roh?.modellWahl?.kontext === "lang" ? "lang" : "standard",
    },
    mcpServer: zeichenketten(roh?.mcpServer),
    instructions: zeichenketten(roh?.instructions),
    skills: zeichenketten(roh?.skills),
    workflows: zeichenketten(roh?.workflows),
    beauftragt: zeichenketten(roh?.beauftragt).filter((a) => a !== id),
    maxAuftraege: roh?.maxAuftraege === undefined ? standardAuftraege : Math.round(Number(roh.maxAuftraege)),
  };
  if (!daten.name) throw new Fehler(400, "Bitte einen Namen angeben.");
  if (!(daten.maxAuftraege >= 1 && daten.maxAuftraege <= maxAuftraegeGrenze)) throw new Fehler(400, `Höchstzahl der Aufträge: 1 bis ${maxAuftraegeGrenze}.`);
  if (daten.beauftragt.some(nurDirekt)) throw new Fehler(400, "Den Einrichter darf kein anderer Agent beauftragen.");
  const unbekannteAgenten = daten.beauftragt.filter((a) => !agenten.holeAgent(a));
  if (unbekannteAgenten.length > 0) throw new Fehler(400, `Unbekannte Agenten: ${unbekannteAgenten.join(", ")}`);
  // Was der Agent schon hatte, bleibt erlaubt: Ein Server, der gerade nicht in mcp.json steht (oder dort
  // einen Fehler hat), soll die Zuordnung nicht verlieren – steht er wieder drin, gilt sie wieder.
  const bisher = id ? (agenten.holeAgent(id)?.mcpServer ?? []) : [];
  const vorhanden = new Set([...holeAlleServer().map((s) => s.schluessel), ...bisher]);
  const unbekannt = daten.mcpServer.filter((s) => !vorhanden.has(s));
  if (unbekannt.length > 0) throw new Fehler(400, `Unbekannte MCP-Server: ${unbekannt.join(", ")}`);
  return daten;
}

/**
 * Neuer Agent: alle Server, je ohne eigene Regeln – damit gilt überall „Freigabe nötig“ (erst fragen).
 * Die Kennung (Dateiname) entsteht aus dem Namen und bleibt, auch wenn der Name sich später ändert.
 */
export function legeNeuenAn(daten: Partial<AgentDaten> = {}): Agent {
  const name = daten.name?.trim() || "Neuer Agent";
  return agenten.legeAgentAn({
    name,
    beschreibung: daten.beschreibung ?? "",
    auftrag: daten.auftrag ?? "",
    modellWahl: daten.modellWahl ?? { modell: "", denkaufwand: "", kontext: "standard" },
    mcpServer: daten.mcpServer ?? holeAlleServer().map((s) => s.schluessel),
    instructions: daten.instructions ?? [],
    skills: daten.skills ?? [],
    workflows: daten.workflows ?? [],
    beauftragt: daten.beauftragt ?? [],
    maxAuftraege: daten.maxAuftraege ?? standardAuftraege,
  });
}

/** Kopie mit allen Einstellungen und Regeln – Ausgangspunkt für einen ähnlichen Agenten. */
export function kopiere(id: string): Agent {
  const vorlage = holeVorhandenen(id);
  const kopie = agenten.legeAgentAn({ ...agenten.ohneId(vorlage), name: `${vorlage.name} (Kopie)` });
  kopiereRegeln(id, kopie.id);
  return kopie;
}

export function loesche(db: Datenbank, id: string): void {
  holeVorhandenen(id);
  if (id === agenten.standardAgentId) throw new Fehler(409, "Der Standard-Agent lässt sich nicht löschen.");
  if (id === sprachAgentId) throw new Fehler(409, "Der Sprachassistent gehört zum Mikrofon im Chat und lässt sich nicht löschen.");
  if (id === einrichterId) throw new Fehler(409, "Der Einrichter gehört zur App und lässt sich nicht löschen.");
  agenten.loescheAgent(db, id);
}

/**
 * Text aus dem Markdown-Modus: muss sich lesen lassen wie aus dem Formular (Name, bekannte Agenten und
 * Server …). Liefert die Daten zum Prüfen des Modells; gespeichert wird der Text, wie David ihn schrieb.
 */
export function pruefeText(id: string, text: string): AgentDaten {
  const { daten } = leseAgent(text, id, holeAlleServer().map((s) => s.schluessel));
  return pruefeEingabe(daten, id);
}

export function holeVorhandenen(id: string): Agent {
  const agent = agenten.holeAgent(id);
  if (!agent) throw new Fehler(404, "Agent nicht gefunden");
  return agent;
}

/**
 * Alle eingetragenen Server mit den Regeln dieses Agenten – auch die, die er (noch) nicht benutzt. Dazu
 * „skills“: die Regel für skript_ausfuehren (Skripte aus Skills, voreingestellt Freigabe), und „eingebaut“:
 * die Werkzeuge der App, die jeder Agent mitbekommt (voreingestellt Erlauben, E-162). Beim Einrichter dazu
 * „einrichtung“ (E-174).
 */
export function regelnDesAgenten(agentId: string): ServerRegeln[] {
  const server = holeAlleServer().map((server) => ({
    schluessel: server.schluessel,
    name: server.name,
    tools: server.tools,
    ...holeRegeln(agentId, server.schluessel),
  }));
  const skripte: ServerRegeln = {
    schluessel: skriptServer,
    name: "Skripte aus Skills",
    tools: [{ name: skriptTool, beschreibung: skriptBeschreibung, nurLesend: false }],
    ...holeRegeln(agentId, skriptServer),
  };
  const beschreibungen = eingebauteBeschreibungen();
  const eingebaut: ServerRegeln = {
    schluessel: eingebautServer,
    name: "Eingebaute Werkzeuge",
    tools: alleEingebauten.map((name) => ({ name, beschreibung: beschreibungen[name] ?? "", nurLesend: nurLesendeEingebaute.includes(name) })),
    ...holeRegeln(agentId, eingebautServer),
  };
  // Nur beim Einrichter: seine Werkzeuge (E-174), voreingestellt lesen erlaubt, schreiben mit Freigabe
  if (agentId !== einrichterId) return [...server, skripte, eingebaut];
  const einrichtungsTexte = einrichtungsBeschreibungen();
  const einrichtung: ServerRegeln = {
    schluessel: einrichtungServer,
    name: "Einrichtung",
    tools: Object.entries(einrichtungsTexte).map(([name, beschreibung]) => ({ name, beschreibung, nurLesend: nurLesendeEinrichtung.includes(name) })),
    ...holeRegeln(agentId, einrichtungServer),
  };
  return [...server, skripte, eingebaut, einrichtung];
}

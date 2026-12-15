// Die Agenten liegen als Dateien <id>.agent.md im Ordner agents/ des Instructions-Ordners (E-145), wie
// .github/agents/ in einem Repo. Die Dateien sind die Wahrheit: Die App liest sie bei jedem Zugriff neu –
// was David in Eclipse, VS Code oder einem Editor ändert, gilt sofort (in laufenden Chats ab der nächsten
// Sitzung). Format: agent-datei.ts. Die Regeln je Tool stehen mit in der Datei (tool-regeln.ts).
//
// Den Ordner gibt es einmal je Prozess, wie die MCP-Server (server-liste.ts).
import fs from "node:fs";
import path from "node:path";
import { einrichterId } from "../../gemeinsam/einrichter.ts";
import type { Agent, AgentDaten } from "../../gemeinsam/typen.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { Fehler } from "../fehler.ts";
import { alsName } from "../instructions/austausch.ts";
import { holeAlleServer } from "../mcp/server-liste.ts";
import { agentEndung, leseAgent, schreibeAgent, type Regeln } from "./agent-datei.ts";

/** Der Agent, der beim ersten Start aus einstellungen.json entsteht. Er lässt sich nicht löschen. */
export const standardAgentId = "standard";
/** Der Sprachassistent (sprache/sprach-agent.ts) – steht in der Liste gleich nach dem Standard-Agenten */
const sprachAgentId = "sprache";

/**
 * Erlaubte Kennungen (= Dateiname ohne .agent.md). Großbuchstaben und Punkte auch, damit Dateien aus Eclipse
 * oder VS Code so bleiben dürfen, wie sie heißen; nie / oder \, damit die Datei im Ordner bleibt.
 */
export const kennungsMuster = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

let ordner = "";

/** Beim Start (und in Tests): Agenten in diesem Ordner. Legt ihn an, falls es ihn nicht gibt. */
export function richteAgentenOrdnerEin(pfad: string): void {
  fs.mkdirSync(pfad, { recursive: true });
  ordner = pfad;
}

export function agentenOrdner(): string {
  if (!ordner) throw new Error("Der Agenten-Ordner ist nicht eingerichtet (richteAgentenOrdnerEin).");
  return ordner;
}

export function dateiVon(id: string): string | null {
  return kennungsMuster.test(id) ? path.join(agentenOrdner(), `${id}${agentEndung}`) : null;
}

/** Die Tools eines Servers, soweit die App sie ausgelesen hat – für tools: in der Datei */
function toolsVon(server: string): string[] {
  return holeAlleServer().find((s) => s.schluessel === server)?.tools.map((t) => t.name) ?? [];
}

const alleServer = () => holeAlleServer().map((s) => s.schluessel);

/** Text, Daten und Regeln eines Agenten; null, wenn es die Datei nicht gibt */
export function leseGespeichert(id: string): { text: string; daten: AgentDaten; regeln: Regeln } | null {
  const datei = dateiVon(id);
  if (!datei || !fs.existsSync(datei)) return null;
  const text = fs.readFileSync(datei, "utf8");
  const { daten, regeln } = leseAgent(text, id, alleServer());
  return { text, daten, regeln };
}

/** Schreibt Daten und Regeln; was sonst in der Datei steht, bleibt. */
export function speichere(id: string, daten: AgentDaten, regeln: Regeln): void {
  const datei = dateiVon(id);
  if (!datei) throw new Fehler(400, `Ungültige Kennung ${id}`);
  const vorher = fs.existsSync(datei) ? fs.readFileSync(datei, "utf8") : null;
  fs.writeFileSync(datei, schreibeAgent(vorher, daten, regeln, toolsVon), "utf8");
}

/** Die Datei, wie sie ist – für den Markdown-Modus der Agenten-Seite */
export function leseText(id: string): string {
  const gespeichert = leseGespeichert(id);
  if (!gespeichert) throw new Fehler(404, "Agent nicht gefunden");
  return gespeichert.text;
}

/** Speichert den Text, wie er ist (geprüft hat agenten-dienst.ts). Windows-Zeilenenden bleiben. */
export function schreibeText(id: string, text: string): void {
  const datei = dateiVon(id);
  if (!datei || !fs.existsSync(datei)) throw new Fehler(404, "Agent nicht gefunden");
  const vorher = fs.readFileSync(datei, "utf8");
  fs.writeFileSync(datei, vorher.includes("\r\n") ? text.replace(/\r?\n/g, "\r\n") : text, "utf8");
}

export function holeAgent(id: string): Agent | null {
  const gespeichert = leseGespeichert(id);
  return gespeichert ? { id, ...gespeichert.daten } : null;
}

/** Standard-Agent zuerst, dann der Sprachassistent und der Einrichter, dann nach Namen */
export function holeAlleAgenten(): Agent[] {
  const ids = fs
    .readdirSync(agentenOrdner(), { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(agentEndung))
    .map((e) => e.name.slice(0, -agentEndung.length))
    .filter((id) => kennungsMuster.test(id));
  const rang = (a: Agent) => (a.id === standardAgentId ? 0 : a.id === sprachAgentId ? 1 : a.id === einrichterId ? 2 : 3);
  return ids
    .flatMap((id) => holeAgent(id) ?? [])
    .sort((a, b) => rang(a) - rang(b) || a.name.localeCompare(b.name, "de"));
}

/** Eine Kennung aus dem Namen, die es noch nicht gibt: abap-entwickler, abap-entwickler-2, … */
export function freieKennung(name: string, auchBelegt: string[] = []): string {
  const basis = alsName(name).slice(0, 70) || "agent";
  const belegt = (id: string) => auchBelegt.includes(id) || fs.existsSync(dateiVon(id)!);
  if (!belegt(basis)) return basis;
  let n = 2;
  while (belegt(`${basis}-${n}`)) n++;
  return `${basis}-${n}`;
}

/** Legt den Agenten an und gibt ihn zurück. Ohne `id` entsteht die Kennung aus dem Namen. */
export function legeAgentAn(daten: AgentDaten, id: string = freieKennung(daten.name), regeln: Regeln = {}): Agent {
  const datei = dateiVon(id);
  if (!datei) throw new Fehler(400, `Ungültige Kennung ${id}`);
  if (fs.existsSync(datei)) throw new Fehler(409, `Den Agenten ${id} gibt es schon.`);
  speichere(id, daten, regeln);
  return holeAgent(id)!;
}

/** Ändert die Daten; die Regeln bleiben. */
export function aendereAgent(id: string, daten: AgentDaten): void {
  const gespeichert = leseGespeichert(id);
  if (!gespeichert) throw new Fehler(404, "Agent nicht gefunden");
  speichere(id, daten, gespeichert.regeln);
}

/**
 * Löscht die Datei des Agenten (mit seinen Regeln). Seine Chats übernimmt der Standard-Agent – so bleibt
 * ihr Verlauf erhalten und sie lassen sich weiterführen.
 */
export function loescheAgent(db: Datenbank, id: string): void {
  db.prepare(`UPDATE aufgaben SET agent_id = ? WHERE agent_id = ?`).run(standardAgentId, id);
  // Orchestratoren, die ihn beauftragen durften, verlieren ihn aus der Liste
  for (const agent of holeAlleAgenten()) {
    if (agent.beauftragt.includes(id)) aendereAgent(agent.id, { ...ohneId(agent), beauftragt: agent.beauftragt.filter((a) => a !== id) });
  }
  const datei = dateiVon(id);
  if (datei && fs.existsSync(datei)) fs.rmSync(datei);
}

/** Darf der Agent den Server benutzen? Wird bei jedem Tool-Aufruf neu gelesen. */
export function hatServer(agentId: string, server: string): boolean {
  return holeAgent(agentId)?.mcpServer.includes(server) ?? false;
}

/**
 * Eine Instruction bzw. ein Skill wurde umbenannt (`neu`) oder gelöscht (null): Die Zuordnung bei allen
 * Agenten zieht mit, damit nichts ins Leere zeigt.
 */
export function ersetzeZuordnung(art: "instructions" | "skills", alt: string, neu: string | null): void {
  for (const agent of holeAlleAgenten()) {
    if (!agent[art].includes(alt)) continue;
    const liste = agent[art].flatMap((p) => (p !== alt ? [p] : neu ? [neu] : []));
    aendereAgent(agent.id, { ...ohneId(agent), [art]: [...new Set(liste)] });
  }
}

export function ohneId(agent: Agent): AgentDaten {
  const { id: _id, ...daten } = agent;
  return daten;
}

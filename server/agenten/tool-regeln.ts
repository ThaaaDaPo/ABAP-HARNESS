// Regeln des Tool-Gateways: je Agent, Server und Tool eine Regel. Sie stehen in der Datei des Agenten unter
// regeln: (E-145), z. B. "jira/*: freigabe" (Standardregel des Servers) und "jira/ticket_lesen: erlauben".
import { eingebautServer, eingebautStandardRegel } from "../../gemeinsam/eingebaut.ts";
import type { ToolRegel } from "../../gemeinsam/typen.ts";
import { Fehler } from "../fehler.ts";
import { regelSchluessel, standardTool } from "./agent-datei.ts";
import { leseGespeichert, speichere } from "./agenten-ordner.ts";

export { alleRegeln, istRegel, standardTool } from "./agent-datei.ts";

/** Gilt, wenn für einen Server noch gar nichts eingestellt ist: lieber erst fragen. */
export const vorgabeRegel: ToolRegel = "freigabe";

/** Alle Regeln eines Agenten für einen Server: Standardregel und Regeln je Tool. */
export function holeRegeln(agentId: string, server: string) {
  const alle = leseGespeichert(agentId)?.regeln ?? {};
  // Die eingebauten Werkzeuge kommen standardmäßig mit (E-162)
  let standardRegel = server === eingebautServer ? eingebautStandardRegel : vorgabeRegel;
  const regeln: Record<string, ToolRegel> = {};
  const anfang = `${server}/`;
  for (const [schluessel, regel] of Object.entries(alle)) {
    if (!schluessel.startsWith(anfang)) continue;
    const tool = schluessel.slice(anfang.length);
    if (tool === standardTool) standardRegel = regel;
    else regeln[tool] = regel;
  }
  return { standardRegel, regeln };
}

/** Die Regel, die für genau dieses Tool gilt: eigene Regel, sonst Standardregel des Servers. */
export function regelFuer(agentId: string, server: string, tool: string): ToolRegel {
  const { standardRegel, regeln } = holeRegeln(agentId, server);
  return regeln[tool] ?? standardRegel;
}

function aendereRegeln(agentId: string, aenderung: (regeln: Record<string, ToolRegel>) => void): void {
  const gespeichert = leseGespeichert(agentId);
  if (!gespeichert) throw new Fehler(404, "Agent nicht gefunden");
  aenderung(gespeichert.regeln);
  speichere(agentId, gespeichert.daten, gespeichert.regeln);
}

export function setzeRegel(agentId: string, server: string, tool: string, regel: ToolRegel): void {
  aendereRegeln(agentId, (regeln) => void (regeln[regelSchluessel(server, tool)] = regel));
}

/** Entfernt die eigene Regel eines Tools; danach gilt wieder die Standardregel. */
export function entferneRegel(agentId: string, server: string, tool: string): void {
  aendereRegeln(agentId, (regeln) => void delete regeln[regelSchluessel(server, tool)]);
}

/** Übernimmt alle Regeln eines Agenten für einen anderen (beim Kopieren). */
export function kopiereRegeln(vonId: string, nachId: string): void {
  const von = leseGespeichert(vonId)?.regeln ?? {};
  aendereRegeln(nachId, (regeln) => Object.assign(regeln, von));
}

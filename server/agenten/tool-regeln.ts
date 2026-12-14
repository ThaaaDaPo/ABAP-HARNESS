// Regeln des Tool-Gateways: je Agent, Server und Tool eine Regel – im Chat und für geplante Aufgaben/Workflows
// (E-168). Sie stehen in der Datei des Agenten unter regeln: bzw. regeln-hintergrund: (E-145), z. B.
// "jira/*: freigabe" (Standardregel des Servers) und "jira/ticket_lesen: erlauben".
import { eingebautServer, eingebautStandardRegel } from "../../gemeinsam/eingebaut.ts";
import { geltendeRegel } from "../../gemeinsam/regeln.ts";
import type { ServerRegeln, ToolRegel, Umgebung } from "../../gemeinsam/typen.ts";
import { Fehler } from "../fehler.ts";
import { hintergrundVorsatz, regelSchluessel, standardTool } from "./agent-datei.ts";
import { leseGespeichert, speichere } from "./agenten-ordner.ts";

export { alleRegeln, istRegel, standardTool } from "./agent-datei.ts";

/** Gilt, wenn für einen Server noch gar nichts eingestellt ist: lieber erst fragen. */
export const vorgabeRegel: ToolRegel = "freigabe";

/** Alle Regeln eines Agenten für einen Server: Standardregel und Regeln je Tool, im Chat und im Hintergrund. */
export function holeRegeln(agentId: string, server: string): Pick<ServerRegeln, "standardRegel" | "regeln" | "hintergrund"> {
  const alle = leseGespeichert(agentId)?.regeln ?? {};
  // Die eingebauten Werkzeuge kommen standardmäßig mit (E-162)
  let standardRegel = server === eingebautServer ? eingebautStandardRegel : vorgabeRegel;
  const regeln: Record<string, ToolRegel> = {};
  const hintergrund: ServerRegeln["hintergrund"] = { standardRegel: null, regeln: {} };
  for (const [schluessel, regel] of Object.entries(alle)) {
    const imHintergrund = schluessel.startsWith(hintergrundVorsatz);
    const anfang = imHintergrund ? `${hintergrundVorsatz}${server}/` : `${server}/`;
    if (!schluessel.startsWith(anfang)) continue;
    const tool = schluessel.slice(anfang.length);
    if (imHintergrund) {
      if (tool === standardTool) hintergrund.standardRegel = regel;
      else hintergrund.regeln[tool] = regel;
    } else if (tool === standardTool) standardRegel = regel;
    else regeln[tool] = regel;
  }
  return { standardRegel, regeln, hintergrund };
}

/** Die Regel, die für genau dieses Tool gilt (gemeinsam/regeln.ts). */
export function regelFuer(agentId: string, server: string, tool: string, umgebung: Umgebung = "chat"): ToolRegel {
  return geltendeRegel(holeRegeln(agentId, server), tool, umgebung);
}

function aendereRegeln(agentId: string, aenderung: (regeln: Record<string, ToolRegel>) => void): void {
  const gespeichert = leseGespeichert(agentId);
  if (!gespeichert) throw new Fehler(404, "Agent nicht gefunden");
  aenderung(gespeichert.regeln);
  speichere(agentId, gespeichert.daten, gespeichert.regeln);
}

export function setzeRegel(agentId: string, server: string, tool: string, regel: ToolRegel, umgebung: Umgebung = "chat"): void {
  aendereRegeln(agentId, (regeln) => void (regeln[regelSchluessel(server, tool, umgebung)] = regel));
}

/** Entfernt die eigene Regel eines Tools; danach gilt wieder die Standardregel (im Hintergrund ggf. die des Chats). */
export function entferneRegel(agentId: string, server: string, tool: string, umgebung: Umgebung = "chat"): void {
  aendereRegeln(agentId, (regeln) => void delete regeln[regelSchluessel(server, tool, umgebung)]);
}

/** Übernimmt alle Regeln eines Agenten für einen anderen (beim Kopieren). */
export function kopiereRegeln(vonId: string, nachId: string): void {
  const von = leseGespeichert(vonId)?.regeln ?? {};
  aendereRegeln(nachId, (regeln) => Object.assign(regeln, von));
}

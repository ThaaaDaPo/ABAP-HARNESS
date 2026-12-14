// Eine Agenten-Datei <id>.agent.md lesen und schreiben (E-145) – nur Text, ohne Dateizugriff.
//
// Das Format ist das von GitHub Copilot in Eclipse und VS Code. So lässt sich ein Agent dort exportieren
// und hier importieren und umgekehrt:
//
//   ---
//   name: ABAP-Entwickler
//   description: Entwickelt ABAP im SAP-Entwicklungssystem
//   model: claude-sonnet-4.5
//   tools: ['adt/*', 'jira/ticket_lesen']     ← MCP-Server dieser App, als server/* bzw. server/tool
//   denkaufwand: high                          ← ab hier nur für diese App; Copilot übergeht sie
//   kontext: lang
//   instructions: ['abap.instructions.md']
//   skills: ['abap-review']
//   workflows: ['ticket-umsetzen']
//   beauftragt: ['doku-agent']
//   max-auftraege: 20
//   regeln:
//     adt/*: freigabe
//     adt/aktivieren: melden
//     eingebaut/plan_setzen: verbieten       ← eingebaute Werkzeuge der App (E-162)
//   regeln-hintergrund:                      ← in geplanten Aufgaben und Workflows (E-168); fehlt etwas, gilt regeln:
//     adt/*: freigabe
//   ---
//   Auftrag (Systemprompt) …
//
// Was den Vorgabewert hat, fehlt in der Datei (z. B. kontext: standard). Schlüssel, die die App nicht
// kennt (handoffs, argument-hint …), bleiben beim Speichern stehen, wie sie waren.
// Bis 2026-12-14 gab es projekt-tools: (angehakte Projekt-Werkzeuge). Die Liste wird beim Lesen zu Regeln –
// was fehlt, ist verboten – und verschwindet beim nächsten Speichern.
import { leseListe, leseZuordnung, listenZeilen, zuordnungsZeilen } from "../../gemeinsam/markdown/kopf-listen.ts";
import { fuegeKopfAn, kopfZeilen, leseKopfWerte, setzeKopfWert, setzeKopfZeilen, trenneKopf } from "../../gemeinsam/markdown/kopf.ts";
import { eingebautServer } from "../../gemeinsam/eingebaut.ts";
import { alleProjektWerkzeuge } from "../../gemeinsam/projekt.ts";
import type { AgentDaten, ToolRegel, Umgebung } from "../../gemeinsam/typen.ts";

export const agentEndung = ".agent.md";

/** Höchstzahl der Aufträge eines Orchestrators: Vorgabe und Grenze (gegen Endlosschleifen und Kosten) */
export const standardAuftraege = 12;
export const maxAuftraegeGrenze = 50;

export const alleRegeln: ToolRegel[] = ["erlauben", "melden", "freigabe", "verbieten"];
/** Platzhalter für die Standardregel eines Servers */
export const standardTool = "*";

export function istRegel(wert: unknown): wert is ToolRegel {
  return alleRegeln.includes(wert as ToolRegel);
}

/**
 * Regeln je "server/tool"; "server/*" ist die Standardregel des Servers. Die Regeln für geplante Aufgaben und
 * Workflows stehen in derselben Liste mit dem Vorsatz "hintergrund:" – in der Datei unter regeln-hintergrund:.
 */
export type Regeln = Record<string, ToolRegel>;

export const hintergrundVorsatz = "hintergrund:";

export const regelSchluessel = (server: string, tool: string, umgebung: Umgebung = "chat") =>
  `${umgebung === "hintergrund" ? hintergrundVorsatz : ""}${server}/${tool}`;

/** Schlüssel ohne Vorsatz ("hintergrund:adt/*" → "adt/*") */
export const ohneVorsatz = (schluessel: string) => (schluessel.startsWith(hintergrundVorsatz) ? schluessel.slice(hintergrundVorsatz.length) : schluessel);

export interface GelesenerAgent {
  daten: AgentDaten;
  regeln: Regeln;
  /** Die Einträge unter tools: wie in der Datei; null, wenn es tools: nicht gibt (bei Copilot: alle Tools) */
  tools: string[] | null;
  /** Steht `regeln:` in der Datei? Fehlt es, kommt die Datei wohl aus Eclipse oder VS Code. */
  mitRegeln: boolean;
}

const liste = (innen: string | null, schluessel: string): string[] | null => {
  const zeilen = kopfZeilen(innen, schluessel);
  return zeilen ? [...new Set(leseListe(zeilen))] : null;
};

/** Der Server eines tools-Eintrags ("adt/*" → "adt"); null bei Copilot-Werkzeugen wie "edit" */
export function serverVon(eintrag: string): string | null {
  const stelle = eintrag.indexOf("/");
  return stelle > 0 ? eintrag.slice(0, stelle) : null;
}

/**
 * Liest die Datei. Wirft nie: Was fehlt oder sich nicht lesen lässt, bekommt den Vorgabewert.
 * `alleServer`: Fehlt tools:, darf der Agent bei Copilot alle Tools benutzen – hier alle MCP-Server.
 */
export function leseAgent(text: string, id: string, alleServer: string[]): GelesenerAgent {
  const { innen, rumpf } = trenneKopf(text);
  const werte = leseKopfWerte(innen);
  const tools = liste(innen, "tools");
  const mcpServer = tools === null ? [...alleServer] : [...new Set(tools.flatMap((t) => serverVon(t) ?? []))];
  const projektTools = liste(innen, "projekt-tools");
  const max = Number.parseInt(werte["max-auftraege"] ?? "", 10);
  const regelZeilen = kopfZeilen(innen, "regeln");
  const regeln: Regeln = {};
  for (const [schluessel, regel] of Object.entries(regelZeilen ? leseZuordnung(regelZeilen) : {})) {
    if (serverVon(schluessel) && istRegel(regel)) regeln[schluessel] = regel;
  }
  const hintergrundZeilen = kopfZeilen(innen, "regeln-hintergrund");
  for (const [schluessel, regel] of Object.entries(hintergrundZeilen ? leseZuordnung(hintergrundZeilen) : {})) {
    if (serverVon(schluessel) && istRegel(regel)) regeln[hintergrundVorsatz + schluessel] = regel;
  }
  if (projektTools !== null) Object.assign(regeln, { ...projektRegeln(projektTools), ...regeln });
  return {
    daten: {
      name: werte.name?.trim() || id,
      beschreibung: werte.description?.trim() ?? "",
      auftrag: rumpf.trim(),
      modellWahl: {
        // In VS Code darf model auch eine Liste sein (erstes verfügbares) – hier zählt das erste
        modell: liste(innen, "model")?.[0] ?? "",
        denkaufwand: werte.denkaufwand?.trim() ?? "",
        kontext: werte.kontext?.trim() === "lang" ? "lang" : "standard",
      },
      mcpServer,
      instructions: liste(innen, "instructions") ?? [],
      skills: liste(innen, "skills") ?? [],
      workflows: liste(innen, "workflows") ?? [],
      beauftragt: (liste(innen, "beauftragt") ?? []).filter((a) => a !== id),
      maxAuftraege: max >= 1 && max <= maxAuftraegeGrenze ? max : standardAuftraege,
    },
    regeln,
    tools,
    mitRegeln: regelZeilen !== null || hintergrundZeilen !== null,
  };
}

/** Aus der früheren Liste der angehakten Projekt-Werkzeuge: die übrigen als verboten */
export function projektRegeln(angehakt: string[]): Regeln {
  return Object.fromEntries(alleProjektWerkzeuge.filter((t) => !angehakt.includes(t)).map((t) => [regelSchluessel(eingebautServer, t), "verbieten"]));
}

/**
 * Die tools:-Liste für Copilot: je Server "server/*". Sind einzelne Tools verboten, stehen nur die
 * übrigen da – so bekommt der Agent auch in Eclipse die verbotenen nicht. Sind alle verboten (oder kennt die
 * App die Tools nicht), bleibt "server/*": Daran erkennt die App beim Lesen, dass der Server angehakt ist.
 */
function toolsEintraege(mcpServer: string[], regeln: Regeln, toolsVon: (server: string) => string[]): string[] {
  return mcpServer.flatMap((server) => {
    const standard = regeln[regelSchluessel(server, standardTool)];
    const alle = toolsVon(server);
    const erlaubt = alle.filter((t) => (regeln[regelSchluessel(server, t)] ?? standard) !== "verbieten");
    if (erlaubt.length === alle.length || erlaubt.length === 0) return [regelSchluessel(server, standardTool)];
    return erlaubt.map((t) => regelSchluessel(server, t));
  });
}

/** Leere Liste oder Vorgabewert: Eintrag weglassen */
const wennNichtLeer = (schluessel: string, werte: string[]) => (werte.length > 0 ? listenZeilen(schluessel, werte) : null);

/**
 * Schreibt Daten und Regeln in die Datei. `vorher`: der bisherige Text (null bei einer neuen Datei) –
 * daraus bleiben unbekannte Schlüssel, Reihenfolge und Zeilenenden erhalten.
 * `toolsVon`: die Tools eines Servers, soweit bekannt.
 */
export function schreibeAgent(vorher: string | null, daten: AgentDaten, regeln: Regeln, toolsVon: (server: string) => string[]): string {
  let innen = vorher === null ? "" : (trenneKopf(vorher).innen ?? "");
  const { modell, denkaufwand, kontext } = daten.modellWahl;
  // Reihenfolge: zuerst, was Copilot kennt, dann die Angaben dieser App
  innen = setzeKopfWert(innen, "name", daten.name);
  innen = setzeKopfWert(innen, "description", daten.beschreibung.trim() || null);
  innen = setzeKopfWert(innen, "model", modell || null);
  innen = setzeKopfZeilen(innen, "tools", listenZeilen("tools", toolsEintraege(daten.mcpServer, regeln, toolsVon)));
  innen = setzeKopfWert(innen, "denkaufwand", denkaufwand || null);
  innen = setzeKopfWert(innen, "kontext", kontext === "lang" ? "lang" : null);
  innen = setzeKopfZeilen(innen, "instructions", wennNichtLeer("instructions", daten.instructions));
  innen = setzeKopfZeilen(innen, "skills", wennNichtLeer("skills", daten.skills));
  innen = setzeKopfZeilen(innen, "workflows", wennNichtLeer("workflows", daten.workflows));
  innen = setzeKopfZeilen(innen, "beauftragt", wennNichtLeer("beauftragt", daten.beauftragt));
  // Als Zahl, nicht als Text in Anführungszeichen (das täte setzeKopfWert)
  innen = setzeKopfZeilen(innen, "max-auftraege", daten.maxAuftraege === standardAuftraege ? null : [`max-auftraege: ${daten.maxAuftraege}`]);
  // Steht jetzt in regeln: (leseAgent hat die Liste umgewandelt)
  innen = setzeKopfZeilen(innen, "projekt-tools", null);
  const block = (schluessel: string, eintraege: [string, ToolRegel][]) =>
    setzeKopfZeilen(innen, schluessel, eintraege.length > 0 ? zuordnungsZeilen(schluessel, Object.fromEntries(eintraege.sort(([a], [b]) => a.localeCompare(b)))) : null);
  const alle = Object.entries(regeln);
  innen = block("regeln", alle.filter(([k]) => !k.startsWith(hintergrundVorsatz)));
  innen = block(
    "regeln-hintergrund",
    alle.filter(([k]) => k.startsWith(hintergrundVorsatz)).map(([k, r]): [string, ToolRegel] => [ohneVorsatz(k), r]),
  );

  const auftrag = daten.auftrag.trim();
  const text = fuegeKopfAn(innen, auftrag ? `\n${auftrag}\n` : "\n");
  // Zeilenenden so lassen, wie sie waren: Windows-Editoren schreiben oft \r\n
  return vorher?.includes("\r\n") ? text.replace(/\r?\n/g, "\r\n") : text;
}

// Eingebaute Werkzeuge (E-162): Werkzeuge der App, die jeder Agent ohne Zutun bekommt – Rückfrage, Plan,
// Download, Word/Excel/PowerPoint und im Projekt die Projekt-Werkzeuge. Sie haben Regeln wie die Tools eines MCP-Servers
// (Schlüssel „eingebaut“, z. B. regeln: eingebaut/plan_setzen: verbieten), aber anders als dort ist
// „Erlauben“ voreingestellt: Sie ändern nichts außerhalb des Chats – außer projekt_schreiben/-ersetzen.
//
// Nicht dabei: skript_ausfuehren (Regel unter „skills“, gehört zu den Skills), agent_beauftragen (über „Darf
// beauftragen“), workflow_starten (über die Workflows des Agenten) und ergebnis_melden (nur im Workflow).
import { alleProjektWerkzeuge } from "./projekt.ts";
import type { ToolRegel } from "./typen.ts";

/** Unter diesem Schlüssel stehen die Regeln (kein MCP-Server darf so heißen) */
export const eingebautServer = "eingebaut";

/** Gilt, solange für die eingebauten Werkzeuge nichts eingestellt ist */
export const eingebautStandardRegel: ToolRegel = "erlauben";

export const allgemeineWerkzeuge = ["rueckfrage_stellen", "plan_setzen", "datei_bereitstellen", "word_erstellen", "excel_erstellen", "powerpoint_erstellen"] as const;

export const alleEingebauten: readonly string[] = [...allgemeineWerkzeuge, ...alleProjektWerkzeuge];

/** Ändern nichts – im Probelauf eines Workflows ohne Freigabe (wie readOnlyHint bei MCP-Tools) */
export const nurLesendeEingebaute: readonly string[] = ["rueckfrage_stellen", "plan_setzen", "datei_bereitstellen", "projekt_lesen", "projekt_suchen"];

export function istEingebaut(name: string): boolean {
  return alleEingebauten.includes(name);
}

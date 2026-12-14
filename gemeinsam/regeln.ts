// Welche Regel für ein Tool gilt – für das Tool-Gateway und die Anzeige auf der Agenten-Seite.
// Jedes Tool hat zwei Regeln: im Chat und in geplanten Aufgaben/Workflows („hintergrund“). Für den Hintergrund
// gilt: eigene Regel des Tools, sonst Standardregel des Servers für den Hintergrund, sonst wie im Chat. So
// laufen bestehende Workflows unverändert, bis David dort etwas anderes einstellt.
import type { ServerRegeln, ToolRegel, Umgebung } from "./typen.ts";

type Regelsatz = Pick<ServerRegeln, "standardRegel" | "regeln" | "hintergrund">;

/** Die Regel im Chat: eigene Regel des Tools, sonst die Standardregel des Servers */
export function chatRegel(r: Regelsatz, tool: string): ToolRegel {
  return r.regeln[tool] ?? r.standardRegel;
}

/**
 * Was gilt, wenn das Tool im Hintergrund keine eigene Regel hat – Standardregel des Servers für den
 * Hintergrund oder, wenn die fehlt, die Regel des Tools im Chat.
 */
export function hintergrundVorgabe(r: Regelsatz, tool: string): ToolRegel {
  return r.hintergrund.standardRegel ?? chatRegel(r, tool);
}

export function geltendeRegel(r: Regelsatz, tool: string, umgebung: Umgebung): ToolRegel {
  const chat = chatRegel(r, tool);
  // Ausgeschaltet ist ausgeschaltet – überall
  if (umgebung === "chat" || chat === "verbieten") return chat;
  return r.hintergrund.regeln[tool] ?? hintergrundVorgabe(r, tool);
}

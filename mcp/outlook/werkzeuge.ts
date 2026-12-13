// Alle Tools des Outlook-MCP. Je Tool genau ein Schritt, damit sich je Agent fein einstellen lässt, was er
// ohne Rückfrage darf (Agenten-Seite → Regeln): Lesen, Entwurf, Senden, Ordnen, Kalender, Aufgaben.
// Ohne eigene Regel gilt wie bei jedem Server „Freigabe nötig“.
import type { ToolDefinition } from "../gemeinsam/mini-server.ts";
import type { OutlookKontext } from "./eingaben.ts";
import { erstelleAufgabenWerkzeuge } from "./werkzeuge-aufgaben.ts";
import { erstelleKalenderWerkzeuge } from "./werkzeuge-kalender.ts";
import { erstelleMailWerkzeuge } from "./werkzeuge-mail.ts";

export function erstelleWerkzeuge(holeKontext: () => Promise<OutlookKontext>): ToolDefinition[] {
  return [...erstelleMailWerkzeuge(holeKontext), ...erstelleKalenderWerkzeuge(holeKontext), ...erstelleAufgabenWerkzeuge(holeKontext)];
}

// Ruft Tools bei eingetragenen MCP-Servern auf, ohne Agent dazwischen.
// Gebraucht von der Simulation (statt Copilot) und vom Postfach: Bei einer Freigabe führt die
// Plattform den gespeicherten Aufruf selbst aus (V-05, E-44) – das kostet keine Tokens.
import type { McpServerDaten } from "../../gemeinsam/typen.ts";
import { startAngaben } from "./mcp-dienst.ts";
import { McpVerbindung, type AufrufErgebnis } from "./mcp-verbindung.ts";

/**
 * Unbenutzte Verbindungen schließen: Weil {workspace} je Aufgabe anders ist, gibt es z. B. vom ADT-MCP
 * je Aufgabe einen eigenen Prozess – die sollen sich nicht über den ganzen Tag ansammeln.
 */
const leerlaufMs = 10 * 60_000;

interface Offen {
  verbindung: Promise<McpVerbindung>;
  /** Laufende Aufrufe – solange einer läuft, wird nicht geschlossen */
  laufend: number;
  uhr: NodeJS.Timeout | null;
}

export class McpAufrufer {
  /**
   * Offene Verbindungen, damit nicht jeder Aufruf einen neuen Prozess startet (beim SAP-MCP
   * hieße das jedes Mal ein neues Cookie). Schlüssel sind die Startangaben: Ändert David den Befehl
   * oder läuft der Aufruf für eine andere Aufgabe, gibt es einen eigenen Prozess.
   */
  private verbindungen = new Map<string, Offen>();

  /** `workspaceOrdner`: Arbeitsordner der Aufgabe, für die aufgerufen wird (ersetzt {workspace}). */
  async rufeAuf(server: McpServerDaten, tool: string, argumente: unknown, workspaceOrdner: string): Promise<AufrufErgebnis> {
    const angaben = startAngaben(server, workspaceOrdner);
    const schluessel = JSON.stringify(angaben);
    let offen = this.verbindungen.get(schluessel);
    if (!offen) {
      offen = { verbindung: McpVerbindung.oeffne(angaben), laufend: 0, uhr: null };
      this.verbindungen.set(schluessel, offen);
    }
    if (offen.uhr) clearTimeout(offen.uhr);
    offen.laufend++;
    try {
      return await (await offen.verbindung).rufeAuf(tool, argumente);
    } catch (fehler) {
      // Kaputte Verbindung vergessen, beim nächsten Aufruf wird neu gestartet.
      this.schliesse(schluessel);
      throw fehler;
    } finally {
      offen.laufend--;
      if (offen.laufend === 0 && this.verbindungen.get(schluessel) === offen) {
        offen.uhr = setTimeout(() => this.schliesse(schluessel), leerlaufMs);
        offen.uhr.unref();
      }
    }
  }

  private schliesse(schluessel: string): void {
    const offen = this.verbindungen.get(schluessel);
    if (!offen) return;
    this.verbindungen.delete(schluessel);
    if (offen.uhr) clearTimeout(offen.uhr);
    offen.verbindung.then((v) => v.schliesse()).catch(() => {});
  }

  async schliesseAlle(): Promise<void> {
    for (const schluessel of [...this.verbindungen.keys()]) this.schliesse(schluessel);
  }
}

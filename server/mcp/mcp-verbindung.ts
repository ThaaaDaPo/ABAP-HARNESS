// Eigener kleiner MCP-Client (JSON-RPC), ohne Zusatzpaket – über stdio, HTTP oder SSE (transport/).
// Wird gebraucht, um die Tools eines Servers auszulesen, und in der Simulation, um sie aufzurufen.
// Im Copilot-Modus startet bzw. verbindet Copilot die Server selbst; dieser Client ist dann fürs
// Auslesen da und für Aufrufe, die die Plattform selbst ausführt (Freigabe ohne wartenden Agenten).
import type { McpTool } from "../../gemeinsam/typen.ts";
import { SseTransport, StreamableHttpTransport } from "./transport/http.ts";
import { StdioTransport } from "./transport/stdio.ts";
import type { StartAngaben, Transport, TransportEmpfaenger } from "./transport/transport.ts";

export type { StartAngaben } from "./transport/transport.ts";

export interface AufrufErgebnis {
  text: string;
  /** Der Server meldet, dass das Tool fehlgeschlagen ist (isError). */
  fehler: boolean;
}

interface Wartend {
  erledigt: (ergebnis: any) => void;
  scheitert: (fehler: Error) => void;
  zeitlimit: NodeJS.Timeout;
}

/** Großzügig, weil der SAP-MCP beim Start ggf. erst im Browser ein Cookie holt (bis 60 s). */
const standardZeitlimit = 120_000;
/** Ein Tool-Aufruf kann auf die SSO-Anmeldung in Edge warten (ADT-MCP, bis 3 Minuten) und dann noch arbeiten. */
const aufrufZeitlimit = 300_000;

function erstelleTransport(angaben: StartAngaben, empfaenger: TransportEmpfaenger): Transport {
  if (angaben.art === "stdio") return new StdioTransport(angaben, empfaenger);
  return angaben.art === "http" ? new StreamableHttpTransport(angaben, empfaenger) : new SseTransport(angaben, empfaenger);
}

export class McpVerbindung {
  private transport: Transport;
  private naechsteId = 1;
  private wartend = new Map<number, Wartend>();
  private beendet: Error | null = null;

  /** Startet den Server und führt die MCP-Begrüßung durch. */
  static async oeffne(angaben: StartAngaben): Promise<McpVerbindung> {
    const verbindung = new McpVerbindung(angaben);
    try {
      await verbindung.anfrage("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "abap-harness", version: "0.1.0" },
      });
      await verbindung.benachrichtige("notifications/initialized");
      return verbindung;
    } catch (fehler) {
      verbindung.schliesse();
      throw fehler;
    }
  }

  private constructor(angaben: StartAngaben) {
    this.transport = erstelleTransport(angaben, {
      nachricht: (nachricht) => this.beiNachricht(nachricht),
      beendet: (fehler) => this.alleScheitern(fehler),
    });
  }

  /** Liest alle Tools, auch wenn der Server sie seitenweise liefert. */
  async listeTools(): Promise<McpTool[]> {
    const tools: McpTool[] = [];
    let cursor: string | undefined;
    do {
      const seite = await this.anfrage("tools/list", cursor ? { cursor } : {});
      for (const tool of seite?.tools ?? []) {
        tools.push({
          name: String(tool.name),
          beschreibung: String(tool.description ?? ""),
          nurLesend: tool.annotations?.readOnlyHint === true,
        });
      }
      cursor = seite?.nextCursor;
    } while (cursor);
    return tools;
  }

  async rufeAuf(tool: string, argumente: unknown): Promise<AufrufErgebnis> {
    const ergebnis = await this.anfrage("tools/call", { name: tool, arguments: argumente ?? {} }, aufrufZeitlimit);
    const teile: { type: string; text?: string }[] = ergebnis?.content ?? [];
    const text = teile.map((teil) => (teil.type === "text" ? teil.text : `[${teil.type}]`)).join("\n");
    return { text, fehler: ergebnis?.isError === true };
  }

  schliesse(): void {
    this.transport.schliesse();
  }

  private anfrage(methode: string, parameter: unknown, zeitlimitMs = standardZeitlimit): Promise<any> {
    if (this.beendet) return Promise.reject(this.beendet);
    const id = this.naechsteId++;
    return new Promise((erledigt, scheitert) => {
      const zeitlimit = setTimeout(() => {
        this.wartend.delete(id);
        scheitert(new Error(`Keine Antwort auf ${methode} nach ${zeitlimitMs / 1000} s`));
      }, zeitlimitMs);
      this.wartend.set(id, { erledigt, scheitert, zeitlimit });
      // Kommt die Nachricht gar nicht an (HTTP-Fehler, Server weg), scheitert die Anfrage sofort.
      this.transport.sende({ jsonrpc: "2.0", id, method: methode, params: parameter }).catch((fehler: Error) => {
        const offen = this.wartend.get(id);
        if (!offen) return;
        this.wartend.delete(id);
        clearTimeout(offen.zeitlimit);
        offen.scheitert(fehler);
      });
    });
  }

  private benachrichtige(methode: string): Promise<void> {
    return this.transport.sende({ jsonrpc: "2.0", method: methode });
  }

  private beiNachricht(nachricht: any): void {
    // Anfragen des Servers an uns (z. B. roots/list) beantworten wir nicht inhaltlich,
    // aber mit einer Antwort, damit der Server nicht wartet.
    if (nachricht?.method && nachricht.id !== undefined) {
      void this.transport.sende({ jsonrpc: "2.0", id: nachricht.id, error: { code: -32601, message: "Nicht unterstützt" } }).catch(() => {});
      return;
    }
    if (nachricht?.id === undefined) return; // Benachrichtigung – brauchen wir nicht

    const wartend = this.wartend.get(nachricht.id);
    if (!wartend) return;
    this.wartend.delete(nachricht.id);
    clearTimeout(wartend.zeitlimit);
    if (nachricht.error) wartend.scheitert(new Error(nachricht.error.message ?? "Fehler vom Server"));
    else wartend.erledigt(nachricht.result);
  }

  private alleScheitern(fehler: Error): void {
    this.beendet ??= fehler;
    for (const wartend of this.wartend.values()) {
      clearTimeout(wartend.zeitlimit);
      wartend.scheitert(fehler);
    }
    this.wartend.clear();
  }
}

// Wie der MCP-Client mit einem Server spricht – austauschbar: als Prozess über stdio, über HTTP
// (Streamable HTTP) oder über das ältere SSE-Verfahren. Der Client (mcp-verbindung.ts) kennt nur diese
// Schnittstelle und kümmert sich um JSON-RPC: Anfragen nummerieren, Antworten zuordnen, Zeitlimits.

export type StartAngaben =
  | {
      art: "stdio";
      befehl: string;
      argumente: string[];
      umgebung: Record<string, string>;
      /** Absoluter Pfad */
      arbeitsordner: string;
    }
  | {
      /** http: Streamable HTTP (MCP ab 2025-03-26); sse: älteres Verfahren mit eigenem Ereignis-Strom */
      art: "http" | "sse";
      url: string;
      kopfzeilen: Record<string, string>;
    };

/** Was ein Transport an den Client meldet */
export interface TransportEmpfaenger {
  /** Eine JSON-RPC-Nachricht vom Server (Antwort, Benachrichtigung oder Anfrage) */
  nachricht(nachricht: any): void;
  /** Die Verbindung ist endgültig weg (Prozess beendet, Strom abgerissen) */
  beendet(fehler: Error): void;
}

export interface Transport {
  /** Schickt eine Nachricht. Scheitert das Versprechen, ist die Nachricht nicht angekommen. */
  sende(nachricht: object): Promise<void>;
  schliesse(): void;
}

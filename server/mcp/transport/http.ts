// MCP über HTTP – für Server, die schon laufen und nur über eine Adresse erreichbar sind.
//
// Streamable HTTP (MCP ab 2025-03-26): Jede Nachricht ist ein POST an die Adresse. Die Antwort kommt
// als JSON oder als kurzer Ereignis-Strom (SSE). Die Sitzungs-Kennung aus der Antwort auf initialize
// (Kopf Mcp-Session-Id) geht bei allen weiteren Anfragen mit.
//
// SSE (älteres Verfahren, MCP 2024-11-05): Ein GET öffnet einen dauerhaften Ereignis-Strom. Dessen erstes
// Ereignis „endpoint“ nennt die Adresse, an die die Nachrichten per POST gehen; die Antworten kommen
// über den Strom zurück.
import { leseSse } from "./sse-lesen.ts";
import type { StartAngaben, Transport, TransportEmpfaenger } from "./transport.ts";

type HttpAngaben = Extract<StartAngaben, { art: "http" | "sse" }>;

async function fehlerText(antwort: Response): Promise<string> {
  const text = (await antwort.text().catch(() => "")).trim().slice(0, 300);
  return `HTTP ${antwort.status}${antwort.statusText ? ` ${antwort.statusText}` : ""}${text ? `: ${text}` : ""}`;
}

/** fetch mit verständlicher Meldung, wenn der Server gar nicht erreichbar ist */
async function hole(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (fehler) {
    const grund = (fehler as { cause?: { message?: string } }).cause?.message ?? (fehler as Error).message;
    throw new Error(`Server unter ${url} nicht erreichbar: ${grund}`);
  }
}

export class StreamableHttpTransport implements Transport {
  private angaben: HttpAngaben;
  private empfaenger: TransportEmpfaenger;
  private sitzung: string | null = null;
  private protokoll: string | null = null;
  private abbruch = new AbortController();

  constructor(angaben: HttpAngaben, empfaenger: TransportEmpfaenger) {
    this.angaben = angaben;
    this.empfaenger = empfaenger;
  }

  private kopf(): Record<string, string> {
    return {
      ...this.angaben.kopfzeilen,
      ...(this.sitzung ? { "Mcp-Session-Id": this.sitzung } : {}),
      ...(this.protokoll ? { "MCP-Protocol-Version": this.protokoll } : {}),
    };
  }

  async sende(nachricht: object): Promise<void> {
    const antwort = await hole(this.angaben.url, {
      method: "POST",
      headers: { ...this.kopf(), "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify(nachricht),
      signal: this.abbruch.signal,
    });
    this.sitzung = antwort.headers.get("mcp-session-id") ?? this.sitzung;
    if (!antwort.ok) throw new Error(await fehlerText(antwort));
    // Benachrichtigungen beantwortet der Server nur mit 202 ohne Inhalt
    if (antwort.status === 202 || antwort.status === 204 || !antwort.body) return;

    const art = antwort.headers.get("content-type") ?? "";
    if (art.includes("text/event-stream")) {
      // Der Strom kann dauern (lange Tool-Aufrufe); die Antwort kommt über den Empfänger.
      void this.liesStrom(antwort.body);
      return;
    }
    const text = await antwort.text();
    if (!text.trim()) return;
    const daten = JSON.parse(text);
    for (const einzeln of Array.isArray(daten) ? daten : [daten]) this.weiter(einzeln);
  }

  private async liesStrom(strom: ReadableStream<Uint8Array>): Promise<void> {
    try {
      for await (const ereignis of leseSse(strom)) {
        if (ereignis.event !== "message") continue;
        try {
          this.weiter(JSON.parse(ereignis.data));
        } catch {
          // Kein JSON – übergehen
        }
      }
    } catch {
      // Abgebrochen (schliesse) oder Strom gerissen: Die wartende Anfrage läuft in ihr Zeitlimit.
    }
  }

  /** Merkt sich die ausgehandelte Protokoll-Version (gehört ab dann in jeden Kopf) und gibt weiter. */
  private weiter(nachricht: any): void {
    const version = nachricht?.result?.protocolVersion;
    if (typeof version === "string") this.protokoll = version;
    this.empfaenger.nachricht(nachricht);
  }

  schliesse(): void {
    this.abbruch.abort();
    // Sitzung beim Server beenden – wenn er das nicht kennt, ist es auch gut.
    if (this.sitzung) void fetch(this.angaben.url, { method: "DELETE", headers: this.kopf() }).catch(() => {});
  }
}

export class SseTransport implements Transport {
  private angaben: HttpAngaben;
  private empfaenger: TransportEmpfaenger;
  private abbruch = new AbortController();
  /** Die Adresse für Nachrichten, sobald der Server sie genannt hat */
  private ziel: Promise<string>;

  constructor(angaben: HttpAngaben, empfaenger: TransportEmpfaenger) {
    this.angaben = angaben;
    this.empfaenger = empfaenger;
    this.ziel = new Promise((erledigt, scheitert) => void this.oeffneStrom(erledigt, scheitert));
    // Scheitert schon das Öffnen, meldet sende() den Fehler – hier nicht unbehandelt liegen lassen.
    this.ziel.catch(() => {});
  }

  private async oeffneStrom(zielGefunden: (url: string) => void, scheitert: (fehler: Error) => void): Promise<void> {
    let ende: Error;
    try {
      const antwort = await hole(this.angaben.url, { headers: { ...this.angaben.kopfzeilen, Accept: "text/event-stream" }, signal: this.abbruch.signal });
      if (!antwort.ok || !antwort.body) throw new Error(await fehlerText(antwort));
      for await (const ereignis of leseSse(antwort.body)) {
        if (ereignis.event === "endpoint") zielGefunden(new URL(ereignis.data.trim(), this.angaben.url).toString());
        else if (ereignis.event === "message") {
          try {
            this.empfaenger.nachricht(JSON.parse(ereignis.data));
          } catch {
            // Kein JSON – übergehen
          }
        }
      }
      ende = new Error("Der Server hat den Ereignis-Strom beendet.");
    } catch (fehler) {
      ende = fehler as Error;
    }
    if (this.abbruch.signal.aborted) return;
    scheitert(ende);
    this.empfaenger.beendet(ende);
  }

  async sende(nachricht: object): Promise<void> {
    const ziel = await this.ziel;
    const antwort = await hole(ziel, {
      method: "POST",
      headers: { ...this.angaben.kopfzeilen, "Content-Type": "application/json" },
      body: JSON.stringify(nachricht),
      signal: this.abbruch.signal,
    });
    if (!antwort.ok) throw new Error(await fehlerText(antwort));
  }

  schliesse(): void {
    this.abbruch.abort();
  }
}

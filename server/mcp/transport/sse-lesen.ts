// Liest einen Ereignis-Strom (Server-Sent Events) aus einer HTTP-Antwort, ohne Zusatzpaket:
//   event: message
//   data: {"jsonrpc":"2.0",...}
//   (Leerzeile = Ende des Ereignisses)
// Mehrere data-Zeilen gehören zusammen (mit Zeilenumbruch verbunden), Zeilen mit ":" sind Kommentare.

export interface SseEreignis {
  /** Leer = "message" */
  event: string;
  data: string;
}

export async function* leseSse(strom: ReadableStream<Uint8Array>): AsyncGenerator<SseEreignis> {
  const dekodierer = new TextDecoder();
  let puffer = "";
  let event = "";
  let daten: string[] = [];
  for await (const stueck of strom as unknown as AsyncIterable<Uint8Array>) {
    puffer += dekodierer.decode(stueck, { stream: true });
    let ende: number;
    while ((ende = puffer.search(/\r?\n/)) >= 0) {
      const zeile = puffer.slice(0, ende);
      puffer = puffer.slice(ende + (puffer[ende] === "\r" ? 2 : 1));
      if (zeile === "") {
        if (daten.length > 0) yield { event: event || "message", data: daten.join("\n") };
        event = "";
        daten = [];
      } else if (zeile.startsWith(":")) {
        continue;
      } else {
        const trenner = zeile.indexOf(":");
        const feld = trenner < 0 ? zeile : zeile.slice(0, trenner);
        const wert = trenner < 0 ? "" : zeile.slice(trenner + 1).replace(/^ /, "");
        if (feld === "event") event = wert;
        else if (feld === "data") daten.push(wert);
      }
    }
  }
  if (daten.length > 0) yield { event: event || "message", data: daten.join("\n") };
}

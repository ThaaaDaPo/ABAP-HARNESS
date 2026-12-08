// Prüft den MCP-Client über HTTP: Streamable HTTP (Antwort als JSON oder als Ereignis-Strom, Sitzungs-
// Kennung und Protokoll-Version im Kopf) und das ältere SSE-Verfahren – gegen einen kleinen Testserver im
// selben Prozess. Dazu verständliche Fehler bei falscher Adresse und abgelehnter Anmeldung. npm test
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { McpVerbindung } from "./mcp-verbindung.ts";

/** Was der Testserver auf eine JSON-RPC-Anfrage antwortet */
function antwortAuf(anfrage: any): unknown {
  switch (anfrage.method) {
    case "initialize":
      return { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "test", version: "1" } };
    case "tools/list":
      return { tools: [{ name: "echo", description: "Gibt den Text zurück", annotations: { readOnlyHint: true }, inputSchema: { type: "object" } }] };
    case "tools/call":
      return { content: [{ type: "text", text: `Echo: ${anfrage.params.arguments.text}` }], isError: false };
  }
  return {};
}

const koepfe: http.IncomingHttpHeaders[] = [];
/** Offene Ereignis-Ströme des älteren SSE-Verfahrens */
let sseStrom: http.ServerResponse | null = null;

const server = http.createServer((anfrage, antwort) => {
  let text = "";
  anfrage.on("data", (stueck) => (text += stueck));
  anfrage.on("end", () => {
    const pfad = anfrage.url ?? "";
    if (anfrage.headers.authorization !== "Bearer test") {
      antwort.writeHead(401).end("Anmeldung fehlt");
      return;
    }
    // Streamable HTTP
    if (pfad === "/mcp" && anfrage.method === "POST") {
      koepfe.push(anfrage.headers);
      const nachricht = JSON.parse(text);
      if (nachricht.id === undefined) return void antwort.writeHead(202).end();
      const inhalt = { jsonrpc: "2.0", id: nachricht.id, result: antwortAuf(nachricht) };
      if (nachricht.method === "tools/list") {
        // Antwort als kurzer Ereignis-Strom, mit Kommentar und Ping davor
        antwort.writeHead(200, { "Content-Type": "text/event-stream" });
        antwort.write(": hallo\n\nevent: ping\ndata: {}\n\n");
        antwort.end(`event: message\ndata: ${JSON.stringify(inhalt)}\n\n`);
        return;
      }
      antwort.writeHead(200, { "Content-Type": "application/json", ...(nachricht.method === "initialize" ? { "Mcp-Session-Id": "sitzung-42" } : {}) });
      antwort.end(JSON.stringify(inhalt));
      return;
    }
    if (pfad === "/mcp" && anfrage.method === "DELETE") return void antwort.writeHead(200).end();
    // Älteres SSE-Verfahren
    if (pfad === "/sse" && anfrage.method === "GET") {
      antwort.writeHead(200, { "Content-Type": "text/event-stream" });
      antwort.write("event: endpoint\ndata: /nachrichten?sitzung=7\n\n");
      sseStrom = antwort;
      return;
    }
    if (pfad.startsWith("/nachrichten") && anfrage.method === "POST") {
      const nachricht = JSON.parse(text);
      antwort.writeHead(202).end();
      if (nachricht.id !== undefined) sseStrom?.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: nachricht.id, result: antwortAuf(nachricht) })}\n\n`);
      return;
    }
    antwort.writeHead(404).end();
  });
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const basis = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => {
  sseStrom?.end();
  server.closeAllConnections();
  server.close();
});

const anmeldung = { Authorization: "Bearer test" };

async function pruefe(verbindung: McpVerbindung) {
  try {
    assert.deepEqual(await verbindung.listeTools(), [{ name: "echo", beschreibung: "Gibt den Text zurück", nurLesend: true }]);
    assert.deepEqual(await verbindung.rufeAuf("echo", { text: "hallo" }), { text: "Echo: hallo", fehler: false });
  } finally {
    verbindung.schliesse();
  }
}

test("Streamable HTTP: Tools auslesen (Antwort als Ereignis-Strom) und aufrufen (JSON); Sitzung und Version im Kopf", async () => {
  koepfe.length = 0;
  await pruefe(await McpVerbindung.oeffne({ art: "http", url: `${basis}/mcp`, kopfzeilen: anmeldung }));
  assert.equal(koepfe[0]["mcp-session-id"], undefined, "initialize kommt ohne Sitzung");
  assert.ok(koepfe.slice(1).every((k) => k["mcp-session-id"] === "sitzung-42" && k["mcp-protocol-version"] === "2025-06-18"));
  assert.match(String(koepfe[0].accept), /application\/json.*text\/event-stream/);
});

test("SSE (älteres Verfahren): Adresse aus dem endpoint-Ereignis, Antworten über den Strom", async () => {
  await pruefe(await McpVerbindung.oeffne({ art: "sse", url: `${basis}/sse`, kopfzeilen: anmeldung }));
});

test("HTTP: verständliche Fehler bei abgelehnter Anmeldung und nicht erreichbarem Server", async () => {
  await assert.rejects(McpVerbindung.oeffne({ art: "http", url: `${basis}/mcp`, kopfzeilen: {} }), /HTTP 401.*Anmeldung fehlt/);
  await assert.rejects(McpVerbindung.oeffne({ art: "sse", url: `${basis}/sse`, kopfzeilen: {} }), /HTTP 401/);
  await assert.rejects(McpVerbindung.oeffne({ art: "http", url: "http://127.0.0.1:1/mcp", kopfzeilen: {} }), /nicht erreichbar/);
});

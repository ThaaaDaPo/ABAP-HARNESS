// Prüft mcp.json: Format wie bei GitHub Copilot, Meldungen bei Fehlern, Speichern aus dem Editor,
// Übernahme der alten Tabelle mcp_server und die Stellvertreter beim ersten Start. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { oeffneDatenbank } from "../datenbank/datenbank.ts";
import { ergaenzeDatei, speichereDatei, werteAus } from "./mcp-datei.ts";
import { holeServer, merkeTools, richteMcpEin, ladeDatei, toolsVeraltet, dateiGeaendert } from "./server-liste.ts";
import { richteStellvertreterEin } from "./stellvertreter.ts";
import { uebernimmServerAusDatenbank } from "./uebernahme-aus-datenbank.ts";

const neuerOrdner = () => fs.mkdtempSync(path.join(os.tmpdir(), "harness-mcp-"));

test("Format wie bei Copilot: stdio und http, type darf fehlen, auch mcpServers", () => {
  const { server, meldungen } = werteAus(
    JSON.stringify({
      servers: {
        jira: { type: "stdio", command: "npx", args: ["-y", "jira-mcp", "{workspace}"], env: { TOKEN: "x" }, cwd: "D:/mcp" },
        github: { url: "https://api.githubcopilot.com/mcp/", headers: { Authorization: "Bearer y" } },
        alt: { type: "sse", url: "http://localhost:9000/sse" },
        lokal: { type: "local", command: "node" },
      },
    }),
  );
  assert.deepEqual(meldungen, []);
  assert.deepEqual(
    server.map((s) => [s.schluessel, s.name, s.art]),
    [["jira", "jira", "stdio"], ["github", "github", "http"], ["alt", "alt", "sse"], ["lokal", "lokal", "stdio"]],
  );
  assert.deepEqual([server[0].befehl, server[0].argumente, server[0].umgebung, server[0].arbeitsordner], ["npx", ["-y", "jira-mcp", "{workspace}"], { TOKEN: "x" }, "D:/mcp"]);
  assert.deepEqual([server[1].url, server[1].kopfzeilen], ["https://api.githubcopilot.com/mcp/", { Authorization: "Bearer y" }]);

  const cli = werteAus(JSON.stringify({ mcpServers: { fs: { command: "node" } } }));
  assert.deepEqual(cli.server.map((s) => s.schluessel), ["fs"]);
  assert.deepEqual(werteAus("  "), { server: [], meldungen: [] }, "leere Datei = keine eigenen Server");
});

test("Fehlerhafte Einträge werden gemeldet und nicht benutzt, die anderen schon", () => {
  const { server, meldungen } = werteAus(
    JSON.stringify({
      servers: {
        "github-mcp": { url: "https://x/mcp" },
        ohne_befehl: { args: [] },
        falsche_url: { type: "http", url: "ftp://x" },
        falscher_typ: { type: "websocket", url: "ws://x" },
        gut: { command: "node" },
      },
    }),
  );
  assert.deepEqual(server.map((s) => s.schluessel), ["gut"]);
  assert.equal(meldungen.length, 4);
  assert.match(meldungen[0], /^github-mcp: .*kein Bindestrich.*"github_mcp"/);
  assert.match(meldungen[1], /^ohne_befehl: .*"command"/);
  assert.match(meldungen[2], /^falsche_url: .*https:\/\//);
  assert.match(meldungen[3], /^falscher_typ: .*"type"/);

  assert.match(werteAus("{ servers: ").meldungen[0], /Kein gültiges JSON/);
  assert.match(werteAus(`{ "server": {} }`).meldungen[0], /Es fehlt "servers"/);
});

test("Speichern aus dem Editor nur, wenn alles stimmt; Änderungen von außen werden bemerkt", () => {
  const datei = path.join(neuerOrdner(), "mcp.json");
  assert.throws(() => speichereDatei(datei, JSON.stringify({ servers: { "a-b": { command: "node" } } })), /Nicht gespeichert:\na-b:/);
  assert.equal(fs.existsSync(datei), false);

  speichereDatei(datei, JSON.stringify({ servers: { jira: { command: "node", args: ["a.js"] } } }));
  richteMcpEin(datei);
  const jira = holeServer("jira")!;
  assert.equal(jira.eingebaut, false);
  assert.equal(toolsVeraltet(jira), true, "noch nie ausgelesen");
  merkeTools(jira, [{ name: "ticket_lesen", beschreibung: "", nurLesend: true }]);
  assert.equal(toolsVeraltet(holeServer("jira")!), false);
  assert.equal(dateiGeaendert(), false);

  // Von außen geändert: andere Argumente – die Tools gelten als veraltet, bleiben aber bis zum Auslesen sichtbar
  fs.writeFileSync(datei, JSON.stringify({ servers: { jira: { command: "node", args: ["b.js"] } } }));
  fs.utimesSync(datei, new Date(), new Date(Date.now() + 5000));
  assert.equal(dateiGeaendert(), true);
  ladeDatei();
  assert.equal(toolsVeraltet(holeServer("jira")!), true);
  assert.equal(holeServer("jira")!.tools.length, 1);

  // Entfernt: weg, samt Tools
  fs.writeFileSync(datei, JSON.stringify({ servers: {} }));
  ladeDatei();
  assert.equal(holeServer("jira"), null);
});

test("Ergänzen lässt Vorhandenes stehen und schreibt in mcpServers, wenn die Datei das benutzt", () => {
  const datei = path.join(neuerOrdner(), "mcp.json");
  fs.writeFileSync(datei, JSON.stringify({ mcpServers: { jira: { command: "eigener" } } }));
  const daten = (schluessel: string) => ({ schluessel, name: schluessel, befehl: "node", argumente: [], umgebung: {}, arbeitsordner: "" });
  assert.deepEqual(ergaenzeDatei(datei, [daten("jira"), daten("sap")]), ["sap"]);
  const inhalt = JSON.parse(fs.readFileSync(datei, "utf8"));
  assert.deepEqual(inhalt, { mcpServers: { jira: { command: "eigener" }, sap: { type: "stdio", command: "node", args: [] } } });

  fs.writeFileSync(datei, "{ kaputt");
  assert.equal(ergaenzeDatei(datei, [daten("neu")]), null);
  assert.equal(fs.readFileSync(datei, "utf8"), "{ kaputt", "kaputte Datei bleibt, wie sie ist");
});

test("Alte Tabelle mcp_server: eigene Server wandern nach mcp.json, der eingebaute nicht; die Tabelle ist danach weg", () => {
  const ordner = neuerOrdner();
  const db = oeffneDatenbank(ordner);
  // Stand bis 2026-12-12 auf dem Firmenrechner
  db.exec(`
    CREATE TABLE mcp_server (schluessel TEXT PRIMARY KEY, name TEXT NOT NULL, befehl TEXT NOT NULL, argumente TEXT NOT NULL,
      umgebung TEXT NOT NULL, arbeitsordner TEXT NOT NULL, tools TEXT NOT NULL, tools_gelesen_am TEXT, lese_fehler TEXT,
      erstellt_am TEXT NOT NULL, art TEXT NOT NULL DEFAULT 'stdio', url TEXT NOT NULL DEFAULT '', kopfzeilen TEXT NOT NULL DEFAULT '{}',
      eingebaut INTEGER NOT NULL DEFAULT 0);
    INSERT INTO mcp_server VALUES ('jira', 'Jira', 'node', '["j.js"]', '{"T":"1"}', '', '[]', NULL, NULL, '1', 'stdio', '', '{}', 0);
    INSERT INTO mcp_server VALUES ('atlassian', 'Atlassian', '', '[]', '{}', '', '[]', NULL, NULL, '2', 'http', 'https://a/mcp', '{"Authorization":"x"}', 0);
    INSERT INTO mcp_server VALUES ('adt', 'ADT', 'node', '[]', '{}', '', '[]', NULL, NULL, '0', 'stdio', '', '{}', 1);
  `);
  const datei = path.join(ordner, "mcp.json");

  // Kaputte Datei: nichts geht verloren, die Tabelle bleibt für den nächsten Start
  fs.writeFileSync(datei, "{");
  uebernimmServerAusDatenbank(db, datei);
  assert.ok(db.prepare(`SELECT name FROM sqlite_master WHERE name = 'mcp_server'`).get());

  fs.rmSync(datei);
  uebernimmServerAusDatenbank(db, datei);
  assert.deepEqual(JSON.parse(fs.readFileSync(datei, "utf8")), {
    servers: {
      jira: { type: "stdio", command: "node", args: ["j.js"], env: { T: "1" } },
      atlassian: { type: "http", url: "https://a/mcp", headers: { Authorization: "x" } },
    },
  });
  assert.equal(db.prepare(`SELECT name FROM sqlite_master WHERE name = 'mcp_server'`).get(), undefined);
  // Ein zweiter Start ändert nichts mehr
  uebernimmServerAusDatenbank(db, datei);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(datei, "utf8")).servers).length, 2);
});

test("Stellvertreter: beim ersten Start in mcp.json mit Regeln, danach nie wieder", () => {
  const ordner = neuerOrdner();
  const db = oeffneDatenbank(ordner);
  const datei = path.join(ordner, "mcp.json");
  // Die Regeln bekommt der Standard-Agent, den es beim ersten Start erst danach gibt
  const regeln = richteStellvertreterEin(db, datei);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(datei, "utf8")).servers), ["sap", "jira"]);
  assert.equal(regeln["jira/ticket_lesen"], "erlauben");

  // Gelöscht bleibt gelöscht
  fs.writeFileSync(datei, JSON.stringify({ servers: {} }));
  richteStellvertreterEin(db, datei);
  assert.deepEqual(JSON.parse(fs.readFileSync(datei, "utf8")).servers, {});
});

test("Der Name skills ist für die Skripte aus Skills reserviert", () => {
  const { server, meldungen } = werteAus(JSON.stringify({ servers: { skills: { command: "node" } } }));
  assert.deepEqual(server, []);
  assert.match(meldungen[0], /reserviert/);
});

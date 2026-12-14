// Prüft, dass Datenbanken aus früheren Schritten (Firmenrechner) nachgerüstet werden. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { richteStandardAgentenEin } from "../agenten/agenten-dienst.ts";
import type { Einstellungen } from "../einstellungen.ts";
import { holeAgent, richteAgentenOrdnerEin, standardAgentId } from "../agenten/agenten-ordner.ts";
import { uebernimmAgentenAusDatenbank } from "../agenten/aus-datenbank.ts";
import { regelFuer } from "../agenten/tool-regeln.ts";
import { holeAufgabe } from "./aufgaben.ts";
import { oeffneDatenbank } from "./datenbank.ts";
import { richteTestMcpEin } from "../testhilfe.ts";

test("Postfach aus Schritt 2 wird nachgerüstet, alte Einträge bleiben", () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-db-"));
  const alt = new DatabaseSync(path.join(ordner, "harness.db"));
  alt.exec(`
    CREATE TABLE aufgaben (id TEXT PRIMARY KEY, titel TEXT NOT NULL, status TEXT NOT NULL, sitzung_id TEXT, erstellt_am TEXT NOT NULL);
    CREATE TABLE postfach (nr INTEGER PRIMARY KEY AUTOINCREMENT, aufgabe_id TEXT NOT NULL, art TEXT NOT NULL, server TEXT NOT NULL,
      tool TEXT NOT NULL, argumente TEXT NOT NULL, ergebnis TEXT, status TEXT NOT NULL, erstellt_am TEXT NOT NULL);
    INSERT INTO aufgaben VALUES ('a1', 'Alt', 'bereit', NULL, '');
    INSERT INTO postfach (aufgabe_id, art, server, tool, argumente, status, erstellt_am) VALUES ('a1', 'freigabe', 'jira', 'seite_anlegen', '{}', 'offen', '');
  `);
  alt.close();

  const db = oeffneDatenbank(ordner);
  const zeile = { ...(db.prepare(`SELECT nr, weiter_nach_freigabe, antwort, erledigt_am FROM postfach`).get() as object) };
  assert.deepEqual(zeile, { nr: 1, weiter_nach_freigabe: 0, antwort: null, erledigt_am: null });
  // Zweites Öffnen darf nicht scheitern
  db.close();
  oeffneDatenbank(ordner).close();
});

test("Erster Start: Chats aus Schritt 3 gehören dem Standard-Agenten, der alle Server bekommt", () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-db-"));
  const alt = oeffneDatenbank(ordner);
  alt.prepare(`INSERT INTO aufgaben (id, titel, status, erstellt_am) VALUES ('a1', 'Alt', 'bereit', '')`).run();
  alt.close();
  richteTestMcpEin(ordner, [{ schluessel: "atlassian", name: "atlassian", befehl: "node", argumente: [], umgebung: {}, arbeitsordner: "" }]);

  const db = oeffneDatenbank(ordner);
  richteAgentenOrdnerEin(path.join(ordner, "agents"));
  const einstellungen = { agent: { name: "Assistent", auftrag: "Hilf." }, modell: "gpt-x" } as Einstellungen;
  richteStandardAgentenEin(einstellungen);
  const agent = holeAgent(standardAgentId);
  assert.deepEqual(
    [agent?.name, agent?.auftrag, agent?.modellWahl.modell, agent?.mcpServer],
    ["Assistent", "Hilf.", "gpt-x", ["atlassian"]],
  );
  assert.ok(fs.existsSync(path.join(ordner, "agents", "standard.agent.md")));
  assert.equal(holeAufgabe(db, "a1")?.agentId, standardAgentId);
  // Ein zweiter Start ändert nichts mehr – auch nicht, wenn einstellungen.json inzwischen anders ist
  richteStandardAgentenEin({ ...einstellungen, agent: { name: "Neu", auftrag: "" } });
  assert.equal(holeAgent(standardAgentId)?.name, "Assistent");
});

test("Agenten aus der Datenbank werden Dateien; Verweise auf die alte Kennung ziehen mit (E-145)", () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-db-"));
  const db = oeffneDatenbank(ordner);
  const uuid = "0f3c2b1a-1111-4222-8333-944455556666";
  // Stand bis 2026-12-13: Tabellen agenten und tool_regeln
  db.exec(`
    CREATE TABLE agenten (id TEXT PRIMARY KEY, name TEXT NOT NULL, auftrag TEXT NOT NULL, modell TEXT NOT NULL, denkaufwand TEXT NOT NULL,
      kontext TEXT NOT NULL, mcp_server TEXT NOT NULL, instructions TEXT NOT NULL, skills TEXT NOT NULL, erstellt_am TEXT NOT NULL,
      workflows TEXT NOT NULL DEFAULT '[]', beauftragt TEXT NOT NULL DEFAULT '[]', max_auftraege INTEGER NOT NULL DEFAULT 12,
      projekt_tools TEXT NOT NULL DEFAULT '[]');
    CREATE TABLE tool_regeln (agent_id TEXT NOT NULL, server TEXT NOT NULL, tool TEXT NOT NULL, regel TEXT NOT NULL, PRIMARY KEY (agent_id, server, tool));
  `);
  db.prepare(`INSERT INTO agenten VALUES ('standard', 'Assistent', 'Hilf.', '', '', 'standard', '["jira"]', '[]', '[]', '1', '[]', ?, 20, '[]')`).run(
    JSON.stringify([uuid]),
  );
  db.prepare(`INSERT INTO agenten VALUES (?, 'ABAP-Entwickler', 'Du entwickelst ABAP.', 'gross', 'high', 'lang', '["adt"]', '["abap.instructions.md"]', '[]', '2', '[]', '[]', 12, '["projekt_lesen"]')`).run(uuid);
  db.prepare(`INSERT INTO tool_regeln VALUES ('standard', 'jira', '*', 'melden'), (?, 'adt', 'aktivieren', 'verbieten')`).run(uuid);
  db.prepare(`INSERT INTO aufgaben (id, titel, status, erstellt_am, agent_id) VALUES ('a1', 'Chat', 'bereit', '', ?)`).run(uuid);
  const workflowOrdner = path.join(ordner, "workflows");
  fs.mkdirSync(workflowOrdner);
  fs.writeFileSync(path.join(workflowOrdner, "w.workflow.json"), JSON.stringify({ knoten: [{ konfiguration: { agentId: uuid } }] }));

  richteAgentenOrdnerEin(path.join(ordner, "agents"));
  const umbenannt = uebernimmAgentenAusDatenbank(db, workflowOrdner);
  assert.deepEqual([...umbenannt], [[uuid, "abap-entwickler"]]);

  const entwickler = holeAgent("abap-entwickler");
  assert.deepEqual(
    [entwickler?.name, entwickler?.auftrag, entwickler?.modellWahl, entwickler?.mcpServer, entwickler?.instructions],
    ["ABAP-Entwickler", "Du entwickelst ABAP.", { modell: "gross", denkaufwand: "high", kontext: "lang" }, ["adt"], ["abap.instructions.md"]],
  );
  // Nicht angehakte Projekt-Werkzeuge sind jetzt verbotene eingebaute Werkzeuge (E-162)
  assert.deepEqual(
    ["projekt_lesen", "projekt_schreiben"].map((tool) => regelFuer("abap-entwickler", "eingebaut", tool)),
    ["erlauben", "verbieten"],
  );
  assert.deepEqual([holeAgent(standardAgentId)?.beauftragt, holeAgent(standardAgentId)?.maxAuftraege], [["abap-entwickler"], 20]);
  assert.equal(regelFuer(standardAgentId, "jira", "ticket_lesen"), "melden");
  assert.equal(regelFuer("abap-entwickler", "adt", "aktivieren"), "verbieten");
  assert.equal(holeAufgabe(db, "a1")?.agentId, "abap-entwickler");
  assert.match(fs.readFileSync(path.join(workflowOrdner, "w.workflow.json"), "utf8"), /"agentId":"abap-entwickler"/);
  // Die Tabellen sind weg; ein zweiter Start ändert nichts
  assert.equal(db.prepare(`SELECT name FROM sqlite_master WHERE name IN ('agenten', 'tool_regeln')`).get(), undefined);
  assert.equal(uebernimmAgentenAusDatenbank(db, workflowOrdner).size, 0);
});

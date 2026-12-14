// Prüft das Tool-Gateway mit einer frischen Datenbank in einem Temp-Ordner. Läuft ohne Copilot: npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Ereignis } from "../../gemeinsam/typen.ts";
import { legeAgentAn, richteAgentenOrdnerEin } from "../agenten/agenten-ordner.ts";
import { oeffneDatenbank } from "../datenbank/datenbank.ts";
import { setzeRegel, standardTool } from "../agenten/tool-regeln.ts";
import { holeServer, merkeTools } from "../mcp/server-liste.ts";
import { richteTestMcpEin } from "../testhilfe.ts";
import type { NutzerEntscheidung } from "../postfach/entscheidungen.ts";
import { ToolGateway } from "./gateway.ts";

/** Frische Datenbank mit einem Server "jira" und einer leeren Aufgabe. */
function aufbauen() {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-gateway-"));
  const db = oeffneDatenbank(ordner);
  db.prepare(`INSERT INTO aufgaben (id, titel, status, erstellt_am) VALUES ('a1', 'Test', 'bereit', '')`).run();
  richteTestMcpEin(ordner, [{ schluessel: "jira", name: "jira", befehl: "node", argumente: [], umgebung: {}, arbeitsordner: "" }]);
  merkeTools(holeServer("jira")!, [
    { name: "ticket_lesen", beschreibung: "", nurLesend: true },
    { name: "ticket_loeschen", beschreibung: "", nurLesend: false },
  ]);
  // Der Agent darf den Server benutzen (Agenten-Seite)
  richteAgentenOrdnerEin(path.join(ordner, "agents"));
  const agent = { beschreibung: "", auftrag: "", modellWahl: { modell: "", denkaufwand: "", kontext: "standard" as const }, instructions: [], skills: [], workflows: [], beauftragt: [], maxAuftraege: 12 };
  legeAgentAn({ ...agent, name: "Standard", mcpServer: ["jira"] }, "standard");
  legeAgentAn({ ...agent, name: "Ohne Server", mcpServer: [] }, "ohne");
  const gemeldet: Ereignis[] = [];
  const gateway = new ToolGateway({ db, agentId: "standard", aufgabeId: "a1", melde: (e) => gemeldet.push(e) });
  // SQLite liefert Zeilen ohne Prototyp; für den Vergleich in normale Objekte kopieren
  const postfach = () => db.prepare(`SELECT art, tool, argumente, ergebnis FROM postfach ORDER BY nr`).all().map((z) => ({ ...z }));
  return { db, gateway, gemeldet, postfach };
}

test("Laufzeit-Namen werden in Server und Tool zerlegt", () => {
  const { gateway } = aufbauen();
  assert.deepEqual(gateway.zerlege("jira-ticket_lesen"), { server: "jira", tool: "ticket_lesen" });
  // Tool-Namen dürfen selbst Bindestriche enthalten
  assert.deepEqual(gateway.zerlege("jira-seite-anlegen"), { server: "jira", tool: "seite-anlegen" });
  // Eingebaute Werkzeuge und fremde Server gehören nicht zum Gateway
  assert.equal(gateway.zerlege("view"), null);
  assert.equal(gateway.zerlege("github-search_code"), null);
});

test("Ohne Einstellung gilt Freigabe, eigene Regeln gehen vor der Standardregel", () => {
  const { db, gateway } = aufbauen();
  const lesen = { server: "jira", tool: "ticket_lesen" };
  assert.equal(gateway.regel(lesen), "freigabe");
  setzeRegel("standard", "jira", standardTool, "melden");
  assert.equal(gateway.regel(lesen), "melden");
  setzeRegel("standard", "jira", "ticket_lesen", "erlauben");
  assert.equal(gateway.regel(lesen), "erlauben");
  // Regeln gelten je Agent
  setzeRegel("ohne", "jira", "ticket_lesen", "verbieten");
  assert.equal(gateway.regel(lesen), "erlauben");
});

test("Nicht eingetragene Server sind gesperrt", () => {
  const { gateway } = aufbauen();
  assert.equal(gateway.regel({ server: "fremd", tool: "x" }), "verbieten");
  assert.equal(gateway.darfAusfuehren({ server: "fremd", tool: "x" }), false);
});

test("Server, die dem Agenten nicht zugeordnet sind, sind für ihn gesperrt", () => {
  const { db } = aufbauen();
  setzeRegel("ohne", "jira", "ticket_lesen", "erlauben");
  const gateway = new ToolGateway({ db, agentId: "ohne", aufgabeId: "a1", melde: () => {} });
  assert.equal(gateway.regel({ server: "jira", tool: "ticket_lesen" }), "verbieten");
  assert.equal(gateway.darfAusfuehren({ server: "jira", tool: "ticket_lesen" }), false);
});

test("Erlauben: wird ausgeführt, nichts im Postfach", async () => {
  const { db, gateway, postfach } = aufbauen();
  setzeRegel("standard", "jira", "ticket_lesen", "erlauben");
  const adresse = { server: "jira", tool: "ticket_lesen" };
  assert.deepEqual(await gateway.vorAufruf(adresse, {}), { ausfuehren: true });
  gateway.nachAufruf(adresse, {}, "Ergebnis");
  assert.equal(postfach().length, 0);
});

test("Freigabe: Der Aufruf wartet auf David, der Vorschlag liegt im Postfach; freigegeben läuft er genau einmal", async () => {
  const { db, gemeldet, postfach } = aufbauen();
  let loese = (_e: NutzerEntscheidung) => {};
  const gateway = new ToolGateway({ db, agentId: "standard", aufgabeId: "a1", melde: (e) => gemeldet.push(e), warteAufNutzer: () => new Promise((r) => (loese = r)) });
  const adresse = { server: "jira", tool: "ticket_lesen" };
  const entscheidung = gateway.vorAufruf(adresse, { schluessel: "ABAP-1" });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(postfach(), [{ art: "freigabe", tool: "ticket_lesen", argumente: '{"schluessel":"ABAP-1"}', ergebnis: null }]);
  assert.deepEqual(gemeldet, [{ art: "postfach", postfachNr: 1, eintragsArt: "freigabe", toolName: "jira-ticket_lesen" }]);
  // Solange David nicht entschieden hat, lässt die zweite Sperre nichts durch
  assert.equal(gateway.darfAusfuehren(adresse), false);
  loese({ art: "freigegeben" });
  assert.deepEqual(await entscheidung, { ausfuehren: true });
  assert.equal(gateway.darfAusfuehren(adresse), true);
  assert.equal(gateway.darfAusfuehren(adresse), false);
});

test("Freigabe, wo niemand freigeben kann (nur Regeln nachschlagen): abgelehnt, nichts im Postfach", async () => {
  const { gateway, postfach } = aufbauen();
  const entscheidung = await gateway.vorAufruf({ server: "jira", tool: "ticket_lesen" }, {});
  assert.equal(entscheidung.ausfuehren, false);
  assert.equal(postfach().length, 0);
});

test("Melden: wird ausgeführt, danach Meldung mit Ergebnis im Postfach", async () => {
  const { db, gateway, postfach } = aufbauen();
  setzeRegel("standard", "jira", "ticket_lesen", "melden");
  const adresse = { server: "jira", tool: "ticket_lesen" };
  assert.deepEqual(await gateway.vorAufruf(adresse, {}), { ausfuehren: true });
  assert.equal(postfach().length, 0);
  gateway.nachAufruf(adresse, {}, "ABAP-1 gelesen");
  assert.deepEqual(postfach(), [{ art: "meldung", tool: "ticket_lesen", argumente: "{}", ergebnis: "ABAP-1 gelesen" }]);
});

test("Verbieten: abgelehnt, nichts im Postfach, und das Tool wird gar nicht erst angeboten", async () => {
  const { db, gateway, postfach } = aufbauen();
  setzeRegel("standard", "jira", standardTool, "erlauben");
  setzeRegel("standard", "jira", "ticket_loeschen", "verbieten");
  const entscheidung = await gateway.vorAufruf({ server: "jira", tool: "ticket_loeschen" }, {});
  assert.equal(entscheidung.ausfuehren, false);
  assert.match((entscheidung as { grund: string }).grund, /gesperrt/);
  assert.equal(postfach().length, 0);

  const server = [{ schluessel: "jira", tools: [{ name: "ticket_lesen" }, { name: "ticket_loeschen" }] }];
  assert.deepEqual(gateway.verboteneTools(server), [{ server: "jira", tool: "ticket_loeschen" }]);
});

test("Zwei Regeln (E-168): in geplanten Aufgaben und Workflows eigene, sonst wie im Chat; aus bleibt überall aus", () => {
  const { db } = aufbauen();
  const hintergrund = new ToolGateway({ db, agentId: "standard", aufgabeId: "a1", melde: () => {}, umgebung: "hintergrund" });
  const chat = new ToolGateway({ db, agentId: "standard", aufgabeId: "a1", melde: () => {} });
  const lesen = { server: "jira", tool: "ticket_lesen" };
  const loeschen = { server: "jira", tool: "ticket_loeschen" };

  // Nichts für den Hintergrund eingestellt: wie im Chat
  setzeRegel("standard", "jira", standardTool, "erlauben");
  setzeRegel("standard", "jira", "ticket_loeschen", "melden");
  assert.equal(hintergrund.regel(lesen), "erlauben");
  assert.equal(hintergrund.regel(loeschen), "melden");

  // Standardregel des Hintergrunds geht vor den Regeln des Chats, eigene Regel des Tools vor beidem
  setzeRegel("standard", "jira", standardTool, "freigabe", "hintergrund");
  assert.equal(hintergrund.regel(lesen), "freigabe");
  assert.equal(hintergrund.regel(loeschen), "freigabe");
  setzeRegel("standard", "jira", "ticket_lesen", "erlauben", "hintergrund");
  assert.equal(hintergrund.regel(lesen), "erlauben");
  // Der Chat bleibt, wie er war
  assert.equal(chat.regel(lesen), "erlauben");
  assert.equal(chat.regel(loeschen), "melden");

  // Im Chat ausgeschaltet = überall aus
  setzeRegel("standard", "jira", "ticket_lesen", "verbieten");
  assert.equal(hintergrund.regel(lesen), "verbieten");
});

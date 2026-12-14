// Agenten als Dateien *.agent.md (E-145): Format lesen und schreiben, Regeln, Import aus Eclipse/VS Code,
// Export und Markdown-Modus. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { AgentDaten } from "../../gemeinsam/typen.ts";
import { holeServer, merkeTools } from "../mcp/server-liste.ts";
import { richteTestMcpEin, testModelle } from "../testhilfe.ts";
import { leseAgent, schreibeAgent } from "./agent-datei.ts";
import { exportiereAgent, importiereAgent, type Bekanntes } from "./agenten-austausch.ts";
import { legeNeuenAn, pruefeText } from "./agenten-dienst.ts";
import { holeAgent, holeAlleAgenten, legeAgentAn, richteAgentenOrdnerEin } from "./agenten-ordner.ts";
import { regelFuer, setzeRegel } from "./tool-regeln.ts";

const daten: AgentDaten = {
  name: "ABAP-Entwickler",
  beschreibung: "Entwickelt ABAP: Klassen, Tests",
  auftrag: "Du entwickelst ABAP.\n\n## Regeln\n\n- sauber",
  modellWahl: { modell: "gross", denkaufwand: "high", kontext: "lang" },
  mcpServer: ["jira", "adt"],
  instructions: ["abap.instructions.md"],
  skills: [],
  workflows: [],
  beauftragt: ["doku"],
  maxAuftraege: 20,
};

const toolsVon = (server: string) => (server === "jira" ? ["ticket_lesen", "ticket_loeschen", "seite_anlegen"] : []);

/** Agenten-Ordner und ein Server jira mit drei Tools */
function aufbauen() {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-agenten-"));
  richteTestMcpEin(ordner, [{ schluessel: "jira", name: "jira", befehl: "node", argumente: [], umgebung: {}, arbeitsordner: "" }]);
  merkeTools(holeServer("jira")!, toolsVon("jira").map((name) => ({ name, beschreibung: "", nurLesend: name === "ticket_lesen" })));
  richteAgentenOrdnerEin(path.join(ordner, "agents"));
  return ordner;
}

const bekannt: Bekanntes = { modelle: testModelle, instructions: ["abap.instructions.md"], skills: [], workflows: [] };
const alsDatei = (pfad: string, text: string) => ({ pfad, daten: Buffer.from(text, "utf8") });

test("Schreiben und Lesen: Copilot-Schlüssel vorn, Vorgabewerte fehlen, nichts geht verloren", () => {
  const text = schreibeAgent(null, daten, { "jira/*": "freigabe" }, toolsVon);
  assert.equal(
    text,
    `---
name: ABAP-Entwickler
description: "Entwickelt ABAP: Klassen, Tests"
model: gross
tools: ['jira/*', 'adt/*']
denkaufwand: high
kontext: lang
instructions: ['abap.instructions.md']
beauftragt: ['doku']
max-auftraege: 20
regeln:
  jira/*: freigabe
---

Du entwickelst ABAP.

## Regeln

- sauber
`,
  );
  const gelesen = leseAgent(text, "abap-entwickler", ["jira", "adt", "sap"]);
  assert.deepEqual(gelesen.daten, daten);
  assert.deepEqual(gelesen.regeln, { "jira/*": "freigabe" });

  // Vorgabewerte: nichts davon steht in der Datei, beim Lesen kommen sie wieder
  const schlicht = schreibeAgent(null, { ...daten, beschreibung: "", modellWahl: { modell: "", denkaufwand: "", kontext: "standard" }, instructions: [], beauftragt: [], maxAuftraege: 12 }, {}, toolsVon);
  assert.equal(schlicht.split("---")[1], "\nname: ABAP-Entwickler\ntools: ['jira/*', 'adt/*']\n");
});

test("Alte Liste projekt-tools: wird zu Regeln der eingebauten Werkzeuge und fällt beim Speichern weg (E-162)", () => {
  const vorher = "---\nname: Alt\nprojekt-tools: ['projekt_lesen']\nregeln:\n  eingebaut/projekt_suchen: freigabe\n---\nHilf.\n";
  const gelesen = leseAgent(vorher, "alt", []);
  // Was nicht angehakt war, ist verboten; eine schon gesetzte Regel bleibt
  assert.deepEqual(gelesen.regeln, {
    "eingebaut/projekt_suchen": "freigabe",
    "eingebaut/projekt_schreiben": "verbieten",
    "eingebaut/projekt_ersetzen": "verbieten",
  });
  const nachher = schreibeAgent(vorher, gelesen.daten, gelesen.regeln, toolsVon);
  assert.doesNotMatch(nachher, /projekt-tools/);
  assert.deepEqual(leseAgent(nachher, "alt", []).regeln, gelesen.regeln);
});

test("Verbotene Tools fehlen unter tools: – so bekommt der Agent sie auch in Eclipse nicht", () => {
  const regeln = { "jira/*": "erlauben", "jira/ticket_loeschen": "verbieten" } as const;
  const text = schreibeAgent(null, daten, regeln, toolsVon);
  assert.match(text, /^tools: \['jira\/ticket_lesen', 'jira\/seite_anlegen', 'adt\/\*'\]$/m);
  // Gelesen ist der Server trotzdem angehakt; die Regeln stehen unter regeln:
  assert.deepEqual(leseAgent(text, "x", []).daten.mcpServer, ["jira", "adt"]);
  // Alles verboten: dann bleibt jira/*, sonst wäre der Haken beim Server weg
  assert.match(schreibeAgent(null, daten, { "jira/*": "verbieten" }, toolsVon), /^tools: \['jira\/\*', 'adt\/\*'\]$/m);
});

test("Unbekannte Schlüssel, Block-Listen und Windows-Zeilenenden bleiben beim Speichern erhalten", () => {
  const vorher = [
    "---",
    "description: Plant",
    "tools:",
    "- jira/*",
    "handoffs:",
    "  - label: Umsetzen",
    "    agent: entwickler",
    "---",
    "Plane.",
    "",
  ].join("\r\n");
  const gelesen = leseAgent(vorher, "planer", []);
  assert.deepEqual([gelesen.daten.name, gelesen.daten.beschreibung, gelesen.daten.mcpServer, gelesen.daten.auftrag], ["planer", "Plant", ["jira"], "Plane."]);
  const nachher = schreibeAgent(vorher, { ...gelesen.daten, name: "Planer" }, {}, toolsVon);
  assert.ok(nachher.includes("handoffs:\r\n  - label: Umsetzen\r\n    agent: entwickler\r\n"));
  assert.ok(nachher.includes("tools: ['jira/*']\r\n"));
  assert.ok(!/[^\r]\n/.test(nachher), "überall \\r\\n");
});

test("Ohne tools: darf der Agent bei Copilot alles – hier alle MCP-Server", () => {
  assert.deepEqual(leseAgent("---\nname: A\n---\nx", "a", ["jira", "adt"]).daten.mcpServer, ["jira", "adt"]);
  assert.deepEqual(leseAgent("---\ntools: []\n---\nx", "a", ["jira"]).daten.mcpServer, []);
});

test("Agenten liegen als Dateien im Ordner; Regeln stehen darin; Kennung aus dem Namen", () => {
  const ordner = aufbauen();
  const agent = legeNeuenAn({ name: "ABAP-Entwickler" });
  assert.equal(agent.id, "abap-entwickler");
  assert.equal(legeNeuenAn({ name: "ABAP Entwickler" }).id, "abap-entwickler-2");
  setzeRegel(agent.id, "jira", "ticket_lesen", "erlauben");
  const datei = path.join(ordner, "agents", "abap-entwickler.agent.md");
  assert.match(fs.readFileSync(datei, "utf8"), /^regeln:\n {2}jira\/ticket_lesen: erlauben$/m);

  // Von außen geändert (Eclipse, Editor): gilt sofort
  fs.writeFileSync(datei, fs.readFileSync(datei, "utf8").replace("erlauben", "melden"));
  assert.equal(regelFuer(agent.id, "jira", "ticket_lesen"), "melden");
  // Eine Datei, die jemand in den Ordner legt, ist ein Agent
  fs.writeFileSync(path.join(ordner, "agents", "Reviewer.agent.md"), "---\ndescription: Prüft\n---\nPrüfe.");
  assert.ok(holeAlleAgenten().some((a) => a.id === "Reviewer" && a.name === "Reviewer"));
});

test("Import aus Eclipse/VS Code: nur Bekanntes bleibt, Verworfenes wird gemeldet", () => {
  aufbauen();
  const eclipse = `---
name: Ticket-Leser
description: Liest Tickets
model: Groß (copilot)
tools: ['edit', 'search', 'jira/ticket_lesen', 'github/*', 'jira/gibtsnicht']
handoffs:
  - label: Weiter
    agent: agent
---
Lies Tickets.
`;
  const ergebnis = importiereAgent(alsDatei("C:\\Users\\x\\.github\\agents\\Ticket-Leser.agent.md", eclipse), bekannt);
  assert.deepEqual(ergebnis, {
    art: "importiert",
    id: "ticket-leser",
    verworfen: ["tools: edit", "tools: search", "tools: github/*", "tools: jira/gibtsnicht"],
  });
  const agent = holeAgent("ticket-leser")!;
  assert.deepEqual([agent.name, agent.beschreibung, agent.modellWahl.modell, agent.mcpServer, agent.auftrag], ["Ticket-Leser", "Liest Tickets", "gross", ["jira"], "Lies Tickets."]);
  // Nur ticket_lesen stand da: die anderen Tools von jira sind verboten, ticket_lesen hat die Vorgabe
  assert.equal(regelFuer("ticket-leser", "jira", "ticket_lesen"), "freigabe");
  assert.equal(regelFuer("ticket-leser", "jira", "ticket_loeschen"), "verbieten");
  // handoffs bleibt stehen und geht mit dem Export wieder mit
  const exportiert = exportiereAgent("ticket-leser");
  assert.equal(exportiert.dateiname, "ticket-leser.agent.md");
  assert.match(exportiert.daten.toString("utf8"), /handoffs:\n {2}- label: Weiter/);
  assert.match(exportiert.daten.toString("utf8"), /^tools: \['jira\/ticket_lesen'\]$/m);

  // Gibt es schon: erst fragen, dann ersetzen oder unter anderem Namen
  assert.equal(importiereAgent(alsDatei("ticket-leser.agent.md", eclipse), bekannt).art, "konflikt");
  assert.equal(importiereAgent(alsDatei("ticket-leser.agent.md", eclipse), bekannt, { ersetzen: true }).art, "importiert");
  assert.deepEqual(importiereAgent(alsDatei("x.chatmode.md", eclipse), bekannt, { name: "Zweiter Leser" }), {
    art: "importiert",
    id: "zweiter-leser",
    verworfen: ["tools: edit", "tools: search", "tools: github/*", "tools: jira/gibtsnicht"],
  });
  assert.throws(() => importiereAgent(alsDatei("agent.txt", eclipse), bekannt), /agent\.md/);
});

test("Import aus dieser App: Regeln und Zuordnungen kommen mit, soweit es sie gibt", () => {
  aufbauen();
  const text = schreibeAgent(null, { ...daten, skills: ["fehlt"] }, { "jira/*": "melden", "sap/*": "erlauben" }, toolsVon);
  const ergebnis = importiereAgent(alsDatei("abap.agent.md", text), bekannt);
  assert.deepEqual(ergebnis, {
    art: "importiert",
    id: "abap",
    verworfen: ["tools: adt/*", "regeln: sap/*", "skills: fehlt", "beauftragt: doku"],
  });
  const agent = holeAgent("abap")!;
  assert.deepEqual([agent.mcpServer, agent.instructions, agent.modellWahl], [["jira"], ["abap.instructions.md"], { modell: "gross", denkaufwand: "high", kontext: "lang" }]);
  assert.equal(regelFuer("abap", "jira", "ticket_loeschen"), "melden");
});

test("Markdown-Modus: geprüft wie das Formular", () => {
  aufbauen();
  legeAgentAn({ ...daten, beauftragt: [], mcpServer: ["jira"] }, "a");
  assert.throws(() => pruefeText("a", "---\nbeauftragt: ['gibtsnicht']\n---\nx"), /Unbekannte Agenten: gibtsnicht/);
  assert.throws(() => pruefeText("a", "---\ntools: ['github/*']\n---\nx"), /Unbekannte MCP-Server: github/);
  // Ohne name: heißt der Agent wie die Datei
  assert.equal(pruefeText("a", "---\ntools: ['jira/*', 'edit']\n---\nx").name, "a");
});

test("Regeln für geplante Aufgaben und Workflows stehen unter regeln-hintergrund: und überstehen Lesen und Schreiben", () => {
  const regeln = { "jira/*": "erlauben", "hintergrund:jira/*": "freigabe", "hintergrund:jira/ticket_lesen": "erlauben" } as const;
  const text = schreibeAgent(null, daten, { ...regeln }, toolsVon);
  assert.match(text, /^regeln:\n {2}jira\/\*: erlauben\nregeln-hintergrund:\n {2}jira\/\*: freigabe\n {2}jira\/ticket_lesen: erlauben$/m);
  assert.deepEqual(leseAgent(text, "a", []).regeln, regeln);
  // Nur Regeln für den Hintergrund: Die Datei kommt trotzdem aus dieser App
  assert.equal(leseAgent("---\nregeln-hintergrund:\n  jira/*: melden\n---\nx", "a", []).mitRegeln, true);
});

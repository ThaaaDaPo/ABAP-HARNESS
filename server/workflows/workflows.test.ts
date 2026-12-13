// Prüft das Workflow-System mit echten Läufen: Ablauf und Ergebnisübergabe, Output-Darstellungen,
// Stapelverarbeitung (Parallelität, Fehler je Element), Freigaben in Teilausführungen (nur eine wartet),
// abgelehnte Freigaben, Wiederaufnahme nach Neustart ohne doppelte Tool-Ausführung, Orchestrator
// (Aufträge, Limit, Sitzung je Agent, Fehler), Abbruch, Start durch einen Agenten, Prüfung und alte Dateien,
// Wiederholen fehlgeschlagener Elemente, Probelauf und die Live-Meldung von Statuswechseln.
// Statt eines Modells läuft die Test-Laufzeit; Tools gehen an den echten Jira-Stellvertreter. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { leererWorkflow, normalisiere, pruefeWorkflow } from "../../gemeinsam/workflow/pruefen.ts";
import type { AgentKonfiguration, ErgebnisAbschnitt, Kante, Knoten, OrchestratorKonfiguration, OutputKonfiguration, SchemaFeld, WorkflowDefinition } from "../../gemeinsam/workflow/typen.ts";
import { aendereAgent, holeAgent, legeAgentAn } from "../datenbank/agenten.ts";
import { holeServer, merkeTools } from "../mcp/server-liste.ts";
import { holeEintraegeDesLaufs } from "../datenbank/postfach.ts";
import { setzeRegel, standardTool } from "../datenbank/tool-regeln.ts";
import { holeLauf, holeSchritte } from "../datenbank/workflow-laeufe.ts";
import type { SitzungsEinstellungen } from "../laufzeit/laufzeit.ts";
import { aufbauen, warteBis, type Verhalten } from "../testhilfe.ts";
import { ablaufDesLaufs } from "../ablauf/lauf-ablauf.ts";
import { ChatDienst } from "../chat/chat-dienst.ts";
import { abonniere, uebersichtKanal } from "../chat/live-verteiler.ts";
import { SimulationsLaufzeit } from "../laufzeit/simulation/simulation.ts";
import { beispiele } from "./beispiel.ts";
import { bereiteDateiEingabenVor } from "./eingabe-dateien.ts";
import { WorkflowDienst } from "./workflow-dienst.ts";
import { listeWorkflows, richteOrdnerEin, speichereWorkflow } from "./workflow-ordner.ts";

async function mitWorkflows(verhalten?: Verhalten, ordner?: string) {
  const umgebung = aufbauen(verhalten, ordner);
  const workflowOrdner = path.join(umgebung.ordner, "workflows");
  fs.mkdirSync(workflowOrdner, { recursive: true });
  const dienst = new WorkflowDienst(umgebung.db, workflowOrdner, umgebung.chat, umgebung.aufrufer);
  const lege = (id: string, teile: Partial<WorkflowDefinition>) => speichereWorkflow(workflowOrdner, id, { ...leererWorkflow(`Workflow ${id}`), ...teile });
  const starte = (id: string, eingaben: Record<string, unknown> = {}) => dienst.starteLauf(id, eingaben, { ausloeser: "manuell" });
  const lauf = async (id: string, eingaben: Record<string, unknown> = {}) => dienst.warteAufEnde(starte(id, eingaben).nr);
  const schritte = (nr: number) => holeSchritte(umgebung.db, nr);
  /** `beauftragt` nicht leer: ein Orchestrator-Agent */
  const agentAnlegen = (id: string, name = id, beauftragt: string[] = [], maxAuftraege = 12) =>
    legeAgentAn(
      umgebung.db,
      { name, auftrag: `Ich bin ${name}.`, modellWahl: { modell: "", denkaufwand: "", kontext: "standard" }, mcpServer: ["jira"], instructions: [], skills: [], workflows: [], beauftragt, maxAuftraege, projektTools: [] },
      id,
    );
  return { ...umgebung, workflowOrdner, dienst, lege, starte, lauf, schritte, agentAnlegen };
}

// --- kleine Bauhilfen ---------------------------------------------------------------------------

const p = { x: 0, y: 0 };
const start = (mehr = {}): Knoten => ({ id: "start", typ: "start", name: "Start", position: p, konfiguration: { manuell: true, durchAgent: false, zeitplan: null, ...mehr } });
const input = (...felder: { name: string; art?: "text" | "zahl" | "datei"; pflicht?: boolean }[]): Knoten => ({
  id: "input",
  typ: "input",
  name: "Input",
  position: p,
  konfiguration: { felder: felder.map((f) => ({ name: f.name, titel: f.name, art: f.art ?? "text", pflicht: f.pflicht ?? true })) },
});
const agent = (id: string, aufgabe: string, mehr: Partial<AgentKonfiguration> = {}): Knoten => ({
  id,
  typ: "agent",
  name: id,
  position: p,
  konfiguration: { agentId: "standard", aufgabe, ergebnis: { art: "text" }, stapel: null, ...mehr },
});
const orchestrator = (id: string, agentId: string, mehr: Partial<OrchestratorKonfiguration> = {}): Knoten => ({
  id,
  typ: "orchestrator",
  name: id,
  position: p,
  konfiguration: { agentId, ziel: "Baue und prüfe es.", anforderungen: "", ergebnis: { art: "text" }, stapel: null, ...mehr },
});
const output = (id: string, quelle: string, mehr: Partial<OutputKonfiguration> = {}): Knoten => ({
  id,
  typ: "output",
  name: id,
  position: p,
  konfiguration: { quelle, feld: "", darstellung: "markdown", spalten: [], dateiname: "ergebnis", dateiformat: "md", ...mehr },
});
const kette = (...ids: string[]): Kante[] => ids.slice(1).map((id, i) => ({ id: `v${i + 1}`, von: ids[i], nach: id }));

const ticketFelder: SchemaFeld[] = [
  { name: "tickets", typ: "liste", pflicht: true, element: { typ: "objekt", felder: [{ name: "schluessel", typ: "text", pflicht: true }] } },
];
const bewertungsFelder: SchemaFeld[] = [
  { name: "ticket", typ: "text", pflicht: true },
  { name: "bewertung", typ: "auswahl", werte: ["gruen", "gelb", "rot"], pflicht: true },
];

/** Test-Agent: meldet über ergebnis_melden */
const melde = (sitzung: SitzungsEinstellungen, werte: unknown) => sitzung.plattformTools.find((t) => t.name === "ergebnis_melden")!.fuehreAus(werte);
/** Test-Agent: antwortet mit Text */
const antworte = (meldeEreignis: Parameters<Verhalten>[2], text: string) => meldeEreignis({ art: "agent_nachricht", text });
/** Das Element einer Teilausführung aus der Nachricht */
const elementAus = (text: string) => JSON.parse(text.match(/<daten name="element">\n([\s\S]*?)\n<\/daten>/)![1]);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const seite = { server: "jira", tool: "seite_anlegen" };

/** Ein Stapel-Workflow: Tickets ermitteln → je Ticket bewerten → Tabelle */
function stapelWorkflow(parallel = 2): Partial<WorkflowDefinition> {
  return {
    knoten: [
      start(),
      agent("ermitteln", "[liste] Ermittle die Tickets.", { ergebnis: { art: "struktur", felder: ticketFelder } }),
      agent("bewerten", "[bewerte] Bewerte das Ticket.", { ergebnis: { art: "struktur", felder: bewertungsFelder }, stapel: { quelle: "ermitteln", feld: "tickets", parallel } }),
      output("bericht", "bewerten", { darstellung: "tabelle" }),
    ],
    kanten: kette("start", "ermitteln", "bewerten", "bericht"),
  };
}

// ---------------------------------------------------------------------------------------------
// Ablauf und Ergebnisübergabe
// ---------------------------------------------------------------------------------------------

test("Ablauf: Input und Ergebnisse vorheriger Bausteine gehen ohne Zuordnung an den nächsten Agenten; Outputs bilden das Ergebnis", async () => {
  const { lege, lauf, schritte, gesendet, sitzungsStarts } = await mitWorkflows(async (text, sitzung, m) => {
    if (text.includes("[analyse]")) await melde(sitzung, { kern: "Lieferdatum fehlt", punkte: 3 });
    else antworte(m, "## Bericht\nAlles klar.");
  });
  lege("kette", {
    knoten: [
      start(),
      input({ name: "ticket" }),
      agent("analyse", "[analyse] Analysiere.", { ergebnis: { art: "struktur", felder: [{ name: "kern", typ: "text", pflicht: true }, { name: "punkte", typ: "ganzzahl", pflicht: true }] } }),
      agent("bericht", "Schreib einen Bericht."),
      output("text", "bericht"),
      output("zahlen", "analyse", { feld: "punkte" }),
    ],
    kanten: [...kette("start", "input", "analyse", "bericht", "text"), { id: "v9", von: "analyse", nach: "zahlen" }],
  });
  const ergebnis = await lauf("kette", { ticket: "ABAP-125" });
  assert.equal(ergebnis.status, "erfolgreich", ergebnis.fehler ?? "");

  // Der zweite Agent bekommt die Eingabe und das Ergebnis des ersten – als Daten markiert
  const zweite = gesendet[1];
  assert.match(zweite, /<daten name="ticket">\nABAP-125\n<\/daten>/);
  assert.match(zweite, /<daten name="analyse">[\s\S]*"kern": "Lieferdatum fehlt"/);
  assert.match(zweite, /Antworte mit dem Ergebnis als Text/);
  assert.match(gesendet[0], /ergebnis_melden – genau einmal/);
  // Agenten arbeiten mit ihren Tools: MCP-Server des Agenten sind in der Sitzung
  assert.deepEqual(sitzungsStarts[0].mcpServer.map((s) => s.schluessel), ["jira"]);

  assert.deepEqual(ergebnis.ergebnis as ErgebnisAbschnitt[], [
    { titel: "text", darstellung: "markdown", text: "## Bericht\nAlles klar." },
    { titel: "zahlen", darstellung: "markdown", text: "3" },
  ]);
  assert.deepEqual(schritte(ergebnis.nr).map((s) => [s.knotenId, s.status]), [
    ["start", "fertig"],
    ["input", "fertig"],
    ["analyse", "fertig"],
    ["bericht", "fertig"],
    ["text", "fertig"],
    ["zahlen", "fertig"],
  ]);
});

test("Output: Tabelle, Markdown aus Struktur und Dateien (CSV, JSON) – ohne HTML", async () => {
  const { lege, lauf } = await mitWorkflows(async (text, sitzung) => {
    await melde(sitzung, { tickets: [{ schluessel: "A;1", titel: 'mit "Zitat"' }, { schluessel: "B", titel: "zwei\nZeilen" }] });
  });
  lege("aus", {
    knoten: [
      start(),
      agent("daten", "Liefere.", { ergebnis: { art: "struktur", felder: [{ name: "tickets", typ: "liste", pflicht: true }] } }),
      output("tabelle", "daten", { feld: "tickets", darstellung: "tabelle", spalten: ["titel", "schluessel"] }),
      output("md", "daten"),
      output("csv", "daten", { feld: "tickets", darstellung: "datei", dateiformat: "csv", dateiname: "liste" }),
      output("json", "daten", { darstellung: "datei", dateiformat: "json" }),
    ],
    kanten: [...kette("start", "daten", "tabelle"), { id: "a", von: "daten", nach: "md" }, { id: "b", von: "daten", nach: "csv" }, { id: "c", von: "daten", nach: "json" }],
  });
  const ergebnis = await lauf("aus");
  assert.equal(ergebnis.status, "erfolgreich", ergebnis.fehler ?? "");
  const [tabelle, md, csv, json] = ergebnis.ergebnis as ErgebnisAbschnitt[];
  assert.deepEqual(tabelle, { titel: "tabelle", darstellung: "tabelle", spalten: ["titel", "schluessel"], zeilen: [{ schluessel: "A;1", titel: 'mit "Zitat"' }, { schluessel: "B", titel: "zwei\nZeilen" }] });
  assert.equal(md.darstellung === "markdown" && md.text, "**tickets:**\n\n| schluessel | titel |\n| --- | --- |\n| A;1 | mit \"Zitat\" |\n| B | zwei<br>Zeilen |");
  assert.equal(csv.darstellung === "datei" && csv.inhalt, 'schluessel;titel\r\n"A;1";"mit ""Zitat"""\r\nB;"zwei\nZeilen"\r\n');
  assert.equal(csv.darstellung === "datei" && csv.dateiname, "liste.csv");
  assert.equal(json.darstellung === "datei" && JSON.parse(json.inhalt).tickets.length, 2);
});

// ---------------------------------------------------------------------------------------------
// Stapelverarbeitung
// ---------------------------------------------------------------------------------------------

test("Stapel: je Element eine Teilausführung mit nur diesem Element, höchstens N gleichzeitig, Ergebnis in Listenreihenfolge, Fehler je Element", async () => {
  let gleichzeitig = 0;
  let hoechstens = 0;
  const { lege, lauf, schritte, gesendet } = await mitWorkflows(async (text, sitzung, m) => {
    if (text.includes("[liste]")) return void (await melde(sitzung, { tickets: ["A", "B", "C", "D", "E"].map((schluessel) => ({ schluessel })) }));
    const { schluessel } = elementAus(text);
    gleichzeitig++;
    hoechstens = Math.max(hoechstens, gleichzeitig);
    // Spätere Elemente sind schneller fertig – die Reihenfolge im Ergebnis bleibt trotzdem die der Liste
    await pause(schluessel === "A" ? 60 : 10);
    gleichzeitig--;
    if (schluessel === "C") return m({ art: "fehler", meldung: "Server weg" });
    await melde(sitzung, { ticket: schluessel, bewertung: schluessel === "B" ? "rot" : "gruen" });
  });
  lege("stapel", stapelWorkflow(2));
  const ergebnis = await lauf("stapel");
  assert.equal(ergebnis.status, "erfolgreich", ergebnis.fehler ?? "");
  assert.equal(hoechstens, 2, "höchstens zwei gleichzeitig");

  const elemente = gesendet.filter((t) => t.includes("[bewerte]"));
  assert.equal(elemente.length, 5);
  for (const text of elemente) {
    assert.match(text, /## Element \d von 5/);
    assert.doesNotMatch(text, /"tickets"/, "die ganze Liste geht nicht an jedes Element");
  }
  const [tabelle] = ergebnis.ergebnis as ErgebnisAbschnitt[];
  assert.ok(tabelle.darstellung === "tabelle");
  assert.deepEqual(tabelle.zeilen.map((z) => z.ticket ?? "–"), ["A", "B", "–", "D", "E"]);
  assert.match(String(tabelle.zeilen[2].fehler), /Server weg/);
  assert.deepEqual(tabelle.spalten, ["ticket", "bewertung", "fehler"]);

  const zeilen = schritte(ergebnis.nr);
  const knoten = zeilen.find((s) => s.schluessel === "bewerten")!;
  assert.equal(knoten.meldung, "5/5 erledigt, 1 fehlgeschlagen");
  const elementZeilen = zeilen.filter((s) => s.typ === "element").map((s) => [s.durchlauf, s.status]);
  assert.deepEqual(elementZeilen.sort(), [
    ["1/5", "fertig"],
    ["2/5", "fertig"],
    ["3/5", "fehler"],
    ["4/5", "fertig"],
    ["5/5", "fertig"],
  ]);
});

test("Stapel: leere Liste ist kein Fehler; keine Liste und zu lange Listen sind einer", async () => {
  let liste: unknown = [];
  const { lege, lauf } = await mitWorkflows(async (text, sitzung) => {
    if (text.includes("[liste]")) await melde(sitzung, { tickets: liste });
  });
  lege("stapel", stapelWorkflow());
  const leer = await lauf("stapel");
  assert.equal(leer.status, "erfolgreich", leer.fehler ?? "");
  assert.deepEqual((leer.ergebnis as ErgebnisAbschnitt[])[0], { titel: "bericht", darstellung: "tabelle", spalten: [], zeilen: [] });

  liste = Array.from({ length: 101 }, (_, i) => ({ schluessel: `T${i}` }));
  const zuViel = await lauf("stapel");
  assert.equal(zuViel.status, "fehlgeschlagen");
  assert.match(zuViel.fehler ?? "", /101 Einträge – höchstens 100/);
});

test("Freigabe in einer Teilausführung: Nur sie wartet, die anderen laufen weiter; nach der Freigabe läuft das Tool genau einmal", async () => {
  const ausgefuehrt: string[] = [];
  const { lege, starte, dienst, postfach, schritte, db } = await mitWorkflows(async (text, sitzung, m) => {
    if (text.includes("[liste]")) return void (await melde(sitzung, { tickets: [{ schluessel: "A" }, { schluessel: "B" }, { schluessel: "C" }] }));
    const { schluessel } = elementAus(text);
    if (schluessel === "B") {
      const entscheidung = await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "B", inhalt: "x" });
      if (!entscheidung.ausfuehren) return void (await melde(sitzung, { ticket: "B", bewertung: "gelb" }));
      ausgefuehrt.push("B");
    }
    await melde(sitzung, { ticket: schluessel, bewertung: "gruen" });
  });
  lege("frei", stapelWorkflow(3));
  const { nr } = starte("frei");
  await warteBis(() => schritte(nr).filter((s) => s.typ === "element" && s.status === "fertig").length === 2 && holeLauf(db, nr)?.status === "wartet");
  const wartend = schritte(nr).find((s) => s.typ === "element" && s.status === "wartet")!;
  assert.equal(wartend.durchlauf, "2/3", "nur die Teilausführung mit der Freigabe wartet");
  const [eintrag] = holeEintraegeDesLaufs(db, nr);
  assert.equal(eintrag.status, "offen");
  assert.match(eintrag.aufgabeTitel, /bewerten \(2\/3\)/);

  await postfach.freigeben(eintrag.nr);
  const ende = await dienst.warteAufEnde(nr);
  assert.equal(ende.status, "erfolgreich", ende.fehler ?? "");
  assert.deepEqual(ausgefuehrt, ["B"]);
});

test("Abgelehnte Freigabe: Der Agent erfährt es, reagiert darauf, und der Lauf geht weiter", async () => {
  const gruende: string[] = [];
  const { lege, starte, dienst, postfach, db, schritte, abbrueche } = await mitWorkflows(async (text, sitzung) => {
    const entscheidung = await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "Doku", inhalt: "x" });
    if (!entscheidung.ausfuehren) gruende.push(entscheidung.grund);
    await melde(sitzung, { ticket: "T", bewertung: entscheidung.ausfuehren ? "gruen" : "rot" });
  });
  lege("ablehnen", {
    knoten: [start(), agent("doku", "Dokumentiere.", { ergebnis: { art: "struktur", felder: bewertungsFelder } }), output("aus", "doku")],
    kanten: kette("start", "doku", "aus"),
  });
  const { nr } = starte("ablehnen");
  await warteBis(() => holeEintraegeDesLaufs(db, nr).some((e) => e.status === "offen"));
  postfach.verwerfen(holeEintraegeDesLaufs(db, nr)[0].nr);
  const ende = await dienst.warteAufEnde(nr);
  assert.equal(ende.status, "erfolgreich", ende.fehler ?? "");
  assert.match(gruende[0], /abgelehnt\. Wiederhole den Aufruf nicht/);
  assert.equal(abbrueche(), 0, "die Sitzung wird nicht abgebrochen");
  assert.deepEqual(schritte(nr).find((s) => s.knotenId === "doku")?.ergebnis, { ticket: "T", bewertung: "rot" });
  assert.equal(holeEintraegeDesLaufs(db, nr)[0].status, "verworfen");
});

test("Wiederaufnahme nach Neustart: Fertiges wird übernommen, die offene Freigabe bleibt, nach dem Fortsetzen führt die Plattform sie genau einmal aus", async () => {
  // Vor dem Neustart: A fertig, B wartet auf die Freigabe
  const erst = await mitWorkflows(async (text, sitzung) => {
    if (text.includes("[liste]")) return void (await melde(sitzung, { tickets: [{ schluessel: "A" }, { schluessel: "B" }] }));
    const { schluessel } = elementAus(text);
    if (schluessel === "B") await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "Neustart-Test", inhalt: "x" });
    await melde(sitzung, { ticket: schluessel, bewertung: "gruen" });
  });
  erst.lege("neustart", stapelWorkflow(1));
  const { nr } = erst.starte("neustart");
  await warteBis(() => holeEintraegeDesLaufs(erst.db, nr).some((e) => e.status === "offen"));
  const vorschlag = holeEintraegeDesLaufs(erst.db, nr)[0].nr;

  // Neustart: dieselbe Datenbank, neue Dienste
  // Der fortgesetzte Agent ruft das Tool nicht noch einmal auf – er meldet nur sein Ergebnis
  const neu = await mitWorkflows(async (text, sitzung) => {
    assert.match(text, /^\[Hinweis der App: Die Ausführung wurde unterbrochen/);
    assert.match(text, new RegExp(`Vorschlag #${vorschlag} \\(jira-seite_anlegen\\) wurde freigegeben und von der Plattform genau einmal ausgeführt – rufe ihn NICHT noch einmal auf`));
    assert.match(text, /Seite \d+ „Neustart-Test“ im Bereich ABAP angelegt/);
    await melde(sitzung, { ticket: "B", bewertung: "gelb" });
  }, erst.ordner);
  neu.dienst.raeumeNachNeustartAuf();
  neu.chat.starte();
  const unterbrochen = holeLauf(neu.db, nr)!;
  assert.equal(unterbrochen.status, "unterbrochen");
  assert.match(unterbrochen.fehler ?? "", /1 offene Freigabe/);
  assert.equal(holeEintraegeDesLaufs(neu.db, nr)[0].status, "offen", "die Freigabe bleibt bestehen");
  await assert.rejects(neu.postfach.freigeben(vorschlag), /ist unterbrochen\. Bitte erst den Lauf fortsetzen/);

  neu.dienst.fortsetzen(nr);
  await warteBis(() => holeLauf(neu.db, nr)?.status === "wartet");
  await neu.postfach.freigeben(vorschlag);
  const ende = await neu.dienst.warteAufEnde(nr);
  assert.equal(ende.status, "erfolgreich", ende.fehler ?? "");
  assert.equal(neu.gesendet.length, 1, "nur die unterbrochene Teilausführung bekommt eine Nachricht – Fertiges läuft nicht noch einmal");
  const eintrag = holeEintraegeDesLaufs(neu.db, nr)[0];
  assert.equal(eintrag.status, "freigegeben");
  assert.match(eintrag.ergebnis ?? "", /angelegt/);
  assert.equal(holeEintraegeDesLaufs(neu.db, nr).length, 1, "kein zweiter Vorschlag");
  const [tabelle] = ende.ergebnis as ErgebnisAbschnitt[];
  assert.ok(tabelle.darstellung === "tabelle");
  assert.deepEqual(tabelle.zeilen, [{ ticket: "A", bewertung: "gruen" }, { ticket: "B", bewertung: "gelb" }]);
});

test("Wiederaufnahme: Ein schon gültig gemeldetes Ergebnis gilt, ohne den Agenten erneut zu fragen", async () => {
  const erst = await mitWorkflows(async (_text, sitzung) => {
    await melde(sitzung, { ticket: "X", bewertung: "gruen" });
    await new Promise(() => {}); // Die Sitzung kommt nie zu Ende – dann wird die App beendet
  });
  erst.lege("gemeldet", { knoten: [start(), agent("a", "Tu es.", { ergebnis: { art: "struktur", felder: bewertungsFelder } }), output("aus", "a")], kanten: kette("start", "a", "aus") });
  const { nr } = erst.starte("gemeldet");
  await warteBis(() => erst.schritte(nr).find((s) => s.knotenId === "a")?.ergebnis !== null && erst.schritte(nr).some((s) => s.knotenId === "a"));
  const neu = await mitWorkflows(() => assert.fail("der Agent wird nicht noch einmal gefragt"), erst.ordner);
  neu.dienst.raeumeNachNeustartAuf();
  const ende = await neu.dienst.warteAufEnde(neu.dienst.fortsetzen(nr).nr);
  assert.equal(ende.status, "erfolgreich", ende.fehler ?? "");
  assert.deepEqual((ende.ergebnis as ErgebnisAbschnitt[])[0], { titel: "aus", darstellung: "markdown", text: "**ticket:** X\n\n**bewertung:** gruen" });
});

// ---------------------------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------------------------

test("Orchestrator: beauftragt selbst, bekommt Ergebnisse zurück, Limit greift, gleicher Agent behält seine Sitzung, Fehler kommen als Ergebnis an", async () => {
  const antwortenAnOrchestrator: string[] = [];
  const { lege, lauf, schritte, sitzungsStarts, gesendet, agentAnlegen } = await mitWorkflows(async (text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) {
      for (const [agentId, auftrag] of [
        ["entwickler", "Baue den Report."],
        ["pruefer", "Prüfe den Report."],
        ["kaputt", "Hilf mit."],
        ["entwickler", "Behebe die Befunde des Prüfers."],
        ["pruefer", "Prüfe noch einmal."],
      ]) {
        antwortenAnOrchestrator.push(await beauftrage.fuehreAus({ agent: agentId, auftrag }));
      }
      return antworte(m, "Fertig: gebaut, geprüft, nachgebessert.");
    }
    if (sitzung.agentName === "Kaputt") return m({ art: "fehler", meldung: "Kein Netz" });
    antworte(m, `${sitzung.agentName}: erledigt`);
  });
  agentAnlegen("entwickler", "Entwickler");
  agentAnlegen("pruefer", "Prüfer");
  agentAnlegen("kaputt", "Kaputt");
  agentAnlegen("leitung", "Leitung", ["entwickler", "pruefer", "kaputt"], 4);
  lege("orch", {
    knoten: [start(), input({ name: "ticket" }), orchestrator("orch", "leitung"), output("aus", "orch")],
    kanten: kette("start", "input", "orch", "aus"),
  });
  const ergebnis = await lauf("orch", { ticket: "ABAP-125" });
  assert.equal(ergebnis.status, "erfolgreich", ergebnis.fehler ?? "");
  assert.deepEqual((ergebnis.ergebnis as ErgebnisAbschnitt[])[0], { titel: "aus", darstellung: "markdown", text: "Fertig: gebaut, geprüft, nachgebessert." });

  assert.match(antwortenAnOrchestrator[0], /^Ergebnis von Entwickler \(Auftrag #1\):\nEntwickler: erledigt$/);
  assert.match(antwortenAnOrchestrator[2], /^Auftrag #3 an Kaputt ist fehlgeschlagen: Die Sitzung endete mit einem Fehler: Kein Netz/);
  assert.match(antwortenAnOrchestrator[4], /Limit von 4 Aufträgen ist erreicht/);

  // Der Orchestrator ist ein Agent wie jeder andere (eigener Auftrag, eigene Server) – mit dem Zusatz für den Workflow
  const orch = sitzungsStarts.find((s) => s.plattformTools.some((t) => t.name === "agent_beauftragen"))!;
  assert.equal(orch.agentName, "Leitung");
  assert.deepEqual(orch.mcpServer.map((s) => s.schluessel), ["jira"]);
  assert.match(orch.auftrag, /^Ich bin Leitung\.[\s\S]*Du bist gerade der Orchestrator in einem Workflow[\s\S]*höchstens 4 Aufträge\./);
  assert.match(gesendet[0], /## Verfügbare Agenten\n- entwickler – Entwickler: Ich bin Entwickler\./);
  // Beauftragte Agenten beauftragen selbst niemanden
  assert.ok(sitzungsStarts.filter((s) => s.agentName !== "Leitung").every((s) => !s.plattformTools.some((t) => t.name === "agent_beauftragen")));
  // Beauftragte Agenten bekommen Auftrag und Eingabedaten
  const ersterAuftrag = gesendet.find((t) => t.startsWith("Auftrag #1"))!;
  assert.match(ersterAuftrag, /Baue den Report\./);
  assert.match(ersterAuftrag, /<daten name="ticket">\nABAP-125/);

  const auftraege = schritte(ergebnis.nr).filter((s) => s.typ === "auftrag");
  assert.deepEqual(auftraege.map((a) => [a.durchlauf, a.name, a.status]), [
    ["1", "Entwickler", "fertig"],
    ["2", "Prüfer", "fertig"],
    ["3", "Kaputt", "fehler"],
    ["4", "Entwickler", "fertig"],
  ]);
  assert.equal(auftraege[0].aufgabeId, auftraege[3].aufgabeId, "derselbe Agent arbeitet in seiner Sitzung weiter");
  assert.notEqual(auftraege[0].aufgabeId, auftraege[1].aufgabeId);
});

test("Orchestrator verschachtelt (E-117): beauftragter Orchestrator beauftragt weiter, ohne Kreis; eigene Höchstzahl je Auftrag; Baum eine Ebene tiefer", async () => {
  const antworten: Record<string, string[]> = {};
  const { db, lege, lauf, schritte, sitzungsStarts, agentAnlegen } = await mitWorkflows(async (_text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    const merke = (antwort: string) => (antworten[sitzung.agentName] ??= []).push(antwort);
    if (sitzung.agentName === "Leitung") {
      merke(await beauftrage!.fuehreAus({ agent: "unter", auftrag: "Kümmere dich um das Modul." }));
      return antworte(m, "Projekt fertig.");
    }
    if (sitzung.agentName === "Unterleitung") {
      merke(await beauftrage!.fuehreAus({ agent: "leitung", auftrag: "Mach du." }));
      for (const auftrag of ["Teil 1", "Teil 2"]) merke(await beauftrage!.fuehreAus({ agent: "entwickler", auftrag }));
      return antworte(m, "Modul fertig.");
    }
    antworte(m, "Code steht.");
  });
  agentAnlegen("entwickler", "Entwickler");
  agentAnlegen("leitung", "Leitung", ["unter"]);
  // Die Leitung steht auch auf ihrer Liste – im Lauf darunter aber nicht zur Wahl (Kreis)
  agentAnlegen("unter", "Unterleitung", ["entwickler", "leitung"], 1);
  lege("verschachtelt", { knoten: [start(), orchestrator("orch", "leitung"), output("aus", "orch")], kanten: kette("start", "orch", "aus") });
  const ergebnis = await lauf("verschachtelt");
  assert.equal(ergebnis.status, "erfolgreich", ergebnis.fehler ?? "");

  assert.match(antworten.Unterleitung[0], /Fehler: „leitung“ ist kein verfügbarer Agent\. Möglich: entwickler\./);
  assert.match(antworten.Unterleitung[1], /^Ergebnis von Entwickler \(Auftrag #1\):\nCode steht\.$/);
  assert.match(antworten.Unterleitung[2], /Limit von 1 Aufträgen ist erreicht/, "eigene Höchstzahl, je Auftrag");
  assert.match(antworten.Leitung[0], /^Ergebnis von Unterleitung \(Auftrag #1\):\nModul fertig\.$/);

  // Die Unterleitung ist Beauftragte und Orchestrator zugleich
  const unter = sitzungsStarts.find((s) => s.agentName === "Unterleitung")!;
  assert.match(unter.auftrag, /im Auftrag eines Orchestrators[\s\S]*Du kannst andere Agenten[\s\S]*höchstens 1 Aufträge für diesen Auftrag/);
  const werkzeug = unter.plattformTools.find((t) => t.name === "agent_beauftragen")!;
  assert.deepEqual((werkzeug.parameter as any).properties.agent.enum, ["entwickler"]);
  assert.ok(!sitzungsStarts.find((s) => s.agentName === "Entwickler")!.plattformTools.some((t) => t.name === "agent_beauftragen"));

  const auftraege = schritte(ergebnis.nr).filter((s) => s.typ === "auftrag");
  assert.deepEqual(auftraege.map((a) => [a.schluessel, a.name, a.ebene, a.status]), [
    ["orch/auftrag1", "Unterleitung", 1, "fertig"],
    ["orch/auftrag1/auftrag1", "Entwickler", 2, "fertig"],
  ]);
  const baum = ablaufDesLaufs(db, ergebnis.nr);
  const auftragOben = baum.find((k) => k.titel === "orch")!.kinder.filter((k) => k.art === "auftrag");
  assert.deepEqual(auftragOben.map((k) => k.titel), ["Auftrag #1 → Unterleitung"]);
  assert.deepEqual(auftragOben[0].kinder.filter((k) => k.art === "auftrag").map((k) => k.titel), ["Auftrag #1 → Entwickler"]);
});

test("Orchestrator verschachtelt nach Neustart: Der unterbrochene Auftrag ganz unten wird zu Ende gebracht, darüber geht es in den Sitzungen weiter", async () => {
  const erst = await mitWorkflows(async (_text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (sitzung.agentName === "Leitung") return void (await beauftrage!.fuehreAus({ agent: "unter", auftrag: "Kümmere dich um die Doku." }));
    if (sitzung.agentName === "Unterleitung") return void (await beauftrage!.fuehreAus({ agent: "entwickler", auftrag: "Lege die Doku an." }));
    await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "Verschachtelt-Neustart", inhalt: "x" });
    antworte(m, "angelegt");
  });
  erst.agentAnlegen("entwickler", "Entwickler");
  erst.agentAnlegen("unter", "Unterleitung", ["entwickler"]);
  erst.agentAnlegen("leitung", "Leitung", ["unter"]);
  erst.lege("verschachteltneu", { knoten: [start(), orchestrator("orch", "leitung"), output("aus", "orch")], kanten: kette("start", "orch", "aus") });
  const { nr } = erst.starte("verschachteltneu");
  await warteBis(() => holeEintraegeDesLaufs(erst.db, nr).some((e) => e.status === "offen"));
  const vorschlag = holeEintraegeDesLaufs(erst.db, nr)[0].nr;

  const nachrichten: [string, string][] = [];
  const neu = await mitWorkflows(async (text, sitzung, m) => {
    nachrichten.push([sitzung.agentName, text]);
    if (sitzung.agentName === "Leitung") return antworte(m, "Alles erledigt.");
    if (sitzung.agentName === "Unterleitung") return antworte(m, "Doku erledigt.");
    antworte(m, "Doku liegt an.");
  }, erst.ordner);
  neu.dienst.raeumeNachNeustartAuf();
  neu.dienst.fortsetzen(nr);
  await warteBis(() => holeLauf(neu.db, nr)?.status === "wartet");
  await neu.postfach.freigeben(vorschlag);
  const ende = await neu.dienst.warteAufEnde(nr);
  assert.equal(ende.status, "erfolgreich", ende.fehler ?? "");
  assert.deepEqual(nachrichten.map(([wer]) => wer), ["Entwickler", "Unterleitung", "Leitung"], "von unten nach oben, je einmal");
  assert.match(nachrichten[1][1], /Auftrag #1 an Entwickler war unterbrochen und wurde jetzt zu Ende gebracht[\s\S]*Doku liegt an\./);
  assert.match(nachrichten[2][1], /Auftrag #1 an Unterleitung war unterbrochen und wurde jetzt zu Ende gebracht[\s\S]*Doku erledigt\./);
  assert.equal(neu.schritte(nr).filter((s) => s.typ === "auftrag").length, 2);
});

test("Orchestrator: Mehrere Aufträge in einer Antwort laufen gleichzeitig, jeder in eigener Sitzung, gezählt ohne Doppel", async () => {
  let gleichzeitig = 0;
  let hoechstens = 0;
  const { lege, lauf, schritte, agentAnlegen } = await mitWorkflows(async (_text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) {
      // Wie ein Modell, das drei Tool-Aufrufe in einer Antwort stellt
      const ergebnisse = await Promise.all([
        beauftrage.fuehreAus({ agent: "entwickler", auftrag: "Baue Teil A." }),
        beauftrage.fuehreAus({ agent: "pruefer", auftrag: "Prüfe die Spezifikation." }),
        beauftrage.fuehreAus({ agent: "entwickler", auftrag: "Baue Teil B." }),
      ]);
      return antworte(m, ergebnisse.join(" | "));
    }
    gleichzeitig++;
    hoechstens = Math.max(hoechstens, gleichzeitig);
    await pause(40);
    gleichzeitig--;
    antworte(m, `${sitzung.agentName}: erledigt`);
  });
  agentAnlegen("entwickler", "Entwickler");
  agentAnlegen("pruefer", "Prüfer");
  agentAnlegen("leitung", "Leitung", ["entwickler", "pruefer"]);
  lege("parallel", { knoten: [start(), orchestrator("orch", "leitung"), output("aus", "orch")], kanten: kette("start", "orch", "aus") });
  const ergebnis = await lauf("parallel");
  assert.equal(ergebnis.status, "erfolgreich", ergebnis.fehler ?? "");
  assert.equal(hoechstens, 3, "alle drei Aufträge arbeiten gleichzeitig");
  const auftraege = schritte(ergebnis.nr).filter((s) => s.typ === "auftrag");
  assert.deepEqual(auftraege.map((a) => [a.durchlauf, a.status]), [["1", "fertig"], ["2", "fertig"], ["3", "fertig"]]);
  assert.notEqual(auftraege[0].aufgabeId, auftraege[2].aufgabeId, "derselbe Agent bekommt für den gleichzeitigen Auftrag eine zweite Sitzung");
});

test("Orchestrator mit Stapel: je Element ein eigener Orchestrator mit eigenen Aufträgen", async () => {
  const { lege, lauf, schritte, agentAnlegen } = await mitWorkflows(async (text, sitzung, m) => {
    if (text.includes("[liste]")) return void (await melde(sitzung, { tickets: [{ schluessel: "A" }, { schluessel: "B" }] }));
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) {
      const { schluessel } = elementAus(text);
      await beauftrage.fuehreAus({ agent: "entwickler", auftrag: `Ticket ${schluessel}` });
      return antworte(m, `${schluessel} erledigt`);
    }
    antworte(m, "ok");
  });
  agentAnlegen("entwickler", "Entwickler");
  agentAnlegen("leitung", "Leitung", ["entwickler"]);
  lege("orchstapel", {
    knoten: [
      start(),
      agent("ermitteln", "[liste]", { ergebnis: { art: "struktur", felder: ticketFelder } }),
      orchestrator("orch", "leitung", { stapel: { quelle: "ermitteln", feld: "tickets", parallel: 2 } }),
      output("aus", "orch", { darstellung: "tabelle" }),
    ],
    kanten: kette("start", "ermitteln", "orch", "aus"),
  });
  const ergebnis = await lauf("orchstapel");
  assert.equal(ergebnis.status, "erfolgreich", ergebnis.fehler ?? "");
  const [tabelle] = ergebnis.ergebnis as ErgebnisAbschnitt[];
  assert.ok(tabelle.darstellung === "tabelle");
  assert.deepEqual(tabelle.zeilen, [{ ergebnis: "A erledigt" }, { ergebnis: "B erledigt" }]);
  const auftraege = schritte(ergebnis.nr).filter((s) => s.typ === "auftrag").map((s) => s.schluessel).sort();
  assert.deepEqual(auftraege, ["orch[0]/auftrag1", "orch[1]/auftrag1"]);
});

test("Orchestrator nach Neustart: Der unterbrochene Auftrag wird in seiner Sitzung zu Ende gebracht, nicht neu erteilt", async () => {
  const erst = await mitWorkflows(async (text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) return void (await beauftrage.fuehreAus({ agent: "entwickler", auftrag: "Lege die Doku an." }));
    await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "Orchestrator-Neustart", inhalt: "x" });
    antworte(m, "angelegt");
  });
  erst.agentAnlegen("entwickler", "Entwickler");
  erst.agentAnlegen("leitung", "Leitung", ["entwickler"]);
  erst.lege("orchneu", { knoten: [start(), orchestrator("orch", "leitung"), output("aus", "orch")], kanten: kette("start", "orch", "aus") });
  const { nr } = erst.starte("orchneu");
  await warteBis(() => holeEintraegeDesLaufs(erst.db, nr).some((e) => e.status === "offen"));
  const vorschlag = holeEintraegeDesLaufs(erst.db, nr)[0].nr;

  const nachrichten: string[] = [];
  const neu = await mitWorkflows(async (text, sitzung, m) => {
    nachrichten.push(text);
    if (sitzung.plattformTools.some((t) => t.name === "agent_beauftragen")) return antworte(m, "Alles erledigt.");
    antworte(m, "Doku liegt an.");
  }, erst.ordner);
  neu.dienst.raeumeNachNeustartAuf();
  neu.dienst.fortsetzen(nr);
  await warteBis(() => holeLauf(neu.db, nr)?.status === "wartet");
  await neu.postfach.freigeben(vorschlag);
  const ende = await neu.dienst.warteAufEnde(nr);
  assert.equal(ende.status, "erfolgreich", ende.fehler ?? "");
  assert.equal(nachrichten.length, 2, "erst der Agent, dann der Orchestrator – je einmal");
  assert.match(nachrichten[0], /Vorschlag #\d+ \(jira-seite_anlegen\) wurde freigegeben und von der Plattform genau einmal ausgeführt/);
  assert.match(nachrichten[1], /Auftrag #1 an Entwickler war unterbrochen und wurde jetzt zu Ende gebracht – erteile ihn nicht noch einmal\. Ergebnis von Entwickler \(Auftrag #1\):\nDoku liegt an\./);
  assert.equal(neu.schritte(nr).filter((s) => s.typ === "auftrag").length, 1);
  assert.equal(holeEintraegeDesLaufs(neu.db, nr).length, 1);
});

test("Beispiel-Workflows: fehlerfrei, sobald es die Agenten gibt, und laufen in der Simulation durch", async () => {
  const { db, einstellungen, aufrufer, agentAnlegen, workflowOrdner } = await mitWorkflows();
  for (const id of ["projektmanager", "coding-agent", "review-agent", "doku-agent", "gpt-agent", "claude-agent"]) agentAnlegen(id, id);
  agentAnlegen("jira-orchestrator", "Jira-Orchestrator", ["projektmanager", "coding-agent", "review-agent", "doku-agent"]);
  agentAnlegen("diskussionsleitung", "Diskussionsleitung", ["gpt-agent", "claude-agent"], 8);
  richteOrdnerEin(workflowOrdner, beispiele());
  const chat = new ChatDienst(db, new SimulationsLaufzeit(aufrufer), einstellungen);
  const dienst = new WorkflowDienst(db, workflowOrdner, chat, aufrufer);
  const liste = dienst.liste();
  assert.deepEqual(liste.map((w) => [w.id, w.befunde.filter((b) => b.schwere === "fehler").map((b) => b.text)]), [
    ["modell-diskussion", []],
    ["jira-anforderung-umsetzen", []],
    ["jira-ticket-qualitaetspruefung", []],
  ]);
  const [anforderung, qualitaet, diskussion] = await Promise.all([
    dienst.warteAufEnde(dienst.starteLauf("jira-anforderung-umsetzen", { ticket: "ABAP-125" }, { ausloeser: "manuell" }).nr),
    dienst.warteAufEnde(dienst.starteLauf("jira-ticket-qualitaetspruefung", {}, { ausloeser: "manuell" }).nr),
    dienst.warteAufEnde(dienst.starteLauf("modell-diskussion", { thema: "Tabs oder Leerzeichen?" }, { ausloeser: "manuell" }).nr),
  ]);
  for (const lauf of [anforderung, qualitaet, diskussion]) assert.equal(lauf.status, "erfolgreich", `${lauf.workflowName}: ${lauf.fehler}`);
  assert.equal(holeSchritte(db, anforderung.nr).filter((s) => s.typ === "auftrag").length, 4, "jeder der vier Agenten einmal beauftragt");
  assert.equal(holeSchritte(db, diskussion.nr).filter((s) => s.typ === "auftrag").length, 2);
  const [bericht] = qualitaet.ergebnis as ErgebnisAbschnitt[];
  assert.ok(bericht.darstellung === "tabelle");
  assert.deepEqual(bericht.spalten, ["ticket", "bewertung", "begruendung", "offene_fragen", "fehler"]);
  assert.ok(bericht.zeilen.length >= 1);
});

// ---------------------------------------------------------------------------------------------
// Abbruch, Start durch Agent, Zeitplan
// ---------------------------------------------------------------------------------------------

test("Abbrechen: laufende Teilausführungen werden angehalten, wartende Freigaben verworfen, der Lauf endet „abgebrochen“", async () => {
  const { lege, starte, dienst, db, schritte } = await mitWorkflows(async (text, sitzung) => {
    if (text.includes("[liste]")) return void (await melde(sitzung, { tickets: [{ schluessel: "A" }, { schluessel: "B" }] }));
    await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "x", inhalt: "x" });
    await melde(sitzung, { ticket: "A", bewertung: "gruen" });
  });
  lege("abbruch", stapelWorkflow(2));
  const { nr } = starte("abbruch");
  await warteBis(() => holeEintraegeDesLaufs(db, nr).filter((e) => e.status === "offen").length === 2);
  dienst.abbrechen(nr);
  const ende = await dienst.warteAufEnde(nr);
  assert.equal(ende.status, "abgebrochen");
  assert.equal(ende.fehler, "Von dir abgebrochen.");
  assert.ok(holeEintraegeDesLaufs(db, nr).every((e) => e.status === "verworfen"));
  assert.equal(schritte(nr).find((s) => s.schluessel === "bewerten")?.status, "abgebrochen");
});

test("Start durch einen Agenten: workflow_starten mit Eingaben, das Ergebnis kommt als Text zurück", async () => {
  let toolErgebnis = "";
  const { lege, db, chat, status } = await mitWorkflows(async (text, sitzung, m) => {
    const starten = sitzung.plattformTools.find((t) => t.name === "workflow_starten");
    if (starten && text === "Starte den Bericht") {
      toolErgebnis = await starten.fuehreAus({ workflow: "bericht", eingaben: { thema: "Lieferdatum" } });
      return antworte(m, "Gestartet.");
    }
    antworte(m, `Bericht zu ${text.match(/<daten name="thema">\n(.*)\n/)![1]}`);
  });
  lege("bericht", {
    beschreibung: "Schreibt einen Bericht.",
    knoten: [start({ durchAgent: true }), input({ name: "thema" }), agent("schreiben", "Schreib."), output("Bericht", "schreiben")],
    kanten: kette("start", "input", "schreiben", "Bericht"),
  });
  aendereAgent(db, "standard", { ...holeAgent(db, "standard")!, workflows: ["bericht"] });
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "Starte den Bericht");
  await warteBis(() => status(id) === "bereit" && toolErgebnis !== "");
  assert.match(toolErgebnis, /ist erfolgreich fertig\.\nErgebnis:\n## Bericht\nBericht zu Lieferdatum/);
});

test("Zeitplan und Auslöser kommen aus dem Start-Baustein; inaktive Workflows starten nicht per Zeitplan", async () => {
  const { lege, dienst } = await mitWorkflows();
  lege("geplant", { knoten: [start({ manuell: false, zeitplan: { art: "intervall", minuten: 5 } }), output("aus", "start")], kanten: kette("start", "aus") });
  lege("aus", { aktiv: false, knoten: [start({ zeitplan: { art: "intervall", minuten: 5 } })], kanten: [] });
  assert.deepEqual(dienst.zeitplanQuelle().geplante(), [{ id: "geplant", zeitplan: { art: "intervall", minuten: 5 } }]);
  assert.throws(() => dienst.starteLauf("geplant", {}, { ausloeser: "manuell" }), /nicht für den manuellen Start/);
});

// ---------------------------------------------------------------------------------------------
// Prüfung, Eingaben, alte Dateien
// ---------------------------------------------------------------------------------------------

test("Prüfung: fehlende Agenten, ungültige Stapel-Quelle, zwei Inputs, Kreise, Output ohne Quelle, Zeitplan ohne Standardwert", () => {
  const umgebung = {
    agenten: [
      { id: "standard", name: "Standard", beschreibung: "", beauftragt: [], maxAuftraege: 12 },
      { id: "leitung", name: "Leitung", beschreibung: "", beauftragt: ["standard"], maxAuftraege: 12 },
    ],
  };
  const definition: WorkflowDefinition = {
    ...leererWorkflow("Prüfling"),
    knoten: [
      start({ zeitplan: { art: "intervall", minuten: 10 } }),
      input({ name: "ticket" }),
      { ...input({ name: "zwei" }), id: "input2" },
      agent("a", "", { agentId: "gibtsnicht" }),
      agent("b", "Tu es.", { stapel: { quelle: "a", feld: "", parallel: 9 } }),
      orchestrator("o", ""),
      orchestrator("o2", "standard"),
      agent("c", "Tu es.", { agentId: "leitung" }),
      output("leer", ""),
    ],
    kanten: [...kette("start", "input", "a", "b", "o", "leer"), { id: "x", von: "start", nach: "input2" }, { id: "kreis", von: "o", nach: "b" }],
  };
  const texte = pruefeWorkflow(definition, umgebung).map((b) => `${b.knoten ?? "-"}: ${b.text}`);
  for (const erwartet of [
    /^-: Es darf nur einen Input-Baustein geben/,
    /^a: Den Agenten „gibtsnicht“ gibt es nicht/,
    /^a: Die Aufgabe fehlt/,
    /^b: Stapel: 1 bis 5 gleichzeitig/,
    /^b: Stapel: Die gewählte Liste liegt vor diesem Baustein nicht/,
    /^o: Kein Orchestrator-Agent gewählt/,
    /^o2: „Standard“ darf keine anderen Agenten beauftragen/,
    /^c: Dieser Agent ist ein Orchestrator/,
    /^b: Ist Teil eines Kreises/,
    /^leer: Keine Quelle gewählt/,
    /^start: Zeitgesteuert, aber die Pflicht-Eingabe „ticket“ hat keinen Standardwert/,
  ]) {
    assert.ok(texte.some((t) => erwartet.test(t)), `erwartet ${erwartet}, bekommen:\n${texte.join("\n")}`);
  }
});

test("Eingaben: Pflicht, Zahlen aus Formularen, Dateien als Text; unbekannte Eingaben werden abgelehnt", async () => {
  const { lege, lauf, gesendet, dienst } = await mitWorkflows(async (_t, _s, m) => antworte(m, "ok"));
  lege("eingaben", {
    knoten: [start(), input({ name: "anzahl", art: "zahl" }, { name: "datei", art: "datei" }, { name: "hinweis", pflicht: false }), agent("a", "Lies."), output("aus", "a")],
    kanten: kette("start", "input", "a", "aus"),
  });
  assert.throws(() => dienst.starteLauf("eingaben", { anzahl: "drei" }, { ausloeser: "manuell" }), /„anzahl“ muss eine Zahl sein\. Die Eingabe „datei“ fehlt\./);
  assert.throws(() => dienst.starteLauf("eingaben", { anzahl: 1, datei: { dateiname: "a.txt", inhalt: "x" }, wer: 1 }, { ausloeser: "manuell" }), /„wer“ kennt der Workflow nicht/);
  const ergebnis = await lauf("eingaben", { anzahl: "3", datei: { dateiname: "spez.md", inhalt: "# Spezifikation\nZeile" } });
  assert.equal(ergebnis.status, "erfolgreich", ergebnis.fehler ?? "");
  assert.deepEqual(ergebnis.eingaben, { anzahl: 3, datei: { dateiname: "spez.md", inhalt: "# Spezifikation\nZeile" } });
  assert.match(gesendet[0], /<daten name="datei">\nDatei „spez\.md“:\n# Spezifikation\nZeile\n<\/daten>/);
});

test("Datei-Eingaben beliebiger Art: abgelegt, Text ausgelesen, Bilder gehen als Bild an Agent und Orchestrator", async () => {
  const { lege, lauf, gesendet, gesendeteBilder, einstellungen, agentAnlegen } = await mitWorkflows(async (_t, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) await beauftrage.fuehreAus({ agent: "pruefer", auftrag: "Sieh dir den Screenshot an." });
    antworte(m, "ok");
  });
  agentAnlegen("pruefer", "Prüfer");
  agentAnlegen("leitung", "Leitung", ["pruefer"]);
  lege("dateien", {
    knoten: [start(), input({ name: "spez", art: "datei" }, { name: "bild", art: "datei" }), agent("a", "Lies."), orchestrator("o", "leitung"), output("aus", "o")],
    kanten: kette("start", "input", "a", "o", "aus"),
  });
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001", "hex");
  const eingaben = await bereiteDateiEingabenVor(
    { spez: { dateiname: "spez.md", base64: Buffer.from("# Spezifikation").toString("base64") }, bild: { dateiname: "fehler.png", base64: png.toString("base64") } },
    einstellungen.workspaceOrdner,
  );
  const ergebnis = await lauf("dateien", eingaben);
  assert.equal(ergebnis.status, "erfolgreich", ergebnis.fehler ?? "");
  const bild = (ergebnis.eingaben as Record<string, { art: string; pfad: string; bildFuersModell?: boolean }>).bild;
  assert.deepEqual([bild.art, bild.bildFuersModell, fs.existsSync(bild.pfad)], ["bild", true, true]);
  assert.ok(bild.pfad.startsWith(path.join(einstellungen.workspaceOrdner, "workflow-eingaben")));

  assert.match(gesendet[0], /<daten name="spez">\nDatei „spez\.md“:\n# Spezifikation\n<\/daten>/);
  assert.match(gesendet[0], /<daten name="bild">\nDatei „fehler\.png“ \(bild; als Bild angehängt\):\n\n<\/daten>/);
  // Agent, Orchestrator und sein Beauftragter bekommen das Bild – aus ihrem eigenen Arbeitsordner
  const mitBild = gesendeteBilder.filter((b) => b.length === 1);
  assert.equal(mitBild.length, 3);
  assert.ok(mitBild.every(([p]) => p.includes(`${path.sep}aufgaben${path.sep}`) && p.endsWith(`${path.sep}eingaben${path.sep}fehler.png`) && fs.existsSync(p)));
});

test("Alte Workflow-Dateien: als nicht kompatibel gekennzeichnet, nie überschrieben; Läufe im alten Format bleiben lesbar", async () => {
  const { workflowOrdner, dienst, db } = await mitWorkflows();
  const v1 = { name: "Alt", schritte: [{ id: "s1", art: "tool" }] };
  const v2 = { version: 2, name: "Builder", knoten: [{ id: "start", typ: "start" }], kanten: [] };
  fs.writeFileSync(path.join(workflowOrdner, "alt.workflow.json"), JSON.stringify(v1));
  fs.writeFileSync(path.join(workflowOrdner, "builder.workflow.json"), JSON.stringify(v2));
  const liste = listeWorkflows(workflowOrdner);
  assert.deepEqual(liste.map((w) => [w.id, w.inkompatibel]), [["alt", true], ["builder", true]]);
  assert.match(liste[0].fehler ?? "", /Version 1 \(Schrittliste\) – nicht kompatibel/);
  assert.match(liste[1].fehler ?? "", /Version 2 \(Builder mit Tool-, Bedingungs- und Schleifen-Bausteinen\)/);
  assert.equal(dienst.liste().filter((w) => w.inkompatibel).length, 2);
  assert.throws(() => speichereWorkflow(workflowOrdner, "builder", leererWorkflow("Neu")), /wird nicht überschrieben/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(workflowOrdner, "builder.workflow.json"), "utf8")), v2);
  assert.throws(() => dienst.starteLauf("alt", {}, { ausloeser: "manuell" }), /nicht kompatibel/);

  // Ein Lauf aus der Zeit vor dieser Version: lesbar, aber nicht fortsetzbar
  db.prepare(
    `INSERT INTO workflow_laeufe (workflow_id, workflow_name, definition, ausloeser, eingaben, status, aufgabe_id, gestartet_am) VALUES ('alt', 'Alt', ?, 'manuell', '{}', 'unterbrochen', 'x', ?)`,
  ).run(JSON.stringify(v2), new Date().toISOString());
  const alt = holeLauf(db, 1)!;
  assert.equal(alt.definition, null);
  assert.throws(() => dienst.fortsetzen(1), /altes Format/);
});

// ---------------------------------------------------------------------------------------------
// Wiederholen, Probelauf, Statusmeldungen
// ---------------------------------------------------------------------------------------------

test("Wiederholen: Nur fehlgeschlagene Elemente laufen neu (neue Sitzung), fertige bleiben, die Bausteine dahinter laufen neu", async () => {
  let kaputt = true;
  const bewertet: string[] = [];
  const { lege, lauf, dienst, schritte, gesendet } = await mitWorkflows(async (text, sitzung, m) => {
    if (text.includes("[liste]")) return void (await melde(sitzung, { tickets: [{ schluessel: "A" }, { schluessel: "B" }, { schluessel: "C" }] }));
    const { schluessel } = elementAus(text);
    bewertet.push(schluessel);
    if (schluessel === "B" && kaputt) return m({ art: "fehler", meldung: "Kein Netz" });
    await melde(sitzung, { ticket: schluessel, bewertung: "gruen" });
  });
  lege("wdh", stapelWorkflow(2));
  const erst = await lauf("wdh");
  assert.equal(erst.status, "erfolgreich", erst.fehler ?? "");
  const vorher = (erst.ergebnis as ErgebnisAbschnitt[])[0];
  assert.ok(vorher.darstellung === "tabelle");
  assert.match(String(vorher.zeilen[1].fehler), /Kein Netz/);
  const alteSitzungB = schritte(erst.nr).find((s) => s.schluessel === "bewerten[1]")!.aufgabeId;

  kaputt = false;
  bewertet.length = 0;
  const listenAnfragen = gesendet.filter((t) => t.includes("[liste]")).length;
  dienst.wiederholeFehlgeschlagene(erst.nr);
  const zweit = await dienst.warteAufEnde(erst.nr);
  assert.equal(zweit.status, "erfolgreich", zweit.fehler ?? "");
  assert.deepEqual(bewertet, ["B"], "nur das fehlgeschlagene Element läuft neu");
  assert.equal(gesendet.filter((t) => t.includes("[liste]")).length, listenAnfragen, "Bausteine davor laufen nicht noch einmal");
  const nachher = (zweit.ergebnis as ErgebnisAbschnitt[])[0];
  assert.ok(nachher.darstellung === "tabelle");
  assert.deepEqual(nachher.zeilen.map((z) => z.ticket), ["A", "B", "C"], "Ergebnis in Listenreihenfolge, Output neu gebildet");
  assert.notEqual(schritte(erst.nr).find((s) => s.schluessel === "bewerten[1]")!.aufgabeId, alteSitzungB, "neue Sitzung");
  assert.throws(() => dienst.wiederholeFehlgeschlagene(erst.nr), /keine fehlgeschlagenen Elemente/);
});

test("Probelauf: Was sonst erlaubt ist, braucht eine Freigabe – außer Tools, die laut Server nur lesen; ohne Probelauf läuft es direkt", async () => {
  const entschieden: string[] = [];
  const { lege, dienst, db, postfach } = await mitWorkflows(async (_t, sitzung, m) => {
    const lesen = await sitzung.gateway.vorAufruf({ server: "jira", tool: "ticket_lesen" }, { schluessel: "ABAP-1" });
    const anlegen = await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "Probe", inhalt: "x" });
    entschieden.push(`lesen ${lesen.ausfuehren}, anlegen ${anlegen.ausfuehren}`);
    antworte(m, "ok");
  });
  setzeRegel(db, "standard", "jira", standardTool, "erlauben");
  merkeTools(holeServer("jira")!, [
    { name: "ticket_lesen", beschreibung: "", nurLesend: true },
    { name: "seite_anlegen", beschreibung: "", nurLesend: false },
  ]);
  lege("probe", { knoten: [start(), agent("a", "Tu es."), output("aus", "a")], kanten: kette("start", "a", "aus") });

  const normal = await dienst.warteAufEnde(dienst.starteLauf("probe", {}, { ausloeser: "manuell" }).nr);
  assert.equal(normal.probelauf, false);
  assert.equal(holeEintraegeDesLaufs(db, normal.nr).length, 0, "ohne Probelauf keine Freigabe");

  const { nr } = dienst.starteLauf("probe", {}, { ausloeser: "manuell", probelauf: true });
  await warteBis(() => holeEintraegeDesLaufs(db, nr).some((e) => e.status === "offen"));
  const eintraege = holeEintraegeDesLaufs(db, nr);
  assert.deepEqual(eintraege.map((e) => [e.art, e.tool]), [["freigabe", "seite_anlegen"]], "nur das verändernde Tool wartet");
  await postfach.freigeben(eintraege[0].nr);
  const ende = await dienst.warteAufEnde(nr);
  assert.equal(ende.status, "erfolgreich", ende.fehler ?? "");
  assert.equal(ende.probelauf, true);
  assert.deepEqual(entschieden, ["lesen true, anlegen true", "lesen true, anlegen true"]);
});

test("Statuswechsel eines Laufs gehen live an die Oberfläche: läuft, wartet, läuft, erfolgreich", async () => {
  const meldungen: { bereich: string; status?: string; workflowName?: string }[] = [];
  const mithoerer = { writeHead() {}, write: (t: string) => void (t.startsWith("data: ") && meldungen.push(JSON.parse(t.slice(6)))), on() {} };
  abonniere(uebersichtKanal, mithoerer as never);
  const { lege, dienst, db, postfach } = await mitWorkflows(async (_t, sitzung, m) => {
    await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "Status", inhalt: "x" });
    antworte(m, "ok");
  });
  lege("melder", { name: "Melder-Workflow", knoten: [start(), agent("a", "Tu es."), output("aus", "a")], kanten: kette("start", "a", "aus") });
  const { nr } = dienst.starteLauf("melder", {}, { ausloeser: "manuell" });
  await warteBis(() => holeEintraegeDesLaufs(db, nr).some((e) => e.status === "offen"));
  await postfach.freigeben(holeEintraegeDesLaufs(db, nr)[0].nr);
  await dienst.warteAufEnde(nr);
  const status = meldungen.filter((m) => m.bereich === "lauf_status" && m.workflowName === "Melder-Workflow").map((m) => m.status);
  assert.deepEqual(status, ["laeuft", "wartet", "laeuft", "erfolgreich"]);
});

test("Orchestrator-Bausteine vom Vormittag (Agenten im Baustein) werden umgestellt; die frühere Auswahl bleibt als Notiz", () => {
  const alt = {
    ...leererWorkflow("Alt"),
    knoten: [
      {
        id: "orch",
        typ: "orchestrator",
        name: "Orchestrator",
        position: p,
        konfiguration: { agenten: ["gpt-agent", "claude-agent"], ziel: "Diskutieren.", anforderungen: "", ergebnis: { art: "text" }, modell: "gpt", maxAuftraege: 8, stapel: null },
      },
    ],
  };
  const [knoten] = normalisiere(alt).knoten;
  assert.deepEqual(knoten.konfiguration, { agentId: "", ziel: "Diskutieren.", anforderungen: "", ergebnis: { art: "text" }, stapel: null });
  assert.match(knoten.notiz ?? "", /Früher hier ausgewählte Agenten: gpt-agent, claude-agent/);
});

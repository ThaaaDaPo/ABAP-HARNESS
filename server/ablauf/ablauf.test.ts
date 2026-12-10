// Prüft den Ablauf-Baum (V-36) und das Abbrechen einzelner Teile (V-37): Bausteine in Reihenfolge,
// Aufträge unter dem Orchestrator, Tool-Aufrufe und Nachrichten unter jedem Agenten; Auftrag abbrechen
// (Orchestrator macht weiter), Element abbrechen (Stapel läuft weiter), Baustein anhalten (Lauf hält,
// lässt sich fortsetzen) und im Chat einen beauftragten Agenten abbrechen. Test-Laufzeit statt Modell. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { AblaufKnoten } from "../../gemeinsam/ablauf.ts";
import type { AgentDaten } from "../../gemeinsam/typen.ts";
import { leererWorkflow } from "../../gemeinsam/workflow/pruefen.ts";
import type { Kante, Knoten, SchemaFeld, WorkflowDefinition } from "../../gemeinsam/workflow/typen.ts";
import { ChatAuftraege } from "../beauftragung/chat-auftraege.ts";
import { legeAgentAn } from "../datenbank/agenten.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { holeEintraegeDerAufgabe, holeEintraegeDesLaufs } from "../datenbank/postfach.ts";
import { setzeRegel, standardTool } from "../datenbank/tool-regeln.ts";
import { holeSchritte } from "../datenbank/workflow-laeufe.ts";
import type { SitzungsEinstellungen } from "../laufzeit/laufzeit.ts";
import { aufbauen, warteBis, type Verhalten } from "../testhilfe.ts";
import { WorkflowDienst } from "../workflows/workflow-dienst.ts";
import { speichereWorkflow } from "../workflows/workflow-ordner.ts";
import { ablaufDesChats } from "./chat-ablauf.ts";
import { ablaufDesLaufs } from "./lauf-ablauf.ts";

const seite = { server: "jira", tool: "seite_anlegen" };
const p = { x: 0, y: 0 };

function agentDaten(name: string, mehr: Partial<AgentDaten> = {}): AgentDaten {
  return { name, auftrag: `Ich bin ${name}.`, modellWahl: { modell: "", denkaufwand: "", kontext: "standard" }, mcpServer: ["jira"], instructions: [], skills: [], workflows: [], beauftragt: [], maxAuftraege: 12, projektTools: [], ...mehr };
}

function mitWorkflows(verhalten: Verhalten) {
  const umgebung = aufbauen(verhalten);
  const ordner = path.join(umgebung.ordner, "workflows");
  fs.mkdirSync(ordner, { recursive: true });
  const dienst = new WorkflowDienst(umgebung.db, ordner, umgebung.chat, umgebung.aufrufer);
  const lege = (id: string, teile: Partial<WorkflowDefinition>) => speichereWorkflow(ordner, id, { ...leererWorkflow(`Workflow ${id}`), ...teile });
  legeAgentAn(umgebung.db, agentDaten("Entwickler"), "entwickler");
  legeAgentAn(umgebung.db, agentDaten("Leitung", { beauftragt: ["entwickler"] }), "leitung");
  setzeRegel(umgebung.db, "entwickler", "jira", standardTool, "freigabe");
  const offene = (nr: number) => holeEintraegeDesLaufs(umgebung.db, nr).filter((e) => e.status === "offen");
  const schritt = (nr: number, schluessel: string) => holeSchritte(umgebung.db, nr).find((s) => s.schluessel === schluessel);
  return { ...umgebung, dienst, lege, offene, schritt };
}

const start: Knoten = { id: "start", typ: "start", name: "Start", position: p, konfiguration: { manuell: true, durchAgent: false, zeitplan: null } };
const orchestrator: Knoten = {
  id: "orch",
  typ: "orchestrator",
  name: "Leiten",
  position: p,
  konfiguration: { agentId: "leitung", ziel: "Lass bauen.", anforderungen: "", ergebnis: { art: "text" }, stapel: null },
};
const output = (quelle: string, darstellung: "markdown" | "tabelle" = "markdown"): Knoten => ({
  id: "aus",
  typ: "output",
  name: "Ergebnis",
  position: p,
  konfiguration: { quelle, feld: "", darstellung, spalten: [], dateiname: "ergebnis", dateiformat: "md" },
});
const kette = (...ids: string[]): Kante[] => ids.slice(1).map((id, i) => ({ id: `v${i + 1}`, von: ids[i], nach: id }));

const ticketFelder: SchemaFeld[] = [{ name: "tickets", typ: "liste", pflicht: true, element: { typ: "objekt", felder: [{ name: "schluessel", typ: "text", pflicht: true }] } }];
const bewertung: SchemaFeld[] = [{ name: "ticket", typ: "text", pflicht: true }];

function stapelWorkflow(anzahl: number, parallel: number): Partial<WorkflowDefinition> {
  const agent = (id: string, aufgabe: string, mehr: object): Knoten => ({
    id,
    typ: "agent",
    name: id,
    position: p,
    konfiguration: { agentId: "standard", aufgabe, ergebnis: { art: "text" }, stapel: null, ...mehr },
  });
  return {
    knoten: [
      start,
      agent("ermitteln", `[liste:${anzahl}]`, { ergebnis: { art: "struktur", felder: ticketFelder } }),
      agent("bewerten", "[bewerte]", { ergebnis: { art: "struktur", felder: bewertung }, stapel: { quelle: "ermitteln", feld: "tickets", parallel } }),
      output("bewerten", "tabelle"),
    ],
    kanten: kette("start", "ermitteln", "bewerten", "aus"),
  };
}

const melde = (sitzung: SitzungsEinstellungen, werte: unknown) => sitzung.plattformTools.find((t) => t.name === "ergebnis_melden")!.fuehreAus(werte);
const elementAus = (text: string) => JSON.parse(text.match(/<daten name="element">\n([\s\S]*?)\n<\/daten>/)![1]);
/** Ein Tool-Aufruf mit Freigabe, wie Copilot ihn meldet: Start, Gateway (wartet), Ende */
async function toolMitFreigabe(sitzung: SitzungsEinstellungen, m: Parameters<Verhalten>[2], aufrufId: string) {
  m({ art: "tool_start", aufrufId, toolName: "jira-seite_anlegen", argumente: { titel: "x" } });
  const entscheidung = await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "x", inhalt: "x" }, aufrufId);
  m({ art: "tool_ende", aufrufId, erfolgreich: entscheidung.ausfuehren, ergebnis: entscheidung.ausfuehren ? "angelegt" : "abgelehnt" });
}
const finde = (liste: AblaufKnoten[], art: AblaufKnoten["art"]) => liste.filter((k) => k.art === art);

test("Ablauf-Baum eines Laufs: Bausteine in Reihenfolge, Aufträge unter dem Orchestrator, Tools und Nachrichten unter dem Agenten", async () => {
  const { lege, dienst, db } = mitWorkflows(async (_text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) {
      m({ art: "agent_nachricht", text: "Ich lasse den Entwickler bauen." });
      m({ art: "tool_start", aufrufId: "b1", toolName: "agent_beauftragen", argumente: {} });
      const antwort = await beauftrage.fuehreAus({ agent: "entwickler", auftrag: "Baue den Report." });
      m({ art: "tool_ende", aufrufId: "b1", erfolgreich: true, ergebnis: antwort });
      return m({ art: "agent_nachricht", text: "Fertig." });
    }
    m({ art: "tool_start", aufrufId: "t1", toolName: "jira-ticket_lesen", argumente: { schluessel: "ABAP-1" } });
    m({ art: "tool_ende", aufrufId: "t1", erfolgreich: true, ergebnis: "Ticket ABAP-1" });
    m({ art: "agent_nachricht", text: "Report gebaut." });
  });
  lege("baum", { knoten: [start, orchestrator, output("orch")], kanten: kette("start", "orch", "aus") });
  const lauf = await dienst.warteAufEnde(dienst.starteLauf("baum", {}, { ausloeser: "manuell" }).nr);
  assert.equal(lauf.status, "erfolgreich", lauf.fehler ?? "");

  const baum = ablaufDesLaufs(db, lauf.nr);
  assert.deepEqual(baum.map((k) => [k.titel, k.typ, k.status]), [
    ["Leiten", "orchestrator", "fertig"],
    ["Ergebnis", "output", "fertig"],
  ]);
  const orch = baum[0];
  assert.equal(orch.agent, "Leitung");
  // Begründung, dann der Auftrag (statt des Aufrufs von agent_beauftragen), dann die Antwort
  assert.deepEqual(orch.kinder.map((k) => [k.art, k.text ?? k.titel]), [
    ["nachricht", "Ich lasse den Entwickler bauen."],
    ["auftrag", "Baue den Report."],
    ["nachricht", "Fertig."],
  ]);
  const auftrag = orch.kinder[1];
  assert.equal(auftrag.titel, "Auftrag #1 → Entwickler");
  assert.equal(auftrag.status, "fertig");
  assert.equal(auftrag.abbrechen, undefined, "Fertiges lässt sich nicht abbrechen");
  const tool = finde(auftrag.kinder, "tool")[0];
  assert.deepEqual([tool.titel, tool.status, tool.ergebnis], ["jira-ticket_lesen", "fertig", "Ticket ABAP-1"]);
  assert.deepEqual(tool.argumente, { schluessel: "ABAP-1" });
  assert.equal(finde(auftrag.kinder, "nachricht")[0].text, "Report gebaut.");
  // Nur der Auftrag des Entwicklers, nicht der Verlauf des Orchestrators
  assert.equal(finde(auftrag.kinder, "auftrag").length, 0);
});

test("Auftrag abbrechen: Der Orchestrator erfährt es, macht weiter, und der Lauf endet erfolgreich", async () => {
  let antwortAnOrchestrator = "";
  const { lege, dienst, db, offene, schritt } = mitWorkflows(async (_text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) {
      antwortAnOrchestrator = await beauftrage.fuehreAus({ agent: "entwickler", auftrag: "Lege die Seite an." });
      return m({ art: "agent_nachricht", text: "Ohne die Seite weiter." });
    }
    await toolMitFreigabe(sitzung, m, "s1");
  });
  lege("auftrag", { knoten: [start, orchestrator, output("orch")], kanten: kette("start", "orch", "aus") });
  const { nr } = dienst.starteLauf("auftrag", {}, { ausloeser: "manuell" });
  await warteBis(() => offene(nr).length === 1);

  // Während er wartet: Der Baum zeigt es bis nach oben, Auftrag und Baustein lassen sich abbrechen
  const waehrend = ablaufDesLaufs(db, nr)[0];
  assert.equal(waehrend.status, "wartet");
  const offen = waehrend.kinder.find((k) => k.art === "auftrag")!;
  assert.deepEqual(offen.abbrechen, { art: "schritt", laufNr: nr, schluessel: "orch/auftrag1" });
  assert.deepEqual(waehrend.abbrechen, { art: "schritt", laufNr: nr, schluessel: "orch" });
  const wartendesTool = finde(offen.kinder, "tool")[0];
  assert.deepEqual([wartendesTool.status, wartendesTool.freigabe], ["wartet", "offen"]);

  dienst.brecheSchrittAb(nr, "orch/auftrag1");
  const ende = await dienst.warteAufEnde(nr);
  assert.equal(ende.status, "erfolgreich", ende.fehler ?? "");
  assert.match(antwortAnOrchestrator, /^Auftrag #1 an Entwickler wurde vom Nutzer abgebrochen\./);
  assert.equal(schritt(nr, "orch/auftrag1")?.status, "abgebrochen");
  assert.equal(schritt(nr, "orch")?.status, "fertig");
  assert.ok(holeEintraegeDesLaufs(db, nr).every((e) => e.status === "verworfen"), "die wartende Freigabe ist verworfen");

  const nachher = ablaufDesLaufs(db, nr)[0].kinder.find((k) => k.art === "auftrag")!;
  assert.equal(nachher.status, "abgebrochen");
  assert.equal(finde(nachher.kinder, "tool")[0].freigabe, "abgelehnt");
});

test("Element abbrechen: Nur dieses Element endet, der Stapel läuft weiter", async () => {
  const { lege, dienst, db, offene, schritt } = mitWorkflows(async (text, sitzung, m) => {
    if (text.includes("[liste:2]")) return void (await melde(sitzung, { tickets: [{ schluessel: "A" }, { schluessel: "B" }] }));
    const { schluessel } = elementAus(text);
    if (schluessel === "A") await toolMitFreigabe(sitzung, m, "a1");
    await melde(sitzung, { ticket: schluessel });
  });
  lege("stapel", stapelWorkflow(2, 2));
  const { nr } = dienst.starteLauf("stapel", {}, { ausloeser: "manuell" });
  await warteBis(() => offene(nr).length === 1 && schritt(nr, "bewerten[1]")?.status === "fertig");
  const element = ablaufDesLaufs(db, nr)[1].kinder[0];
  assert.deepEqual([element.titel, element.status, element.text], ["Element 1/2", "wartet", '{"schluessel":"A"}']);

  dienst.brecheSchrittAb(nr, "bewerten[0]");
  const ende = await dienst.warteAufEnde(nr);
  assert.equal(ende.status, "erfolgreich", ende.fehler ?? "");
  assert.equal(schritt(nr, "bewerten[0]")?.status, "abgebrochen");
  assert.equal(schritt(nr, "bewerten[0]")?.meldung, "Von dir abgebrochen.");
  assert.equal(schritt(nr, "bewerten[1]")?.status, "fertig");
});

test("Baustein anhalten: alle Agenten darin enden, kein neues Element startet, der Lauf hält und lässt sich fortsetzen", async () => {
  let warten = true;
  const { lege, dienst, db, offene, schritt } = mitWorkflows(async (text, sitzung, m) => {
    if (text.includes("[liste:3]")) return void (await melde(sitzung, { tickets: [{ schluessel: "A" }, { schluessel: "B" }, { schluessel: "C" }] }));
    if (warten) await toolMitFreigabe(sitzung, m, `x${Math.random()}`);
    await melde(sitzung, { ticket: text.includes("Hinweis der App") ? "fortgesetzt" : elementAus(text).schluessel });
  });
  lege("anhalten", stapelWorkflow(3, 1));
  const { nr } = dienst.starteLauf("anhalten", {}, { ausloeser: "manuell" });
  await warteBis(() => offene(nr).length === 1);

  dienst.brecheSchrittAb(nr, "bewerten");
  const ende = await dienst.warteAufEnde(nr);
  assert.equal(ende.status, "fehlgeschlagen");
  assert.match(ende.fehler ?? "", /„bewerten“ wurde von dir angehalten/);
  assert.equal(schritt(nr, "bewerten")?.status, "abgebrochen");
  assert.equal(schritt(nr, "bewerten[0]")?.status, "abgebrochen");
  assert.equal(schritt(nr, "bewerten[1]"), undefined, "nach dem Anhalten startet kein weiteres Element");

  // Fortsetzen: Das angehaltene Element macht in seiner Sitzung weiter, die übrigen laufen
  warten = false;
  dienst.fortsetzen(nr);
  const weiter = await dienst.warteAufEnde(nr);
  assert.equal(weiter.status, "erfolgreich", weiter.fehler ?? "");
  assert.deepEqual(holeSchritte(db, nr).filter((s) => s.typ === "element").map((s) => s.status), ["fertig", "fertig", "fertig"]);
});

test("Im Chat: einen beauftragten Agenten abbrechen – seine Freigabe im Chat wird verworfen, der Orchestrator macht weiter", async () => {
  let antwortAnOrchestrator = "";
  const umgebung = aufbauen(async (_text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) {
      antwortAnOrchestrator = await beauftrage.fuehreAus({ agent: "entwickler", auftrag: "Lege die Seite an." });
      return m({ art: "agent_nachricht", text: "Dann ohne Seite." });
    }
    await toolMitFreigabe(sitzung, m, "c1");
  });
  const { db, chat, status } = umgebung;
  new ChatAuftraege(db, chat);
  legeAgentAn(db, agentDaten("Entwickler"), "entwickler");
  legeAgentAn(db, agentDaten("Leitung", { mcpServer: [], beauftragt: ["entwickler"] }), "leitung");
  setzeRegel(db, "entwickler", "jira", standardTool, "freigabe");
  const { id } = await chat.neueAufgabe("leitung");
  chat.nimmNachrichtAn(id, "Leg los.");
  // Die Freigabe des Beauftragten erscheint im Chat des Orchestrators
  await warteBis(() => holeEintraegeDerAufgabe(db, id).some((e) => e.status === "offen"));

  const [auftragId, knoten] = Object.entries(ablaufDesChats(db, id, (a) => chat.istBeschaeftigt(a)))[0];
  assert.deepEqual([knoten.titel, knoten.status, knoten.text], ["Auftrag an Entwickler", "wartet", "Lege die Seite an."]);
  assert.deepEqual(knoten.abbrechen, { art: "aufgabe", aufgabeId: knoten.aufgabeId });
  assert.deepEqual(finde(knoten.kinder, "tool").map((t) => [t.titel, t.status, t.freigabe]), [["jira-seite_anlegen", "wartet", "offen"]]);

  await chat.brecheAb(knoten.aufgabeId!);
  await warteBis(() => status(id) === "bereit");
  assert.match(antwortAnOrchestrator, /^Auftrag #1 an Entwickler wurde vom Nutzer abgebrochen\./);
  assert.ok(holeEintraegeDerAufgabe(db, id).every((e) => e.status === "verworfen"));
  const ende = holeEreignisse(db, id).find((e) => e.art === "auftrag_ende");
  assert.ok(ende?.art === "auftrag_ende" && ende.abgebrochen === true && ende.auftragId === auftragId);
  assert.equal(ablaufDesChats(db, id, (a) => chat.istBeschaeftigt(a))[auftragId].status, "abgebrochen");
  // Der Orchestrator hat weitergemacht und geantwortet
  assert.ok(holeEreignisse(db, id).some((e) => e.art === "agent_nachricht" && e.text === "Dann ohne Seite."));
});

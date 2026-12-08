// Prüft den Orchestrator im Chat: Aufträge an andere Agenten, Freigaben der Beauftragten im Chat des
// Orchestrators (Ablehnen lässt sie reagieren), Höchstzahl je Nachricht, Karten im Chat, keine
// Verschachtelung, Abbrechen samt beauftragter Agenten. Test-Laufzeit statt Modell. npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentDaten } from "../../gemeinsam/typen.ts";
import { legeAgentAn } from "../datenbank/agenten.ts";
import { holeAuftraegeDesChats, holeChats } from "../datenbank/aufgaben.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { summeDerAufgabe } from "../datenbank/verbrauch.ts";
import { holeEintraegeDerAufgabe, holeWorkflowEintraege } from "../datenbank/postfach.ts";
import { setzeRegel, standardTool } from "../datenbank/tool-regeln.ts";
import { aufbauen, warteBis, type Verhalten } from "../testhilfe.ts";
import { ChatAuftraege } from "./chat-auftraege.ts";

const seite = { server: "jira", tool: "seite_anlegen" };

function agent(name: string, mehr: Partial<AgentDaten> = {}): AgentDaten {
  return { name, auftrag: `Ich bin ${name}.`, modellWahl: { modell: "", denkaufwand: "", kontext: "standard" }, mcpServer: ["jira"], instructions: [], skills: [], workflows: [], beauftragt: [], maxAuftraege: 12, ...mehr };
}

function mitOrchestrator(verhalten: Verhalten) {
  const umgebung = aufbauen(verhalten);
  new ChatAuftraege(umgebung.db, umgebung.chat);
  legeAgentAn(umgebung.db, agent("Entwickler"), "entwickler");
  legeAgentAn(umgebung.db, agent("Leitung", { mcpServer: [], beauftragt: ["entwickler", "unter"], maxAuftraege: 2 }), "leitung");
  // Selbst ein Orchestrator – darf deshalb nicht beauftragt werden (keine Verschachtelung)
  legeAgentAn(umgebung.db, agent("Unterleitung", { beauftragt: ["entwickler"] }), "unter");
  setzeRegel(umgebung.db, "entwickler", "jira", standardTool, "freigabe");
  const offene = (chatId: string) => holeEintraegeDerAufgabe(umgebung.db, chatId).filter((e) => e.status === "offen");
  return { ...umgebung, offene };
}

test("Orchestrator im Chat: beauftragt Agenten, deren Freigaben erscheinen im Chat, Ablehnen lässt sie reagieren, Höchstzahl je Nachricht", async () => {
  const antworten: string[] = [];
  const { db, chat, postfach, offene, status, sitzungsStarts } = mitOrchestrator(async (_text, sitzung, m) => {
    m({ art: "verbrauch", modell: "klein", eingabeTokens: 10, ausgabeTokens: 5, cacheTokens: 0, nanoAiu: 1000, kostenfaktor: null });
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) {
      for (const auftrag of ["Lege die Seite an.", "Noch einmal.", "Ein drittes Mal."]) antworten.push(await beauftrage.fuehreAus({ agent: "entwickler", auftrag }));
      return m({ art: "agent_nachricht", text: "Fertig." });
    }
    const entscheidung = await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "Doku", inhalt: "x" });
    m({ art: "agent_nachricht", text: entscheidung.ausfuehren ? "angelegt" : `nicht angelegt – ${entscheidung.grund}` });
  });
  const leitungsChat = await chat.neueAufgabe("leitung");
  chat.nimmNachrichtAn(leitungsChat.id, "Bitte Doku anlegen.");

  // Die Freigabe des Entwicklers wartet im Chat der Leitung – nicht im Postfach
  await warteBis(() => offene(leitungsChat.id).length === 1);
  const [erste] = offene(leitungsChat.id);
  assert.notEqual(erste.aufgabeId, leitungsChat.id);
  assert.equal(chat.entscheidungsOrt(erste.aufgabeId), leitungsChat.id);
  assert.equal(holeWorkflowEintraege(db).length, 0);
  assert.equal(status(leitungsChat.id), "wartet");

  // Ablehnen beendet nicht den Chat: Der Entwickler erfährt es und meldet es dem Orchestrator
  postfach.verwerfen(erste.nr);
  await warteBis(() => offene(leitungsChat.id).length === 1 && offene(leitungsChat.id)[0].nr !== erste.nr);
  await postfach.freigeben(offene(leitungsChat.id)[0].nr);
  await warteBis(() => status(leitungsChat.id) === "bereit");

  assert.match(antworten[0], /^Ergebnis von Entwickler \(Auftrag #1\):\nnicht angelegt – Nicht ausgeführt: Der Nutzer hat Vorschlag #\d+ abgelehnt/);
  assert.match(antworten[1], /^Ergebnis von Entwickler \(Auftrag #2\):\nangelegt$/);
  assert.match(antworten[2], /Limit von 2 Aufträgen ist erreicht/);

  // Karten im Chat: Start und Ende je Auftrag; derselbe Agent behält seine Sitzung
  const ereignisse = holeEreignisse(db, leitungsChat.id);
  const starts = ereignisse.flatMap((e) => (e.art === "auftrag_start" ? [e] : []));
  const enden = ereignisse.flatMap((e) => (e.art === "auftrag_ende" ? [e] : []));
  assert.deepEqual(starts.map((s) => [s.agentName, s.auftrag]), [["Entwickler", "Lege die Seite an."], ["Entwickler", "Noch einmal."]]);
  assert.equal(starts[0].aufgabeId, starts[1].aufgabeId);
  assert.deepEqual(enden.map((e) => e.erfolgreich), [true, true]);
  // „Chat bisher“ zählt die beauftragten Agenten mit
  const [auftrag] = holeAuftraegeDesChats(db, leitungsChat.id);
  assert.equal(summeDerAufgabe(db, leitungsChat.id).aufrufe, summeDerAufgabe(db, auftrag.id).aufrufe + 1);

  // Beauftragte stehen nicht in der Chat-Liste, bekommen kein agent_beauftragen und den Zusatz für Beauftragte
  assert.deepEqual(holeChats(db).map((a) => a.id), [leitungsChat.id]);
  assert.deepEqual(holeAuftraegeDesChats(db, leitungsChat.id).map((a) => a.herkunft), ["auftrag"]);
  const entwickler = sitzungsStarts.find((s) => s.agentName === "Entwickler")!;
  assert.ok(!entwickler.plattformTools.some((t) => t.name === "agent_beauftragen"));
  assert.match(entwickler.auftrag, /im Auftrag eines Orchestrators/);
  // Der Orchestrator: eigener Auftrag plus Zusatz; die Unterleitung (selbst Orchestrator) steht nicht zur Wahl
  const leitung = sitzungsStarts.find((s) => s.agentName === "Leitung")!;
  assert.match(leitung.auftrag, /^Ich bin Leitung\.[\s\S]*agent_beauftragen[\s\S]*höchstens 2 Aufträge je Nachricht/);
  const werkzeug = leitung.plattformTools.find((t) => t.name === "agent_beauftragen")!;
  assert.deepEqual((werkzeug.parameter as any).properties.agent.enum, ["entwickler"]);

  // Neue Nachricht: Die Höchstzahl gilt wieder von vorn
  antworten.length = 0;
  setzeRegel(db, "entwickler", "jira", standardTool, "erlauben");
  chat.nimmNachrichtAn(leitungsChat.id, "Und noch eine Seite.");
  await warteBis(() => antworten.length === 3);
  assert.match(antworten[0], /Auftrag #1/);
  assert.match(antworten[1], /Auftrag #2/);
  assert.match(antworten[2], /Limit von 2 Aufträgen/);
});

test("Orchestrator im Chat: Abbrechen hält auch den beauftragten Agenten an; Löschen entfernt seine Aufträge", async () => {
  const { db, chat, offene, status } = mitOrchestrator(async (_text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) return m({ art: "agent_nachricht", text: await beauftrage.fuehreAus({ agent: "entwickler", auftrag: "Lege an." }) });
    const entscheidung = await sitzung.gateway.vorAufruf(seite, { bereich: "ABAP", titel: "Abbruch", inhalt: "x" });
    m({ art: "agent_nachricht", text: String(entscheidung.ausfuehren) });
  });
  const leitungsChat = await chat.neueAufgabe("leitung");
  chat.nimmNachrichtAn(leitungsChat.id, "Los.");
  await warteBis(() => offene(leitungsChat.id).length === 1);
  const [auftrag] = holeAuftraegeDesChats(db, leitungsChat.id);
  assert.ok(chat.istBeschaeftigt(auftrag.id));

  await chat.brecheAb(leitungsChat.id);
  await warteBis(() => !chat.istBeschaeftigt(auftrag.id) && !chat.istBeschaeftigt(leitungsChat.id));
  assert.equal(offene(leitungsChat.id).length, 0, "die wartende Freigabe des Beauftragten ist verworfen");
  assert.ok(holeEreignisse(db, auftrag.id).some((e) => e.art === "abbruch"));
  assert.notEqual(status(leitungsChat.id), "arbeitet");

  await chat.loescheAufgabe(leitungsChat.id);
  assert.equal(holeAuftraegeDesChats(db, leitungsChat.id).length, 0);
});

test("Orchestrator im Chat: Mehrere Aufträge in einer Antwort laufen gleichzeitig", async () => {
  let gleichzeitig = 0;
  let hoechstens = 0;
  const { db, chat, status } = mitOrchestrator(async (_text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (beauftrage) {
      const ergebnisse = await Promise.all(["Teil A", "Teil B"].map((auftrag) => beauftrage.fuehreAus({ agent: "entwickler", auftrag })));
      return m({ art: "agent_nachricht", text: ergebnisse.join(" | ") });
    }
    gleichzeitig++;
    hoechstens = Math.max(hoechstens, gleichzeitig);
    await new Promise((r) => setTimeout(r, 40));
    gleichzeitig--;
    m({ art: "agent_nachricht", text: "erledigt" });
  });
  const leitungsChat = await chat.neueAufgabe("leitung");
  chat.nimmNachrichtAn(leitungsChat.id, "Bau beides.");
  await warteBis(() => status(leitungsChat.id) === "bereit");
  assert.equal(hoechstens, 2, "beide beauftragten Agenten arbeiten gleichzeitig");
  assert.equal(holeAuftraegeDesChats(db, leitungsChat.id).length, 2, "derselbe Agent bekommt für den gleichzeitigen Auftrag eine zweite Sitzung");
  const letzte = holeEreignisse(db, leitungsChat.id).findLast((e) => e.art === "agent_nachricht");
  assert.equal(letzte?.art === "agent_nachricht" && letzte.text, "Ergebnis von Entwickler (Auftrag #1):\nerledigt | Ergebnis von Entwickler (Auftrag #2):\nerledigt");
});

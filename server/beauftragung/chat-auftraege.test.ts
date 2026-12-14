// Prüft den Orchestrator im Chat: Aufträge an andere Agenten, Freigaben der Beauftragten im Chat des
// Orchestrators (Ablehnen lässt sie reagieren), Höchstzahl je Nachricht, Karten im Chat, Verschachtelung
// ohne Kreise, Abbrechen samt beauftragter Agenten. Test-Laufzeit statt Modell. npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentDaten } from "../../gemeinsam/typen.ts";
import { legeAgentAn } from "../agenten/agenten-ordner.ts";
import { holeAuftraegeDesChats, holeChats, holeChatsMitUnterChats } from "../datenbank/aufgaben.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { summeDerAufgabe } from "../datenbank/verbrauch.ts";
import { holeEintraegeDerAufgabe, holeWorkflowEintraege } from "../datenbank/postfach.ts";
import { setzeRegel, standardTool } from "../agenten/tool-regeln.ts";
import { aufbauen, warteBis, type Verhalten } from "../testhilfe.ts";
import { ablaufDesChats } from "../ablauf/chat-ablauf.ts";
import { aenderungsHinweis } from "../../gemeinsam/aenderungs-hinweis.ts";
import { ChatAuftraege } from "./chat-auftraege.ts";

const seite = { server: "jira", tool: "seite_anlegen" };

function agent(name: string, mehr: Partial<AgentDaten> = {}): AgentDaten {
  return { name, beschreibung: "", auftrag: `Ich bin ${name}.`, modellWahl: { modell: "", denkaufwand: "", kontext: "standard" }, mcpServer: ["jira"], instructions: [], skills: [], workflows: [], beauftragt: [], maxAuftraege: 12, ...mehr };
}

function mitOrchestrator(verhalten: Verhalten) {
  const umgebung = aufbauen(verhalten);
  new ChatAuftraege(umgebung.db, umgebung.chat);
  legeAgentAn(agent("Entwickler"), "entwickler");
  legeAgentAn(agent("Leitung", { mcpServer: [], beauftragt: ["entwickler", "unter"], maxAuftraege: 2 }), "leitung");
  // Selbst ein Orchestrator – beauftragt weiter (E-117); die Leitung über ihm nicht (Kreis)
  legeAgentAn(agent("Unterleitung", { mcpServer: [], beauftragt: ["entwickler", "leitung"] }), "unter");
  setzeRegel("entwickler", "jira", standardTool, "freigabe");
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
  // Der Orchestrator: eigener Auftrag plus Zusatz; die Unterleitung (selbst Orchestrator) steht auch zur Wahl
  const leitung = sitzungsStarts.find((s) => s.agentName === "Leitung")!;
  assert.match(leitung.auftrag, /^Ich bin Leitung\.[\s\S]*agent_beauftragen[\s\S]*höchstens 2 Aufträge je Nachricht/);
  const werkzeug = leitung.plattformTools.find((t) => t.name === "agent_beauftragen")!;
  assert.deepEqual((werkzeug.parameter as any).properties.agent.enum, ["entwickler", "unter"]);

  // Neue Nachricht: Die Höchstzahl gilt wieder von vorn
  antworten.length = 0;
  setzeRegel("entwickler", "jira", standardTool, "erlauben");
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

test("Orchestrator im Chat verschachtelt (E-117): beauftragt einen Orchestrator, der weiter beauftragt – Kreise gesperrt, Baum und Abbrechen über alle Ebenen", async () => {
  const antworten: Record<string, string[]> = {};
  let warten: (() => void) | null = null;
  const halt = new Promise<void>((weiter) => (warten = weiter));
  let abbruchprobe = false;
  const { db, chat, status } = mitOrchestrator(async (text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    const merke = (wer: string, antwort: string) => (antworten[wer] ??= []).push(antwort);
    if (sitzung.agentName === "Leitung") {
      merke("Leitung", await beauftrage!.fuehreAus({ agent: "unter", auftrag: "Kümmere dich um das Modul." }));
      return m({ art: "agent_nachricht", text: "Alles erledigt." });
    }
    if (sitzung.agentName === "Unterleitung") {
      // Zurück an die Leitung wäre ein Kreis
      merke("Unterleitung", await beauftrage!.fuehreAus({ agent: "leitung", auftrag: "Mach du." }));
      merke("Unterleitung", await beauftrage!.fuehreAus({ agent: "entwickler", auftrag: "Schreib den Code." }));
      return m({ art: "agent_nachricht", text: "Modul fertig." });
    }
    if (abbruchprobe) await halt;
    m({ art: "agent_nachricht", text: "Code geschrieben." });
  });
  const leitungsChat = await chat.neueAufgabe("leitung");
  chat.nimmNachrichtAn(leitungsChat.id, "Bau das Modul.");
  await warteBis(() => status(leitungsChat.id) === "bereit");

  assert.match(antworten.Unterleitung[0], /Nicht beauftragt: Leitung arbeitet in dieser Auftragskette schon weiter oben/);
  // Der abgelehnte Kreis zählt nicht als Auftrag
  assert.match(antworten.Unterleitung[1], /^Ergebnis von Entwickler \(Auftrag #1\):\nCode geschrieben\.$/);
  assert.match(antworten.Leitung[0], /^Ergebnis von Unterleitung \(Auftrag #1\):\nModul fertig\.$/);

  // Alle Aufgaben gehören zum Chat; der Auftrag der Unterleitung steht in ihrem eigenen Verlauf
  const auftraege = holeAuftraegeDesChats(db, leitungsChat.id);
  assert.deepEqual(auftraege.map((a) => a.agentId).sort(), ["entwickler", "unter"]);
  const unter = auftraege.find((a) => a.agentId === "unter")!;
  assert.ok(holeEreignisse(db, unter.id).some((e) => e.art === "auftrag_start" && e.agentName === "Entwickler"));
  assert.ok(!holeEreignisse(db, leitungsChat.id).some((e) => e.art === "auftrag_start" && e.agentName === "Entwickler"));

  // Baum: Auftrag an Unterleitung, darunter ihr Auftrag an den Entwickler
  const baum = ablaufDesChats(db, leitungsChat.id, (id) => chat.istBeschaeftigt(id));
  const oben = Object.values(baum);
  assert.deepEqual(oben.map((k) => k.titel), ["Auftrag an Unterleitung"]);
  const darunter = oben[0].kinder.filter((k) => k.art === "auftrag");
  assert.deepEqual(darunter.map((k) => [k.titel, k.status]), [["Auftrag an Entwickler", "fertig"]]);

  // Seitenleiste: Unter-Chats hängen an ihrem Auftraggeber – der Entwickler unter der Unterleitung
  const liste = holeChatsMitUnterChats(db);
  const entw = auftraege.find((a) => a.agentId === "entwickler")!;
  assert.deepEqual(
    liste.map((a) => [a.id, a.auftraggeberId]).sort(),
    [[leitungsChat.id, undefined], [unter.id, leitungsChat.id], [entw.id, unter.id]].sort(),
  );

  // Abbrechen des Chats hält die ganze Kette an – auch den Entwickler zwei Ebenen tiefer
  abbruchprobe = true;
  chat.nimmNachrichtAn(leitungsChat.id, "Noch einmal.");
  await warteBis(() => holeAuftraegeDesChats(db, leitungsChat.id).some((a) => a.agentId === "entwickler" && chat.istBeschaeftigt(a.id)));
  await chat.brecheAb(leitungsChat.id);
  // Die Test-Laufzeit hört aufs Abbrechen erst, wenn ihr Verhalten endet
  warten!();
  await warteBis(() => holeAuftraegeDesChats(db, leitungsChat.id).every((a) => !chat.istBeschaeftigt(a.id)) && !chat.istBeschaeftigt(leitungsChat.id));
  const entwickler = holeAuftraegeDesChats(db, leitungsChat.id).find((a) => a.agentId === "entwickler")!;
  assert.ok(holeEreignisse(db, entwickler.id).some((e) => e.art === "abbruch"));
});

test("Orchestrator im Chat: ABAP-Änderungen der beauftragten Agenten stehen am Auftragsende – auch verschachtelt (Keep/Undo beim Orchestrator)", async () => {
  const { db, chat, status } = mitOrchestrator(async (_text, sitzung, m) => {
    const beauftrage = sitzung.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (sitzung.agentName === "Leitung") {
      await beauftrage!.fuehreAus({ agent: "unter", auftrag: "Kümmere dich um das Modul." });
      return m({ art: "agent_nachricht", text: "Alles erledigt." });
    }
    if (sitzung.agentName === "Unterleitung") {
      await beauftrage!.fuehreAus({ agent: "entwickler", auftrag: "Schreib den Code." });
      return m({ art: "agent_nachricht", text: "Modul fertig." });
    }
    m({ art: "tool_start", aufrufId: "a1", toolName: "adt-speichern", argumente: {} });
    m({ art: "tool_ende", aufrufId: "a1", erfolgreich: true, ergebnis: `Gespeichert. ${aenderungsHinweis("20261214-101500-ab12")}` });
    m({ art: "tool_start", aufrufId: "a2", toolName: "adt-speichern", argumente: {} });
    // Fehlgeschlagene Aufrufe zählen nicht
    m({ art: "tool_ende", aufrufId: "a2", erfolgreich: false, ergebnis: `${aenderungsHinweis("20261214-101600-cd34")}` });
    m({ art: "agent_nachricht", text: "Code geschrieben." });
  });
  const leitungsChat = await chat.neueAufgabe("leitung");
  chat.nimmNachrichtAn(leitungsChat.id, "Bau das Modul.");
  await warteBis(() => status(leitungsChat.id) === "bereit");

  const ende = (aufgabeId: string) => holeEreignisse(db, aufgabeId).filter((e) => e.art === "auftrag_ende");
  const unter = holeAuftraegeDesChats(db, leitungsChat.id).find((a) => a.agentId === "unter")!;
  assert.deepEqual(ende(unter.id).map((e) => e.art === "auftrag_ende" && e.aenderungIds), [["20261214-101500-ab12"]]);
  assert.deepEqual(ende(leitungsChat.id).map((e) => e.art === "auftrag_ende" && e.aenderungIds), [["20261214-101500-ab12"]]);
});

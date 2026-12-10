// Prüft Chats löschen (mit Arbeitsordner), das Aufräumen leerer Chats, die Modellwahl je Chat, den
// Live-Stand für den Wechsel zurück in einen laufenden Chat und den Titel von Copilot. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { holeAlleAufgaben, holeAufgabe, merkeHinweisFuerAgent } from "../datenbank/aufgaben.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { aufgabenOrdner, loescheArbeitsordner, verwaisteOrdner } from "../arbeitsordner/arbeitsordner.ts";
import { abonniere, uebersichtKanal } from "./live-verteiler.ts";
import { SimulationsLaufzeit, simulierterTitel } from "../laufzeit/simulation/simulation.ts";
import { ChatDienst } from "./chat-dienst.ts";
import { aufbauen, warteBis } from "../testhilfe.ts";

test("Neuer Chat räumt leere Chats weg, Chats mit Inhalt bleiben", async () => {
  const { db, chat, status } = aufbauen();
  const mitInhalt = (await chat.neueAufgabe()).id;
  chat.nimmNachrichtAn(mitInhalt, "Hallo");
  await warteBis(() => status(mitInhalt) === "bereit");

  await chat.neueAufgabe();
  await chat.neueAufgabe();
  const letzter = (await chat.neueAufgabe()).id;
  assert.deepEqual(holeAlleAufgaben(db).map((a) => a.id).sort(), [mitInhalt, letzter].sort());
});

test("Löschen entfernt Chat, Verlauf, Postfach-Einträge und die gespeicherte Sitzung", async () => {
  const { db, chat, postfach, geloescht, status } = aufbauen((_text, { gateway }) => {
    gateway.vorAufruf({ server: "jira", tool: "seite_anlegen" }, { bereich: "ABAP", titel: "x", inhalt: "x" });
  });
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "Seite anlegen");
  await warteBis(() => status(id) === "wartet");
  assert.equal(postfach.alle().length, 1);

  await chat.loescheAufgabe(id);
  assert.equal(holeAlleAufgaben(db).length, 0);
  assert.equal(postfach.alle().length, 0);
  assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM ereignisse`).get() as { n: number }).n, 0);
  assert.deepEqual(geloescht, ["sitzung-1"]);
});

test("Ein Chat, an dem der Agent arbeitet, wird nicht gelöscht", async () => {
  let loslassen = () => {};
  const { chat, gesendet } = aufbauen(() => new Promise<void>((r) => (loslassen = r)));
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "lang");
  await warteBis(() => gesendet.length === 1);
  await assert.rejects(chat.loescheAufgabe(id), /erst abbrechen/);
  loslassen();
});

test("Modellwahl wird geprüft und gilt ab der nächsten Nachricht", async () => {
  const { chat, sitzungsStarts, status } = aufbauen();
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "eins");
  await warteBis(() => status(id) === "bereit");
  assert.deepEqual(pick(sitzungsStarts[0]), { modell: "", denkaufwand: "", kontext: "standard" });

  // Was das Modell nicht kann, wird abgelehnt
  await assert.rejects(chat.setzeModellWahl(id, { modell: "gibtsnicht", denkaufwand: "", kontext: "standard" }), /steht nicht zur Wahl/);
  await assert.rejects(chat.setzeModellWahl(id, { modell: "klein", denkaufwand: "high", kontext: "standard" }), /kennt den Thinking Effort/);
  await assert.rejects(chat.setzeModellWahl(id, { modell: "klein", denkaufwand: "", kontext: "lang" }), /keinen langen Kontext/);

  const aufgabe = await chat.setzeModellWahl(id, { modell: "gross", denkaufwand: "high", kontext: "lang" });
  assert.deepEqual(aufgabe.modellWahl, { modell: "gross", denkaufwand: "high", kontext: "lang" });

  // Nächste Nachricht: Sitzung wird mit der neuen Wahl fortgesetzt (gleiche Sitzung, Kontext bleibt)
  chat.nimmNachrichtAn(id, "zwei");
  await warteBis(() => sitzungsStarts.length === 2 && status(id) === "bereit");
  assert.deepEqual(pick(sitzungsStarts[1]), { modell: "gross", denkaufwand: "high", kontext: "lang" });
});

function pick(e: { modell: string; denkaufwand: string; kontext: string }) {
  return { modell: e.modell, denkaufwand: e.denkaufwand, kontext: e.kontext };
}

test("Ein Hinweis der App (z. B. Rückgängig) steht einmal vor der nächsten Nachricht an den Agenten", async () => {
  const { db, chat, gesendet, status } = aufbauen();
  const { id } = await chat.neueAufgabe();
  merkeHinweisFuerAgent(db, id, "Änderung A rückgängig.");
  merkeHinweisFuerAgent(db, id, "Änderung B rückgängig.");
  assert.equal(chat.istBeschaeftigt(id), false);
  chat.nimmNachrichtAn(id, "weiter");
  await warteBis(() => status(id) === "bereit");
  chat.nimmNachrichtAn(id, "noch mal");
  await warteBis(() => gesendet.length === 2 && status(id) === "bereit");
  assert.equal(gesendet[0], "[Hinweis der App: Änderung A rückgängig.\nÄnderung B rückgängig.]\n\nweiter");
  assert.equal(gesendet[1], "noch mal");
  // Nichts geht unsichtbar an den Agenten: Was die App mitgeschickt hat, steht im Verlauf
  const mitgeschickt = holeEreignisse(db, id).filter((e) => e.art === "mitgeschickt");
  assert.deepEqual(
    mitgeschickt.map((e) => e.art === "mitgeschickt" && [e.hinweis, e.notiz]),
    [["Änderung A rückgängig.\nÄnderung B rückgängig.", ""]],
    "genau einmal, bei der Nachricht, die ihn mitbekam",
  );
});

test("Verbrauch live: nach jedem Modellaufruf die Summe des laufenden Laufs (nicht gespeichert), am Ende die Summe im Verlauf", async () => {
  const live: { art: string; aufrufe?: number }[] = [];
  const uebersicht: string[] = [];
  const { db, chat, status } = aufbauen((_text, _sitzung, m) => {
    for (const nanoAiu of [1000, 2000]) m({ art: "verbrauch", modell: "klein", eingabeTokens: 10, ausgabeTokens: 5, cacheTokens: 0, nanoAiu, kostenfaktor: null });
    m({ art: "agent_nachricht", text: "fertig" });
  });
  const { id } = await chat.neueAufgabe();
  const mithoerer = (liste: unknown[]) => ({ writeHead() {}, write: (t: string) => void (t.startsWith("data: ") && liste.push(JSON.parse(t.slice(6)))), on() {} });
  abonniere(id, mithoerer(live) as never);
  abonniere(uebersichtKanal, { ...mithoerer([]), write: (t: string) => void (t.startsWith("data: ") && uebersicht.push(JSON.parse(t.slice(6)).bereich)) } as never);
  chat.nimmNachrichtAn(id, "los");
  await warteBis(() => status(id) === "bereit");

  assert.deepEqual(live.filter((e) => e.art === "verbrauch_bisher").map((e) => e.aufrufe), [1, 2]);
  assert.equal(live.filter((e) => e.art === "lauf_verbrauch").length, 1);
  assert.equal(uebersicht.filter((b) => b === "verbrauch").length, 2, "die Seite Verbrauch erfährt jeden Modellaufruf");
  assert.ok(!holeEreignisse(db, id).some((e) => e.art === "verbrauch_bisher"), "nur live, nicht im Verlauf gespeichert");
});

test("Jede Aufgabe hat ihren eigenen Arbeitsordner unter <workspace>/aufgaben/<id>", async () => {
  const { chat, einstellungen, sitzungsStarts, status } = aufbauen();
  const a = (await chat.neueAufgabe()).id;
  chat.nimmNachrichtAn(a, "eins");
  const b = (await chat.neueAufgabe()).id;
  chat.nimmNachrichtAn(b, "zwei");
  await warteBis(() => status(a) === "bereit" && status(b) === "bereit");
  assert.deepEqual(
    sitzungsStarts.map((s) => s.workspaceOrdner),
    [path.join(einstellungen.workspaceOrdner, "aufgaben", a), path.join(einstellungen.workspaceOrdner, "aufgaben", b)],
  );
  assert.ok(fs.existsSync(sitzungsStarts[0].workspaceOrdner), "der Ordner wird angelegt");
});

test("Löschen nimmt den Arbeitsordner mit; liegengebliebene Ordner findet und löscht das Aufräumen (E-104)", async () => {
  const { db, chat, einstellungen, status } = aufbauen();
  const { id } = await chat.neueAufgabe();
  await chat.legeDateienAb(id, [{ name: "notiz.txt", daten: Buffer.from("x") }]);
  chat.nimmNachrichtAn(id, "Hallo");
  await warteBis(() => status(id) === "bereit");
  const ordner = chat.arbeitsordner(id);
  assert.ok(fs.existsSync(path.join(ordner, "eingaben", "notiz.txt")));

  await chat.loescheAufgabe(id);
  assert.equal(fs.existsSync(ordner), false, "Ordner des gelöschten Chats ist weg");

  // Ein Ordner von früher (ohne Chat), einer mit Chat und einer, der keine Aufgaben-ID ist
  const alt = path.join(aufgabenOrdner(einstellungen.workspaceOrdner), "11111111-2222-3333-4444-555555555555");
  fs.mkdirSync(path.join(alt, "eingaben"), { recursive: true });
  fs.writeFileSync(path.join(alt, "eingaben", "a.txt"), "12345");
  const fremd = path.join(aufgabenOrdner(einstellungen.workspaceOrdner), "nicht-anfassen");
  fs.mkdirSync(fremd);
  const bleibt = (await chat.neueAufgabe()).id;
  chat.arbeitsordner(bleibt);

  const bekannt = new Set(holeAlleAufgaben(db).map((a) => a.id));
  assert.deepEqual(verwaisteOrdner(einstellungen.workspaceOrdner, bekannt), { ids: [path.basename(alt)], bytes: 5 });
  assert.equal(loescheArbeitsordner(einstellungen.workspaceOrdner, path.basename(alt)), true);
  assert.equal(loescheArbeitsordner(einstellungen.workspaceOrdner, "../.."), false, "nur Aufgaben-IDs");
  assert.deepEqual(verwaisteOrdner(einstellungen.workspaceOrdner, bekannt), { ids: [], bytes: 0 });
  assert.ok(fs.existsSync(fremd) && fs.existsSync(chat.arbeitsordner(bleibt)));
});

test("Übergabenotiz: Lässt sich die Sitzung nicht fortsetzen, geht es in einer neuen weiter – mit dem bisherigen Verlauf vorweg", async () => {
  const erster = aufbauen((text, sitzung, m) => {
    if (text === "Lies ABAP-1") {
      m({ art: "tool_start", aufrufId: "t1", toolName: "jira-ticket_lesen", argumente: { schluessel: "ABAP-1" } });
      m({ art: "tool_ende", aufrufId: "t1", erfolgreich: true, ergebnis: "ABAP-1: Kundenliste erweitern" });
      m({ art: "agent_nachricht", text: "ABAP-1 will eine erweiterte Kundenliste." });
    }
  });
  const { id } = await erster.chat.neueAufgabe();
  erster.chat.nimmNachrichtAn(id, "Lies ABAP-1");
  await warteBis(() => erster.status(id) === "bereit");

  // Neustart der App; die gespeicherte Sitzung gibt es nicht mehr
  const zweiter = aufbauen(() => {}, erster.ordner);
  zweiter.laufzeit.setzeFort = async () => {
    throw new Error("Session not found");
  };
  zweiter.chat.nimmNachrichtAn(id, "Und jetzt?");
  await warteBis(() => zweiter.status(id) === "bereit");

  const [nachricht] = zweiter.gesendet;
  assert.match(nachricht, /^\[Übergabenotiz der App: Deine bisherige Sitzung ließ sich nicht fortsetzen \(Session not found\)/);
  assert.match(nachricht, /Nutzer: Lies ABAP-1\nTool jira-ticket_lesen \{"schluessel":"ABAP-1"\} → ausgeführt: ABAP-1: Kundenliste erweitern\nDu: ABAP-1 will eine erweiterte Kundenliste\./);
  assert.match(nachricht, /\[Ende der Übergabenotiz\]\n\nUnd jetzt\?$/);
  assert.ok(holeEreignisse(zweiter.db, id).some((e) => e.art === "hinweis" && /neuen Sitzung/.test(e.text)));
  assert.equal(zweiter.sitzungsStarts.length, 1, "eine neue Sitzung wurde gestartet");
  assert.equal(holeAufgabe(zweiter.db, id)?.sitzungId, "sitzung-1", "und als Sitzung des Chats gespeichert");

  // Die nächste Nachricht geht ohne Notiz in die neue Sitzung
  zweiter.chat.nimmNachrichtAn(id, "Danke");
  await warteBis(() => zweiter.gesendet.length === 2 && zweiter.status(id) === "bereit");
  assert.equal(zweiter.gesendet[1], "Danke");
});

test("Live-Stand für den Wechsel zurück in den Chat; der Titel von Copilot ersetzt den vorläufigen", async () => {
  let loslassen = () => {};
  const { db, chat, status } = aufbauen(async (_text, _sitzung, melde) => {
    melde({ art: "absicht", text: "Klasse lesen" });
    melde({ art: "agent_denkt", textTeil: "Ich prüfe " });
    melde({ art: "agent_schreibt", textTeil: "Die Klasse " });
    melde({ art: "titel", titel: "  Klasse ZCL_X\nprüfen " });
    await new Promise<void>((weiter) => (loslassen = weiter));
    melde({ art: "agent_nachricht", text: "Die Klasse ist in Ordnung." });
  });
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "Bitte prüf mal die Klasse ZCL_X, ob alles passt");
  // Vorläufig: der Anfang der Nachricht
  assert.equal(holeAufgabe(db, id)?.titel, "Bitte prüf mal die Klasse ZCL_X, ob alles passt");

  await warteBis(() => chat.liveStand(id)?.text === "Die Klasse ");
  assert.deepEqual(chat.liveStand(id), { text: "Die Klasse ", denken: "Ich prüfe ", absicht: "Klasse lesen", verbrauch: null });
  assert.equal(holeAufgabe(db, id)?.titel, "Klasse ZCL_X prüfen");

  loslassen();
  await warteBis(() => status(id) === "bereit");
  assert.equal(chat.liveStand(id), null);
  // Der Titel steht nicht im Verlauf
  assert.ok(!holeEreignisse(db, id).some((e) => e.art === "titel"));
});

test("Simulation: Titel aus den tragenden Wörtern, nur einmal je neuer Sitzung (wie Copilot)", async () => {
  assert.equal(simulierterTitel("Bitte prüf mal die Klasse ZCL_X, ob alles passt"), "Prüf Klasse ZCL_X Ob");
  assert.equal(simulierterTitel("Auftrag #2 von Leitung:\n\nLege die Seite an."), "Lege Seite");
  assert.equal(simulierterTitel(""), "");

  const { db, einstellungen, aufrufer } = aufbauen();
  const chat = new ChatDienst(db, new SimulationsLaufzeit(aufrufer), einstellungen);
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "Hallo, wie geht es?");
  await warteBis(() => holeAufgabe(db, id)?.status === "bereit" && holeAufgabe(db, id)?.titel === "Hallo Wie Geht");
  chat.nimmNachrichtAn(id, "Etwas ganz anderes");
  await warteBis(() => holeAufgabe(db, id)?.status === "bereit" && holeEreignisse(db, id).filter((e) => e.art === "agent_nachricht").length >= 2);
  assert.equal(holeAufgabe(db, id)?.titel, "Hallo Wie Geht");
});

test("Titel aus dem Gespräch: das erste Gesagte benennt den Chat, der Titel von Copilot nur, solange der Agent nicht gearbeitet hat", async () => {
  const { db, chat, status } = aufbauen();
  const { id } = await chat.neueAufgabe();
  chat.benenneAusGespraech(id, "  Wie ist der Stand beim Modul?  ", false);
  assert.equal(holeAufgabe(db, id)?.titel, "Wie ist der Stand beim Modul?");
  // Das zweite Gesagte ändert nichts mehr
  chat.benenneAusGespraech(id, "Und sonst?", false);
  assert.equal(holeAufgabe(db, id)?.titel, "Wie ist der Stand beim Modul?");
  chat.benenneAusGespraech(id, "Stand Modul", true);
  assert.equal(holeAufgabe(db, id)?.titel, "Stand Modul");
  // Nur gesprochen, nichts im Verlauf – mit Titel räumt „Neuer Chat“ ihn nicht mehr weg
  await chat.neueAufgabe();
  assert.ok(holeAufgabe(db, id));

  // Hat der Agent des Chats gearbeitet, gilt dessen Titel – ein neues Gespräch benennt nicht um
  chat.nimmNachrichtAn(id, "Mach weiter");
  await warteBis(() => status(id) === "bereit");
  chat.benenneAusGespraech(id, "Etwas ganz anderes", true);
  assert.equal(holeAufgabe(db, id)?.titel, "Stand Modul");
  assert.equal(simulierterTitel("[Stand des Chats]\nLeer\n\n[Der Nutzer sagt]\nWie ist der Stand beim Modul?"), "Wie Stand Beim Modul");
  assert.equal(simulierterTitel("[Meldung der App]\nDer Agent ist fertig."), "");
});

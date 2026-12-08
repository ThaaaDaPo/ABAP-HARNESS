// Prüft Agenten im Chat: Agent wechseln, Standardmodell, Instructions und Skills in der Sitzung,
// Kopieren und Löschen, Verbrauch je Lauf und den Hinweis bei Abbruch. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { aendereAgent, holeAgent, standardAgentId } from "../datenbank/agenten.ts";
import { holeAufgabe } from "../datenbank/aufgaben.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { regelFuer, setzeRegel } from "../datenbank/tool-regeln.ts";
import { summeDerAufgabe, verbrauchsUebersicht } from "../datenbank/verbrauch.ts";
import { aufbauen, warteBis } from "../testhilfe.ts";
import { kopiere, legeNeuenAn, loesche, pruefeEingabe } from "./agenten-dienst.ts";

test("Agent im laufenden Chat wechseln: nächste Nachricht mit Auftrag und Servern des neuen Agenten, Modell des Chats", async () => {
  const { db, chat, sitzungsStarts, status } = aufbauen();
  const anderer = legeNeuenAn(db, {
    name: "Doku-Agent",
    auftrag: "Du schreibst Doku.",
    modellWahl: { modell: "gross", denkaufwand: "high", kontext: "standard" },
    mcpServer: [],
  });

  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "eins");
  await warteBis(() => status(id) === "bereit");
  assert.equal(sitzungsStarts[0].agentName, "Test");
  assert.deepEqual(sitzungsStarts[0].mcpServer.map((s) => s.schluessel), ["jira"]);

  chat.setzeAgent(id, anderer.id);
  chat.nimmNachrichtAn(id, "zwei");
  await warteBis(() => sitzungsStarts.length === 2 && status(id) === "bereit");
  const zweiter = sitzungsStarts[1];
  assert.equal(zweiter.agentName, "Doku-Agent");
  assert.equal(zweiter.auftrag, "Du schreibst Doku.");
  assert.deepEqual(zweiter.mcpServer, [], "der neue Agent hat keine Server");
  // Im Chat gilt die Wahl des Chats, nicht das Modell des Agenten (E-115)
  assert.deepEqual([zweiter.modell, zweiter.denkaufwand], ["", ""]);
  // Dieselbe Sitzung wird fortgesetzt, der Verlauf bleibt
  assert.equal(holeAufgabe(db, id)?.sitzungId, "sitzung-1");

  // Im Verlauf steht, welcher Agent geantwortet hat
  const agenten = holeEreignisse(db, id).flatMap((e) => (e.art === "agent" ? [e.name] : []));
  assert.deepEqual(agenten, ["Test", "Doku-Agent"]);
  assert.throws(() => chat.setzeAgent(id, "gibtsnicht"), /gibt es nicht/);
});

test("Modell (E-115): im Chat die Wahl des Chats, vom Sprachassistenten übergeben das Modell des Agenten – sichtbar im Verlauf", async () => {
  const { db, chat, sitzungsStarts, status } = aufbauen();
  const agent = legeNeuenAn(db, { modellWahl: { modell: "gross", denkaufwand: "high", kontext: "lang" } });
  const { id } = await chat.neueAufgabe(agent.id);
  await chat.setzeModellWahl(id, { modell: "klein", denkaufwand: "", kontext: "standard" });
  chat.nimmNachrichtAn(id, "hallo");
  await warteBis(() => status(id) === "bereit");
  assert.deepEqual([sitzungsStarts[0].modell, sitzungsStarts[0].kontext], ["klein", "standard"]);

  // Vom Sprachassistenten: Modell des Agenten; dieselbe Sitzung wird mit dem anderen Modell fortgesetzt
  chat.nimmNachrichtAn(id, "per Sprache", [], "sprache");
  await warteBis(() => sitzungsStarts.length === 2 && status(id) === "bereit");
  assert.deepEqual([sitzungsStarts[1].modell, sitzungsStarts[1].denkaufwand, sitzungsStarts[1].kontext], ["gross", "high", "lang"]);
  assert.equal(holeAufgabe(db, id)?.sitzungId, "sitzung-1");

  // Wieder getippt: zurück zur Wahl des Chats
  chat.nimmNachrichtAn(id, "getippt");
  await warteBis(() => sitzungsStarts.length === 3 && status(id) === "bereit");
  assert.equal(sitzungsStarts[2].modell, "klein");
  const markiert = holeEreignisse(db, id).flatMap((e) => (e.art === "agent" ? [!!e.modellVomAgenten] : []));
  assert.deepEqual(markiert, [false, true, false]);
});

test("Modell (E-115): neue Chats übernehmen die zuletzt gewählte Einstellung", async () => {
  const { db, chat } = aufbauen();
  // Noch nie gewählt: die des Standard-Agenten (bisheriges Verhalten)
  aendereAgent(db, standardAgentId, { ...holeAgent(db, standardAgentId)!, modellWahl: { modell: "klein", denkaufwand: "", kontext: "standard" } });
  assert.equal((await chat.neueAufgabe()).modellWahl.modell, "klein");

  const erster = await chat.neueAufgabe();
  await chat.setzeModellWahl(erster.id, { modell: "gross", denkaufwand: "high", kontext: "lang" });
  const zweiter = await chat.neueAufgabe();
  assert.deepEqual(zweiter.modellWahl, { modell: "gross", denkaufwand: "high", kontext: "lang" });
  // Auch zurück auf automatisch bleibt so
  await chat.setzeModellWahl(zweiter.id, { modell: "", denkaufwand: "", kontext: "standard" });
  assert.equal((await chat.neueAufgabe()).modellWahl.modell, "");
});

test("Zugeordnete Instructions hängen am Auftrag, nicht zugeordnete Skills sind abgeschaltet", async () => {
  const { db, chat, einstellungen, sitzungsStarts, status } = aufbauen();
  const ordner = einstellungen.instructionsOrdner;
  fs.writeFileSync(path.join(ordner, "abap.instructions.md"), "---\napplyTo: \"**\"\n---\nImmer Inline-Deklarationen.\n");
  fs.writeFileSync(path.join(ordner, "andere.instructions.md"), "Nicht zugeordnet.\n");
  for (const skill of ["review", "export"]) {
    fs.mkdirSync(path.join(ordner, "skills", skill), { recursive: true });
    fs.writeFileSync(path.join(ordner, "skills", skill, "SKILL.md"), `---\nname: ${skill}-skill\n---\n`);
  }
  const agent = legeNeuenAn(db, { auftrag: "Auftrag.", instructions: ["abap.instructions.md"], skills: ["skills/review"] });

  const { id } = await chat.neueAufgabe(agent.id);
  chat.nimmNachrichtAn(id, "hallo");
  await warteBis(() => status(id) === "bereit");
  const { auftrag, skillOrdner, abgeschalteteSkills } = sitzungsStarts[0];
  assert.match(auftrag, /^Auftrag\.\n\n# Instructions[\s\S]*## abap\.instructions\.md\n\nImmer Inline-Deklarationen\.$/);
  assert.doesNotMatch(auftrag, /Nicht zugeordnet|applyTo/);
  assert.deepEqual(skillOrdner, [path.join(ordner, "skills")]);
  assert.deepEqual(abgeschalteteSkills, ["export-skill"]);
});

test("Kopieren übernimmt Einstellungen und Regeln; Löschen gibt die Chats an den Standard-Agenten", async () => {
  const { db, chat } = aufbauen();
  const vorlage = legeNeuenAn(db, { name: "Reviewer", auftrag: "Prüfe." });
  setzeRegel(db, vorlage.id, "jira", "ticket_lesen", "erlauben");

  const kopie = kopiere(db, vorlage.id);
  assert.equal(kopie.name, "Reviewer (Kopie)");
  assert.equal(kopie.auftrag, "Prüfe.");
  assert.equal(regelFuer(db, kopie.id, "jira", "ticket_lesen"), "erlauben");
  // Neuer Agent ohne eigene Regeln: Freigabe nötig
  assert.equal(regelFuer(db, kopie.id, "jira", "seite_anlegen"), "freigabe");

  const { id } = await chat.neueAufgabe(kopie.id);
  loesche(db, kopie.id);
  assert.equal(holeAgent(db, kopie.id), null);
  assert.equal(holeAufgabe(db, id)?.agentId, standardAgentId);
  assert.throws(() => loesche(db, standardAgentId), /lässt sich nicht löschen/);
});

test("Verbrauch: je Modellaufruf gespeichert, Summe je Lauf im Verlauf, Übersicht je Agent und Modell", async () => {
  const { db, chat, status } = aufbauen((_text, _sitzung, melde) => {
    melde({ art: "verbrauch", modell: "gross", eingabeTokens: 1000, ausgabeTokens: 100, cacheTokens: 500, nanoAiu: 2_000_000, kostenfaktor: 1 });
    melde({ art: "verbrauch", modell: "klein", eingabeTokens: 200, ausgabeTokens: 10, cacheTokens: 0, nanoAiu: null, kostenfaktor: null });
  });
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "hallo");
  await warteBis(() => status(id) === "bereit");

  const laeufe = holeEreignisse(db, id).filter((e) => e.art === "lauf_verbrauch");
  assert.equal(laeufe.length, 1);
  assert.deepEqual(summeDerAufgabe(db, id), { aufrufe: 2, eingabeTokens: 1200, ausgabeTokens: 110, cacheTokens: 500, nanoAiu: 2_000_000, ohneKosten: 1 });
  assert.equal(holeEreignisse(db, id).some((e) => e.art === "verbrauch"), false, "Einzelaufrufe stehen nicht im Verlauf");

  const uebersicht = verbrauchsUebersicht(db);
  assert.deepEqual(uebersicht.jeAgent.map((a) => [a.name, a.aufrufe]), [["Test", 2]]);
  assert.deepEqual(uebersicht.jeModell.map((m) => [m.name, m.eingabeTokens]), [["gross", 1000], ["klein", 200]]);
  // Verbraucht bleibt verbraucht, auch wenn der Chat gelöscht wird
  await chat.loescheAufgabe(id);
  assert.equal(verbrauchsUebersicht(db).gesamt.aufrufe, 2);
});

test("Abbrechen hinterlässt einen Hinweis im Verlauf", async () => {
  let loslassen = () => {};
  const { db, chat, gesendet, status } = aufbauen(() => new Promise<void>((r) => (loslassen = r)));
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "lang");
  await warteBis(() => gesendet.length === 1);
  await chat.brecheAb(id);
  loslassen();
  await warteBis(() => status(id) === "bereit");
  assert.deepEqual(
    holeEreignisse(db, id).flatMap((e) => (e.art === "abbruch" ? [e.text] : [])),
    ["Von dir abgebrochen."],
  );
});

test("Darf beauftragen: nur vorhandene Agenten, nie sich selbst, Höchstzahl 1 bis 50; Löschen nimmt den Agenten aus den Listen", () => {
  const { db } = aufbauen();
  const helfer = legeNeuenAn(db, { name: "Helfer" });
  const leitung = legeNeuenAn(db, { name: "Leitung" });
  const eingabe = (mehr: object) => ({ name: "Leitung", auftrag: "", mcpServer: [], ...mehr });
  const daten = pruefeEingabe(db, eingabe({ beauftragt: [helfer.id, leitung.id, helfer.id], maxAuftraege: "5" }), leitung.id);
  assert.deepEqual(daten.beauftragt, [helfer.id], "ohne sich selbst und ohne Doppelte");
  assert.equal(daten.maxAuftraege, 5);
  assert.equal(pruefeEingabe(db, eingabe({}), leitung.id).maxAuftraege, 12, "Vorgabe");
  assert.throws(() => pruefeEingabe(db, eingabe({ beauftragt: ["gibtsnicht"] })), /Unbekannte Agenten: gibtsnicht/);
  assert.throws(() => pruefeEingabe(db, eingabe({ maxAuftraege: 51 })), /1 bis 50/);

  aendereAgent(db, leitung.id, daten);
  loesche(db, helfer.id);
  assert.deepEqual(holeAgent(db, leitung.id)?.beauftragt, []);
});

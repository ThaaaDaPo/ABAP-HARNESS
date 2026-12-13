// Prüft geplante Aufgaben: Anlegen mit Prüfung, Lauf als eigener Chat außerhalb der Chat-Liste, Hinweis an
// den Agenten (sichtbar), Modell der Aufgabe, Freigaben im Postfach mit Ablehnen „reagiert selbst“,
// Zeitplan einmalig und Auslassen, Feed und Löschen. npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { holeAufgabe, holeChatsMitUnterChats } from "../datenbank/aufgaben.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { holeGeplante } from "../datenbank/geplante-aufgaben.ts";
import { aufbauen, warteBis, type Verhalten } from "../testhilfe.ts";
import { GeplantDienst } from "./geplant-dienst.ts";

const seite = { server: "jira", tool: "seite_anlegen" };

/** Antwortet mit einem Bericht; bei „Seite“ will er vorher eine Seite anlegen (Freigabe nötig) */
const berichter =
  (gruende: string[] = []): Verhalten =>
  async (text, { gateway }, melde) => {
    if (/seite/i.test(text)) {
      const entscheidung = await gateway.vorAufruf(seite, { bereich: "ABAP", titel: "Bericht" }, "aufruf-1");
      if (!entscheidung.ausfuehren) gruende.push(entscheidung.grund);
      else gateway.nachAufruf(seite, {}, "Seite angelegt.", "aufruf-1");
    }
    melde({ art: "agent_nachricht", text: "Bericht: alles ruhig." });
  };

function mitGeplant(verhalten: Verhalten = berichter()) {
  const umgebung = aufbauen(verhalten);
  const geplant = new GeplantDienst(umgebung.db, umgebung.chat);
  return { ...umgebung, geplant };
}

const daten = (mehr: Record<string, unknown> = {}) => ({
  name: "Morgen-Check",
  prompt: "Prüfe die offenen Transporte.",
  agentId: "standard",
  modellWahl: { modell: "gross", denkaufwand: "high", kontext: "standard" },
  projektId: null,
  zeitplan: { art: "uhrzeit", uhrzeit: "08:00", wochentage: [1, 2, 3, 4, 5] },
  aktiv: true,
  ...mehr,
});

test("Anlegen prüft Name, Prompt, Agent, Modell und Zeitplan", async () => {
  const { geplant } = mitGeplant();
  await assert.rejects(geplant.legeAn(daten({ name: " " })), /Namen/);
  await assert.rejects(geplant.legeAn(daten({ prompt: "" })), /Prompt/);
  await assert.rejects(geplant.legeAn(daten({ agentId: "sprache" })), /Agenten/);
  await assert.rejects(geplant.legeAn(daten({ modellWahl: { modell: "gibtsnicht", denkaufwand: "", kontext: "standard" } })), /steht nicht zur Wahl/);
  await assert.rejects(geplant.legeAn(daten({ zeitplan: { art: "uhrzeit", uhrzeit: "8 Uhr", wochentage: [1] } })), /HH:MM/);
  await assert.rejects(geplant.legeAn(daten({ zeitplan: { art: "einmalig", zeitpunkt: "2020-01-01T08:00" } })), /Vergangenheit/);
  // Pausiert darf ein vergangener Zeitpunkt stehen bleiben
  const alt = await geplant.legeAn(daten({ zeitplan: { art: "einmalig", zeitpunkt: "2020-01-01T08:00" }, aktiv: false }));
  assert.equal(alt.naechsteAusfuehrung, null);

  const neu = await geplant.legeAn(daten());
  assert.equal(neu.name, "Morgen-Check");
  assert.ok(neu.naechsteAusfuehrung, "nächste Ausführung zur Anzeige");
  assert.deepEqual(geplant.alle().map((g) => g.id).sort(), [alt.id, neu.id].sort());
});

test("Lauf: eigener Chat außerhalb der Chat-Liste, Modell der Aufgabe, Hinweis sichtbar mitgeschickt, Ergebnis im Feed", async () => {
  const { geplant, db, gesendet, sitzungsStarts, status } = mitGeplant();
  const { id } = await geplant.legeAn(daten());
  const laufId = geplant.fuehreAus(id, "manuell");
  await warteBis(() => status(laufId) === "bereit");

  assert.equal(holeAufgabe(db, laufId)?.titel.startsWith("Morgen-Check · "), true);
  assert.ok(!holeChatsMitUnterChats(db).some((a) => a.id === laufId), "nicht in der Chat-Liste");
  assert.equal(sitzungsStarts[0].modell, "gross");
  assert.equal(sitzungsStarts[0].denkaufwand, "high");
  assert.match(gesendet[0], /\[Hinweis der App: Dies ist ein Lauf der geplanten Aufgabe „Morgen-Check“[\s\S]*\]\n\nPrüfe die offenen Transporte\./);
  // E-114: Was die App mitschickt, steht im Lauf unter der Nachricht
  const mitgeschickt = holeEreignisse(db, laufId).find((e) => e.art === "mitgeschickt");
  assert.ok(mitgeschickt?.art === "mitgeschickt" && /geplanten Aufgabe/.test(mitgeschickt.hinweis));

  const [lauf] = geplant.laeufe(id);
  assert.deepEqual([lauf.aufgabeId, lauf.ausloeser, lauf.stand, lauf.ergebnis, lauf.weitergeschrieben], [laufId, "manuell", "fertig", "Bericht: alles ruhig.", false]);
  assert.equal(geplant.hole(id).letzterLauf?.stand, "fertig");
});

test("Weiterschreiben im Lauf: ohne Hinweis; der Feed zeigt die letzte Antwort und dass weitergeschrieben wurde", async () => {
  const { geplant, chat, gesendet, status } = mitGeplant();
  const { id } = await geplant.legeAn(daten());
  const laufId = geplant.fuehreAus(id, "manuell");
  await warteBis(() => status(laufId) === "bereit");
  chat.nimmNachrichtAn(laufId, "Und gestern?");
  await warteBis(() => status(laufId) === "bereit" && gesendet.length === 2);
  assert.doesNotMatch(gesendet[1], /Hinweis der App/);
  const [lauf] = geplant.laeufe(id);
  assert.deepEqual([lauf.ergebnis, lauf.weitergeschrieben], ["Bericht: alles ruhig.", true]);
});

test("Freigaben warten im Postfach; Ablehnen beendet den Lauf nicht, der Agent reagiert selbst", async () => {
  const gruende: string[] = [];
  const { geplant, postfach, status } = mitGeplant(berichter(gruende));
  const { id } = await geplant.legeAn(daten({ prompt: "Lege die Seite mit dem Bericht an." }));
  const laufId = geplant.fuehreAus(id, "manuell");
  await warteBis(() => status(laufId) === "wartet");

  const imPostfach = postfach.fuerWorkflows();
  assert.equal(imPostfach.length, 1);
  assert.deepEqual([imPostfach[0].aufgabeId, imPostfach[0].geplantId, imPostfach[0].art], [laufId, id, "freigabe"]);
  assert.equal(postfach.anzahlOffen(), 1, "Zähler in der Navigation");
  assert.equal(geplant.laeufe(id)[0].stand, "wartet");
  assert.equal(geplant.laeufe(id)[0].ergebnis, null, "noch kein Ergebnis, solange er wartet");
  assert.equal(geplant.laeufe(id)[0].offenImPostfach, 1);
  // Solange er wartet, startet kein zweiter Lauf
  assert.throws(() => geplant.fuehreAus(id, "manuell"), /wartet auf eine Freigabe/);

  postfach.verwerfen(imPostfach[0].nr);
  await warteBis(() => status(laufId) === "bereit");
  assert.match(gruende[0], /abgelehnt\. Wiederhole den Aufruf nicht/);
  assert.equal(geplant.laeufe(id)[0].stand, "fertig");
  assert.equal(postfach.anzahlOffen(), 0);
});

test("Meldungen aus geplanten Läufen bleiben im Postfach offen (David war nicht dabei)", async () => {
  const { geplant, postfach, status, db } = mitGeplant();
  const { setzeRegel } = await import("../datenbank/tool-regeln.ts");
  setzeRegel(db, "standard", "jira", "seite_anlegen", "melden");
  const { id } = await geplant.legeAn(daten({ prompt: "Lege die Seite an." }));
  const laufId = geplant.fuehreAus(id, "manuell");
  await warteBis(() => status(laufId) === "bereit");
  const meldung = postfach.fuerWorkflows().find((e) => e.art === "meldung");
  assert.equal(meldung?.status, "offen");
});

test("Zeitplan einmalig: startet zum Zeitpunkt, danach pausiert; ein wartender Lauf lässt den nächsten aus", async () => {
  const { geplant, db, status } = mitGeplant(berichter());
  const bald = new Date(Date.now() + 60_000);
  const zeitpunkt = `${bald.getFullYear()}-${String(bald.getMonth() + 1).padStart(2, "0")}-${String(bald.getDate()).padStart(2, "0")}T${String(bald.getHours()).padStart(2, "0")}:${String(bald.getMinutes()).padStart(2, "0")}`;
  const { id } = await geplant.legeAn(daten({ zeitplan: { art: "einmalig", zeitpunkt } }));
  geplant.pruefeZeitplan(new Date(new Date(zeitpunkt).getTime() + 1000));
  await warteBis(() => geplant.laeufe(id).length === 1 && status(geplant.laeufe(id)[0].aufgabeId) === "bereit");
  assert.equal(holeGeplante(db, id)?.aktiv, false);
  assert.equal(geplant.hole(id).naechsteAusfuehrung, null);
  assert.equal(geplant.laeufe(id)[0].ausloeser, "zeitplan");

  // Intervall, während ein Lauf auf eine Freigabe wartet: ausgelassen, sichtbar als Hinweis
  const wartend = await geplant.legeAn(daten({ name: "Seiten", prompt: "Seite anlegen", zeitplan: { art: "intervall", minuten: 1 } }));
  const laufId = geplant.fuehreAus(wartend.id, "manuell");
  await warteBis(() => status(laufId) === "wartet");
  const naechste = new Date(geplant.hole(wartend.id).naechsteAusfuehrung!);
  geplant.pruefeZeitplan(new Date(naechste.getTime() + 1000));
  assert.equal(geplant.laeufe(wartend.id).length, 1);
  assert.match(geplant.hole(wartend.id).hinweis, /ausgelassen: Der letzte Lauf lief noch oder wartete auf dich/);
});

test("Löschen: Lauf einzeln und die Aufgabe mit allen Läufen", async () => {
  const { geplant, db, status } = mitGeplant();
  const { id } = await geplant.legeAn(daten());
  const erster = geplant.fuehreAus(id, "manuell");
  await warteBis(() => status(erster) === "bereit");
  const zweiter = geplant.fuehreAus(id, "manuell");
  await warteBis(() => status(zweiter) === "bereit");
  assert.equal(geplant.hole(id).anzahlLaeufe, 2);

  await geplant.loescheLauf(erster);
  assert.deepEqual(geplant.laeufe(id).map((l) => l.aufgabeId), [zweiter]);
  assert.equal(holeAufgabe(db, erster), null);

  await geplant.loesche(id);
  assert.equal(holeAufgabe(db, zweiter), null);
  assert.equal(holeGeplante(db, id), null);
  assert.throws(() => geplant.laeufe(id), /gibt es nicht/);
});

test("Nach einem Neustart: Ablehnen im Postfach bricht den Lauf nicht ab, der Agent macht ohne den Schritt weiter", async () => {
  const { geplant, status, ordner } = mitGeplant();
  const { id } = await geplant.legeAn(daten({ prompt: "Lege die Seite an." }));
  const laufId = geplant.fuehreAus(id, "manuell");
  await warteBis(() => status(laufId) === "wartet");

  // Dieselbe Datenbank noch einmal geöffnet: Niemand wartet mehr im Aufruf
  const neu = aufbauen((_text, _sitzung, melde) => melde({ art: "agent_nachricht", text: "Fertig, ohne Seite." }), ordner);
  const [eintrag] = neu.postfach.fuerWorkflows();
  neu.postfach.verwerfen(eintrag.nr);
  await warteBis(() => neu.status(laufId) === "bereit");
  assert.match(neu.gesendet[0], /abgelehnt und NICHT ausgeführt\. Wiederhole ihn nicht/);
  const [lauf] = new GeplantDienst(neu.db, neu.chat).laeufe(id);
  assert.deepEqual([lauf.stand, lauf.ergebnis], ["fertig", "Fertig, ohne Seite."]);
});

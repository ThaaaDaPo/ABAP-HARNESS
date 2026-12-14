// Prüft den Kontext der Einträge auf der Postfach-Seite (woher, welcher Agent, Auftrag, Anlass, Tools davor)
// und „Fertig“: beendete Läufe geplanter Aufgaben, gesehen je Lauf oder alle. npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { GeplantDienst } from "../geplant/geplant-dienst.ts";
import { aufbauen, warteBis, type Verhalten } from "../testhilfe.ts";

const seite = { server: "jira", tool: "seite_anlegen" };

/** Sucht erst (ohne Freigabe), denkt laut nach und will dann eine Seite anlegen (Freigabe nötig) */
const mitAnlass: Verhalten = async (text, { gateway }, melde) => {
  if (/seite/i.test(text)) {
    melde({ art: "tool_start", aufrufId: "a0", toolName: "jira-suche", argumente: {} });
    melde({ art: "tool_ende", aufrufId: "a0", erfolgreich: true, ergebnis: "3 Tickets" });
    melde({ art: "gedanke", text: "Drei Tickets sind offen – ich dokumentiere sie auf einer Seite." });
    const entscheidung = await gateway.vorAufruf(seite, { bereich: "ABAP", titel: "Bericht" }, "a1");
    if (entscheidung.ausfuehren) gateway.nachAufruf(seite, {}, "Seite angelegt.", "a1");
  }
  melde({ art: "agent_nachricht", text: "# Bericht\nDrei Tickets offen." });
};

const daten = {
  name: "Morgen-Check",
  prompt: "Lege die Seite mit dem Bericht an.",
  agentId: "standard",
  modellWahl: { modell: "gross", denkaufwand: "", kontext: "standard" },
  projektId: null,
  zeitplan: { art: "uhrzeit", uhrzeit: "08:00", wochentage: [1, 2, 3, 4, 5] },
  aktiv: true,
};

test("Postfach-Seite: Jeder Eintrag zeigt Quelle, Agent, Auftrag, Anlass und die Tools davor", async () => {
  const umgebung = aufbauen(mitAnlass);
  const geplant = new GeplantDienst(umgebung.db, umgebung.chat);
  const { id } = await geplant.legeAn(daten);
  const laufId = geplant.fuehreAus(id, "manuell");
  await warteBis(() => umgebung.status(laufId) === "wartet");

  const [eintrag] = umgebung.postfach.fuerWorkflows();
  const k = eintrag.kontext!;
  assert.deepEqual(k.quelle, { art: "geplant", name: "Morgen-Check" });
  assert.ok(k.agent, "Name des Agenten");
  assert.equal(k.beauftragtVon, null);
  assert.equal(k.auftrag, "Lege die Seite mit dem Bericht an.", "ohne den Hinweis der App");
  assert.equal(k.anlass, "Drei Tickets sind offen – ich dokumentiere sie auf einer Seite.");
  assert.deepEqual(k.vorher, [{ tool: "jira-suche", ok: true }], "der wartende Aufruf selbst zählt nicht");
  // Im Chat kommt der Kontext nicht mit – dort steht der Verlauf ohnehin daneben
  assert.equal(umgebung.postfach.fuerAufgabe(laufId)[0].kontext, undefined);
});

test("Fertig: beendete Läufe mit Ergebnis, neu bis gesehen – einzeln oder alle", async () => {
  const umgebung = aufbauen(mitAnlass);
  const geplant = new GeplantDienst(umgebung.db, umgebung.chat);
  const { id } = await geplant.legeAn({ ...daten, prompt: "Nur berichten." });

  const erster = geplant.fuehreAus(id, "manuell");
  await warteBis(() => umgebung.status(erster) === "bereit");
  const zweiter = geplant.fuehreAus(id, "manuell");
  await warteBis(() => umgebung.status(zweiter) === "bereit");

  const fertig = geplant.fertigeLaeufe();
  assert.deepEqual(
    fertig.map((l) => [l.name, l.stand, l.ergebnis, l.neu]),
    [
      ["Morgen-Check", "fertig", "# Bericht\nDrei Tickets offen.", true],
      ["Morgen-Check", "fertig", "# Bericht\nDrei Tickets offen.", true],
    ],
  );

  geplant.markiereLaufGesehen(erster);
  assert.equal(geplant.fertigeLaeufe().find((l) => l.aufgabeId === erster)?.neu, false);
  assert.equal(geplant.anzahlNeue(), 1);
  geplant.markiereLaufGesehen();
  assert.equal(geplant.anzahlNeue(), 0);
});

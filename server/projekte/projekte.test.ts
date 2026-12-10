// Prüft Projekte: Ordner mit Gedächtnis, Projektkontext im Systemprompt, Projekt-Werkzeuge je Agent,
// geänderter Stand als Hinweis, Grenzen beim Schreiben, sap-objekte.md nach Keep, Löschen mit Chats. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { alleProjektWerkzeuge } from "../../gemeinsam/projekt.ts";
import { aendereAgent, holeAgent } from "../datenbank/agenten.ts";
import { holeAlleAufgaben, holeChatsMitUnterChats, legeAuftragAn, projektDerAufgabe } from "../datenbank/aufgaben.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { aufbauen, warteBis, type Verhalten } from "../testhilfe.ts";
import { ProjektDienst } from "./projekt-dienst.ts";
import { trageNachKeepEin, trageObjektEin } from "./sap-objekte.ts";

function mitProjekt(verhalten: Verhalten = () => {}) {
  const umgebung = aufbauen(verhalten);
  const projekte = new ProjektDienst(umgebung.db, umgebung.einstellungen.workspaceOrdner, umgebung.chat);
  const projekt = projekte.legeAn({ name: "Rechnungsprüfung", beschreibung: "Z-Report für offene Rechnungen", instructions: "Immer Clean ABAP." });
  const ordner = projekte.ordnerVon(projekt.id);
  return { ...umgebung, projekte, projekt, ordner };
}

/** Ruft ein Projekt-Werkzeug der laufenden Sitzung auf */
const werkzeug = (sitzung: { plattformTools: { name: string; fuehreAus: (a: any) => any }[] }, name: string) => sitzung.plattformTools.find((t) => t.name === name);

test("Neues Projekt: Ordner mit PROJEKT.md, Entscheidungen, offenen Fragen, SAP-Objekten", () => {
  const { ordner } = mitProjekt();
  for (const datei of ["PROJEKT.md", "entscheidungen.md", "offene-fragen.md", "sap-objekte.md"]) assert.ok(fs.existsSync(path.join(ordner, datei)), datei);
  assert.match(fs.readFileSync(path.join(ordner, "PROJEKT.md"), "utf8"), /# Rechnungsprüfung[\s\S]*Z-Report für offene Rechnungen/);
  assert.ok(fs.existsSync(path.join(ordner, "notizen")) && fs.existsSync(path.join(ordner, "quellen")));
});

test("Chat im Projekt: Kontext im Systemprompt, Werkzeuge nach Agenten-Seite, sichtbar im Verlauf", async () => {
  const { chat, projekt, sitzungsStarts, status, db } = mitProjekt();
  const { id } = await chat.neueAufgabe(undefined, projekt.id);
  chat.nimmNachrichtAn(id, "Hallo");
  await warteBis(() => status(id) === "bereit");

  const auftrag = sitzungsStarts[0].auftrag;
  assert.match(auftrag, /# Projekt „Rechnungsprüfung“/);
  assert.match(auftrag, /Immer Clean ABAP\./);
  assert.match(auftrag, /## PROJEKT\.md \(aktueller Inhalt\)[\s\S]*## Aktueller Stand/);
  assert.deepEqual(
    sitzungsStarts[0].plattformTools.map((t) => t.name).filter((n) => n.startsWith("projekt_")),
    [...alleProjektWerkzeuge],
  );
  // E-114: Der Projektkontext steht unter Davids Nachricht
  const mitgeschickt = holeEreignisse(db, id).find((e) => e.art === "mitgeschickt");
  assert.ok(mitgeschickt?.art === "mitgeschickt" && mitgeschickt.projekt?.includes("Rechnungsprüfung"));

  // Werkzeuge abschalten: Der Agent liest nur noch PROJEKT.md im Kontext und erfährt, dass er nicht schreiben kann
  const agent = holeAgent(db, "standard")!;
  aendereAgent(db, "standard", { ...agent, projektTools: ["projekt_lesen"] });
  await chat.konfigurationGeaendert();
  chat.nimmNachrichtAn(id, "Weiter");
  await warteBis(() => status(id) === "bereit" && sitzungsStarts.length === 2);
  assert.deepEqual(sitzungsStarts[1].plattformTools.map((t) => t.name).filter((n) => n.startsWith("projekt_")), ["projekt_lesen"]);
  assert.match(sitzungsStarts[1].auftrag, /kannst das Gedächtnis nicht ändern/);
});

test("Chats außerhalb von Projekten bekommen weder Kontext noch Werkzeuge", async () => {
  const { chat, sitzungsStarts, status } = mitProjekt();
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "Hallo");
  await warteBis(() => status(id) === "bereit");
  assert.doesNotMatch(sitzungsStarts[0].auftrag, /Projekt/);
  assert.ok(!sitzungsStarts[0].plattformTools.some((t) => t.name.startsWith("projekt_")));
});

test("Der Agent pflegt das Gedächtnis: schreiben, ersetzen, lesen, suchen – nur Markdown, keine Quellen", async () => {
  const ergebnisse: string[] = [];
  const { chat, projekt, status, ordner } = mitProjekt(async (_text, sitzung) => {
    const rufe = async (name: string, argumente: unknown) => ergebnisse.push(await werkzeug(sitzung, name)!.fuehreAus(argumente));
    await rufe("projekt_schreiben", { datei: "notizen/tabellen.md", inhalt: "# Tabellen\n\nZRECH_KOPF: Kopf der Rechnung" });
    await rufe("projekt_ersetzen", { datei: "entscheidungen.md", alt: "|---|---|---|\n", neu: "|---|---|---|\n| 2026-12-10 | ALV statt Smartform | David |\n" });
    await rufe("projekt_suchen", { suchtext: "zrech_kopf" });
    await rufe("projekt_lesen", { datei: "entscheidungen.md" });
    await rufe("projekt_lesen", {});
    await rufe("projekt_schreiben", { datei: "quellen/spec.md", inhalt: "x" });
    await rufe("projekt_schreiben", { datei: "../ausbruch.md", inhalt: "x" });
    await rufe("projekt_schreiben", { datei: "notizen/bild.png", inhalt: "x" });
  });
  const { id } = await chat.neueAufgabe(undefined, projekt.id);
  chat.nimmNachrichtAn(id, "Merk dir das");
  await warteBis(() => status(id) === "bereit");

  assert.match(ergebnisse[0], /notizen\/tabellen\.md gespeichert/);
  assert.match(fs.readFileSync(path.join(ordner, "entscheidungen.md"), "utf8"), /ALV statt Smartform/);
  assert.match(ergebnisse[2], /^notizen\/tabellen\.md:3: ZRECH_KOPF/);
  assert.match(ergebnisse[3], /entscheidungen\.md – Zeilen 1 bis \d+[\s\S]*ALV statt Smartform/);
  assert.match(ergebnisse[4], /PROJEKT\.md[\s\S]*notizen\/tabellen\.md/);
  assert.match(ergebnisse[5], /^Fehler: Quellen sind schreibgeschützt/);
  assert.match(ergebnisse[6], /^Fehler: .*nicht im Projekt/);
  assert.match(ergebnisse[7], /^Fehler: .*Markdown/);
  assert.ok(!fs.existsSync(path.join(ordner, "..", "ausbruch.md")));
});

test("PROJEKT.md von außen geändert: Der Agent bekommt den neuen Stand mit der nächsten Nachricht", async () => {
  const { chat, projekt, projekte, status, gesendet, db } = mitProjekt();
  const { id } = await chat.neueAufgabe(undefined, projekt.id);
  chat.nimmNachrichtAn(id, "eins");
  await warteBis(() => status(id) === "bereit");

  projekte.schreibeDatei(projekt.id, "PROJEKT.md", "# Rechnungsprüfung\n\n## Aktueller Stand\nReport steht.");
  chat.nimmNachrichtAn(id, "zwei");
  await warteBis(() => status(id) === "bereit" && gesendet.length === 2);
  assert.match(gesendet[1], /PROJEKT\.md wurde inzwischen geändert[\s\S]*Report steht\./);

  // Ohne weitere Änderung kein Hinweis mehr
  chat.nimmNachrichtAn(id, "drei");
  await warteBis(() => status(id) === "bereit" && gesendet.length === 3);
  assert.equal(gesendet[2], "drei");
  assert.equal(holeEreignisse(db, id).filter((e) => e.art === "mitgeschickt").length, 2);
});

test("Schreibt der Agent PROJEKT.md selbst, kommt kein Hinweis", async () => {
  let runde = 0;
  const { chat, projekt, status, gesendet } = mitProjekt(async (_text, sitzung) => {
    if (runde++ === 0) await werkzeug(sitzung, "projekt_ersetzen")!.fuehreAus({ datei: "PROJEKT.md", alt: "(noch offen)", neu: "Offene Rechnungen als ALV" });
  });
  const { id } = await chat.neueAufgabe(undefined, projekt.id);
  chat.nimmNachrichtAn(id, "Ziel ist ALV");
  await warteBis(() => status(id) === "bereit");
  chat.nimmNachrichtAn(id, "weiter");
  await warteBis(() => status(id) === "bereit" && gesendet.length === 2);
  assert.equal(gesendet[1], "weiter");
});

test("sap-objekte.md: Zeile hinter die Tabelle, keine Dopplung, neue Tabelle wenn sie fehlt", () => {
  const vorlage = "# SAP-Objekte\n\n| Objekt | Art | Paket | Rolle im Projekt |\n|---|---|---|---|\n| `ZCL_ALT` | CLAS/OC | ZPAKET | Alt |\n\nNotiz darunter\n";
  const eins = trageObjektEin(vorlage, { name: "ZCL_NEU", art: "CLAS/OC", paket: "ZPAKET" }, "Vermerk");
  assert.ok(eins.neu);
  assert.match(eins.inhalt, /\| `ZCL_ALT` .*\n\| ZCL_NEU \| CLAS\/OC \| ZPAKET \| \(Vermerk\) \|\n\nNotiz darunter/);
  assert.equal(trageObjektEin(eins.inhalt, { name: "zcl_alt", art: "", paket: "" }, "x").neu, false);
  const ohneTabelle = trageObjektEin("# Meine Objekte\n", { name: "ZREPORT", art: "", paket: "" }, "x");
  assert.match(ohneTabelle.inhalt, /# Meine Objekte\n\n\| Objekt \|[\s\S]*\| ZREPORT \| – \| – \| \(x\) \|/);
});

test("Keep im Projekt-Chat trägt das Objekt ein, Keep außerhalb nicht (E-130)", async () => {
  const { chat, projekt, ordner, db, einstellungen } = mitProjekt();
  const objekt = { name: "ZCL_RECHNUNG", art: "CLAS/OC", paket: "ZRECH" };
  // Ein neuer Chat räumt leere Chats weg – daher erst den Chat außerhalb prüfen
  const draussen = await chat.neueAufgabe();
  assert.equal(trageNachKeepEin(db, einstellungen.workspaceOrdner, draussen.id, objekt), null);
  const imProjekt = await chat.neueAufgabe(undefined, projekt.id);
  const auftrag = legeAuftragAn(db, "Entwickler", "standard", imProjekt.id);
  assert.match(trageNachKeepEin(db, einstellungen.workspaceOrdner, auftrag.id, objekt) ?? "", /ZCL_RECHNUNG steht jetzt in sap-objekte\.md/);
  assert.equal(trageNachKeepEin(db, einstellungen.workspaceOrdner, imProjekt.id, objekt), null);
  const inhalt = fs.readFileSync(path.join(ordner, "sap-objekte.md"), "utf8");
  assert.equal(inhalt.match(/ZCL_RECHNUNG/g)?.length, 1);
  assert.match(inhalt, /\| ZCL_RECHNUNG \| CLAS\/OC \| ZRECH \| \(von der App bei Keep am \d{4}-\d{2}-\d{2} eingetragen, Rolle noch offen\) \|/);
});

test("Unter-Chats gehören zum Projekt ihres Chats; Projekt löschen nimmt Chats und Ordner mit", async () => {
  const { chat, projekt, projekte, ordner, db } = mitProjekt();
  const { id } = await chat.neueAufgabe(undefined, projekt.id);
  const auftrag = legeAuftragAn(db, "Entwickler", "standard", id);
  assert.equal(projektDerAufgabe(db, auftrag.id), projekt.id);
  assert.deepEqual(
    holeChatsMitUnterChats(db).map((a) => a.projektId),
    [projekt.id, projekt.id],
  );

  await projekte.loesche(projekt.id);
  assert.equal(holeAlleAufgaben(db).length, 0);
  assert.ok(!fs.existsSync(ordner));
  assert.equal(projekte.alle().length, 0);
});

// Prüft die Tools des ADT-MCP gegen das Übungssystem: auschecken, prüfen, speichern (nur ohne
// Syntaxfehler, mit Konflikterkennung und Paket-Sperre), aktivieren, anlegen, Unit-Tests, ATC;
// dazu Änderungssätze und „Rückgängig“ (nur für die App). npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { AdtLaufzeitKonfiguration } from "../../gemeinsam/typen.ts";
import { SimulierteGegenstelle } from "./simulierte-gegenstelle.ts";
import { findeAenderungsId } from "../../gemeinsam/aenderungs-hinweis.ts";
import { vergleicheZeilen } from "../../gemeinsam/zeilenvergleich.ts";
import { vergleiche } from "./vergleich.ts";
import { erstelleWerkzeuge } from "./werkzeuge.ts";
import { Workspace } from "./workspace.ts";
import { erstelleAppWerkzeuge } from "./zuruecknehmen.ts";
import { erstelleBehaltenWerkzeuge } from "./behalten.ts";
import { findeEntwuerfe } from "./entwuerfe.ts";

function aufbauen() {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-adt-"));
  const konfiguration: AdtLaufzeitKonfiguration = {
    gegenstelle: "simulation",
    url: "",
    mandant: "",
    sprache: "DE",
    pakete: ["$TMP"],
    cookieNamen: [],
    edgePfad: "",
    atcVariante: "",
    hintergrund: true,
    zertifikatAussteller: "",
    workspaceOrdner: path.join(ordner, "workspace"),
    simulationsDatei: path.join(ordner, "uebungssystem.json"),
  };
  const gegenstelle = new SimulierteGegenstelle(konfiguration.simulationsDatei);
  const workspace = new Workspace(konfiguration.workspaceOrdner);
  const kontext = async () => ({ gegenstelle, workspace, konfiguration });
  const werkzeuge = erstelleWerkzeuge(kontext);
  const alle = [...werkzeuge, ...erstelleAppWerkzeuge(kontext), ...erstelleBehaltenWerkzeuge(kontext)];
  const rufe = async (name: string, argumente: Record<string, unknown>): Promise<string> => alle.find((w) => w.name === name)!.ausfuehren(argumente);
  const datei = (relativ: string) => path.join(konfiguration.workspaceOrdner, relativ);
  return { rufe, datei, gegenstelle, werkzeuge, workspace, workspaceOrdner: konfiguration.workspaceOrdner };
}

const klasse = "abap/zcl_kunden_service.clas.abap";

test("Auschecken legt die Dateien an; ändern, prüfen, speichern, aktivieren", async () => {
  const { rufe, datei, gegenstelle } = aufbauen();
  const ergebnis = await rufe("auschecken", { name: "zcl_kunden_service" });
  assert.match(ergebnis, /ZCL_KUNDEN_SERVICE \(klasse, Paket \$TMP\) ausgecheckt/);
  assert.match(ergebnis, /Testklassen gibt es noch nicht/);
  assert.doesNotMatch(ergebnis, /locals_def/, "leere Includes werden nicht ausgecheckt");
  const alt = fs.readFileSync(datei(klasse), "utf8");

  // Nichts geändert → nichts zu speichern
  assert.match(await rufe("speichern", { name: "ZCL_KUNDEN_SERVICE" }), /nichts zu speichern/);

  // Syntaxfehler: pruefen zeigt ihn mit Zeile, speichern verweigert
  fs.writeFileSync(datei(klasse), alt.replace("INTO @rs_kunde.", "INTO @lv_unbekannt."));
  assert.match(await rufe("pruefen", { name: "ZCL_KUNDEN_SERVICE" }), /1 Fehler[\s\S]*Zeile 8[\s\S]*LV_UNBEKANNT/);
  await assert.rejects(rufe("speichern", { name: "ZCL_KUNDEN_SERVICE" }), /Nicht gespeichert – Syntaxfehler/);
  const objekt = (await gegenstelle.finde("ZCL_KUNDEN_SERVICE"))!;
  assert.equal(await gegenstelle.lies(objekt, "main"), alt, "im System unverändert");

  // Korrekt: speichern mit Vorher/Nachher, dann aktivieren
  fs.writeFileSync(datei(klasse), alt.replace("SELECT SINGLE *", "SELECT SINGLE kunnr, name1"));
  const gespeichert = await rufe("speichern", { name: "ZCL_KUNDEN_SERVICE" });
  assert.match(gespeichert, /gespeichert \(inaktiv\)/);
  assert.match(gespeichert, /Hauptteil: 1 Zeilen raus, 1 rein\n@ Zeile 8\n- +SELECT SINGLE \* FROM kna1.*\n\+ +SELECT SINGLE kunnr, name1/);
  assert.match(await rufe("aktivieren", { namen: ["ZCL_KUNDEN_SERVICE"] }), /^Aktiviert: ZCL_KUNDEN_SERVICE/);
  assert.match((await gegenstelle.lies(objekt, "main"))!, /SELECT SINGLE kunnr, name1/);
});

test("Reste eines früheren Auscheckens (leere Includes) gelten nicht als Änderung", async () => {
  const { rufe, datei } = aufbauen();
  fs.mkdirSync(datei("abap"), { recursive: true });
  fs.writeFileSync(datei("abap/zcl_kunden_service.clas.macros.abap"), "");
  await rufe("auschecken", { name: "ZCL_KUNDEN_SERVICE" });
  assert.equal(fs.existsSync(datei("abap/zcl_kunden_service.clas.macros.abap")), false);
  fs.writeFileSync(datei("abap/zcl_kunden_service.clas.macros.abap"), "");
  assert.match(await rufe("speichern", { name: "ZCL_KUNDEN_SERVICE" }), /nichts zu speichern/);
});

test("Speichern bricht ab, wenn das Objekt seit dem Auschecken im System geändert wurde", async () => {
  const { rufe, datei, gegenstelle } = aufbauen();
  await rufe("auschecken", { name: "ZIF_KUNDEN_LESER" });
  // Jemand anderes ändert im System
  const objekt = (await gegenstelle.finde("ZIF_KUNDEN_LESER"))!;
  await gegenstelle.schreibe(objekt, [{ teil: "main", quelltext: "INTERFACE zif_kunden_leser PUBLIC.\nENDINTERFACE.\n" }]);

  const pfad = datei("abap/zif_kunden_leser.intf.abap");
  fs.writeFileSync(pfad, fs.readFileSync(pfad, "utf8").replace("METHODS lese", "METHODS lies"));
  await assert.rejects(rufe("speichern", { name: "ZIF_KUNDEN_LESER" }), /seit dem Auschecken im System geändert/);
  // Neu auschecken schützt die eigene, ungespeicherte Änderung
  await assert.rejects(rufe("auschecken", { name: "ZIF_KUNDEN_LESER" }), /ungespeicherte Änderungen/);
  assert.match(await rufe("auschecken", { name: "ZIF_KUNDEN_LESER", ueberschreiben: true }), /ausgecheckt/);
});

test("Paket-Sperre: lesen ja, speichern, aktivieren und anlegen nur in freigegebenen Paketen", async () => {
  const { rufe, datei } = aufbauen();
  assert.match(await rufe("auschecken", { name: "Z_KUNDEN_LISTE" }), /Paket ZVERTRIEB ist nicht freigegeben/);
  fs.appendFileSync(datei("abap/z_kunden_liste.prog.abap"), "WRITE 'x'.\n");
  await assert.rejects(rufe("speichern", { name: "Z_KUNDEN_LISTE" }), /liegt im Paket ZVERTRIEB. Ändern darf ich nur in: \$TMP/);
  await assert.rejects(rufe("aktivieren", { namen: ["Z_KUNDEN_LISTE"] }), /liegt im Paket ZVERTRIEB/);
  await assert.rejects(rufe("anlegen", { art: "klasse", name: "ZCL_NEU", beschreibung: "x", paket: "ZVERTRIEB" }), /nur in diesen Paketen/);
});

test("Anlegen mit Testklassen, Unit-Tests und ATC; Funktionsbaustein in einer Gruppe", async () => {
  const { rufe, datei } = aufbauen();
  const angelegt = await rufe("anlegen", { art: "klasse", name: "zcl_harness_test", beschreibung: "Test" });
  assert.match(angelegt, /ZCL_HARNESS_TEST in \$TMP angelegt/);
  assert.ok(fs.existsSync(datei("abap/zcl_harness_test.clas.abap")));
  await assert.rejects(rufe("anlegen", { art: "klasse", name: "ZCL_HARNESS_TEST", beschreibung: "x" }), /gibt es schon/);
  await assert.rejects(rufe("anlegen", { art: "programm", name: "KEIN_Z", beschreibung: "x" }), /beginnen mit Z oder Y/);

  // Testklassen-Datei neu anlegen → speichern legt sie im System an
  fs.writeFileSync(
    datei("abap/zcl_harness_test.clas.testclasses.abap"),
    "CLASS ltc DEFINITION FOR TESTING.\n  PRIVATE SECTION.\n    METHODS eins FOR TESTING.\n    METHODS zwei FOR TESTING.\nENDCLASS.\n",
  );
  fs.appendFileSync(datei("abap/zcl_harness_test.clas.abap"), "* SELECT * FROM kna1 in einem Kommentar\n");
  await rufe("speichern", { name: "ZCL_HARNESS_TEST" });
  assert.match(await rufe("unit_tests", { name: "ZCL_HARNESS_TEST" }), /keine Testmethoden/, "vor dem Aktivieren gibt es nichts Aktives");
  await rufe("aktivieren", { namen: ["ZCL_HARNESS_TEST"] });
  assert.match(await rufe("unit_tests", { name: "ZCL_HARNESS_TEST" }), /2 Testmethoden, alle erfolgreich/);
  assert.match(await rufe("atc_pruefen", { name: "ZCL_KUNDEN_SERVICE" }), /Warnung \(Zeile 8\): SELECT \*/);

  await assert.rejects(rufe("anlegen", { art: "funktionsbaustein", name: "Z_FB", beschreibung: "x" }), /Funktionsgruppe angeben/);
  assert.match(await rufe("anlegen", { art: "funktionsbaustein", name: "Z_FB", beschreibung: "x", funktionsgruppe: "ZKUNDEN" }), /z_fb\.func\.abap/);
  await assert.rejects(rufe("auschecken", { name: "ZKUNDEN" }), /Funktionsgruppe/);
});

test("Werkzeuge: Namen, Pflichtangaben und unbekannte Objekte", async () => {
  const { rufe, werkzeuge } = aufbauen();
  assert.deepEqual(werkzeuge.map((w) => w.name), ["auschecken", "pruefen", "speichern", "aktivieren", "anlegen", "unit_tests", "atc_pruefen"]);
  await assert.rejects(rufe("auschecken", { name: "ZGIBTSNICHT" }), /gibt es im System nicht/);
  await assert.rejects(rufe("pruefen", { name: "ZCL_KUNDEN_SERVICE" }), /nicht ausgecheckt/);
  await assert.rejects(rufe("anlegen", { art: "tabelle", name: "ZT", beschreibung: "x" }), /Unbekannte Art/);
});

test("Vergleich zeigt nur die geänderten Zeilen, je Stelle mit Zeilennummer", () => {
  assert.equal(vergleiche("a\nb\nc", "a\nb\nc"), "keine Änderung");
  assert.equal(vergleiche("a\nb\nc", "a\nX\nY\nc"), "1 Zeilen raus, 2 rein\n@ Zeile 2\n- b\n+ X\n+ Y");
  // Zwei getrennte Stellen: zwei Abschnitte, das Gleiche dazwischen fehlt
  assert.equal(vergleiche("a\nb\nc\nd\ne", "a\nB\nc\nd\ne\nf"), "1 Zeilen raus, 2 rein\n@ Zeile 2\n- b\n+ B\n@ Zeile 6\n+ f");
});

test("Zeilenvergleich für die Anzeige nebeneinander: Zeilennummern links und rechts", () => {
  const schritte = vergleicheZeilen("a\nb\nc", "a\nX\nc\nd");
  assert.deepEqual(
    schritte.map((s) => `${s.art} ${s.zeileAlt}/${s.zeileNeu} ${s.text}`),
    ["gleich 1/1 a", "raus 2/0 b", "rein 0/2 X", "gleich 3/3 c", "rein 0/4 d"],
  );
  // Leerer Stand (z. B. neue Testklassen): nur hinzugefügte Zeilen, keine leere „gelöschte“ Zeile
  assert.deepEqual(vergleicheZeilen("", "x").map((s) => s.art), ["rein"]);
});

test("Speichern legt einen Änderungssatz an; Rückgängig schreibt den alten Stand zurück und aktiviert", async () => {
  const { rufe, datei, gegenstelle, workspace } = aufbauen();
  await rufe("auschecken", { name: "ZCL_KUNDEN_SERVICE" });
  const alt = fs.readFileSync(datei(klasse), "utf8");
  fs.writeFileSync(datei(klasse), alt.replace("SELECT SINGLE *", "SELECT SINGLE kunnr"));
  const id = findeAenderungsId(await rufe("speichern", { name: "ZCL_KUNDEN_SERVICE" }));
  assert.ok(id, "das Ergebnis nennt die Änderung");
  const aenderung = workspace.leseAenderung(id)!;
  assert.equal(aenderung.art, "gespeichert");
  assert.deepEqual(aenderung.teile.map((t) => [t.teil, t.datei, t.vorher === alt, t.nachher.includes("SELECT SINGLE kunnr")]), [["main", klasse, true, true]]);

  const text = await rufe("zuruecknehmen", { id });
  assert.match(text, /ZCL_KUNDEN_SERVICE: Stand vor der Änderung von \d\d:\d\d zurückgeschrieben und aktiviert\./);
  const objekt = (await gegenstelle.finde("ZCL_KUNDEN_SERVICE"))!;
  assert.equal(await gegenstelle.lies(objekt, "main"), alt, "im System wieder der alte Stand, aktiv");
  assert.equal(fs.readFileSync(datei(klasse), "utf8"), alt, "Workspace zurückgesetzt");
  assert.match(await rufe("speichern", { name: "ZCL_KUNDEN_SERVICE" }), /nichts zu speichern/, "danach passen Workspace und System zusammen");
  assert.ok(workspace.leseAenderung(id)!.zurueckgenommen);
  await assert.rejects(rufe("zuruecknehmen", { id }), /Schon erledigt/);
});

test("Rückgängig lehnt ab, wenn das Objekt seitdem noch einmal geändert wurde", async () => {
  const { rufe, datei, gegenstelle } = aufbauen();
  await rufe("auschecken", { name: "ZIF_KUNDEN_LESER" });
  const pfad = datei("abap/zif_kunden_leser.intf.abap");
  const alt = fs.readFileSync(pfad, "utf8");
  fs.writeFileSync(pfad, alt.replace("METHODS lese", "METHODS lies"));
  const erste = findeAenderungsId(await rufe("speichern", { name: "ZIF_KUNDEN_LESER" }))!;
  fs.writeFileSync(pfad, alt.replace("METHODS lese", "METHODS hole"));
  const zweite = findeAenderungsId(await rufe("speichern", { name: "ZIF_KUNDEN_LESER" }))!;

  await assert.rejects(rufe("zuruecknehmen", { id: erste }), /noch einmal geändert[\s\S]*Erst die neuere Änderung rückgängig machen/);
  const objekt = (await gegenstelle.finde("ZIF_KUNDEN_LESER"))!;
  assert.match((await gegenstelle.lies(objekt, "main"))!, /METHODS hole/, "nichts verändert");
  // In der richtigen Reihenfolge geht beides
  await rufe("zuruecknehmen", { id: zweite });
  await rufe("zuruecknehmen", { id: erste });
  assert.equal(await gegenstelle.lies(objekt, "main"), alt);
});

test("Rückgängig bei neuen Testklassen und bei neu angelegten Objekten (löschen)", async () => {
  const { rufe, datei, gegenstelle } = aufbauen();
  const angelegt = findeAenderungsId(await rufe("anlegen", { art: "klasse", name: "ZCL_NEU", beschreibung: "x" }))!;
  assert.ok(angelegt);
  const test = datei("abap/zcl_neu.clas.testclasses.abap");
  fs.writeFileSync(test, "CLASS ltc DEFINITION FOR TESTING.\nENDCLASS.\n");
  const gespeichert = findeAenderungsId(await rufe("speichern", { name: "ZCL_NEU" }))!;
  await rufe("zuruecknehmen", { id: gespeichert });
  assert.equal(fs.existsSync(test), false, "die vorher leeren Testklassen liegen nicht mehr im Workspace");

  assert.match(await rufe("zuruecknehmen", { id: angelegt }), /ZCL_NEU im System gelöscht/);
  assert.equal(await gegenstelle.finde("ZCL_NEU"), null);
  assert.equal(fs.existsSync(datei("abap/zcl_neu.clas.abap")), false);
  await assert.rejects(rufe("pruefen", { name: "ZCL_NEU" }), /nicht ausgecheckt/);

  // Eine Funktionsgruppe mit Bausteinen lässt sich nicht löschen
  const gruppe = findeAenderungsId(await rufe("anlegen", { art: "funktionsgruppe", name: "ZFG_NEU", beschreibung: "x" }))!;
  await rufe("anlegen", { art: "funktionsbaustein", name: "Z_FB_NEU", beschreibung: "x", funktionsgruppe: "ZFG_NEU" });
  await assert.rejects(rufe("zuruecknehmen", { id: gruppe }), /enthält noch Funktionsbausteine/);
});

test("Rückgängig: Paket-Sperre und unbekannte Nummer", async () => {
  const { rufe, workspace } = aufbauen();
  await assert.rejects(rufe("zuruecknehmen", { id: "20261127-120000-abcd" }), /gibt es nicht/);
  await assert.rejects(rufe("zuruecknehmen", { id: "../../geheim" }), /gibt es nicht/);
  workspace.schreibeAenderung({
    id: "20261127-120000-abcd",
    zeit: new Date().toISOString(),
    art: "gespeichert",
    objekt: { name: "Z_KUNDEN_LISTE", art: "programm", paket: "ZVERTRIEB" },
    teile: [],
  });
  await assert.rejects(rufe("zuruecknehmen", { id: "20261127-120000-abcd" }), /liegt im Paket ZVERTRIEB/);
});

test("Keep (E-109): Entwurf wird gespeichert und aktiviert, die Änderung gilt als behalten", async () => {
  const { rufe, datei, gegenstelle, workspace, workspaceOrdner } = aufbauen();
  await rufe("auschecken", { name: "ZCL_KUNDEN_SERVICE" });
  assert.deepEqual(findeEntwuerfe(workspaceOrdner), [], "frisch ausgecheckt ist nichts offen");
  const alt = fs.readFileSync(datei(klasse), "utf8");
  fs.writeFileSync(datei(klasse), alt.replace("SELECT SINGLE *", "SELECT SINGLE kunnr"));
  assert.deepEqual(
    findeEntwuerfe(workspaceOrdner).map((e) => [e.name, e.dateien]),
    [["ZCL_KUNDEN_SERVICE", [klasse]]],
  );

  const vergleich = JSON.parse(await rufe("entwurf_vergleich", { name: "ZCL_KUNDEN_SERVICE" }));
  assert.equal(vergleich.teile.length, 1);
  assert.equal(vergleich.teile[0].vorher, alt);
  assert.match(vergleich.teile[0].nachher, /SELECT SINGLE kunnr/);

  const text = await rufe("behalten", { name: "ZCL_KUNDEN_SERVICE", ids: [] });
  assert.match(text, /ZCL_KUNDEN_SERVICE behalten – gespeichert und aktiv\./);
  const id = findeAenderungsId(text);
  assert.ok(id, "der neue Änderungssatz steht im Ergebnis – die App zeigt ihn unter der Runde");
  assert.ok(workspace.leseAenderung(id)!.behalten, "als behalten markiert");
  const objekt = (await gegenstelle.finde("ZCL_KUNDEN_SERVICE"))!;
  assert.match((await gegenstelle.lies(objekt, "main"))!, /SELECT SINGLE kunnr/, "im System gespeichert");
  assert.deepEqual(findeEntwuerfe(workspaceOrdner), [], "danach kein Entwurf mehr");
});

test("Keep bei schon gespeicherten Änderungen aktiviert nur; Entwurf verwerfen holt den Stand vom System", async () => {
  const { rufe, datei, workspace, workspaceOrdner } = aufbauen();
  await rufe("auschecken", { name: "ZCL_KUNDEN_SERVICE" });
  const alt = fs.readFileSync(datei(klasse), "utf8");
  fs.writeFileSync(datei(klasse), alt.replace("SELECT SINGLE *", "SELECT SINGLE kunnr"));
  const id = findeAenderungsId(await rufe("speichern", { name: "ZCL_KUNDEN_SERVICE" }))!;
  const text = await rufe("behalten", { name: "ZCL_KUNDEN_SERVICE", ids: [id] });
  assert.equal(text, "ZCL_KUNDEN_SERVICE behalten – aktiv.");
  assert.ok(workspace.leseAenderung(id)!.behalten);

  fs.writeFileSync(datei(klasse), "* kaputt");
  assert.equal(findeEntwuerfe(workspaceOrdner).length, 1);
  await rufe("entwurf_verwerfen", { name: "ZCL_KUNDEN_SERVICE" });
  assert.match(fs.readFileSync(datei(klasse), "utf8"), /SELECT SINGLE kunnr/, "Stand vom System zurück");
  assert.deepEqual(findeEntwuerfe(workspaceOrdner), []);
});

test("App-Zugang: bricht eine Verbindung zur App ohne Antwort ab, versucht er es neu (erster ADT-Aufruf scheiterte)", async () => {
  const http = await import("node:http");
  const { AppZugang } = await import("./app-zugang.ts");
  let anfragen = 0;
  const server = http.createServer((anfrage, antwort) => {
    anfragen++;
    // Wie eine gerade von der App geschlossene Verbindung: ohne Antwort weg
    if (anfragen === 1) return anfrage.socket.destroy();
    antwort.setHeader("Content-Type", "application/json");
    antwort.end(JSON.stringify({ gegenstelle: "simulation" }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "zugang-"));
  const datei = path.join(ordner, "zugang.json");
  const { port } = server.address() as { port: number };
  fs.writeFileSync(datei, JSON.stringify({ adresse: `http://127.0.0.1:${port}`, schluessel: "s" }));
  try {
    const konfiguration = await new AppZugang(datei).konfiguration();
    assert.equal(konfiguration.gegenstelle, "simulation");
    assert.equal(anfragen, 2);
  } finally {
    server.close();
  }

  // Läuft die App wirklich nicht, kommt nach den Versuchen eine Meldung mit dem Grund
  fs.writeFileSync(datei, JSON.stringify({ adresse: `http://127.0.0.1:${port}`, schluessel: "s" }));
  await assert.rejects(new AppZugang(datei).konfiguration(), /nicht erreichbar \(.+\)\. Läuft ABAP-HARNESS\?/);
});

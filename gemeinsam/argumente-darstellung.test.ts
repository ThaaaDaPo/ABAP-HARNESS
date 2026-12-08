// Prüft, wie Argumente im Postfach lesbar dargestellt werden. npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { istHtml, stelleDar } from "./argumente-darstellung.ts";

test("Statuswechsel, Kommentar und Seite werden erkannt – auch mit den Namen anderer Server", () => {
  assert.equal(stelleDar({ schluessel: "ABAP-124", status: "In Arbeit" }).kurzfassung, "ABAP-124 → In Arbeit");
  assert.equal(stelleDar({ issueKey: "ABAP-7", transition: { id: "31", name: "Done" } }).kurzfassung, "ABAP-7 → Done");
  assert.equal(stelleDar({ issue_key: "ABAP-7", comment: "Erledigt." }).kurzfassung, "Kommentar an ABAP-7");
  assert.equal(stelleDar({ spaceKey: "ABAP", title: "Doku", body: "<p>Hallo</p>" }).kurzfassung, "„Doku“ im Bereich ABAP");
  assert.equal(stelleDar({ zahl: 3 }).kurzfassung, null);
});

test("Felder: kurz in die Tabelle, lange Texte als Markdown, HTML als Vorschau, Quelltext unverändert, Objekte als JSON", () => {
  const { felder } = stelleDar({
    inhalt: "# Titel\n\nText",
    bereich: "ABAP",
    body: "<p>Seite</p><ac:structured-macro ac:name=\"info\"/>",
    quelltext: "REPORT ztest.\nWRITE 'x'.",
    labels: ["a", "b"],
    notiz: "x".repeat(200),
  });
  assert.deepEqual(
    felder.map((f) => [f.name, f.art]),
    [
      ["bereich", "kurz"],
      ["inhalt", "markdown"],
      ["body", "html"],
      ["quelltext", "text"],
      ["labels", "json"],
      ["notiz", "text"],
    ],
  );
  assert.equal(istHtml("Feldsymbol <ls_zeile> im Text"), false, "ABAP-Feldsymbole sind kein HTML");
});

test("Keine Argumente bzw. kein Objekt", () => {
  assert.deepEqual(stelleDar(null), { kurzfassung: null, felder: [] });
  assert.deepEqual(stelleDar("nur Text").felder.map((f) => f.art), ["json"]);
});

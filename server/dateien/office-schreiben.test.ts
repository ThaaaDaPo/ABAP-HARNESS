// Prüft Word-, Excel- und PowerPoint-Dateien, die Agenten erzeugen (E-161): gültiges ZIP mit den nötigen Teilen, und der
// Office-Leser der App findet den Inhalt wieder. Läuft ohne Copilot: npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { Ereignis } from "../../gemeinsam/typen.ts";
import { aufbauen } from "../testhilfe.ts";
import { holeDateiStaende } from "./datei-staende.ts";
import { spalte, tabellenZuXlsx } from "./excel-schreiben.ts";
import { officeText } from "./office.ts";
import { erstelleOfficeWerkzeuge, leseZeilen } from "./office-werkzeuge.ts";
import { bloecke, folienZuPptx, passendeGroesse } from "./powerpoint-schreiben.ts";
import { markdownZuDocx, zerlegeText } from "./word-schreiben.ts";
import { leseZip } from "./zip.ts";

const markdown = `# Konzept

Ein Absatz mit **fett**, *kursiv*, \`Code\` und [Link](https://example.org) & <Sonderzeichen>.

## Liste

- Punkt eins
  - eingerückt
1. Erster
2. Zweiter

| Objekt | Typ |
|---|---|
| ZCL_A | Klasse |

\`\`\`abap
WRITE 'Hallo'.
\`\`\`

> Zitat
`;

test("Word: Markdown wird zu einem docx, das der Office-Leser wieder liest", () => {
  const daten = markdownZuDocx(markdown, "Titel");
  const namen = leseZip(daten).map((e) => e.name);
  for (const teil of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml"]) assert.ok(namen.includes(teil), teil);

  const gelesen = officeText(daten);
  assert.equal(gelesen?.art, "dokument");
  for (const stueck of ["Konzept", "fett", "Link (https://example.org) & <Sonderzeichen>", "Punkt eins", "eingerückt", "ZCL_A", "WRITE 'Hallo'.", "Zitat"]) {
    assert.ok(gelesen!.text.includes(stueck), `fehlt: ${stueck}`);
  }
  const dokument = leseZip(daten).find((e) => e.name === "word/document.xml")!.lies().toString("utf8");
  assert.match(dokument, /<w:pStyle w:val="Heading1"\/>/);
  assert.match(dokument, /<w:tbl>/);
  assert.match(dokument, /&amp; &lt;Sonderzeichen&gt;/);
});

test("Word: Text mit fett, kursiv, Code und Link in Läufe zerlegen", () => {
  assert.deepEqual(zerlegeText("a **b** *c* `d` [e](f)"), [
    { text: "a " },
    { text: "b", fett: true },
    { text: " " },
    { text: "c", kursiv: true },
    { text: " " },
    { text: "d", code: true },
    { text: " " },
    { text: "e" },
    { text: " (f)" },
  ]);
  // ABAP-Namen behalten ihre Unterstriche, _betont_ an Wortgrenzen bleibt kursiv
  assert.deepEqual(zerlegeText("ZCL_KUNDEN_SERVICE und /ABC/CL_X_Y"), [{ text: "ZCL_KUNDEN_SERVICE und /ABC/CL_X_Y" }]);
  assert.deepEqual(zerlegeText("_betont_ und __fett__"), [{ text: "betont", kursiv: true }, { text: " und " }, { text: "fett", fett: true }]);
});

test("Excel: Blätter, Zahlen bleiben Zahlen, führende Nullen bleiben Text", () => {
  const daten = tabellenZuXlsx([
    { name: "Objekte", zeilen: [["Objekt", "Zeilen", "Kunde"], ["ZCL_A", 120, "0000100042"], ["ZCL_B", "45", null]] },
    { name: "Objekte", zeilen: [["doppelter Name"]] },
  ]);
  const gelesen = officeText(daten);
  assert.equal(gelesen?.art, "tabelle");
  assert.match(gelesen!.text, /## Blatt Objekte\nObjekt\tZeilen\tKunde\nZCL_A\t120\t0000100042\nZCL_B\t45/);
  assert.match(gelesen!.text, /## Blatt Objekte 2\ndoppelter Name/);
  const blatt = leseZip(daten).find((e) => e.name === "xl/worksheets/sheet1.xml")!.lies().toString("utf8");
  assert.match(blatt, /<c r="B2"><v>120<\/v><\/c>/);
  assert.match(blatt, /<c r="C2" t="inlineStr"><is><t xml:space="preserve">0000100042<\/t>/);
  assert.match(blatt, /state="frozen"/);
  assert.match(blatt, /<autoFilter ref="A1:C3"\/>/);
  assert.deepEqual([spalte(0), spalte(25), spalte(26), spalte(701)], ["A", "Z", "AA", "ZZ"]);
});

test("Excel: Zeilen als Objekte werden zu Kopfzeile und Werten", () => {
  assert.deepEqual(leseZeilen([{ a: 1, b: "x" }, { a: 2, c: true }]), [
    ["a", "b", "c"],
    [1, "x", null],
    [2, null, true],
  ]);
});

test("PowerPoint: Titelfolie, Inhalt mit Liste und Tabelle, Abschnittsfolie – der Office-Leser liest es wieder", () => {
  const daten = folienZuPptx(
    [
      { titel: "Ausgangslage", inhalt: "- Punkt **eins** & <zwei>\n  - eingerückt\n1. Erster\n\n| Objekt | Typ |\n|---|---|\n| ZCL_A | Klasse |" },
      { titel: "Teil 2" },
    ],
    "Konzept",
    "Dezember 2026",
  );
  const namen = leseZip(daten).map((e) => e.name);
  for (const teil of ["[Content_Types].xml", "ppt/presentation.xml", "ppt/theme/theme1.xml", "ppt/slideMasters/slideMaster1.xml", "ppt/slideLayouts/slideLayout1.xml", "ppt/slides/slide3.xml"]) {
    assert.ok(namen.includes(teil), teil);
  }
  assert.ok(!namen.includes("ppt/slides/slide4.xml"));

  const gelesen = officeText(daten);
  assert.equal(gelesen?.art, "praesentation");
  assert.match(gelesen!.text, /## Folie 1\nKonzept\nDezember 2026/);
  for (const stueck of ["Ausgangslage", "Punkt eins & <zwei>", "eingerückt", "Erster", "ZCL_A", "## Folie 3\nTeil 2"]) assert.ok(gelesen!.text.includes(stueck), `fehlt: ${stueck}`);
  const folie = leseZip(daten).find((e) => e.name === "ppt/slides/slide2.xml")!.lies().toString("utf8");
  assert.match(folie, /<a:buChar char="•"\/>/);
  assert.match(folie, /<a:buAutoNum type="arabicPeriod"\/>/);
  assert.match(folie, /<a:tbl>/);
  assert.match(folie, /&amp; &lt;zwei&gt;/);
});

test("PowerPoint: viel Inhalt bekommt eine kleinere Schrift", () => {
  assert.equal(passendeGroesse(bloecke("- kurz\n- knapp")), 24);
  const viel = Array.from({ length: 25 }, (_, i) => `- Punkt ${i} mit etwas mehr Text, damit die Zeile auch Platz braucht`).join("\n");
  assert.ok(passendeGroesse(bloecke(viel)) < 18);
});

test("word_erstellen, excel_erstellen und powerpoint_erstellen schreiben in den Arbeitsordner und stellen bereit", async () => {
  const { chat, db } = aufbauen();
  const { id } = await chat.neueAufgabe();
  const ordner = chat.arbeitsordner(id);
  const gemeldet: Ereignis[] = [];
  const gemerkt: string[] = [];
  const werkzeuge = erstelleOfficeWerkzeuge({ arbeitsordner: ordner, melde: (e) => gemeldet.push(e), vorSchreiben: (p) => gemerkt.push(p) });
  const werkzeug = (name: string) => werkzeuge.find((w) => w.name === name)!;

  // Endung wird ergänzt, Unterordner angelegt
  assert.match(await werkzeug("word_erstellen").fuehreAus({ pfad: "berichte/konzept", inhalt: "# Hallo" }), /berichte\/konzept\.docx steht/);
  assert.equal(officeText(fs.readFileSync(path.join(ordner, "berichte", "konzept.docx")))?.text, "Hallo");
  assert.match(await werkzeug("excel_erstellen").fuehreAus({ pfad: "liste.csv", blaetter: [{ name: "A", zeilen: [["x"], [1]] }] }), /liste\.xlsx steht/);
  assert.match(await werkzeug("powerpoint_erstellen").fuehreAus({ pfad: "folien", titel: "T", folien: [{ titel: "A", inhalt: "- x" }] }), /folien\.pptx steht/);
  assert.deepEqual(
    gemeldet.map((e) => (e.art === "datei_bereitgestellt" ? e.datei.pfad : e.art)),
    ["berichte/konzept.docx", "liste.xlsx", "folien.pptx"],
  );
  assert.equal(gemerkt.length, 3);

  assert.match(await werkzeug("word_erstellen").fuehreAus({ pfad: "../aussen.docx", inhalt: "x" }), /^Fehler/);
  assert.match(await werkzeug("word_erstellen").fuehreAus({ pfad: "leer.docx", inhalt: " " }), /^Fehler: Der Inhalt ist leer/);
  assert.match(await werkzeug("excel_erstellen").fuehreAus({ pfad: "leer.xlsx", blaetter: [] }), /^Fehler: Keine Zeilen/);
  assert.match(await werkzeug("powerpoint_erstellen").fuehreAus({ pfad: "leer.pptx", folien: [] }), /^Fehler: Keine Folien/);

  // In der Spalte rechts: Word-Text lesbar (über den Chat-Dienst gemerkt)
  const { merkeVorher } = await import("./datei-staende.ts");
  merkeVorher(db, id, ordner, path.join(ordner, "berichte", "konzept.docx"));
  assert.equal(holeDateiStaende(db, id, ordner)[0].rein, 0, "ausgelesener Text ist vergleichbar");
});

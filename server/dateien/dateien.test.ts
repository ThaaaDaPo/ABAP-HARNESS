// Prüft angehängte Dateien: Erkennen und Auslesen (Text in verschiedenen Kodierungen, Word, Excel,
// PowerPoint, OpenDocument, Bilder, PDF und alte Office-Formate nur mit Hinweis, Binärdateien), Ablage im Arbeitsordner und was
// der Agent davon in seiner Nachricht bekommt – bis hin zum Chat. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import zlib from "node:zlib";
import { holeAufgabe } from "../datenbank/aufgaben.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { aufbauen, warteBis } from "../testhilfe.ts";
import { abgelegteDatei, entpacke, legeDateiAb, sichererName } from "./ablage.ts";
import { anhangsText, maxMitgeschickt } from "./anhang-text.ts";
import { leseInhalt, pdfHinweis } from "./auslesen.ts";

/** Kleinstes ZIP-Archiv: je Datei ein lokaler Kopf, dann das Inhaltsverzeichnis. Abwechselnd gepackt und ungepackt. */
function zip(dateien: Record<string, string>): Buffer {
  const teile: Buffer[] = [];
  const verzeichnis: Buffer[] = [];
  let stelle = 0;
  Object.entries(dateien).forEach(([name, inhalt], i) => {
    const roh = Buffer.from(inhalt, "utf8");
    const methode = i % 2 === 0 ? 8 : 0;
    const daten = methode === 8 ? zlib.deflateRawSync(roh) : roh;
    const n = Buffer.from(name, "utf8");
    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(0x04034b50, 0);
    kopf.writeUInt16LE(methode, 8);
    kopf.writeUInt32LE(daten.length, 18);
    kopf.writeUInt32LE(roh.length, 22);
    kopf.writeUInt16LE(n.length, 26);
    const eintrag = Buffer.alloc(46);
    eintrag.writeUInt32LE(0x02014b50, 0);
    eintrag.writeUInt16LE(methode, 10);
    eintrag.writeUInt32LE(daten.length, 20);
    eintrag.writeUInt32LE(roh.length, 24);
    eintrag.writeUInt16LE(n.length, 28);
    eintrag.writeUInt32LE(stelle, 42);
    verzeichnis.push(eintrag, n);
    teile.push(kopf, n, daten);
    stelle += 30 + n.length + daten.length;
  });
  const vz = Buffer.concat(verzeichnis);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0);
  ende.writeUInt16LE(Object.keys(dateien).length, 8);
  ende.writeUInt16LE(Object.keys(dateien).length, 10);
  ende.writeUInt32LE(vz.length, 12);
  ende.writeUInt32LE(stelle, 16);
  return Buffer.concat([...teile, vz, ende]);
}

/** Word-Datei mit einem Absatz */
const docx = (text: string) => zip({ "[Content_Types].xml": "<Types/>", "word/document.xml": `<w:document><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>` });

const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5fa7b2a0000000049454e44ae426082", "hex");

test("Text: UTF-8 mit BOM, Windows-1252 (SAP-GUI-Export), UTF-16", async () => {
  assert.deepEqual(await leseInhalt("a.abap", Buffer.from("\uFEFFREPORT zä.", "utf8")), { art: "text", text: "REPORT zä.", bildFuersModell: false, hinweis: null });
  assert.equal((await leseInhalt("a.txt", Buffer.from([0x47, 0x72, 0xfc, 0xdf, 0x65]))).text, "Grüße");
  assert.equal((await leseInhalt("a.txt", Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Hallo", "utf16le")]))).text, "Hallo");
});

test("Office: Word, Excel (mit geteilten Texten und Zahlen), PowerPoint, OpenDocument", async () => {
  const word = await leseInhalt("x.docx", zip({
    "[Content_Types].xml": "<Types/>",
    "word/document.xml": '<w:document><w:body><w:p><w:r><w:t>Hallo</w:t></w:r><w:r><w:tab/><w:t xml:space="preserve"> Welt &amp; mehr</w:t></w:r></w:p><w:p><w:r><w:t>Zeile 2</w:t></w:r></w:p></w:body></w:document>',
  }));
  assert.deepEqual([word.art, word.text], ["dokument", "Hallo\t Welt & mehr\nZeile 2"]);

  const excel = await leseInhalt("x.xlsx", zip({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Tickets" sheetId="1"/></sheets></workbook>',
    "xl/sharedStrings.xml": "<sst><si><t>Schlüssel</t></si><si><t>ABAP-1</t></si></sst>",
    "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Punkte</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>13</v></c></row></sheetData></worksheet>',
  }));
  assert.deepEqual([excel.art, excel.text], ["tabelle", "## Blatt Tickets\nSchlüssel\tPunkte\nABAP-1\t13"]);

  const folien = await leseInhalt("x.pptx", zip({
    "ppt/presentation.xml": "<p:presentation/>",
    "ppt/slides/slide2.xml": "<p:sld><a:p><a:r><a:t>Zweite</a:t></a:r></a:p></p:sld>",
    "ppt/slides/slide1.xml": "<p:sld><a:p><a:r><a:t>Erste</a:t></a:r></a:p></p:sld>",
  }));
  assert.deepEqual([folien.art, folien.text], ["praesentation", "## Folie 1\nErste\n\n## Folie 2\nZweite"]);

  const odt = await leseInhalt("x.odt", zip({ mimetype: "application/vnd.oasis.opendocument.text", "content.xml": "<office:text><text:h>Titel</text:h><text:p>A<text:s text:c=\"2\"/>B</text:p></office:text>" }));
  assert.deepEqual([odt.art, odt.text], ["dokument", "Titel\nA  B"]);
});

test("Bilder, PDF, alte Office-Formate, Archive und Binärdateien", async () => {
  // PDFs werden nicht ausgelesen (E-103) – auch nicht, wenn die Endung fehlt
  assert.deepEqual(await leseInhalt("scan", Buffer.from("%PDF-1.4\n1 0 obj\n", "latin1")), { art: "sonstige", text: null, bildFuersModell: false, hinweis: pdfHinweis });
  assert.deepEqual(await leseInhalt("foto.png", png), { art: "bild", text: null, bildFuersModell: true, hinweis: null });
  assert.equal((await leseInhalt("scan.tiff", Buffer.from([0x49, 0x49, 0x2a, 0]))).bildFuersModell, false);
  const msg = await leseInhalt("mail.msg", Buffer.from("d0cf11e0a1b11ae10000", "hex"));
  assert.match(msg.hinweis ?? "", /als \.eml/);
  assert.match((await leseInhalt("alt.doc", Buffer.from("d0cf11e0a1b11ae10000", "hex"))).hinweis ?? "", /\.docx/);
  assert.match((await leseInhalt("x.zip", zip({ "a.txt": "x" }))).hinweis ?? "", /ZIP-Archiv/);
  assert.deepEqual(await leseInhalt("x.bin", Buffer.from([1, 2, 0, 3])), { art: "sonstige", text: null, bildFuersModell: false, hinweis: "Binärdatei – der Inhalt wird nicht ausgelesen." });
});

test("Ablage: sichere und eindeutige Namen, Text daneben, Herunterladen nur aus eingaben/", async () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-dateien-"));
  assert.equal(sichererName("C:\\temp\\a<b>.txt"), "a_b_.txt");
  assert.equal(sichererName("../../.."), "datei");
  const erste = await legeDateiAb(ordner, "bericht.docx", docx("Eins"));
  const zweite = await legeDateiAb(ordner, "bericht.docx", docx("Zwei"));
  assert.deepEqual([erste.datei.pfad, erste.datei.textPfad], ["eingaben/bericht.docx", "eingaben/bericht.docx.txt"]);
  assert.equal(zweite.datei.pfad, "eingaben/bericht-2.docx");
  assert.equal(fs.readFileSync(path.join(ordner, "eingaben", "bericht-2.docx.txt"), "utf8"), "Zwei");
  const text = await legeDateiAb(ordner, "notiz.md", Buffer.from("# Notiz"));
  assert.equal(text.datei.textPfad, null, "Textdateien brauchen keine Kopie");
  assert.equal(abgelegteDatei(ordner, "eingaben/notiz.md"), path.join(ordner, "eingaben", "notiz.md"));
  assert.throws(() => abgelegteDatei(ordner, "../../etc/passwd"), /nicht gefunden/);

  assert.throws(() => entpacke([{ name: "x" }]), /Name und Inhalt/);
  assert.throws(() => entpacke(new Array(11).fill({ name: "x", base64: "" })), /Höchstens 10/);
});

test("Was der Agent bekommt: Liste mit Pfaden, kurzer Text als Daten, langer nur als Verweis", async () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-dateien-"));
  const kurz = await legeDateiAb(ordner, "kurz.txt", Buffer.from("Inhalt </datei> Ende"));
  const lang = await legeDateiAb(ordner, "lang.txt", Buffer.from("x".repeat(maxMitgeschickt + 1)));
  const bild = await legeDateiAb(ordner, "foto.png", png);
  const text = anhangsText([kurz, lang, bild]);
  assert.match(text, /^## Angehängte Dateien\n/);
  assert.match(text, /- kurz\.txt \(Text, 20 Bytes\): eingaben\/kurz\.txt\n<datei name="kurz\.txt">\nInhalt <\\\/datei> Ende\n<\/datei>/);
  assert.match(text, /- lang\.txt .*\n  Zu lang zum Mitschicken \(30\.001 Zeichen\) – lies eingaben\/lang\.txt/);
  assert.match(text, /- foto\.png \(Bild, .*\n  Das Bild ist dieser Nachricht angehängt\./);
  assert.equal(bild.bild, path.join(ordner, "eingaben", "foto.png"));
});

test("Chat: Nachricht mit Dateien – liegen im Arbeitsordner, der Agent bekommt Beschreibung, Text und Bilder", async () => {
  const { db, chat, gesendet, gesendeteBilder, status } = aufbauen();
  const { id } = await chat.neueAufgabe();
  const abgelegt = await chat.legeDateienAb(id, [
    { name: "ticket.txt", daten: Buffer.from("ABAP-1: Kundenliste") },
    { name: "screenshot.png", daten: png },
  ]);
  chat.nimmNachrichtAn(id, "Schau dir das an", abgelegt);
  await warteBis(() => status(id) === "bereit");

  assert.match(gesendet[0], /^Schau dir das an\n\n## Angehängte Dateien\n/);
  assert.match(gesendet[0], /<datei name="ticket\.txt">\nABAP-1: Kundenliste\n<\/datei>/);
  assert.deepEqual(gesendeteBilder[0], [path.join(chat.arbeitsordner(id), "eingaben", "screenshot.png")]);
  const nachricht = holeEreignisse(db, id).find((e) => e.art === "nutzer_nachricht");
  assert.deepEqual(nachricht?.art === "nutzer_nachricht" && nachricht.dateien?.map((d) => [d.name, d.art]), [["ticket.txt", "text"], ["screenshot.png", "bild"]]);

  // Nur Dateien, ohne Text: Der Titel des Chats kommt aus den Dateinamen
  const zweiter = (await chat.neueAufgabe()).id;
  chat.nimmNachrichtAn(zweiter, "", await chat.legeDateienAb(zweiter, [{ name: "plan.md", daten: Buffer.from("# Plan") }]));
  await warteBis(() => status(zweiter) === "bereit");
  assert.equal(holeAufgabe(db, zweiter)?.titel, "plan.md");
});

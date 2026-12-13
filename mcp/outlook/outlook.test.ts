// Prüft die Tools des Outlook-MCP gegen das Übungspostfach: Mails suchen, lesen, Anhänge speichern, Entwurf,
// Senden (Antwort mit Zitat, Empfänger und Anhänge geprüft), Ordnen, Kalender mit den Regeln für fremde und
// eigene Besprechungen, freie Zeiten, Aufgaben. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { findeFreieZeiten } from "./freie-zeiten.ts";
import { SimulierteGegenstelle } from "./simulierte-gegenstelle.ts";
import { erstelleWerkzeuge } from "./werkzeuge.ts";
import { jetzt, leseBis, leseZeit, plusTage, tagesbeginn } from "./zeit.ts";

function aufbauen() {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-outlook-"));
  const arbeitsordner = path.join(ordner, "aufgabe");
  fs.mkdirSync(arbeitsordner);
  const gegenstelle = new SimulierteGegenstelle(path.join(ordner, "uebungspostfach.json"));
  const werkzeuge = erstelleWerkzeuge(async () => ({ gegenstelle, arbeitsordner }));
  const rufe = async (name: string, argumente: Record<string, unknown> = {}): Promise<string> => {
    const werkzeug = werkzeuge.find((w) => w.name === name);
    assert.ok(werkzeug, `Tool ${name} fehlt`);
    return werkzeug.ausfuehren(argumente);
  };
  return { rufe, werkzeuge, arbeitsordner, ordner };
}

/** Die erste id im Ergebnistext */
const idAus = (text: string) => /id: (\S+)/.exec(text)![1];

test("Tools: Namen eindeutig, lesende als nur lesend gekennzeichnet", () => {
  const { werkzeuge } = aufbauen();
  const namen = werkzeuge.map((w) => w.name);
  assert.equal(new Set(namen).size, namen.length);
  // Kein Bindestrich: Der trennt in der App Server und Tool (outlook-mail_senden)
  assert.ok(namen.every((n) => /^[a-z_]+$/.test(n)));
  const lesend = werkzeuge.filter((w) => w.nurLesend).map((w) => w.name);
  assert.deepEqual(lesend.sort(), [
    "aufgaben_lesen",
    "anhang_speichern",
    "freie_zeiten_finden",
    "mail_lesen",
    "mails_suchen",
    "ordner_auflisten",
    "person_finden",
    "termin_lesen",
    "termine_lesen",
  ].sort());
  assert.ok(namen.includes("entwurf_erstellen") && namen.includes("mail_senden"));
});

test("Mails: suchen, lesen, Anhang speichern – in Outlook ändert sich dabei nichts", async () => {
  const { rufe, arbeitsordner } = aufbauen();
  const posteingang = await rufe("mails_suchen");
  assert.match(posteingang, /Review ZCL_KUNDEN_SERVICE bis Freitag \[ungelesen, wichtig\]/);
  assert.match(posteingang, /Einladung: Sprint Review \[ungelesen, Einladung\]/);
  assert.doesNotMatch(posteingang, /Transportfenster/, "liegt im Unterordner Projekte");

  assert.match(await rufe("mails_suchen", { nur_ungelesen: true }), /^3 Mails in Posteingang/);
  const umsatz = await rufe("mails_suchen", { text: "umsätze" });
  assert.match(umsatz, /^1 Mail in Posteingang/);
  const id = idAus(umsatz);

  const mail = await rufe("mail_lesen", { id });
  assert.match(mail, /Von: Laura Schmidt <laura.schmidt@beispiel.de>/);
  assert.match(mail, /Anhänge: 1\. umsaetze-november\.csv \(\d+ B\)/);
  assert.match(mail, /Kunde 4711/);
  assert.match(await rufe("mails_suchen", { nur_ungelesen: true }), /Kundenauswertung/, "Lesen markiert nicht als gelesen");

  assert.match(await rufe("anhang_speichern", { id }), /outlook\/anhaenge\/umsaetze-november\.csv/);
  assert.match(fs.readFileSync(path.join(arbeitsordner, "outlook", "anhaenge", "umsaetze-november.csv"), "utf8"), /4711;12\.400,00/);
  assert.match(await rufe("anhang_speichern", { id, anhang: "1" }), /umsaetze-november \(2\)\.csv/, "nichts überschreiben");
  await assert.rejects(rufe("anhang_speichern", { id, anhang: "bild.png" }), /Vorhanden: 1\. umsaetze-november\.csv/);

  assert.match(await rufe("mails_suchen", { ordner: "Posteingang/Projekte" }), /Transportfenster/);
  assert.match(await rufe("mails_suchen", { ordner: "inbox/projekte" }), /Transportfenster/, "englische Namen und Groß/klein egal");
  await assert.rejects(rufe("mails_suchen", { ordner: "Posteingang/Gibtsnicht" }), /Den Ordner 'Gibtsnicht' gibt es unter 'Posteingang' nicht/);
  assert.match(await rufe("mails_suchen", { seit: plusTage(jetzt(), 1).slice(0, 10) }), /Keine passenden Mails/);
  await assert.rejects(rufe("mails_suchen", { seit: "14.12.2026" }), /so angeben: 2026-12-14/);
});

test("Entwurf und Senden: Antwort mit Zitat, Anhänge nur aus dem Arbeitsordner, unbekannte Empfänger abgelehnt", async () => {
  const { rufe, arbeitsordner, ordner } = aufbauen();
  const entwurf = await rufe("entwurf_erstellen", { an: ["anna.becker@beispiel.de"], betreff: "Rückfrage", text: "Hallo Anna,\nkurze Frage." });
  assert.match(entwurf, /^Entwurf abgelegt \(Outlook, Ordner „Entwürfe“\): „Rückfrage“ an anna\.becker@beispiel\.de\. Gesendet ist noch nichts\./);
  assert.match(await rufe("mail_lesen", { id: idAus(entwurf) }), /Entwurf – noch nicht gesendet/);
  await assert.rejects(rufe("entwurf_erstellen", { text: "ohne Betreff" }), /Bitte betreff angeben/);

  const review = idAus(await rufe("mails_suchen", { text: "ZCL_KUNDEN_SERVICE" }));
  assert.equal(
    await rufe("mail_senden", { antwort_auf: review, text: "Mache ich bis Freitag." }),
    "Gesendet: Antwort auf „Review ZCL_KUNDEN_SERVICE bis Freitag“ an Anna Becker <anna.becker@beispiel.de>.",
  );
  await assert.rejects(rufe("mail_senden", { antwort_auf: "gibt-es-nicht", text: "x" }), /nichts \(mehr\)/);
  const gesendet = await rufe("mails_suchen", { ordner: "Gesendete Elemente", text: "Mache ich" });
  const antwort = await rufe("mail_lesen", { id: idAus(gesendet) });
  assert.match(antwort, /Betreff: AW: Review ZCL_KUNDEN_SERVICE bis Freitag/);
  assert.match(antwort, /An: Anna Becker <anna\.becker@beispiel\.de>/);
  assert.match(antwort, /Mache ich bis Freitag\.\n\n-----Ursprüngliche Nachricht-----/);

  await assert.rejects(rufe("mail_senden", { an: ["Anna"], betreff: "x", text: "y" }), /kennt Outlook nicht eindeutig: Anna\. Mit person_finden/);
  assert.match(await rufe("mail_senden", { an: "Anna Becker; jonas.weber@beispiel.de", betreff: "x", text: "y" }), /^Gesendet: „x“ an Anna Becker, jonas\.weber@beispiel\.de\.$/);
  await assert.rejects(rufe("mail_senden", { betreff: "x", text: "y" }), /Bitte an angeben/);
  await assert.rejects(rufe("mail_senden", { antwort_auf: review, art: "weiterleiten", text: "zur Info" }), /Weiterleiten: Bitte an angeben/);

  fs.mkdirSync(path.join(arbeitsordner, "ergebnisse"));
  fs.writeFileSync(path.join(arbeitsordner, "ergebnisse", "bericht.txt"), "Ergebnis");
  fs.writeFileSync(path.join(ordner, "anderswo.txt"), "nicht verschicken");
  const mitAnhang = { an: ["laura.schmidt@beispiel.de"], betreff: "Bericht", text: "Anbei." };
  assert.match(await rufe("mail_senden", { ...mitAnhang, anhaenge: ["ergebnisse/bericht.txt"] }), /\. Mit 1 Anhang\.$/);
  await assert.rejects(rufe("mail_senden", { ...mitAnhang, anhaenge: ["../anderswo.txt"] }), /nur Dateien aus deinem Arbeitsordner/);
  await assert.rejects(rufe("mail_senden", { ...mitAnhang, anhaenge: [path.join(ordner, "anderswo.txt")] }), /nur Dateien aus deinem Arbeitsordner/);
  await assert.rejects(rufe("mail_senden", { ...mitAnhang, anhaenge: ["fehlt.txt"] }), /gibt es im Arbeitsordner nicht/);

  const weiter = await rufe("mail_senden", { antwort_auf: idAus(await rufe("mails_suchen", { text: "Umsätze" })), art: "weiterleiten", an: ["michael.wagner@beispiel.de"], text: "Schaust du?" });
  assert.match(weiter, /^Gesendet: Weiterleitung von „Kundenauswertung zeigt falsche Umsätze“ an michael\.wagner@beispiel\.de\.$/);
  const wg = await rufe("mail_lesen", { id: idAus(await rufe("mails_suchen", { ordner: "Gesendete Elemente", text: "Schaust du" })) });
  assert.match(wg, /Betreff: WG: Kundenauswertung zeigt falsche Umsätze/);
  assert.match(wg, /Anhänge: 1\. umsaetze-november\.csv/, "Weiterleiten behält die Anhänge");
});

test("Ordnen: verschieben gibt eine neue id, markieren, löschen, Ordner anlegen", async () => {
  const { rufe } = aufbauen();
  assert.equal(await rufe("ordner_anlegen", { pfad: "Posteingang/Kunden" }), "Ordner Posteingang/Kunden angelegt.");
  await assert.rejects(rufe("ordner_anlegen", { pfad: "posteingang/kunden" }), /gibt es dort schon/);
  await assert.rejects(rufe("ordner_anlegen", { pfad: "Gibtsnicht/Neu" }), /Den Ordner 'Gibtsnicht'/);

  const alt = idAus(await rufe("mails_suchen", { text: "Wartung" }));
  const neu = /Neue id: (\S+)/.exec(await rufe("mail_verschieben", { id: alt, ordner: "Posteingang/Kunden" }))![1];
  assert.notEqual(neu, alt);
  await assert.rejects(rufe("mail_lesen", { id: alt }), /nichts \(mehr\)/);
  assert.match(await rufe("ordner_auflisten"), /- Posteingang\/Kunden \(0 ungelesen, 1 gesamt\)/);

  assert.equal(await rufe("mail_markieren", { id: neu, gelesen: false, kennzeichnung: "setzen", kategorien: ["Wartung", "IT"] }),
    "Erledigt: als ungelesen markiert, Kennzeichnung gesetzt, Kategorien: Wartung, IT.");
  const gelesen = await rufe("mail_lesen", { id: neu });
  assert.match(gelesen, /Kennzeichnung: gesetzt/);
  assert.match(gelesen, /Kategorien: Wartung, IT/);
  await assert.rejects(rufe("mail_markieren", { id: neu }), /was sich ändern soll/);
  await assert.rejects(rufe("mail_markieren", { id: neu, kennzeichnung: "rot" }), /Möglich: setzen, erledigt, entfernen/);

  await rufe("mail_loeschen", { id: neu });
  assert.match(await rufe("mails_suchen", { ordner: "Gelöschte Elemente" }), /Wartung am Wochenende/);
});

test("Kalender: lesen, eigene Termine, Besprechungen senden und ändern, Einladungen beantworten", async () => {
  const { rufe } = aufbauen();
  const woche = await rufe("termine_lesen");
  assert.match(woche, /^Heute ist \w+, \d\d\.\d\d\.\d{4}/);
  assert.match(woche, /Sprint Review \(Raum 3\.14 \/ Teams; Besprechung von Anna Becker, meine Antwort: offen; angezeigt als mit_vorbehalt\)/);
  assert.match(woche, /09:15–09:30 Daily SAP-Team/);
  assert.match(await rufe("termine_lesen", { text: "review" }), /^(?![\s\S]*Daily)[\s\S]*Sprint Review/);

  const morgen = plusTage(tagesbeginn(jetzt()), 1).slice(0, 10);
  assert.match(await rufe("termin_anlegen", { betreff: "Zahnarzt", start: `${morgen}T07:00`, dauer_minuten: 45, anzeigen_als: "abwesend" }), /07:00–07:45\.\nid: /);
  assert.match(await rufe("termin_anlegen", { betreff: "Urlaub", start: "2026-12-24", ende: "2026-12-26", ganztaegig: true }), /ganztägig bis \w+ 26\.12\.2026/);
  await assert.rejects(rufe("termin_anlegen", { betreff: "x", start: "2026-02-30T10:00" }), /kein gültiges Datum/);
  await assert.rejects(rufe("termin_anlegen", { betreff: "x", start: `${morgen}T10:00`, ende: `${morgen}T09:00` }), /ende muss nach start/);

  // Fremde Besprechung: nur eigene Angaben (Kategorien …), Inhalt nicht
  await assert.rejects(rufe("termin_aendern", { id: "t-review", start: `${morgen}T16:00` }), /ändert nur der Organisator/);
  assert.match(await rufe("termin_aendern", { id: "t-review", kategorien: ["Sprint"] }), /^Geändert\. Jetzt: Sprint Review, .*\d\.$/);
  await assert.rejects(rufe("termin_loeschen", { id: "t-review" }), /einladung_beantworten \(antwort: ablehnen\)/);
  await assert.rejects(rufe("termin_aendern", { id: "t-review" }), /was sich ändern soll/);

  // Eigene Besprechung: Änderung geht als Aktualisierung hinaus, die Dauer bleibt
  const neu = await rufe("termin_aendern", { id: "t-transport", start: `${morgen}T13:00` });
  assert.match(neu, /13:00–13:30\. Die Teilnehmer haben eine Aktualisierung bekommen\./);
  assert.match(await rufe("mails_suchen", { ordner: "Gesendete Elemente" }), /Aktualisiert: Abstimmung Transporte/);

  // Einladung über die Mail beantworten: Termin angenommen, Einladung aus dem Posteingang
  const einladung = idAus(await rufe("mails_suchen", { text: "Sprint Review" }));
  assert.equal(await rufe("einladung_beantworten", { id: einladung, antwort: "annehmen" }), "„Sprint Review“ angenommen – die Antwort ist an den Organisator gegangen.");
  assert.match(await rufe("termin_lesen", { id: "t-review" }), /Meine Antwort: angenommen/);
  assert.doesNotMatch(await rufe("mails_suchen"), /Einladung: Sprint Review/);
  await assert.rejects(rufe("einladung_beantworten", { id: "t-transport", antwort: "annehmen" }), /keine Einladung an dich/);
  await assert.rejects(rufe("einladung_beantworten", { id: "t-review", antwort: "vielleicht" }), /Möglich: annehmen, mit_vorbehalt, ablehnen/);

  const gesendet = await rufe("besprechung_senden", { betreff: "Code-Review", start: `${morgen}T15:00`, dauer_minuten: 60, teilnehmer: ["michael.wagner@beispiel.de"] });
  assert.match(gesendet, /^Einladung gesendet an michael\.wagner@beispiel\.de: Code-Review, .* 15:00–16:00\./);
  assert.match(await rufe("termine_lesen", { text: "Code-Review" }), /eigene Besprechung, 2 Teilnehmer/);
  await assert.rejects(rufe("besprechung_senden", { betreff: "x", start: `${morgen}T15:00` }), /Bitte teilnehmer angeben/);
  await assert.rejects(rufe("besprechung_senden", { betreff: "x", start: `${morgen}T15:00`, teilnehmer: ["Michael"] }), /nicht eindeutig: Michael/);

  assert.match(await rufe("termin_loeschen", { id: idAus(gesendet), absage_text: "Fällt aus." }), /abgesagt/);
  assert.match(await rufe("termin_loeschen", { id: "t-fokus" }), /^Termin gelöscht\.$/);
});

test("Freie Zeiten: eigene Termine, Frei/Gebucht anderer, Arbeitszeit und Wochenende", () => {
  // 14.12.2026 ist ein Montag. Anna ist 13:00–14:30 gebucht, ich 10:00–11:00.
  const anna = "0".repeat(26) + "222" + "0".repeat(48 - 29);
  const anfrage = {
    von: "2026-12-14T00:00:00",
    bis: "2026-12-15T00:00:00",
    dauerMinuten: 60,
    tagesbeginn: "08:00",
    tagesende: "17:00",
    nurWerktage: true,
    eigeneBelegt: [{ start: "2026-12-14T10:00:00", ende: "2026-12-14T11:00:00" }],
    andere: [{ person: "anna", zeichen: anna }, { person: "unbekannt", zeichen: null }],
    anzahl: 10,
  };
  assert.deepEqual(findeFreieZeiten(anfrage), [
    { start: "2026-12-14T08:00:00", ende: "2026-12-14T10:00:00" },
    { start: "2026-12-14T11:00:00", ende: "2026-12-14T13:00:00" },
    { start: "2026-12-14T14:30:00", ende: "2026-12-14T17:00:00" },
  ]);
  assert.deepEqual(findeFreieZeiten({ ...anfrage, dauerMinuten: 150 }), [{ start: "2026-12-14T14:30:00", ende: "2026-12-14T17:00:00" }]);
  assert.deepEqual(findeFreieZeiten({ ...anfrage, anzahl: 1 }).length, 1);
  // Ab 11:20: der angebrochene Zeitraum beginnt erst zur nächsten Viertelstunde
  assert.equal(findeFreieZeiten({ ...anfrage, von: "2026-12-14T11:20:00" })[0].start, "2026-12-14T11:30:00");
  // Samstag und Sonntag nur ohne nurWerktage
  const wochenende = { ...anfrage, von: "2026-12-12T00:00:00", bis: "2026-12-14T00:00:00", eigeneBelegt: [], andere: [] };
  assert.deepEqual(findeFreieZeiten(wochenende), []);
  assert.equal(findeFreieZeiten({ ...wochenende, nurWerktage: false }).length, 2);
});

test("Freie Zeiten als Tool: wer nicht zu finden ist, wird genannt und nicht berücksichtigt", async () => {
  const { rufe } = aufbauen();
  const montag = (() => {
    let tag = plusTage(tagesbeginn(jetzt()), 1);
    while (![1, 2, 3, 4].includes(new Date(`${tag.slice(0, 10)}T12:00:00`).getDay())) tag = plusTage(tag, 1);
    return tag.slice(0, 10);
  })();
  const ergebnis = await rufe("freie_zeiten_finden", { personen: ["anna.becker@beispiel.de", "wer@anders.de"], von: montag, bis: montag, dauer_minuten: 30 });
  assert.match(ergebnis, /Frei für ich, anna\.becker@beispiel\.de, mindestens 30 Minuten, 08:00–17:00 Uhr/);
  assert.match(ergebnis, /Ohne Frei\/Gebucht \(nicht berücksichtigt\): wer@anders\.de \(im Adressbuch nicht eindeutig gefunden\)/);
  // Anna ist werktags 09:00–10:00 und 13:00–14:30 gebucht
  assert.doesNotMatch(ergebnis, / 09:00–| 13:00–| 13:30–/);
  await assert.rejects(rufe("freie_zeiten_finden", { tagesbeginn: "8 Uhr" }), /als Uhrzeit wie 08:00/);
});

test("Personen und Aufgaben", async () => {
  const { rufe } = aufbauen();
  assert.match(await rufe("person_finden", { name: "weber" }), /^- Jonas Weber <jonas\.weber@beispiel\.de> \(SAP Basis, IT-Betrieb, Tel\. \+49 30 1234-355, Adressbuch\)$/);
  assert.match(await rufe("person_finden", { name: "Niemand" }), /Niemanden zu „Niemand“ gefunden/);

  assert.match(await rufe("aufgaben_lesen"), /Reisekostenabrechnung einreichen \(fällig /);
  const neu = await rufe("aufgabe_anlegen", { betreff: "Review ZCL_KUNDEN_SERVICE", faellig: "2026-12-18", wichtigkeit: "hoch" });
  assert.match(neu, /fällig Fr 18\.12\.2026/);
  assert.equal(await rufe("aufgabe_erledigen", { id: idAus(neu) }), "Erledigt: Review ZCL_KUNDEN_SERVICE.");
  assert.doesNotMatch(await rufe("aufgaben_lesen"), /Review ZCL/);
  assert.match(await rufe("aufgaben_lesen", { erledigte: true }), /Review ZCL_KUNDEN_SERVICE \(fällig Fr 18\.12\.2026, Wichtigkeit hoch, erledigt\)/);
});

test("Zeitangaben: Formate, ungültige Daten, bis ein ganzer Tag", () => {
  assert.equal(leseZeit("2026-12-14", "x"), "2026-12-14T00:00:00");
  assert.equal(leseZeit("2026-12-14 9:05", "x"), "2026-12-14T09:05:00");
  assert.equal(leseZeit("", "x"), null);
  assert.throws(() => leseZeit("2026-13-01", "x"), /kein gültiges Datum/);
  assert.throws(() => leseZeit("morgen", "x"), /verstehe ich nicht/);
  assert.equal(leseBis("2026-12-31", "x"), "2027-01-01T00:00:00");
  assert.equal(leseBis("2026-12-31T12:00", "x"), "2026-12-31T12:00:00");
});

// Prüft die Brücke zu PowerShell mit einem Stellvertreter-Prozess (Node statt PowerShell): Zuordnung über ids,
// Umlaute, Fehler, Absturz mit Fehlerausgabe, hängender Aufruf, Neustart danach. Das echte outlook.ps1 läuft nur
// unter Windows mit Outlook (Abnahme am Firmenrechner). npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { PowerShellBruecke, powershellBefehl } from "./bruecke.ts";

// Spricht dasselbe Protokoll wie outlook.ps1: meldet sich über die Pipe (hier ein Unix-Socket), je Zeile JSON in
// Base64, hin und zurück. Die Standardeingabe liest er nicht – die bleibt zu.
const stellvertreter = `
const net = require("node:net");
const readline = require("node:readline");
const kodiere = (o) => Buffer.from(JSON.stringify(o), "utf8").toString("base64");
const rohr = net.connect(process.argv[2]);
rohr.write("Eine verirrte Zeile, die keine Antwort ist\\n");
readline.createInterface({ input: rohr }).on("line", (zeile) => {
  const { id, aktion, parameter } = JSON.parse(Buffer.from(zeile, "base64").toString("utf8"));
  if (aktion === "echo") rohr.write(kodiere({ id, ok: true, ergebnis: parameter }) + "\\n");
  if (aktion === "fehler") rohr.write(kodiere({ id, ok: false, fehler: "Outlook sagt nein" }) + "\\n");
  if (aktion === "absturz") { process.stderr.write("Ausnahme: Boom\\n"); process.exit(3); }
  // "haengen": keine Antwort
});
`;

function bruecke(limitMs = 5000) {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-bruecke-"));
  const skript = path.join(ordner, "stellvertreter.cjs");
  fs.writeFileSync(skript, stellvertreter);
  return new PowerShellBruecke((rohr) => ({ befehl: process.execPath, argumente: [skript, rohr] }), limitMs);
}

test("Brücke: gleichzeitige Aufträge, Umlaute, Fehler von Outlook", async () => {
  const b = bruecke();
  try {
    const [eins, zwei] = await Promise.all([b.rufe("echo", { text: "Grüße äöü ß €" }), b.rufe("echo", { nr: 2 })]);
    assert.deepEqual(eins, { text: "Grüße äöü ß €" });
    assert.deepEqual(zwei, { nr: 2 });
    await assert.rejects(b.rufe("fehler"), /^Error: Outlook sagt nein$/);
  } finally {
    await b.beenden();
  }
});

test("Brücke: Absturz meldet die Fehlerausgabe, der nächste Auftrag startet neu", async () => {
  const b = bruecke();
  try {
    await assert.rejects(b.rufe("absturz"), /Verbindung zu Outlook \(PowerShell\) ist abgebrochen: Ausnahme: Boom/);
    assert.deepEqual(await b.rufe("echo", { wieder: true }), { wieder: true });
  } finally {
    await b.beenden();
  }
});

test("Brücke: ein hängender Aufruf bricht nach dem Zeitlimit ab, mit Hinweis auf Nachsehen", async () => {
  const b = bruecke(300);
  try {
    await assert.rejects(b.rufe("haengen"), /nach 0\.3 Sekunden nicht geantwortet .* Ob der Schritt ausgeführt wurde, ist unklar/);
    assert.deepEqual(await b.rufe("echo", { danach: 1 }), { danach: 1 });
  } finally {
    await b.beenden();
  }
});

test("Brücke: ohne PowerShell eine verständliche Meldung", async () => {
  const b = new PowerShellBruecke(() => ({ befehl: "gibt-es-nicht-powershell-xyz", argumente: [] }));
  await assert.rejects(b.rufe("konto"), /PowerShell ließ sich nicht starten .* nur unter Windows/);
});

test("Startbefehl: Windows PowerShell ohne Profil, Skript über ScriptBlock mit der Pipe, Apostroph im Pfad verdoppelt", () => {
  const { argumente } = powershellBefehl("C:\\Users\\o'brien\\app\\outlook.ps1")("\\\\.\\pipe\\abap-harness-outlook-1");
  assert.deepEqual(argumente.slice(0, 3), ["-NoProfile", "-NonInteractive", "-Command"]);
  assert.match(argumente[3], /\[ScriptBlock\]::Create\(\[IO\.File\]::ReadAllText\('C:\\Users\\o''brien\\app\\outlook\.ps1', \[Text\.Encoding\]::UTF8\)\)\) '\\\\\.\\pipe\\abap-harness-outlook-1'$/);
  // Keine doppelten Anführungszeichen: Node setzt das Argument unter Windows selbst in solche
  assert.doesNotMatch(argumente[3], /"/);
});

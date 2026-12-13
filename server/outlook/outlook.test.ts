// Prüft die App-Seite von Outlook: Einstellung, eingebauter Server mit Zugangsdatei und Tools, und den echten
// Outlook-MCP-Prozess, der seine Einstellung über die interne Route holt (Umschalten gilt sofort). npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import express from "express";
import { oeffneDatenbank } from "../datenbank/datenbank.ts";
import type { Einstellungen } from "../einstellungen.ts";
import { routenOutlook } from "../http/routen-outlook.ts";
import { startAngaben } from "../mcp/mcp-dienst.ts";
import { McpVerbindung } from "../mcp/mcp-verbindung.ts";
import { holeServer, richteMcpEin } from "../mcp/server-liste.ts";
import { outlookSchluessel, richteOutlookEin } from "./outlook-einrichten.ts";
import { ladeKonfiguration, pruefeKonfiguration, speichereKonfiguration } from "./outlook-konfiguration.ts";
import { testeVerbindung } from "./verbindung-testen.ts";

test("Einstellung: Standard ist das Übungspostfach; nur „outlook“ schaltet um", () => {
  const db = oeffneDatenbank(fs.mkdtempSync(path.join(os.tmpdir(), "harness-outlook-")));
  assert.equal(ladeKonfiguration(db).gegenstelle, "simulation");
  assert.equal(pruefeKonfiguration({ gegenstelle: "irgendwas" }).gegenstelle, "simulation");
  speichereKonfiguration(db, pruefeKonfiguration({ gegenstelle: "outlook" }));
  assert.equal(ladeKonfiguration(db).gegenstelle, "outlook");
});

test("Verbindung testen: Übungspostfach meldet Konto und Posteingang; COM nur unter Windows", async () => {
  const datei = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "harness-outlook-")), "uebungspostfach.json");
  assert.match(await testeVerbindung({ gegenstelle: "simulation" }, datei), /^Verbunden: Ich \(Übungspostfach\) <ich@beispiel\.de>, .* Posteingang: 3 ungelesen, 4 gesamt\.$/);
  if (process.platform !== "win32") await assert.rejects(testeVerbindung({ gegenstelle: "outlook" }, datei), /nur unter Windows/);
});

test("Der Outlook-MCP ist eingebaut, liefert seine Tools und holt die Einstellung bei jedem Aufruf", async () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-outlook-"));
  const db = oeffneDatenbank(ordner);
  richteMcpEin(path.join(ordner, "mcp.json"));
  const einstellungen = { datenOrdner: ordner, port: 0, workspaceOrdner: path.join(ordner, "workspace") } as Einstellungen;

  // Die App, soweit der Outlook-MCP sie braucht: die interne Route mit dem Schlüssel
  let schluessel = "";
  const app = express();
  app.use("/api/outlook", (anfrage, antwort, weiter) => routenOutlook(db, einstellungen, schluessel)(anfrage, antwort, weiter));
  const http = app.listen(0, "127.0.0.1");
  await new Promise((fertig) => http.once("listening", fertig));
  einstellungen.port = (http.address() as AddressInfo).port;

  try {
    schluessel = await richteOutlookEin(einstellungen);
    const server = holeServer(outlookSchluessel)!;
    assert.equal(server.eingebaut, true);
    assert.equal(server.leseFehler, null);
    assert.equal(server.tools.length, 22);
    assert.ok(server.tools.some((t) => t.name === "mail_senden" && !t.nurLesend));
    assert.ok(server.tools.some((t) => t.name === "mails_suchen" && t.nurLesend));
    assert.deepEqual(server.argumente.slice(-2), ["--workspace", "{workspace}"]);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ordner, "outlook", "zugang.json"), "utf8")), {
      adresse: `http://127.0.0.1:${einstellungen.port}`,
      schluessel,
    });

    const arbeitsordner = path.join(ordner, "workspace", "aufgaben", "chat-1");
    fs.mkdirSync(arbeitsordner, { recursive: true });
    const verbindung = await McpVerbindung.oeffne(startAngaben(server, arbeitsordner));
    try {
      const posteingang = await verbindung.rufeAuf("mails_suchen", {});
      assert.equal(posteingang.fehler, false);
      assert.match(posteingang.text, /Review ZCL_KUNDEN_SERVICE/);
      // Anhänge landen im Arbeitsordner der Aufgabe ({workspace})
      const id = /id: (\S+)/.exec((await verbindung.rufeAuf("mails_suchen", { text: "Umsätze" })).text)![1];
      assert.equal((await verbindung.rufeAuf("anhang_speichern", { id })).fehler, false);
      assert.ok(fs.existsSync(path.join(arbeitsordner, "outlook", "anhaenge", "umsaetze-november.csv")));

      // Umschalten gilt im laufenden Prozess sofort (hier ohne Outlook: verständlicher Fehler statt Übungspostfach)
      speichereKonfiguration(db, { gegenstelle: "outlook" });
      if (process.platform !== "win32") {
        const ohneOutlook = await verbindung.rufeAuf("mails_suchen", {});
        assert.equal(ohneOutlook.fehler, true);
        assert.match(ohneOutlook.text, /PowerShell ließ sich nicht starten/);
      }
    } finally {
      verbindung.schliesse();
    }
  } finally {
    http.close();
  }
});

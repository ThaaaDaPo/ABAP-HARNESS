// Prüft die App-Seite von ADT: Konfiguration, welche Cookies der ADT-MCP bekommt, und dass der
// eingebaute Server mit Zugangsdatei eingetragen wird und seine Tools liefert. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { legeAufgabeAn, legeAuftragAn } from "../datenbank/aufgaben.ts";
import { oeffneDatenbank } from "../datenbank/datenbank.ts";
import type { Einstellungen } from "../einstellungen.ts";
import { startAngaben } from "../mcp/mcp-dienst.ts";
import { holeDateiMeldungen, holeServer, richteMcpEin } from "../mcp/server-liste.ts";
import { aufbauen } from "../testhilfe.ts";
import { AenderungenDienst } from "./aenderungen-dienst.ts";
import { adtSchluessel, richteAdtEin } from "./adt-einrichten.ts";
import { edgeSchalter, setzeZertifikatswahl } from "./edge-profil.ts";
import { ladeKonfiguration, pruefeKonfiguration, speichereKonfiguration } from "./adt-konfiguration.ts";
import { cookieZeileFuerAdt, passtName, SsoAnmeldung } from "./sso-anmeldung.ts";

test("Konfiguration: Standard ist das Übungssystem mit $TMP; für SAP werden Adresse und Mandant geprüft", () => {
  const db = oeffneDatenbank(fs.mkdtempSync(path.join(os.tmpdir(), "harness-adt-")));
  assert.deepEqual([ladeKonfiguration(db).gegenstelle, ladeKonfiguration(db).pakete], ["simulation", ["$TMP"]]);

  assert.throws(() => pruefeKonfiguration({ gegenstelle: "sap", url: "sap-host", mandant: "010", pakete: "$TMP" }), /vollständig angeben/);
  assert.throws(() => pruefeKonfiguration({ gegenstelle: "sap", url: "https://sap:44300", mandant: "10", pakete: "$TMP" }), /drei Ziffern/);
  assert.throws(() => pruefeKonfiguration({ gegenstelle: "simulation", pakete: "" }), /Mindestens ein Paket/);

  const gut = pruefeKonfiguration({
    gegenstelle: "sap",
    url: " https://sap:44300/sap/bc/adt/ ",
    mandant: "010",
    sprache: "de",
    pakete: "$tmp, ZTEST",
    cookieNamen: "MYSAPSSO2\nSAP_SESSIONID_*",
    // Benutzer und Passwort gibt es nicht – sie werden nicht übernommen
    benutzer: "DAVID",
    passwort: "geheim",
  });
  assert.deepEqual(gut.pakete, ["$TMP", "ZTEST"]);
  assert.equal(gut.sprache, "DE");
  assert.equal("benutzer" in gut || "passwort" in gut, false);
  speichereKonfiguration(db, gut);
  assert.equal(ladeKonfiguration(db).url, "https://sap:44300/sap/bc/adt/");
});

test("Cookies: Muster mit *, und bei SSO-Ticket keine Sitzungs-Cookies an den ADT-MCP", () => {
  assert.equal(passtName("SAP_SESSIONID_B1E_010", ["MYSAPSSO2", "SAP_SESSIONID_*"]), true);
  assert.equal(passtName("sap-usercontext", ["MYSAPSSO2", "SAP_SESSIONID_*"]), false);
  const cookies = [
    { name: "MYSAPSSO2", value: "ticket" },
    { name: "SAP_SESSIONID_B1E_010", value: "sitzung" },
    { name: "sap-usercontext", value: "sap-client=010" },
  ];
  assert.equal(cookieZeileFuerAdt(cookies), "MYSAPSSO2=ticket; sap-usercontext=sap-client=010");
  assert.equal(cookieZeileFuerAdt(cookies.slice(1)), "SAP_SESSIONID_B1E_010=sitzung; sap-usercontext=sap-client=010");
});

test("SSO im Übungssystem: keine Anmeldung nötig, kein Cookie", async () => {
  const sso = new SsoAnmeldung(() => pruefeKonfiguration({ gegenstelle: "simulation", pakete: "$TMP" }), os.tmpdir());
  assert.equal(sso.anmeldung().zustand, "angemeldet");
  await assert.rejects(sso.cookie(null), /braucht keine Anmeldung/);
});

test("Der ADT-MCP wird als eingebauter Server eingetragen und liefert seine Tools", async () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "harness-adt-"));
  // In mcp.json steht ein Server, der auch "adt" heißt: Der eingebaute gilt, die Datei bekommt eine Meldung.
  const datei = path.join(ordner, "mcp.json");
  fs.writeFileSync(datei, JSON.stringify({ servers: { adt: { command: "node" } } }));
  richteMcpEin(datei);
  const einstellungen = { datenOrdner: ordner, port: 4799, workspaceOrdner: path.join(ordner, "workspace") } as Einstellungen;
  const schluessel = await richteAdtEin(einstellungen);
  const server = holeServer(adtSchluessel)!;
  assert.equal(server.eingebaut, true);
  assert.equal(server.leseFehler, null);
  assert.deepEqual(server.tools.map((t) => t.name), ["auschecken", "pruefen", "speichern", "aktivieren", "anlegen", "unit_tests", "atc_pruefen"]);
  const zugang = JSON.parse(fs.readFileSync(path.join(ordner, "adt", "zugang.json"), "utf8"));
  assert.deepEqual(zugang, { adresse: "http://127.0.0.1:4799", schluessel });

  // Der Arbeitsordner der Aufgabe kommt über den Platzhalter {workspace}
  assert.deepEqual(server.argumente.slice(-2), ["--workspace", "{workspace}"]);
  const start = startAngaben(server, path.join(ordner, "workspace", "aufgaben", "a1"));
  assert.ok(start.art === "stdio" && start.argumente.at(-1) === path.join(ordner, "workspace", "aufgaben", "a1"));

  // Beim nächsten Start: neuer Schlüssel, derselbe Eintrag
  const zweiter = await richteAdtEin(einstellungen);
  assert.notEqual(zweiter, schluessel);
  assert.equal(holeServer(adtSchluessel)!.eingebaut, true);
  assert.match(holeDateiMeldungen().join(), /adt: Den Namen hat schon ein eingebauter Server/);
});

test("Rückgängig findet den Änderungssatz im Arbeitsordner jeder Aufgabe und im alten gemeinsamen Workspace", async () => {
  const { db, chat, einstellungen, aufrufer } = aufbauen();
  const dienst = new AenderungenDienst(db, einstellungen, chat, aufrufer);
  const aenderung = (id: string) => ({ id, art: "gespeichert", objekt: { name: "ZTEST", art: "programm" }, teile: [], zeit: new Date().toISOString() });
  const lege = (ordner: string, id: string) => {
    const datei = path.join(ordner, "abap", ".adt", "aenderungen", `${id}.json`);
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    fs.writeFileSync(datei, JSON.stringify(aenderung(id)));
  };
  lege(chat.arbeitsordner("chat-a"), "20261207-101500-abcd");
  lege(einstellungen.workspaceOrdner, "20261101-090000-0000");
  assert.equal(dienst.hole("20261207-101500-abcd").objekt.name, "ZTEST");
  assert.equal(dienst.hole("20261101-090000-0000").id, "20261101-090000-0000");
  assert.throws(() => dienst.hole("20261207-101500-ffff"), /gibt es nicht/);
});

test("Im Chat eines Orchestrators: Entwürfe der beauftragten Agenten mit ihrer Aufgabe; fremde Arbeitsordner gehen nicht", async () => {
  const { db, chat, einstellungen, aufrufer } = aufbauen();
  const dienst = new AenderungenDienst(db, einstellungen, chat, aufrufer);
  // Ausgecheckt, dann geändert, aber nicht gespeichert: Die Prüfsumme passt nicht mehr zur Datei
  const legeEntwurf = (ordner: string, name: string) => {
    fs.mkdirSync(path.join(ordner, "abap", ".adt"), { recursive: true });
    fs.writeFileSync(path.join(ordner, "abap", ".adt", `${name}.json`), JSON.stringify({ name, art: "programm", teile: { main: "alt" } }));
    fs.writeFileSync(path.join(ordner, "abap", `${name.toLowerCase()}.prog.abap`), "REPORT x.");
  };
  // Direkt angelegt – neueAufgabe räumte den leeren ersten Chat beim zweiten wieder weg
  const leitung = legeAufgabeAn(db, "Leitung", "standard");
  const entwickler = legeAuftragAn(db, "Entwickler", "standard", leitung.id);
  const anderer = legeAufgabeAn(db, "Anderer", "standard");
  legeEntwurf(chat.arbeitsordner(leitung.id), "ZEIGEN");
  legeEntwurf(chat.arbeitsordner(entwickler.id), "ZUNTER");
  legeEntwurf(chat.arbeitsordner(anderer.id), "ZFREMD");

  assert.deepEqual(
    dienst.entwuerfe(leitung.id).map((e) => [e.name, e.aufgabeId]),
    [["ZEIGEN", undefined], ["ZUNTER", entwickler.id]],
  );
  // Im Unter-Chat nur die eigenen
  assert.deepEqual(dienst.entwuerfe(entwickler.id).map((e) => e.name), ["ZUNTER"]);
  // Ein Chat, der nicht beauftragt wurde, ist keine Quelle – das prüft der Dienst, bevor er etwas tut
  await assert.rejects(dienst.verwirfEntwurf(leitung.id, "ZFREMD", anderer.id), /gehört nicht zu diesem Chat/);
  await assert.rejects(dienst.behalte(leitung.id, "ZFREMD", [], anderer.id), /gehört nicht zu diesem Chat/);
});

test("Edge-Profil: Zertifikatswahl für SAP und Anmeldedienst, andere Einstellungen bleiben; Windows-Anmeldung für den SAP-Host", () => {
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "harness-edge-"));
  fs.mkdirSync(path.join(profil, "Default"));
  fs.writeFileSync(path.join(profil, "Default", "Preferences"), JSON.stringify({ browser: { theme: 1 }, profile: { name: "Harness" } }));
  setzeZertifikatswahl(profil, "https://sap.firma.de:44300/sap/bc/adt/", "Firma Issuing CA");
  const gespeichert = JSON.parse(fs.readFileSync(path.join(profil, "Default", "Preferences"), "utf8"));
  assert.equal(gespeichert.browser.theme, 1);
  assert.equal(gespeichert.profile.name, "Harness");
  const regeln = gespeichert.profile.content_settings.exceptions.auto_select_certificate;
  assert.deepEqual(Object.keys(regeln), ["https://sap.firma.de:44300,*", "*,*"]);
  assert.deepEqual(regeln["*,*"].setting, { filters: [{ ISSUER: { CN: "Firma Issuing CA" } }] });
  // Ohne Aussteller: jedes Zertifikat
  setzeZertifikatswahl(profil, "https://sap.firma.de:44300/", "");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(profil, "Default", "Preferences"), "utf8")).profile.content_settings.exceptions.auto_select_certificate["*,*"].setting, { filters: [{}] });
  assert.deepEqual(edgeSchalter("https://sap.firma.de:44300/sap/bc/adt/"), ["--auth-server-allowlist=sap.firma.de"]);
  // Standard: im Hintergrund
  assert.equal(pruefeKonfiguration({ gegenstelle: "simulation", pakete: "$TMP" }).hintergrund, true);
  assert.equal(pruefeKonfiguration({ gegenstelle: "simulation", pakete: "$TMP", hintergrund: false }).hintergrund, false);
});

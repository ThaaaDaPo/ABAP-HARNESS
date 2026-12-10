// Änderungen des ADT-MCP in der App (E-31, E-109): den Änderungssatz für den Vergleich im Chat liefern,
// eine Änderung rückgängig machen oder behalten (Keep: speichern, falls nötig, und aktivieren) und
// ungespeicherte Entwürfe im Arbeitsordner zeigen bzw. verwerfen – alles ohne KI. Ausgeführt wird im ADT-MCP selbst (Tool
// zuruecknehmen), damit SAP-Zugriff, Paket-Sperre und Workspace an einer Stelle bleiben. Dafür startet
// die App einen eigenen ADT-MCP-Prozess mit --app; nur dort gibt es dieses Tool.
import fs from "node:fs";
import path from "node:path";
import { findeAenderungsId } from "../../gemeinsam/aenderungs-hinweis.ts";
import type { AdtAenderung, AdtEntwurf, AdtEntwurfsVergleich, McpServerDaten } from "../../gemeinsam/typen.ts";
import { leseAenderung } from "../../mcp/adt/aenderungen.ts";
import { findeEntwuerfe } from "../../mcp/adt/entwuerfe.ts";
import { aufgabenOrdner } from "../arbeitsordner/arbeitsordner.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import { meldeUebersicht } from "../chat/live-verteiler.ts";
import * as aufgaben from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeServer } from "../datenbank/mcp-server.ts";
import type { Einstellungen } from "../einstellungen.ts";
import { Fehler } from "../fehler.ts";
import type { McpAufrufer } from "../mcp/mcp-aufrufer.ts";
import { trageNachKeepEin } from "../projekte/sap-objekte.ts";
import { adtSchluessel } from "./adt-einrichten.ts";

export class AenderungenDienst {
  private db: Datenbank;
  private einstellungen: Einstellungen;
  private chat: ChatDienst;
  private aufrufer: McpAufrufer;
  /** Änderungen bzw. Objekte, an denen gerade etwas läuft – gegen doppeltes Klicken */
  private inArbeit = new Set<string>();

  constructor(db: Datenbank, einstellungen: Einstellungen, chat: ChatDienst, aufrufer: McpAufrufer) {
    this.db = db;
    this.einstellungen = einstellungen;
    this.chat = chat;
    this.aufrufer = aufrufer;
  }

  hole(id: string): AdtAenderung {
    return this.finde(id).aenderung;
  }

  /**
   * Der Änderungssatz und der Arbeitsordner, in dem er liegt. Jede Aufgabe hat ihren eigenen Ordner; die
   * Änderung kann auch von einem beauftragten Agenten stammen, also wird in allen gesucht – zuletzt im
   * gemeinsamen Workspace (Änderungen aus der Zeit vor den Arbeitsordnern je Aufgabe).
   */
  private finde(id: string): { aenderung: AdtAenderung; workspace: string } {
    const wurzel = aufgabenOrdner(this.einstellungen.workspaceOrdner);
    const ordner = fs.existsSync(wurzel) ? fs.readdirSync(wurzel).map((name) => path.join(wurzel, name)) : [];
    for (const workspace of [...ordner, this.einstellungen.workspaceOrdner]) {
      const aenderung = leseAenderung(workspace, id);
      if (aenderung) return { aenderung, workspace };
    }
    throw new Fehler(404, `Die Änderung ${id} gibt es nicht (mehr) im Workspace.`);
  }

  /** Macht die Änderung rückgängig und vermerkt es im Chat; der Agent erfährt es mit der nächsten Nachricht. */
  async nimmZurueck(id: string, aufgabeId: string): Promise<AdtAenderung> {
    const { workspace } = this.finde(id);
    if (!aufgaben.holeAufgabe(this.db, aufgabeId)) throw new Fehler(404, "Chat nicht gefunden.");
    // Sonst schrieben Agent und App womöglich gleichzeitig am selben Objekt
    if (this.chat.istBeschaeftigt(aufgabeId)) throw new Fehler(409, "Der Agent arbeitet gerade in diesem Chat. Rückgängig geht, sobald er fertig ist.");
    if (this.inArbeit.has(id)) throw new Fehler(409, "Läuft schon.");

    this.inArbeit.add(id);
    try {
      const ergebnis = await this.aufrufer.rufeAuf(this.appServer(), "zuruecknehmen", { id }, workspace);
      if (ergebnis.fehler) throw new Fehler(409, ergebnis.text);
      this.chat.melde(aufgabeId, { art: "adt_zurueckgenommen", aenderungId: id, text: ergebnis.text });
      aufgaben.merkeHinweisFuerAgent(
        this.db,
        aufgabeId,
        `Der Nutzer hat eine deiner ADT-Änderungen rückgängig gemacht: ${ergebnis.text} Arbeite vom Stand im System aus weiter (ggf. neu auschecken).`,
      );
      return this.hole(id);
    } finally {
      this.inArbeit.delete(id);
    }
  }

  /**
   * Keep: die Änderungen an einem Objekt behalten. Was im Arbeitsordner noch nicht gespeichert ist, wird
   * gespeichert; dann wird aktiviert. `ids`: die Änderungssätze, die damit als behalten gelten.
   * Im Projekt-Chat trägt die App das Objekt danach in sap-objekte.md ein (E-130) – sichtbar im Text.
   */
  async behalte(aufgabeId: string, objekt: string, ids: string[]): Promise<string> {
    this.pruefeChatFrei(aufgabeId);
    // Änderungen können von einem beauftragten Agenten stammen – dann gilt dessen Arbeitsordner
    const workspace = ids.length > 0 ? this.finde(ids[0]).workspace : this.chat.arbeitsordner(aufgabeId);
    const ergebnis = await this.exklusiv(`behalten:${workspace}:${objekt}`, () =>
      this.aufrufer.rufeAuf(this.appServer(), "behalten", { name: objekt, ids }, workspace),
    );
    if (ergebnis.fehler) throw new Fehler(409, ergebnis.text);
    // Beim Keep eines Entwurfs entsteht ein neuer Änderungssatz – der gehört mit zu dem, was behalten ist
    const neu = findeAenderungsId(ergebnis.text);
    const alleIds = neu ? [...ids, neu] : ids;
    const behalten = ergebnis.text.replace(/ Änderung \S+ \(Vergleich und Rückgängig in der App\)\.$/, "");
    const eingetragen = trageNachKeepEin(this.db, this.einstellungen.workspaceOrdner, aufgabeId, this.objektAngaben(objekt, alleIds, workspace));
    if (eingetragen) meldeUebersicht({ bereich: "projekte" });
    const text = eingetragen ? `${behalten} ${eingetragen}` : behalten;
    this.chat.melde(aufgabeId, { art: "adt_behalten", objekt, aenderungIds: alleIds, text });
    aufgaben.merkeHinweisFuerAgent(this.db, aufgabeId, `Der Nutzer hat deine Änderungen behalten: ${text}`);
    return text;
  }

  /** Name, Art und Paket aus einem der Änderungssätze; ohne Satz nur der Name */
  private objektAngaben(objekt: string, ids: string[], workspace: string): { name: string; art: string; paket: string } {
    for (const id of ids) {
      const aenderung = leseAenderung(workspace, id);
      if (aenderung) return aenderung.objekt;
    }
    return { name: objekt, art: "", paket: "" };
  }

  /** Objekte mit ungespeicherten Änderungen im Arbeitsordner des Chats – rein lokal, ohne SAP. */
  entwuerfe(aufgabeId: string): AdtEntwurf[] {
    if (!aufgaben.holeAufgabe(this.db, aufgabeId)) throw new Fehler(404, "Chat nicht gefunden.");
    return findeEntwuerfe(this.chat.arbeitsordner(aufgabeId));
  }

  /** Vergleich eines Entwurfs mit dem Stand im System (fragt SAP über den ADT-MCP). */
  async entwurfsVergleich(aufgabeId: string, objekt: string): Promise<AdtEntwurfsVergleich> {
    const ergebnis = await this.aufrufer.rufeAuf(this.appServer(), "entwurf_vergleich", { name: objekt }, this.chat.arbeitsordner(aufgabeId));
    if (ergebnis.fehler) throw new Fehler(409, ergebnis.text);
    return JSON.parse(ergebnis.text);
  }

  /** Undo eines Entwurfs: die ungespeicherten Dateien wieder vom System holen. */
  async verwirfEntwurf(aufgabeId: string, objekt: string): Promise<string> {
    this.pruefeChatFrei(aufgabeId);
    const workspace = this.chat.arbeitsordner(aufgabeId);
    const ergebnis = await this.exklusiv(`entwurf:${workspace}:${objekt}`, () =>
      this.aufrufer.rufeAuf(this.appServer(), "entwurf_verwerfen", { name: objekt }, workspace),
    );
    if (ergebnis.fehler) throw new Fehler(409, ergebnis.text);
    this.chat.melde(aufgabeId, { art: "adt_entwurf_verworfen", objekt, text: ergebnis.text });
    aufgaben.merkeHinweisFuerAgent(this.db, aufgabeId, `Der Nutzer hat deine ungespeicherten Änderungen verworfen: ${ergebnis.text}`);
    return ergebnis.text;
  }

  private pruefeChatFrei(aufgabeId: string): void {
    if (!aufgaben.holeAufgabe(this.db, aufgabeId)) throw new Fehler(404, "Chat nicht gefunden.");
    if (this.chat.istBeschaeftigt(aufgabeId)) throw new Fehler(409, "Der Agent arbeitet gerade in diesem Chat. Das geht, sobald er fertig ist.");
  }

  /** Dasselbe nicht zweimal gleichzeitig (Doppelklick) */
  private async exklusiv<T>(schluessel: string, aktion: () => Promise<T>): Promise<T> {
    if (this.inArbeit.has(schluessel)) throw new Fehler(409, "Läuft schon.");
    this.inArbeit.add(schluessel);
    try {
      return await aktion();
    } finally {
      this.inArbeit.delete(schluessel);
    }
  }

  /** Der eingebaute ADT-MCP, aber mit --app (eigener Prozess, eigene Tools) */
  private appServer(): McpServerDaten {
    const server = holeServer(this.db, adtSchluessel);
    if (!server?.eingebaut) throw new Fehler(500, "Der eingebaute ADT-MCP ist nicht eingetragen.");
    return { ...server, argumente: [...server.argumente, "--app"] };
  }
}

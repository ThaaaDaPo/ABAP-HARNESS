// Änderungen des ADT-MCP in der App (E-31, E-109): den Änderungssatz für den Vergleich im Chat liefern,
// eine Änderung rückgängig machen oder behalten (Keep: speichern, falls nötig, und aktivieren) und
// ungespeicherte Entwürfe im Arbeitsordner zeigen bzw. verwerfen – alles ohne KI. Ausgeführt wird im ADT-MCP selbst (Tool
// zuruecknehmen), damit SAP-Zugriff, Paket-Sperre und Workspace an einer Stelle bleiben. Dafür startet
// die App einen eigenen ADT-MCP-Prozess mit --app; nur dort gibt es dieses Tool.
//
// Im Chat eines Orchestrators gehen Keep und Undo auch für die Änderungen der beauftragten Agenten: Sie
// liegen in deren Arbeitsordner (der „Besitzer“). Vermerkt wird in beiden Chats, beide Agenten erfahren es.
import fs from "node:fs";
import path from "node:path";
import { findeAenderungsId } from "../../gemeinsam/aenderungs-hinweis.ts";
import type { AdtAenderung, AdtEntwurf, AdtEntwurfsVergleich, Ereignis, McpServerDaten } from "../../gemeinsam/typen.ts";
import { leseAenderung } from "../../mcp/adt/aenderungen.ts";
import { findeEntwuerfe } from "../../mcp/adt/entwuerfe.ts";
import { aufgabenOrdner } from "../arbeitsordner/arbeitsordner.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import { meldeUebersicht } from "../chat/live-verteiler.ts";
import * as aufgaben from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeServer } from "../mcp/server-liste.ts";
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
   * gemeinsamen Workspace (Änderungen aus der Zeit vor den Arbeitsordnern je Aufgabe). `besitzer`: die
   * Aufgabe, deren Arbeitsordner es ist (null beim gemeinsamen Workspace).
   */
  private finde(id: string): { aenderung: AdtAenderung; workspace: string; besitzer: string | null } {
    const wurzel = aufgabenOrdner(this.einstellungen.workspaceOrdner);
    const namen = fs.existsSync(wurzel) ? fs.readdirSync(wurzel) : [];
    for (const name of namen) {
      const workspace = path.join(wurzel, name);
      const aenderung = leseAenderung(workspace, id);
      if (aenderung) return { aenderung, workspace, besitzer: name };
    }
    const aenderung = leseAenderung(this.einstellungen.workspaceOrdner, id);
    if (aenderung) return { aenderung, workspace: this.einstellungen.workspaceOrdner, besitzer: null };
    throw new Fehler(404, `Die Änderung ${id} gibt es nicht (mehr) im Workspace.`);
  }

  /** Macht die Änderung rückgängig und vermerkt es im Chat; der Agent erfährt es mit der nächsten Nachricht. */
  async nimmZurueck(id: string, aufgabeId: string): Promise<AdtAenderung> {
    const { workspace, besitzer } = this.finde(id);
    this.pruefeFrei(aufgabeId, besitzer);
    if (this.inArbeit.has(id)) throw new Fehler(409, "Läuft schon.");

    this.inArbeit.add(id);
    try {
      const ergebnis = await this.aufrufer.rufeAuf(this.appServer(), "zuruecknehmen", { id }, workspace);
      if (ergebnis.fehler) throw new Fehler(409, ergebnis.text);
      this.vermerke(aufgabeId, besitzer, { art: "adt_zurueckgenommen", aenderungId: id, text: ergebnis.text }, (eigene) =>
        `Der Nutzer hat ${eigene ? "eine deiner ADT-Änderungen" : "eine ADT-Änderung eines beauftragten Agenten"} rückgängig gemacht: ${ergebnis.text} Arbeite vom Stand im System aus weiter (ggf. neu auschecken).`,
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
  async behalte(aufgabeId: string, objekt: string, ids: string[], quelle?: string): Promise<string> {
    // Änderungen können von einem beauftragten Agenten stammen – dann gilt dessen Arbeitsordner. Ohne
    // Änderungssatz (nur ein Entwurf) sagt `quelle`, in wessen Arbeitsordner er liegt.
    const gefunden = ids.length > 0 ? this.finde(ids[0]) : null;
    const besitzer = gefunden ? gefunden.besitzer : this.quelleIm(aufgabeId, quelle);
    this.pruefeFrei(aufgabeId, besitzer);
    const workspace = gefunden?.workspace ?? this.chat.arbeitsordner(besitzer ?? aufgabeId);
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
    this.vermerke(aufgabeId, besitzer, { art: "adt_behalten", objekt, aenderungIds: alleIds, text }, (eigene) => `Der Nutzer hat ${eigene ? "deine Änderungen" : "Änderungen eines beauftragten Agenten"} behalten: ${text}`);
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

  /**
   * Objekte mit ungespeicherten Änderungen im Arbeitsordner des Chats – rein lokal, ohne SAP. Im Chat
   * eines Orchestrators auch die der beauftragten Agenten (mit deren Aufgabe).
   */
  entwuerfe(aufgabeId: string): AdtEntwurf[] {
    if (!aufgaben.holeAufgabe(this.db, aufgabeId)) throw new Fehler(404, "Chat nicht gefunden.");
    const eigene = findeEntwuerfe(this.chat.arbeitsordner(aufgabeId));
    const beauftragte = aufgaben
      .holeAuftraegeDesChats(this.db, aufgabeId)
      .flatMap((a) => findeEntwuerfe(this.chat.arbeitsordner(a.id)).map((e) => ({ ...e, aufgabeId: a.id })));
    return [...eigene, ...beauftragte];
  }

  /** Vergleich eines Entwurfs mit dem Stand im System (fragt SAP über den ADT-MCP). */
  async entwurfsVergleich(aufgabeId: string, objekt: string, quelle?: string): Promise<AdtEntwurfsVergleich> {
    const ordner = this.chat.arbeitsordner(this.quelleIm(aufgabeId, quelle) ?? aufgabeId);
    const ergebnis = await this.aufrufer.rufeAuf(this.appServer(), "entwurf_vergleich", { name: objekt }, ordner);
    if (ergebnis.fehler) throw new Fehler(409, ergebnis.text);
    return JSON.parse(ergebnis.text);
  }

  /** Undo eines Entwurfs: die ungespeicherten Dateien wieder vom System holen. */
  async verwirfEntwurf(aufgabeId: string, objekt: string, quelle?: string): Promise<string> {
    const besitzer = this.quelleIm(aufgabeId, quelle);
    this.pruefeFrei(aufgabeId, besitzer);
    const workspace = this.chat.arbeitsordner(besitzer ?? aufgabeId);
    const ergebnis = await this.exklusiv(`entwurf:${workspace}:${objekt}`, () =>
      this.aufrufer.rufeAuf(this.appServer(), "entwurf_verwerfen", { name: objekt }, workspace),
    );
    if (ergebnis.fehler) throw new Fehler(409, ergebnis.text);
    this.vermerke(aufgabeId, besitzer, { art: "adt_entwurf_verworfen", objekt, text: ergebnis.text }, (eigene) => `Der Nutzer hat ${eigene ? "deine ungespeicherten Änderungen" : "ungespeicherte Änderungen eines beauftragten Agenten"} verworfen: ${ergebnis.text}`);
    return ergebnis.text;
  }

  /**
   * Die Aufgabe, in deren Arbeitsordner ein Entwurf liegt: `quelle`, wenn es ein beauftragter Agent dieses
   * Chats ist – andere Arbeitsordner gehen von hier aus nicht. Ohne `quelle` null (der Chat selbst).
   */
  private quelleIm(aufgabeId: string, quelle?: string): string | null {
    if (!quelle || quelle === aufgabeId) return null;
    if (aufgaben.holeAufgabe(this.db, quelle)?.elternAufgabe !== aufgabeId) throw new Fehler(400, "Dieser Agent gehört nicht zu diesem Chat.");
    return quelle;
  }

  /** Weder im Chat noch beim Agenten, dem die Änderung gehört, darf gerade gearbeitet werden – sonst schrieben beide am selben Objekt. */
  private pruefeFrei(aufgabeId: string, besitzer: string | null): void {
    if (!aufgaben.holeAufgabe(this.db, aufgabeId)) throw new Fehler(404, "Chat nicht gefunden.");
    if (this.chat.istBeschaeftigt(aufgabeId)) throw new Fehler(409, "Der Agent arbeitet gerade in diesem Chat. Das geht, sobald er fertig ist.");
    if (besitzer && besitzer !== aufgabeId && this.chat.istBeschaeftigt(besitzer)) {
      throw new Fehler(409, "Der beauftragte Agent arbeitet gerade. Das geht, sobald er fertig ist.");
    }
  }

  /**
   * Vermerkt Keep, Undo bzw. Verwerfen im Chat, in dem David geklickt hat, und – stammt die Änderung von einem
   * beauftragten Agenten – auch in dessen Chat. Beide Agenten erfahren es mit ihrer nächsten Nachricht.
   */
  private vermerke(aufgabeId: string, besitzer: string | null, ereignis: Ereignis, hinweis: (eigene: boolean) => string): void {
    const fremd = besitzer && besitzer !== aufgabeId && aufgaben.holeAufgabe(this.db, besitzer) ? besitzer : null;
    this.chat.melde(aufgabeId, ereignis);
    aufgaben.merkeHinweisFuerAgent(this.db, aufgabeId, hinweis(!fremd));
    if (fremd) {
      this.chat.melde(fremd, ereignis);
      aufgaben.merkeHinweisFuerAgent(this.db, fremd, hinweis(true));
    }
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
    const server = holeServer(adtSchluessel);
    if (!server?.eingebaut) throw new Fehler(500, "Der eingebaute ADT-MCP ist nicht eingetragen.");
    return { ...server, argumente: [...server.argumente, "--app"] };
  }
}

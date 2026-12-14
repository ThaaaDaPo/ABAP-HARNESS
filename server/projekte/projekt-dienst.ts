// Projekte (seit 2026-12-10): ein Thema mit eigenen Chats und einem Gedächtnis, das über Chats hinweg gilt.
// In Eclipse/ADT gibt es keinen Ort für Planung, Entscheidungen und Stand – deshalb steckte bisher alles im
// Chatverlauf, und jeder neue Chat musste es neu erklärt bekommen. Im Projekt steht es in Dateien.
//
// Hängt sich als Ergänzung an den Chat-Dienst:
// - Agenten in Projekt-Chats (auch Unter-Chats und Workflows aus dem Chat) bekommen den Projektkontext in den
//   Systemprompt und die Projekt-Werkzeuge, soweit seine Regeln sie nicht verbieten (eingebaute Werkzeuge, E-162).
// - Ändert sich PROJEKT.md, während eine Sitzung läuft (David oder ein anderer Chat), bekommt der Agent den
//   neuen Stand mit seiner nächsten Nachricht – sichtbar als „mitgeschickt“.
import type { Projekt, ProjektAnsicht, ProjektDaten } from "../../gemeinsam/projekt.ts";
import { alleProjektWerkzeuge } from "../../gemeinsam/projekt.ts";
import type { ChatDienst, ChatErgaenzung, VorNachricht } from "../chat/chat-dienst.ts";
import { meldeUebersicht } from "../chat/live-verteiler.ts";
import { eingebautServer } from "../../gemeinsam/eingebaut.ts";
import { regelFuer } from "../agenten/tool-regeln.ts";
import { chatsDesProjekts, projektDerAufgabe, type AufgabeIntern } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import * as projekte from "../datenbank/projekte.ts";
import { legeDateiAb, type Abgelegt } from "../dateien/ablage.ts";
import { Fehler } from "../fehler.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import { hauptDateiGeaendertText, projektKontext } from "./projekt-kontext.ts";
import * as ordner from "./projekt-ordner.ts";
import { erstelleProjektWerkzeuge, werkzeugBeschreibungen } from "./projekt-werkzeuge.ts";

export class ProjektDienst implements ChatErgaenzung {
  private db: Datenbank;
  private workspaceOrdner: string;
  private chat: ChatDienst;
  /** Je Aufgabe: welchen Stand von PROJEKT.md ihre Sitzung kennt */
  private gesehen = new Map<string, string>();
  /** Je Aufgabe: der Projektkontext, mit dem ihre Sitzung zuletzt aufgebaut wurde (zum Anzeigen) */
  private beiAufbau = new Map<string, string>();

  constructor(db: Datenbank, workspaceOrdner: string, chat: ChatDienst) {
    this.db = db;
    this.workspaceOrdner = workspaceOrdner;
    this.chat = chat;
    chat.ergaenze(this);
  }

  // ---------------------------------------------------------------------------------------------
  // Verwaltung (Projektseite)
  // ---------------------------------------------------------------------------------------------

  alle(): Projekt[] {
    return projekte.holeAlleProjekte(this.db);
  }

  ordnerVon(id: string): string {
    this.hole(id);
    return ordner.projektOrdnerVon(this.workspaceOrdner, id);
  }

  private hole(id: string): Projekt {
    const projekt = projekte.holeProjekt(this.db, id);
    if (!projekt) throw new Fehler(404, "Projekt nicht gefunden");
    return projekt;
  }

  pruefe(roh: any): ProjektDaten {
    const daten: ProjektDaten = {
      name: String(roh?.name ?? "").trim(),
      beschreibung: String(roh?.beschreibung ?? "").trim(),
      instructions: String(roh?.instructions ?? "").trim(),
    };
    if (!daten.name) throw new Fehler(400, "Bitte einen Namen angeben.");
    return daten;
  }

  legeAn(daten: ProjektDaten): Projekt {
    const projekt = projekte.legeProjektAn(this.db, daten);
    ordner.legeOrdnerAn(ordner.projektOrdnerVon(this.workspaceOrdner, projekt.id), projekt);
    meldeUebersicht({ bereich: "projekte" });
    return projekt;
  }

  /** Name, Beschreibung, Instructions – stehen im Systemprompt, also Sitzungen neu aufbauen */
  async aendere(id: string, daten: ProjektDaten): Promise<Projekt> {
    this.hole(id);
    projekte.aendereProjekt(this.db, id, daten);
    await this.chat.konfigurationGeaendert();
    meldeUebersicht({ bereich: "projekte", id });
    return this.hole(id);
  }

  /** Löscht das Projekt mit allen Chats und dem Ordner (Gedächtnis und Quellen) */
  async loesche(id: string): Promise<void> {
    this.hole(id);
    const chats = chatsDesProjekts(this.db, id);
    if (chats.some((c) => c.status === "arbeitet")) {
      throw new Fehler(409, "In einem Chat des Projekts arbeitet gerade ein Agent. Bitte erst abbrechen.");
    }
    for (const c of chats) await this.chat.loescheAufgabe(c.id);
    projekte.loescheProjekt(this.db, id);
    ordner.loescheOrdner(ordner.projektOrdnerVon(this.workspaceOrdner, id));
    meldeUebersicht({ bereich: "projekte" });
    meldeUebersicht({ bereich: "aufgaben" });
  }

  ansicht(id: string): ProjektAnsicht {
    const projekt = this.hole(id);
    const pfad = this.ordnerVon(id);
    return {
      projekt,
      dateien: ordner.listeDateien(pfad),
      kontext: projektKontext({ projekt, hauptDatei: ordner.leseHauptDatei(pfad), werkzeuge: [...alleProjektWerkzeuge] }),
      werkzeuge: werkzeugBeschreibungen(),
    };
  }

  async legeQuellenAb(id: string, dateien: { name: string; daten: Buffer }[]): Promise<Abgelegt[]> {
    const pfad = this.ordnerVon(id);
    const abgelegt: Abgelegt[] = [];
    for (const datei of dateien) abgelegt.push(await legeDateiAb(pfad, datei.name, datei.daten, ordner.quellenOrdner));
    meldeUebersicht({ bereich: "projekte", id });
    return abgelegt;
  }

  leseDatei(id: string, pfad: string): string {
    const text = ordner.leseText(this.ordnerVon(id), pfad);
    if (text === null) throw new Fehler(415, `${pfad} ist keine Textdatei.`);
    return text;
  }

  pfadZumHerunterladen(id: string, pfad: string): string {
    return ordner.dateiZumHerunterladen(this.ordnerVon(id), pfad);
  }

  /** David bearbeitet eine Gedächtnis-Datei auf der Projektseite */
  schreibeDatei(id: string, pfad: string, inhalt: string): void {
    ordner.schreibeGedaechtnis(this.ordnerVon(id), pfad, inhalt);
    meldeUebersicht({ bereich: "projekte", id });
  }

  loescheDatei(id: string, pfad: string): void {
    ordner.loescheDatei(this.ordnerVon(id), pfad);
    meldeUebersicht({ bereich: "projekte", id });
  }

  // ---------------------------------------------------------------------------------------------
  // Ergänzung des Chat-Dienstes
  // ---------------------------------------------------------------------------------------------

  /** Projekt der Aufgabe – nur, wenn es das Projekt (noch) gibt */
  private projektDer(aufgabe: AufgabeIntern): Projekt | null {
    const id = projektDerAufgabe(this.db, aufgabe.id);
    return id ? projekte.holeProjekt(this.db, id) : null;
  }

  /** Die Projekt-Werkzeuge, die der Agent haben darf (Agenten-Seite → Eingebaute Werkzeuge) – für den Kontext-Text */
  private werkzeugeDes(aufgabe: AufgabeIntern): string[] {
    return alleProjektWerkzeuge.filter((name) => regelFuer(aufgabe.agentId, eingebautServer, name) !== "verbieten");
  }

  /** Alle Projekt-Werkzeuge; was verboten ist, nimmt der Chat-Dienst nach den Regeln wieder heraus */
  zusatzWerkzeuge(aufgabe: AufgabeIntern): PlattformTool[] {
    const projekt = this.projektDer(aufgabe);
    if (!projekt) return [];
    return erstelleProjektWerkzeuge(
      {
        projektOrdner: ordner.projektOrdnerVon(this.workspaceOrdner, projekt.id),
        hauptDateiGeschrieben: (inhalt) => {
          // Diese Sitzung hat den Stand selbst geschrieben – kein Hinweis nötig. Die Projektseite lädt neu.
          this.gesehen.set(aufgabe.id, inhalt);
          meldeUebersicht({ bereich: "projekte", id: projekt.id });
        },
      },
      [...alleProjektWerkzeuge],
    );
  }

  /** Beim Aufbau der Sitzung: der Projektkontext hinter Auftrag und Instructions des Agenten */
  systemZusatz(aufgabe: AufgabeIntern): string | null {
    const projekt = this.projektDer(aufgabe);
    if (!projekt) return null;
    const pfad = ordner.projektOrdnerVon(this.workspaceOrdner, projekt.id);
    const hauptDatei = ordner.leseHauptDatei(pfad);
    const text = projektKontext({ projekt, hauptDatei, werkzeuge: this.werkzeugeDes(aufgabe) });
    this.gesehen.set(aufgabe.id, hauptDatei);
    this.beiAufbau.set(aufgabe.id, text);
    return text;
  }

  /**
   * Vor jeder Nachricht: Bei einer neuen Sitzung zeigt der Chat den Projektkontext (er steht im Systemprompt);
   * sonst geht ein geänderter Stand von PROJEKT.md als Hinweis mit.
   */
  vorNachricht(aufgabe: AufgabeIntern, neueSitzung: boolean): VorNachricht | null {
    const projekt = this.projektDer(aufgabe);
    if (!projekt) return null;
    if (neueSitzung) {
      const text = this.beiAufbau.get(aufgabe.id);
      return text ? { projekt: text } : null;
    }
    const aktuell = ordner.leseHauptDatei(ordner.projektOrdnerVon(this.workspaceOrdner, projekt.id));
    if (this.gesehen.get(aufgabe.id) === aktuell) return null;
    this.gesehen.set(aufgabe.id, aktuell);
    return { hinweis: hauptDateiGeaendertText(aktuell) };
  }
}

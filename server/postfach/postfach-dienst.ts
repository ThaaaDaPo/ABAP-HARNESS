// Was Davids Aktionen an Vorschlägen und Rückfragen bewirken – egal ob er sie im Chat erledigt
// (Aufgaben aus dem Chat) oder im Postfach (Aufgaben aus Workflows, E-52).
//
// Der Agent wartet mitten im Tool-Aufruf auf David (E-54): Dann geht die Entscheidung direkt an den
// wartenden Aufruf (ChatDienst.entscheide). Alles Folgende gilt, wenn niemand mehr wartet – im Chat,
// wenn die App inzwischen neu gestartet wurde (Workflows warten nach dem Fortsetzen wieder selbst):
//   freigeben  → die Plattform führt den gespeicherten Aufruf aus und setzt den Agenten mit dem Ergebnis fort
//   verwerfen  → nicht ausgeführt; der Agent macht ohne diesen Schritt weiter (E-158), im Workflow endet die Aufgabe
//   antworten  → Änderungswunsch bzw. Antwort auf die Rückfrage: der Agent macht damit weiter
// Meldung: zur Kenntnis nehmen; antworten setzt den Agenten mit der Rückmeldung fort.
import type { PostfachEintrag } from "../../gemeinsam/typen.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import { meldeUebersicht } from "../chat/live-verteiler.ts";
import { standardAgentId } from "../agenten/agenten-ordner.ts";
import { holeAufgabe, umgebungDer } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { eingebautServer } from "../../gemeinsam/eingebaut.ts";
import { einrichtungServer } from "../../gemeinsam/einrichter.ts";
import { fuehreAufrufAus, skriptServer, type SkriptAufruf } from "../instructions/skript-werkzeug.ts";
import { holeServer } from "../mcp/server-liste.ts";
import * as postfach from "../datenbank/postfach.ts";
import { laufStatus } from "../datenbank/workflow-laeufe.ts";
import { Fehler } from "../fehler.ts";
import { mitKontext } from "./kontext.ts";
import { laufzeitName, ToolGateway } from "../gateway/gateway.ts";
import type { McpAufrufer } from "../mcp/mcp-aufrufer.ts";

export class PostfachDienst {
  private db: Datenbank;
  private chat: ChatDienst;
  private aufrufer: McpAufrufer;
  /** Freigaben, die gerade ausgeführt werden – damit ein Doppelklick nicht zweimal ausführt. */
  private inAusfuehrung = new Set<number>();

  constructor(db: Datenbank, chat: ChatDienst, aufrufer: McpAufrufer) {
    this.db = db;
    this.chat = chat;
    this.aufrufer = aufrufer;
  }

  alle(): PostfachEintrag[] {
    return postfach.holeAlleEintraege(this.db);
  }

  /** Was ins Postfach gehört: Einträge aus Workflows und geplanten Aufgaben, die ohne David laufen – mit ihrem Kontext. */
  fuerWorkflows(): PostfachEintrag[] {
    return mitKontext(this.db, postfach.holeWorkflowEintraege(this.db));
  }

  /** Was im Chat angezeigt und dort freigegeben wird. */
  fuerAufgabe(aufgabeId: string): PostfachEintrag[] {
    return postfach.holeEintraegeDerAufgabe(this.db, aufgabeId);
  }

  anzahlOffen(): number {
    return postfach.zaehleOffene(this.db);
  }

  /** Führt den gespeicherten Aufruf aus – genau so, wie David ihn im Postfach gesehen hat (V-05). */
  async freigeben(nr: number): Promise<void> {
    const eintrag = this.holeOffenen(nr, ["freigabe"]);
    if (this.inAusfuehrung.has(nr)) throw new Fehler(409, `Vorschlag #${nr} wird schon ausgeführt.`);

    // skript_ausfuehren ist ein Werkzeug der App, kein eingetragener Server
    const istSkript = eintrag.server === skriptServer;
    const istEingebaut = eintrag.server === eingebautServer || eintrag.server === einrichtungServer;
    const server = holeServer(eintrag.server);
    if (!server && !istSkript && !istEingebaut) throw new Fehler(409, `Der Server ${eintrag.server} ist nicht mehr eingetragen.`);
    // Hat David das Tool inzwischen verboten, gilt das auch für alte Vorschläge – nach den Regeln
    // des Agenten, der die Aufgabe gerade bearbeitet.
    const agentId = holeAufgabe(this.db, eintrag.aufgabeId)?.agentId ?? standardAgentId;
    const umgebung = umgebungDer(this.db, eintrag.aufgabeId);
    const gateway = new ToolGateway({ db: this.db, agentId, aufgabeId: eintrag.aufgabeId, melde: () => {}, umgebung });
    if (gateway.regel(eintrag) === "verbieten") {
      throw new Fehler(409, `Das Tool ${laufzeitName(eintrag)} ist inzwischen verboten. Bitte verwerfen oder die Regel ändern.`);
    }

    // Der Agent bzw. Workflow wartet: Das Tool läuft dort ganz normal weiter.
    if (this.chat.entscheide(nr, { art: "freigegeben" })) return;
    this.pruefeWorkflowWartet(eintrag);
    // Ein eingebautes Werkzeug braucht seinen Chat (Arbeitsordner, Anzeige) – ohne wartenden Agenten geht es nicht
    if (istEingebaut) throw new Fehler(409, `Der Agent wartet nicht mehr auf Vorschlag #${nr}. Bitte verwerfen.`);

    this.inAusfuehrung.add(nr);
    let text: string;
    let fehlgeschlagen: boolean;
    try {
      const arbeitsordner = this.chat.arbeitsordner(eintrag.aufgabeId);
      const antwort = istSkript
        ? await fuehreAufrufAus(this.chat.skillsDerAufgabe(eintrag.aufgabeId), eintrag.argumente as SkriptAufruf, arbeitsordner)
        : await this.aufrufer.rufeAuf(server!, eintrag.tool, eintrag.argumente, arbeitsordner);
      text = antwort.text;
      fehlgeschlagen = antwort.fehler;
    } catch (fehler) {
      text = (fehler as Error).message;
      fehlgeschlagen = true;
    } finally {
      this.inAusfuehrung.delete(nr);
    }

    if (fehlgeschlagen) {
      // Ohne KI: David entscheidet, ob er es noch einmal versucht, Änderungen anfordert oder verwirft.
      postfach.schliesseAb(this.db, nr, { status: "fehlgeschlagen", ergebnis: text });
      this.hinweis(eintrag, `Vorschlag #${nr} freigegeben, aber die Ausführung ist fehlgeschlagen.`, text);
      this.chat.aktualisiereStatus(eintrag.aufgabeId);
      return;
    }

    postfach.schliesseAb(this.db, nr, { status: "freigegeben", ergebnis: text });
    // Der Agent hat auf das Ergebnis gewartet, als die App beendet wurde – also mit dem Ergebnis weiter.
    this.hinweis(eintrag, `Vorschlag #${nr} freigegeben und ausgeführt. Der Agent macht weiter, sobald er frei ist.`, text);
    this.chat.setzeFortAusPostfach(
      eintrag.aufgabeId,
      `Vorschlag #${nr} (${laufzeitName(eintrag)}) wurde freigegeben und ausgeführt. Ergebnis:\n${text}\n\nMach mit der Aufgabe weiter.`,
    );
  }

  /**
   * Nicht ausführen. Der Agent erfährt die Ablehnung und macht ohne diesen Schritt weiter (E-158) – auch wenn er
   * nach einem Neustart nicht mehr im Aufruf wartet. Nur bei Workflows ohne wartenden Agenten endet die Aufgabe.
   */
  verwerfen(nr: number): void {
    const eintrag = this.holeOffenen(nr, ["freigabe", "rueckfrage"]);
    if (this.chat.entscheide(nr, { art: "verworfen" })) return;
    this.pruefeWorkflowWartet(eintrag);
    postfach.schliesseAb(this.db, nr, { status: "verworfen" });
    const was = eintrag.art === "freigabe" ? "Vorschlag" : "Rückfrage";
    if (eintrag.workflowLauf === null) {
      this.hinweis(eintrag, `${was} #${nr} abgelehnt. Der Agent macht ohne diesen Schritt weiter, sobald er frei ist.`);
      this.chat.setzeFortAusPostfach(
        eintrag.aufgabeId,
        eintrag.art === "freigabe"
          ? `Vorschlag #${nr} (${laufzeitName(eintrag)}) wurde abgelehnt und NICHT ausgeführt. Wiederhole ihn nicht und suche keinen anderen Weg dafür. ` +
              "Mach ohne diesen Schritt weiter und sage in deinem Ergebnis deutlich, dass er abgelehnt wurde."
          : `Deine Rückfrage #${nr} wurde nicht beantwortet. Mach ohne Antwort weiter, soweit das sinnvoll ist, und nenne im Ergebnis, was offen bleibt.`,
      );
      return;
    }
    this.hinweis(eintrag, `${was} #${nr} verworfen. Aufgabe abgebrochen.`);
    this.chat.aktualisiereStatus(eintrag.aufgabeId, "abgebrochen");
  }

  zurKenntnis(nr: number): void {
    this.holeOffenen(nr, ["meldung"]);
    postfach.schliesseAb(this.db, nr, { status: "zur_kenntnis" });
    meldeUebersicht({ bereich: "postfach" });
  }

  /** „Alle gelesen“: alle offenen Meldungen im Postfach zur Kenntnis nehmen */
  alleMeldungenGelesen(): void {
    const offen = postfach.holeWorkflowEintraege(this.db).filter((e) => e.art === "meldung" && e.status === "offen");
    for (const e of offen) postfach.schliesseAb(this.db, e.nr, { status: "zur_kenntnis" });
    if (offen.length > 0) meldeUebersicht({ bereich: "postfach" });
  }

  /**
   * Davids Antwort geht an den Agenten, mit dem Kontext der Aufgabe (E-46).
   * Bei einem offenen Vorschlag ist das ein Änderungswunsch: Der Vorschlag wird nicht ausgeführt.
   * Antworten geht bei jedem Eintrag, auch bei erledigten.
   */
  antworten(nr: number, text: string): void {
    const eintrag = postfach.holeEintrag(this.db, nr);
    if (!eintrag) throw new Fehler(404, `Eintrag #${nr} nicht gefunden.`);
    if (this.inAusfuehrung.has(nr)) throw new Fehler(409, `Vorschlag #${nr} wird gerade ausgeführt.`);
    const offen = postfach.offeneStatus.includes(eintrag.status);
    // Im Chat (Änderungswunsch in der Vorschlagskarte, E-55) steht die Antwort wie eine normale
    // Nachricht im Verlauf – genauso, als hätte David sie ins Eingabefeld geschrieben. Das gilt auch
    // für Workflows, die ein Agent im Chat gestartet hat (E-68).
    const ort = this.chat.entscheidungsOrt(eintrag.aufgabeId);
    const imChat = holeAufgabe(this.db, ort)?.herkunft === "chat";
    if (imChat) this.chat.melde(ort, { art: "nutzer_nachricht", text });
    if (offen && this.chat.entscheide(nr, { art: "antwort", text })) return;
    // Workflow-Schritte sind abgeschlossen, sobald niemand mehr wartet – eine neue Runde gäbe es nur außerhalb des Laufs.
    if (offen) this.pruefeWorkflowWartet(eintrag);
    if (eintrag.workflowLauf !== null) throw new Fehler(409, `Der Workflow-Lauf #${eintrag.workflowLauf} wartet hier nicht mehr auf eine Antwort.`);
    const name = eintrag.art === "rueckfrage" ? "" : ` (${laufzeitName(eintrag)})`;

    let anAgent: string;
    if (eintrag.art === "freigabe" && offen) {
      postfach.schliesseAb(this.db, nr, { status: "aenderung_angefordert", antwort: text });
      this.hinweis(eintrag, `Änderungswunsch zu Vorschlag #${nr}:`, imChat ? undefined : text);
      anAgent =
        `Änderungswunsch zu Vorschlag #${nr}${name}. Der Vorschlag wurde NICHT ausgeführt. Der Nutzer schreibt:\n${text}\n\n` +
        `Überarbeite ihn und lege ihn neu vor.`;
    } else if (eintrag.art === "rueckfrage" && offen) {
      postfach.schliesseAb(this.db, nr, { status: "beantwortet", antwort: text });
      this.hinweis(eintrag, `Antwort auf Rückfrage #${nr}:`, imChat ? undefined : text);
      anAgent = `Antwort auf deine Rückfrage #${nr}:\n${text}`;
    } else {
      // Offene Meldung: damit erledigt. Erledigter Eintrag: Status bleibt, nur die Antwort wird vermerkt.
      if (offen) postfach.schliesseAb(this.db, nr, { status: "beantwortet", antwort: text });
      else postfach.setzeAntwort(this.db, nr, text);
      this.hinweis(eintrag, `Rückmeldung zu Eintrag #${nr}:`, imChat ? undefined : text);
      anAgent = `Rückmeldung des Nutzers zu Postfach-Eintrag #${nr}${name}:\n${text}`;
    }
    this.chat.setzeFortAusPostfach(eintrag.aufgabeId, anAgent);
  }

  /**
   * Offene Einträge eines Workflow-Laufs erledigt nur der wartende Lauf selbst – er führt eine Freigabe
   * genau einmal aus. Ist der Lauf unterbrochen (App beendet), bleibt der Eintrag offen, bis der Lauf
   * fortgesetzt wird; dann wartet er wieder darauf.
   */
  private pruefeWorkflowWartet(eintrag: PostfachEintrag): void {
    if (eintrag.workflowLauf === null) return;
    const status = laufStatus(this.db, eintrag.workflowLauf);
    if (status === "unterbrochen" || status === "fehlgeschlagen") {
      throw new Fehler(409, `Lauf #${eintrag.workflowLauf} ist ${status}. Bitte erst den Lauf fortsetzen – dann wartet er wieder auf diesen Eintrag, und du entscheidest hier.`);
    }
    throw new Fehler(409, `Der Workflow-Lauf #${eintrag.workflowLauf} wartet nicht mehr auf Eintrag #${eintrag.nr}.`);
  }

  private holeOffenen(nr: number, erlaubteArten: PostfachEintrag["art"][]): PostfachEintrag {
    const eintrag = postfach.holeEintrag(this.db, nr);
    if (!eintrag) throw new Fehler(404, `Eintrag #${nr} nicht gefunden.`);
    if (!erlaubteArten.includes(eintrag.art)) throw new Fehler(400, `Das geht bei diesem Eintrag nicht.`);
    if (!postfach.offeneStatus.includes(eintrag.status)) throw new Fehler(409, `Eintrag #${nr} ist schon erledigt.`);
    return eintrag;
  }

  /** Vermerk im Chat der Aufgabe, damit der Verlauf zeigt, was im Postfach passiert ist. */
  private hinweis(eintrag: PostfachEintrag, text: string, details?: string): void {
    // Ohne Details (im Chat steht Davids Text schon als Nachricht) endet der Satz nicht mit Doppelpunkt.
    const satz = details ? text : text.replace(/:$/, ".");
    this.chat.melde(eintrag.aufgabeId, { art: "postfach_aktion", postfachNr: eintrag.nr, text: satz, ...(details ? { details } : {}) });
    meldeUebersicht({ bereich: "postfach" });
  }
}

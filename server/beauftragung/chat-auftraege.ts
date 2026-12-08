// Orchestratoren im Chat: Ein Agent, der andere beauftragen darf, bekommt im Chat das Tool
// agent_beauftragen. Jeder Auftrag läuft als eigene Aufgabe (Herkunft "auftrag", gehört zum Chat):
// - Derselbe Agent behält im selben Chat seine Sitzung (er kennt seine frühere Arbeit), außer er
//   arbeitet gerade an einem anderen Auftrag – dann bekommt er eine zweite.
// - Seine Freigaben und Rückfragen erscheinen im Chat des Orchestrators (wie bei Workflows aus dem
//   Chat, E-68). Lehnt David ab, reagiert der beauftragte Agent selbst darauf.
// - Im Chat stehen die Aufträge einer Nachricht als Ablauf-Baum: an wen, was, seine Tool-Aufrufe live,
//   Ergebnis und Verlauf (V-36). Jeder Auftrag lässt sich einzeln abbrechen; der Orchestrator macht weiter.
//
// Bremse: höchstens `maxAuftraege` Aufträge je Nachricht von David. Ein Credit-Limit gibt es im Chat
// bewusst nicht (E-60); der Verbrauch steht wie immer unter der Antwort und in den Aufträgen.
import { randomUUID } from "node:crypto";
import type { ChatDienst, ChatErgaenzung, SitzungsVorgaben } from "../chat/chat-dienst.ts";
import { holeAgent } from "../datenbank/agenten.ts";
import { holeAuftraegeDesChats, legeAuftragAn, type AufgabeIntern } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import {
  abgebrochenText,
  auftragsErgebnisText,
  auftragsWerkzeug,
  beauftragbareAgenten,
  beauftragtText,
  istOrchestrator,
  orchestratorText,
  type BeauftragbarerAgent,
} from "./beauftragung.ts";

export class ChatAuftraege implements ChatErgaenzung {
  private db: Datenbank;
  private chat: ChatDienst;
  /** Je Chat: wie viele Aufträge in welcher Nachricht (Kennung des Laufs) schon erteilt sind */
  private zaehler = new Map<string, { lauf: string; anzahl: number }>();

  constructor(db: Datenbank, chat: ChatDienst) {
    this.db = db;
    this.chat = chat;
    chat.ergaenze(this);
  }

  /** Nur Chats mit einem Orchestrator bekommen das Tool – beauftragte Agenten und Workflows nicht. */
  zusatzWerkzeuge(aufgabe: AufgabeIntern): PlattformTool[] {
    const orchestrator = this.orchestratorDes(aufgabe);
    if (!orchestrator) return [];
    const chatId = aufgabe.id;
    return [
      auftragsWerkzeug({
        agenten: orchestrator.agenten,
        max: orchestrator.max,
        bisher: () => this.anzahl(chatId),
        erledige: (agent, auftrag, nr) => this.erledige(chatId, orchestrator.name, agent, auftrag, nr),
      }),
    ];
  }

  sitzungsVorgaben(aufgabe: AufgabeIntern): SitzungsVorgaben | null {
    if (aufgabe.herkunft === "auftrag") return { systemText: beauftragtText("chat"), ersetzeAuftrag: false };
    const orchestrator = this.orchestratorDes(aufgabe);
    return orchestrator ? { systemText: orchestratorText(orchestrator.agenten, orchestrator.max, "chat"), ersetzeAuftrag: false } : null;
  }

  private orchestratorDes(aufgabe: AufgabeIntern): { name: string; max: number; agenten: BeauftragbarerAgent[] } | null {
    if (aufgabe.herkunft !== "chat") return null;
    const agent = holeAgent(this.db, aufgabe.agentId);
    if (!agent || !istOrchestrator(agent)) return null;
    const agenten = beauftragbareAgenten(this.db, agent);
    return agenten.length > 0 ? { name: agent.name, max: agent.maxAuftraege, agenten } : null;
  }

  /** Aufträge in der Nachricht, an der der Chat gerade arbeitet */
  private anzahl(chatId: string): number {
    const stand = this.zaehler.get(chatId);
    return stand && stand.lauf === this.chat.aktuellerLauf(chatId) ? stand.anzahl : 0;
  }

  private async erledige(chatId: string, orchestratorName: string, agent: BeauftragbarerAgent, auftrag: string, nr: number): Promise<string> {
    // Zählen, bevor gewartet wird – auch gleichzeitige Aufträge zählen mit
    this.zaehler.set(chatId, { lauf: this.chat.aktuellerLauf(chatId) ?? "", anzahl: this.anzahl(chatId) + 1 });
    const frueher = holeAuftraegeDesChats(this.db, chatId).find((a) => a.agentId === agent.id && !this.chat.istBeschaeftigt(a.id));
    const aufgabe = frueher ?? legeAuftragAn(this.db, `${agent.name} · im Auftrag von ${orchestratorName}`, agent.id, chatId);
    const auftragId = randomUUID();
    this.chat.melde(chatId, { art: "auftrag_start", auftragId, aufgabeId: aufgabe.id, agentName: agent.name, auftrag });

    const nachricht = [`Auftrag #${nr} von ${orchestratorName}:`, "", auftrag, ...auftragsErgebnisText].join("\n");
    let erfolgreich = false;
    let abgebrochen = false;
    let text: string;
    try {
      const antwort = await this.chat.arbeiteAn(aufgabe.id, nachricht);
      abgebrochen = antwort.abgebrochen;
      if (antwort.abgebrochen) text = abgebrochenText(nr, agent.name);
      else if (antwort.fehler) text = `Auftrag #${nr} an ${agent.name} ist fehlgeschlagen: ${antwort.fehler}`;
      else if (!antwort.text.trim()) text = `${agent.name} hat auf Auftrag #${nr} nicht geantwortet.`;
      else {
        erfolgreich = true;
        text = antwort.text.trim();
      }
    } catch (fehler) {
      text = `Auftrag #${nr} an ${agent.name} ist fehlgeschlagen: ${(fehler as Error).message}`;
    }
    this.chat.melde(chatId, { art: "auftrag_ende", auftragId, erfolgreich, ergebnis: text, ...(abgebrochen ? { abgebrochen } : {}) });
    return erfolgreich ? `Ergebnis von ${agent.name} (Auftrag #${nr}):\n${text}` : text;
  }
}

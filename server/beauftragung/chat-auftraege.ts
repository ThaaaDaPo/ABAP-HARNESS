// Orchestratoren im Chat: Ein Agent, der andere beauftragen darf, bekommt im Chat das Tool
// agent_beauftragen. Jeder Auftrag läuft als eigene Aufgabe (Herkunft "auftrag", gehört zum Chat):
// - Derselbe Agent behält im selben Chat seine Sitzung (er kennt seine frühere Arbeit), außer er
//   arbeitet gerade an einem anderen Auftrag – dann bekommt er eine zweite.
// - Seine Freigaben und Rückfragen erscheinen im Chat des Orchestrators (wie bei Workflows aus dem
//   Chat, E-68). Lehnt David ab, reagiert der beauftragte Agent selbst darauf.
// - Im Chat stehen die Aufträge einer Nachricht als Ablauf-Baum: an wen, was, seine Tool-Aufrufe live,
//   Ergebnis und Verlauf (V-36). Jeder Auftrag lässt sich einzeln abbrechen; der Orchestrator macht weiter.
//
// Verschachtelt (E-117): Ist ein beauftragter Agent selbst Orchestrator, beauftragt er weiter. Alle
// Aufgaben gehören zum selben Chat (Freigaben dort); wer wen beauftragt hat, merkt sich diese Klasse:
// für den Baum (auftrag_start steht beim Auftraggeber), fürs Abbrechen (die Kette darunter hält mit an)
// und gegen Kreise (wer in der Kette schon oben steht, wird darunter nicht beauftragt).
//
// Aufträge des Sprachassistenten (E-118): Er beauftragt aus dem Gespräch, wartet aber nicht auf das
// Ergebnis – der Auftrag beginnt im Chat eine eigene Runde, das Ergebnis meldet die App ihm danach.
//
// Bremse: höchstens `maxAuftraege` Aufträge je Orchestrator – als Agent des Chats je Nachricht von David,
// als Beauftragter je Auftrag. Ein Credit-Limit gibt es im Chat bewusst nicht (E-60); der Verbrauch steht
// wie immer unter der Antwort und in den Aufträgen.
import { randomUUID } from "node:crypto";
import type { ChatDienst, ChatErgaenzung, SitzungsVorgaben } from "../chat/chat-dienst.ts";
import { holeAgent } from "../agenten/agenten-ordner.ts";
import { holeAufgabe, holeAuftraegeDesChats, legeAuftragAn, type AufgabeIntern } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEreignisseNach, letzteEreignisNr } from "../datenbank/ereignisse.ts";
import { aenderungsIdsAus } from "../../gemeinsam/aenderungs-hinweis.ts";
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

/** Wer einen Auftrag erteilt: wo sein auftrag_start steht, wie er heißt und welche Kette über dem Beauftragten liegt */
interface Auftraggeber {
  /** Der Chat, zu dem alles gehört */
  chatId: string;
  /** Aufgabe des Auftraggebers – dort steht der Auftrag im Verlauf (beim Sprachassistenten: der Chat) */
  aufgabeId: string;
  name: string;
  /** Agenten von oben bis zum Auftraggeber */
  kette: string[];
}

/** Ausgang eines Auftrags: der Text für den Auftraggeber */
export interface AuftragsAusgang {
  erfolgreich: boolean;
  text: string;
}

export class ChatAuftraege implements ChatErgaenzung {
  private db: Datenbank;
  private chat: ChatDienst;
  /** Je Orchestrator-Aufgabe: wie viele Aufträge in welchem Lauf (Nachricht bzw. Auftrag) schon erteilt sind */
  private zaehler = new Map<string, { lauf: string; anzahl: number }>();
  /** Je beauftragter Aufgabe: die Kette der Agenten bis zu ihr und welche Aufgabe sie zuletzt beauftragt hat */
  private beauftragt = new Map<string, { kette: string[]; von: string }>();

  constructor(db: Datenbank, chat: ChatDienst) {
    this.db = db;
    this.chat = chat;
    chat.ergaenze(this);
  }

  /** Agenten des Chats und beauftragte Agenten, die selbst Orchestrator sind, bekommen das Tool – Workflows nicht. */
  zusatzWerkzeuge(aufgabe: AufgabeIntern): PlattformTool[] {
    const orchestrator = this.orchestratorDes(aufgabe);
    if (!orchestrator) return [];
    return [
      auftragsWerkzeug({
        agenten: orchestrator.agenten,
        max: orchestrator.max,
        // Erst beim Aufruf: Dieselbe Sitzung kann von verschiedenen Auftraggebern beauftragt werden
        kette: () => this.ketteVon(aufgabe),
        bisher: () => this.anzahl(aufgabe.id),
        erledige: (agent, auftrag, nr) => {
          this.zaehle(aufgabe.id);
          const chatId = aufgabe.herkunft === "auftrag" && aufgabe.elternAufgabe ? aufgabe.elternAufgabe : aufgabe.id;
          return this.erledige({ chatId, aufgabeId: aufgabe.id, name: orchestrator.name, kette: this.ketteVon(aufgabe) }, agent, auftrag, nr).then((a) => a.text);
        },
      }),
    ];
  }

  sitzungsVorgaben(aufgabe: AufgabeIntern): SitzungsVorgaben | null {
    const orchestrator = this.orchestratorDes(aufgabe);
    const teile = [
      aufgabe.herkunft === "auftrag" ? beauftragtText("chat") : "",
      orchestrator ? orchestratorText(orchestrator.agenten, orchestrator.max, aufgabe.herkunft === "auftrag" ? "auftrag" : "chat") : "",
    ].filter(Boolean);
    return teile.length > 0 ? { systemText: teile.join("\n\n"), ersetzeAuftrag: false } : null;
  }

  /** Die Aufgaben, die diese Aufgabe beauftragt hat – beim Abbrechen halten sie mit an. */
  beauftragteVon(aufgabeId: string): string[] {
    return [...this.beauftragt].filter(([, b]) => b.von === aufgabeId).map(([id]) => id);
  }

  /**
   * Auftrag des Sprachassistenten (E-118): Er beginnt im Chat eine eigene Runde (als „per Sprache“
   * markiert), läuft wie der Auftrag eines Orchestrators und liefert sein Ergebnis über das Versprechen.
   * Nicht, solange der Agent des Chats arbeitet – sonst geriete seine Antwort in diese Runde.
   */
  beauftrageAusGespraech(chatId: string, agent: BeauftragbarerAgent, auftrag: string, nr: number): Promise<AuftragsAusgang> {
    const chat = holeAufgabe(this.db, chatId);
    if (!chat) throw new Error("Den Chat gibt es nicht mehr.");
    if (this.chat.istBeschaeftigt(chatId)) {
      throw new Error("Der Agent des Chats arbeitet gerade. Warte, bis er fertig ist (du bekommst eine Meldung), oder gib es ihm mit an_agent_geben.");
    }
    const sprache = holeAgent("sprache");
    this.chat.melde(chatId, { art: "nutzer_nachricht", text: `Auftrag an ${agent.name}: ${auftrag}`, quelle: "sprache" });
    return this.erledige({ chatId, aufgabeId: chatId, name: sprache?.name ?? "Sprachassistent", kette: ["sprache"] }, agent, auftrag, nr);
  }

  private orchestratorDes(aufgabe: AufgabeIntern): { name: string; max: number; agenten: BeauftragbarerAgent[] } | null {
    // Auch im Lauf einer geplanten Aufgabe: Ein Prompt kann so mehrere Agenten organisieren
    if (aufgabe.herkunft !== "chat" && aufgabe.herkunft !== "auftrag" && aufgabe.herkunft !== "geplant") return null;
    const agent = holeAgent(aufgabe.agentId);
    if (!agent || !istOrchestrator(agent)) return null;
    const agenten = beauftragbareAgenten(agent);
    return agenten.length > 0 ? { name: agent.name, max: agent.maxAuftraege, agenten } : null;
  }

  /** Die Kette bis zu dieser Aufgabe: beim Agenten des Chats nur er, bei einer beauftragten die gemerkte */
  private ketteVon(aufgabe: AufgabeIntern): string[] {
    return this.beauftragt.get(aufgabe.id)?.kette ?? [aufgabe.agentId];
  }

  /** Aufträge im Lauf, an dem die Aufgabe gerade arbeitet (Nachricht im Chat bzw. ein Auftrag) */
  private anzahl(aufgabeId: string): number {
    const stand = this.zaehler.get(aufgabeId);
    return stand && stand.lauf === this.chat.aktuellerLauf(aufgabeId) ? stand.anzahl : 0;
  }

  /** Zählen, bevor gewartet wird – auch gleichzeitige Aufträge zählen mit */
  private zaehle(aufgabeId: string): void {
    this.zaehler.set(aufgabeId, { lauf: this.chat.aktuellerLauf(aufgabeId) ?? "", anzahl: this.anzahl(aufgabeId) + 1 });
  }

  private async erledige(von: Auftraggeber, agent: BeauftragbarerAgent, auftrag: string, nr: number): Promise<AuftragsAusgang> {
    const frueher = holeAuftraegeDesChats(this.db, von.chatId).find((a) => a.agentId === agent.id && !this.chat.istBeschaeftigt(a.id));
    const aufgabe = frueher ?? legeAuftragAn(this.db, `${agent.name} · im Auftrag von ${von.name}`, agent.id, von.chatId);
    this.beauftragt.set(aufgabe.id, { kette: [...von.kette, agent.id], von: von.aufgabeId });
    const auftragId = randomUUID();
    // Was der Beauftragte ab hier tut, gehört zu diesem Auftrag – auch seine ABAP-Änderungen (Keep/Undo beim Auftraggeber)
    const ab = letzteEreignisNr(this.db, aufgabe.id);
    this.chat.melde(von.aufgabeId, { art: "auftrag_start", auftragId, aufgabeId: aufgabe.id, agentName: agent.name, auftrag });

    const nachricht = [`Auftrag #${nr} von ${von.name}:`, "", auftrag, ...auftragsErgebnisText].join("\n");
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
    const aenderungIds = aenderungsIdsAus(holeEreignisseNach(this.db, aufgabe.id, ab));
    this.chat.melde(von.aufgabeId, {
      art: "auftrag_ende",
      auftragId,
      erfolgreich,
      ergebnis: text,
      ...(abgebrochen ? { abgebrochen } : {}),
      ...(aenderungIds.length > 0 ? { aenderungIds } : {}),
    });
    return { erfolgreich, text: erfolgreich ? `Ergebnis von ${agent.name} (Auftrag #${nr}):\n${text}` : text };
  }
}

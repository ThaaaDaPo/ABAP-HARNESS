// Hängt die Werkzeuge des Einrichters (E-174) an seine Sitzungen – aber nur in einem Chat, den David selbst
// führt: nicht als beauftragter Agent, nicht im Workflow, nicht im Lauf einer geplanten Aufgabe. Dass ihn dort
// gar nichts erst erreicht, regeln die Sperren an den Eingängen (nurDirekt); dies ist die zweite Sicherung.
import { einrichterId } from "../../gemeinsam/einrichter.ts";
import type { ChatDienst, ChatErgaenzung } from "../chat/chat-dienst.ts";
import type { AufgabeIntern } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import type { ToolGateway } from "../gateway/gateway.ts";
import type { GeplantDienst } from "../geplant/geplant-dienst.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import { erstelleEinrichtungsWerkzeuge } from "./einrichter-werkzeuge.ts";

/** Führt David diesen Chat selbst mit dem Einrichter? */
export function istEinrichterChat(aufgabe: AufgabeIntern): boolean {
  return aufgabe.agentId === einrichterId && aufgabe.herkunft === "chat" && aufgabe.workflowLauf === null && !aufgabe.elternAufgabe;
}

export class EinrichterDienst implements ChatErgaenzung {
  private db: Datenbank;
  private chat: ChatDienst;
  private geplant: GeplantDienst;
  private instructionsOrdner: string;

  constructor(db: Datenbank, chat: ChatDienst, geplant: GeplantDienst, instructionsOrdner: string) {
    this.db = db;
    this.chat = chat;
    this.geplant = geplant;
    this.instructionsOrdner = instructionsOrdner;
    chat.ergaenze(this);
  }

  zusatzWerkzeuge(aufgabe: AufgabeIntern, gateway?: ToolGateway): PlattformTool[] {
    if (!gateway || !istEinrichterChat(aufgabe)) return [];
    return erstelleEinrichtungsWerkzeuge({ db: this.db, instructionsOrdner: this.instructionsOrdner, gateway, chat: this.chat, geplant: this.geplant });
  }
}

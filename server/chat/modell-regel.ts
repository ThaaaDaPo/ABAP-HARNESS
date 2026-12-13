// Welches Modell ein Lauf benutzt (E-115):
// - Im Chat gilt die Wahl unter dem Eingabefeld (Modell, Thinking Effort, Context Window). Die zuletzt
//   gewählte wird zur Vorgabe für neue Chats – bis David sie wieder ändert. Läufe geplanter Aufgaben
//   haben die Wahl der geplanten Aufgabe als ihre eigene; sie gilt wie die eines Chats.
// - Das Modell des Agenten gilt nur, wenn er beauftragt wird: von einem anderen Agenten (Orchestrator
//   im Chat oder Workflow, Sprachassistent) oder von einem Workflow.
import type { Agent, ModellWahl } from "../../gemeinsam/typen.ts";
import type { AufgabeIntern } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";

/** Woher die Nachricht eines Laufs kommt. "sprache": vom Sprachassistenten an den Agenten des Chats übergeben */
export type LaufQuelle = "" | "sprache";

const schluessel = "chat_modellwahl";
const automatisch: ModellWahl = { modell: "", denkaufwand: "", kontext: "standard" };

/** Die zuletzt im Chat gewählte Einstellung. Null, wenn David noch nie eine gewählt hat. */
export function letzteChatWahl(db: Datenbank): ModellWahl | null {
  const zeile = db.prepare(`SELECT wert FROM app_einstellungen WHERE schluessel = ?`).get(schluessel) as { wert: string } | undefined;
  return zeile ? { ...automatisch, ...JSON.parse(zeile.wert) } : null;
}

export function merkeChatWahl(db: Datenbank, wahl: ModellWahl): void {
  db.prepare(`INSERT INTO app_einstellungen (schluessel, wert) VALUES (?, ?) ON CONFLICT (schluessel) DO UPDATE SET wert = excluded.wert`).run(
    schluessel,
    JSON.stringify(wahl),
  );
}

/** Wird der Agent hier beauftragt (statt dass David direkt mit ihm chattet)? */
export function istBeauftragt(aufgabe: AufgabeIntern, quelle: LaufQuelle): boolean {
  const eigeneWahl = aufgabe.herkunft === "chat" || aufgabe.herkunft === "geplant";
  return !eigeneWahl || aufgabe.workflowLauf !== null || quelle === "sprache";
}

/** Die Wahl für diesen Lauf und ob sie vom Agenten stammt (steht dann sichtbar unter der Antwort). */
export function wahlFuerLauf(aufgabe: AufgabeIntern, agent: Agent, quelle: LaufQuelle): { wahl: ModellWahl; vomAgenten: boolean } {
  const vomAgenten = istBeauftragt(aufgabe, quelle);
  const wahl = vomAgenten ? agent.modellWahl : aufgabe.modellWahl;
  // Automatische Auswahl: Feineinstellungen hängen am Modell und gelten dann nicht
  return { wahl: wahl.modell ? wahl : automatisch, vomAgenten };
}

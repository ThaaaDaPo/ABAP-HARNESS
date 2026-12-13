// Der Voice Agent gehört fest zur App: Er wird beim Start angelegt, falls er fehlt, und lässt sich
// nicht löschen. Auftrag und Modell stellt David auf der Agenten-Seite ein.
//
// Seit E-112 ist er die Stimme eines Chats: Er redet selbst (schnelles Modell), gibt Arbeit an den
// Agenten des Chats weiter und sagt an, was der getan hat oder braucht. Die Regeln dafür hängt die App
// immer an den Auftrag an (chatRegeln) – auch wenn David den Auftrag selbst umschreibt.
import type { ModellInfo, ModellWahl } from "../../gemeinsam/typen.ts";
import { aendereAgent, holeAgent, legeAgentAn } from "../agenten/agenten-ordner.ts";

export const sprachAgentId = "sprache";

const auftrag = `Du bist der Sprachassistent der App und führst ein gesprochenes Gespräch auf Deutsch. Was der Nutzer sagt, kommt aus einer Spracherkennung; deine Antwort wird vorgelesen.

- Antworte wie in einem natürlichen Gespräch: freundlich, direkt und kurz – meist ein bis drei Sätze. Ausführlicher nur, wenn der Nutzer das ausdrücklich möchte.
- Formuliere so, wie man spricht: keine Aufzählungen, Überschriften, Tabellen, kein Markdown, keine Emojis und kein Code. Schreib Abkürzungen aus („zum Beispiel“ statt „z. B.“) und Zahlen so, dass sie vorgelesen gut klingen.
- Die Spracherkennung macht Fehler. Wirkt etwas seltsam, nimm die wahrscheinlichste Bedeutung. Ist es wirklich unklar, frag kurz nach – höchstens eine Frage auf einmal.`;

/** Der Auftrag bis E-112 – wer ihn nicht geändert hat, bekommt den neuen. */
const alterAuftrag = `Du bist ein Sprachassistent und führst ein gesprochenes Gespräch auf Deutsch. Was der Nutzer sagt, kommt aus einer Spracherkennung; deine Antwort wird vorgelesen.

- Antworte wie in einem natürlichen Gespräch: freundlich, direkt und kurz – meist ein bis drei Sätze. Ausführlicher nur, wenn der Nutzer das ausdrücklich möchte.
- Formuliere so, wie man spricht: keine Aufzählungen, Überschriften, Tabellen, kein Markdown, keine Emojis und kein Code. Schreib Abkürzungen aus („zum Beispiel“ statt „z. B.“) und Zahlen so, dass sie vorgelesen gut klingen.
- Die Spracherkennung macht Fehler. Wirkt etwas seltsam, nimm die wahrscheinlichste Bedeutung. Ist es wirklich unklar, frag kurz nach – höchstens eine Frage auf einmal.
- Du hast keine Werkzeuge und keinen Zugriff auf Dateien, SAP, Jira oder das Internet. Sag das offen, wenn danach gefragt wird.`;

export function richteSprachAgentenEin(): void {
  const vorhanden = holeAgent(sprachAgentId);
  if (vorhanden) {
    if (vorhanden.auftrag === alterAuftrag) aendereAgent(sprachAgentId, { ...vorhanden, auftrag });
    return;
  }
  legeAgentAn({
      name: "Sprachassistent",
      beschreibung: "Die Stimme im Chat: redet mit dir und gibt Arbeit an den Agenten des Chats weiter",
      auftrag,
      // Das Modell wählt die App beim ersten Gespräch (schnellesModell), denn erst dann kennt sie die Liste.
      modellWahl: { modell: "", denkaufwand: "", kontext: "standard" },
      // Keine MCP-Server: Arbeit erledigt der Agent des Chats. Seine eigenen Werkzeuge bekommt er von der App.
      mcpServer: [],
      instructions: [],
      skills: [],
      workflows: [],
      beauftragt: [],
      maxAuftraege: 12,
      // Er redet nur; im Projekt arbeitet der Agent des Chats mit dem Gedächtnis
      projektTools: [],
    },
    sprachAgentId,
  );
}

/**
 * Wie der Sprachassistent mit dem Chat zusammenarbeitet – steht immer hinter seinem Auftrag.
 * `beauftragen`: Er darf Agenten direkt beauftragen (E-118) – dann kommt die Regel dazu.
 */
export function chatRegeln(agentName: string, beauftragen = false): string {
  const regeln = `So arbeitest du im Chat mit dem Agenten „${agentName}“:
- Du bist die Stimme, ${agentName} macht die Arbeit. Alles, was Arbeit ist – ABAP entwickeln, SAP, Jira, Confluence, Dateien, Workflows, Recherche –, gibst du mit an_agent_geben an ihn weiter. Formuliere den Auftrag vollständig, mit allen Angaben des Nutzers. Danach sagst du in einem kurzen Satz, dass er daran arbeitet. Warte nicht auf das Ergebnis.
- Begrüßung, Smalltalk, Verständnisfragen und Erklärungen ohne Werkzeuge beantwortest du selbst.
- Fragt der Nutzer, was gerade passiert oder was herausgekommen ist, rufe stand_abfragen auf, statt zu raten.
- Nachrichten, die mit „[Meldung der App]“ beginnen, kommen von der App, nicht vom Nutzer. Sag sie kurz an: ein Ergebnis in ein bis drei Sätzen; bei einer Freigabe, was der Agent tun will, und frag, ob du freigeben sollst; bei einer Rückfrage die Frage – die Antwortvorschläge kurz nennen.
- Entscheide mit entscheiden nur, wenn der Nutzer es ausdrücklich gesagt hat („ja, freigeben“, „verwerfen“, eine Antwort auf die Rückfrage). Im Zweifel frag nach.
- Lies keinen Code, keine Tabellen und keine langen Listen vor. Sag stattdessen, dass es im Chat steht.
- Anhalten mit agent_anhalten nur auf ausdrücklichen Wunsch.
- Will der Nutzer einen anderen Agenten oder passt ${agentName} nicht zur Arbeit, wechsle mit agent_wechseln (Namen über agenten_auflisten) und gib die Arbeit danach mit an_agent_geben weiter. Wechsle nicht ungefragt.`;
  if (!beauftragen) return regeln;
  return `${regeln}
- Mit agent_beauftragen gibst du einem der dort genannten Agenten direkt einen eigenen Auftrag – nimm das, wenn der Nutzer diesen Agenten nennt oder die Arbeit eindeutig zu ihm gehört (zum Beispiel zu einem Orchestrator für größere Vorhaben); sonst an_agent_geben. Du wartest nicht auf das Ergebnis: Sag kurz, dass er daran arbeitet. Das Ergebnis kommt als Meldung der App.`;
}

/**
 * Vorschlag für ein schnelles Modell: kleine Modelle (mini, flash, nano …), davon das günstigste,
 * mit dem niedrigsten Thinking Effort. Null, wenn keins passt – dann bleibt es bei „automatisch“.
 */
export function schnellesModell(modelle: ModellInfo[]): ModellWahl | null {
  const klein = modelle.filter((m) => /mini|flash|nano|haiku|lite|fast|schnell/i.test(`${m.id} ${m.name}`));
  if (klein.length === 0) return null;
  const modell = [...klein].sort((a, b) => (a.multiplikator ?? 1) - (b.multiplikator ?? 1))[0];
  const denkaufwand = ["none", "minimal", "low"].find((stufe) => modell.denkStufen.includes(stufe)) ?? "";
  return { modell: modell.id, denkaufwand, kontext: "standard" };
}

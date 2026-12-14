// Übersetzt die Ereignisse des Copilot SDK in die Ereignisse der App.
// Das SDK kennt über hundert Ereignisarten; die App braucht nur wenige davon.
// Ein SDK-Ereignis kann mehrere Ereignisse der App ergeben (assistant.usage: Modell und Verbrauch).
import type { SessionEvent } from "@github/copilot-sdk";
import type { Ereignis } from "../../../gemeinsam/typen.ts";

export function uebersetze(ereignis: SessionEvent): Ereignis[] {
  switch (ereignis.type) {
    case "assistant.message_delta":
      // Unteragenten (parentToolCallId gesetzt) blenden wir aus, sonst mischt sich ihr Text ein.
      if (ereignis.data.parentToolCallId) return [];
      return [{ art: "agent_schreibt", textTeil: ereignis.data.deltaContent }];

    // Denken des Modells (Reasoning): live Stück für Stück, am Ende der ganze Gedankengang zum Speichern.
    // Wie beim Text blenden wir Unteragenten aus (agentId gesetzt).
    case "assistant.reasoning_delta":
      if (ereignis.agentId || !ereignis.data.deltaContent) return [];
      return [{ art: "agent_denkt", textTeil: ereignis.data.deltaContent }];

    case "assistant.reasoning":
      if (ereignis.agentId || !ereignis.data.content.trim()) return [];
      return [{ art: "gedanke", text: ereignis.data.content }];

    // Ein kurzer Satz, was der Agent gerade vorhat – für die Zeile „aktuelle Aktion“ im Chat
    case "assistant.intent":
      if (ereignis.agentId || !ereignis.data.intent.trim()) return [];
      return [{ art: "absicht", text: ereignis.data.intent }];

    case "assistant.message":
      if (ereignis.data.parentToolCallId || !ereignis.data.content.trim()) return [];
      return [{ art: "agent_nachricht", text: ereignis.data.content }];

    case "tool.execution_start":
      return [
        {
          art: "tool_start",
          aufrufId: ereignis.data.toolCallId,
          toolName: ereignis.data.toolName,
          argumente: ereignis.data.arguments ?? null,
        },
      ];

    case "tool.execution_complete":
      return [
        {
          art: "tool_ende",
          aufrufId: ereignis.data.toolCallId,
          erfolgreich: ereignis.data.success,
          ergebnis: ereignis.data.result?.content ?? ereignis.data.error?.message ?? "",
        },
      ];

    // Nach jedem Modellaufruf: welches Modell geantwortet hat (wichtig bei automatischer Auswahl)
    // und was der Aufruf verbraucht hat. Verbrauch zählt auch bei Unteragenten – er kostet ja.
    case "assistant.usage": {
      const daten = ereignis.data;
      const verbrauch: Ereignis = {
        art: "verbrauch",
        modell: daten.model,
        eingabeTokens: daten.inputTokens ?? 0,
        ausgabeTokens: daten.outputTokens ?? 0,
        cacheTokens: daten.cacheReadTokens ?? 0,
        nanoAiu: daten.copilotUsage?.totalNanoAiu ?? null,
        kostenfaktor: daten.cost ?? null,
      };
      if (daten.parentToolCallId) return [verbrauch];
      return [{ art: "modell", modell: daten.model }, verbrauch];
    }

    // Den Titel des Gesprächs erzeugt die Copilot-Laufzeit selbst (eigener kurzer Modellaufruf, wie im
    // Copilot von Eclipse und VS Code). Die App übernimmt ihn als Titel des Chats.
    case "session.title_changed":
      return ereignis.data.title.trim() ? [{ art: "titel", titel: ereignis.data.title }] : [];

    // Füllstand des Context Windows – rechts in der Chat-Spalte
    case "session.usage_info":
      return [{ art: "kontext", aktuell: ereignis.data.currentTokens, grenze: ereignis.data.tokenLimit }];

    case "session.error":
      return [{ art: "fehler", meldung: ereignis.data.message }];

    default:
      return [];
  }
}

// Agent des Chats, unten in der Leiste unter dem Eingabefeld – neben Modell, Thinking Effort und Context
// Window. Wechselbar im laufenden Chat (E-56); gilt ab der nächsten Nachricht.
import type { Agent } from "../../../gemeinsam/typen.ts";
import { Zeichen } from "../Zeichen.tsx";

interface Eigenschaften {
  agenten: Agent[];
  agentId: string;
  waehle: (agentId: string) => void;
  agentArbeitet: boolean;
}

export function AgentWahl({ agenten, agentId, waehle, agentArbeitet }: Eigenschaften) {
  return (
    <label className="leiste-wahl agent-wahl-unten" title={`Agent dieses Chats${agentArbeitet ? " – gilt ab der nächsten Nachricht" : ""}`}>
      <Zeichen name="agent" groesse={13} />
      <select value={agentId} onChange={(e) => waehle(e.target.value)} aria-label="Agent">
        {/* Fehlt der Agent (gelöscht), arbeitet der Standard-Agent – trotzdem nichts Falsches anzeigen */}
        {!agenten.some((a) => a.id === agentId) && <option value={agentId}>{agentId}</option>}
        {agenten.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <Zeichen name="pfeil" groesse={11} />
    </label>
  );
}

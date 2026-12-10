// Agent des Chats, unten in der Leiste unter dem Eingabefeld – neben Modell, Thinking Effort und Context
// Window. Wechselbar im laufenden Chat (E-56); gilt ab der nächsten Nachricht.
import type { Agent } from "../../../gemeinsam/typen.ts";
import { Auswahl } from "../Auswahl.tsx";
import { Zeichen } from "../Zeichen.tsx";

interface Eigenschaften {
  agenten: Agent[];
  agentId: string;
  waehle: (agentId: string) => void;
  agentArbeitet: boolean;
}

export function AgentWahl({ agenten, agentId, waehle, agentArbeitet }: Eigenschaften) {
  const eintraege = agenten.map((a) => ({ wert: a.id, text: a.name }));
  // Fehlt der Agent (gelöscht), arbeitet der Standard-Agent – trotzdem nichts Falsches anzeigen
  if (!agenten.some((a) => a.id === agentId)) eintraege.unshift({ wert: agentId, text: agentId });
  return (
    <Auswahl
      klasse="agent-wahl-unten"
      wert={agentId}
      eintraege={eintraege}
      waehle={waehle}
      bezeichnung="Agent"
      titel={`Agent dieses Chats${agentArbeitet ? " – gilt ab der nächsten Nachricht" : ""}`}
      vorne={<Zeichen name="agent" groesse={13} />}
    />
  );
}

// Agent: welcher vorhandene Agent, welche Aufgabe, welches Ergebnis, einmal oder je Element.
import type { AgentKonfiguration, KnotenVon } from "../../../../gemeinsam/workflow/typen.ts";
import { useBuilder } from "../BuilderKontext.tsx";
import { ErgebnisKonfig, StapelKonfig } from "./gemeinsam.tsx";

export function AgentKonfig({ knoten, setze }: { knoten: KnotenVon<"agent">; setze: (k: AgentKonfiguration) => void }) {
  const { umgebung } = useBuilder();
  const c = knoten.konfiguration;
  const aendere = (neu: Partial<AgentKonfiguration>) => setze({ ...c, ...neu });
  const gewaehlt = umgebung.agenten.find((a) => a.id === c.agentId);
  return (
    <>
      <label>
        Agent
        <select value={c.agentId} onChange={(e) => aendere({ agentId: e.target.value })}>
          {!gewaehlt && <option value={c.agentId}>{c.agentId ? `${c.agentId} (gibt es nicht)` : "– bitte wählen –"}</option>}
          {umgebung.agenten.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        {gewaehlt?.beschreibung && <span className="hinweis">{gewaehlt.beschreibung}</span>}
        <span className="hinweis">Er arbeitet mit seinen eigenen Tools, Skills, Instructions, Regeln und seinem Modell.</span>
      </label>
      <label>
        Aufgabe
        <textarea rows={6} value={c.aufgabe} placeholder="Was soll der Agent in diesem Workflow tun?" onChange={(e) => aendere({ aufgabe: e.target.value })} />
        <span className="hinweis">Die Eingaben und die Ergebnisse aller Bausteine davor bekommt er automatisch dazu.</span>
      </label>
      <ErgebnisKonfig ergebnis={c.ergebnis} setze={(ergebnis) => aendere({ ergebnis })} />
      <StapelKonfig knoten={knoten} setze={(stapel) => aendere({ stapel })} />
    </>
  );
}

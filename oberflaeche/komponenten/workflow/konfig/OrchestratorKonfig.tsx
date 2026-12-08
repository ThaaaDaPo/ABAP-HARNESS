// Orchestrator: welcher Orchestrator-Agent, Ziel, Anforderungen, erwartetes Ergebnis. Wen er beauftragen
// darf, sein Modell und die Höchstzahl der Aufträge stehen beim Agenten (Agenten-Seite) – so ist er im
// Chat und im Workflow derselbe. Die Reihenfolge entscheidet er selbst.
import type { KnotenVon, OrchestratorKonfiguration } from "../../../../gemeinsam/workflow/typen.ts";
import { useBuilder } from "../BuilderKontext.tsx";
import { ErgebnisKonfig, StapelKonfig } from "./gemeinsam.tsx";

export function OrchestratorKonfig({ knoten, setze }: { knoten: KnotenVon<"orchestrator">; setze: (k: OrchestratorKonfiguration) => void }) {
  const { umgebung } = useBuilder();
  const c = knoten.konfiguration;
  const aendere = (neu: Partial<OrchestratorKonfiguration>) => setze({ ...c, ...neu });
  const orchestratoren = umgebung.agenten.filter((a) => a.beauftragt.length > 0);
  const gewaehlt = umgebung.agenten.find((a) => a.id === c.agentId);
  const nameVon = (id: string) => umgebung.agenten.find((a) => a.id === id)?.name ?? `${id} (gibt es nicht)`;
  return (
    <>
      <label>
        Orchestrator-Agent
        <select value={c.agentId} onChange={(e) => aendere({ agentId: e.target.value })}>
          {!orchestratoren.some((a) => a.id === c.agentId) && (
            <option value={c.agentId}>{!c.agentId ? "– bitte wählen –" : gewaehlt ? `${gewaehlt.name} (darf niemanden beauftragen)` : `${c.agentId} (gibt es nicht)`}</option>
          )}
          {orchestratoren.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        {orchestratoren.length === 0 && (
          <span className="hinweis">Noch kein Agent darf andere beauftragen. Auf der Agenten-Seite unter „Darf beauftragen“ Agenten anhaken.</span>
        )}
      </label>
      {gewaehlt && gewaehlt.beauftragt.length > 0 && (
        <div className="feld">
          <span className="feld-titel">Er darf beauftragen</span>
          <div className="agenten-marken">
            {gewaehlt.beauftragt.map((id) => (
              <span key={id} className="agent-marke">
                {nameVon(id)}
              </span>
            ))}
          </div>
          <span className="hinweis">
            Höchstens {gewaehlt.maxAuftraege} Aufträge je Ausführung. Ändern auf der Agenten-Seite. Er entscheidet selbst, wen er wann beauftragt;
            jeder Agent arbeitet mit seinen eigenen Tools und Regeln.
          </span>
        </div>
      )}
      <label>
        Ziel
        <textarea rows={5} value={c.ziel} placeholder="Was soll am Ende erreicht sein?" onChange={(e) => aendere({ ziel: e.target.value })} />
      </label>
      <label>
        Anforderungen (optional)
        <textarea rows={3} value={c.anforderungen} placeholder="Qualitätskriterien, Grenzen, was geprüft werden soll" onChange={(e) => aendere({ anforderungen: e.target.value })} />
      </label>
      <ErgebnisKonfig ergebnis={c.ergebnis} setze={(ergebnis) => aendere({ ergebnis })} />
      <span className="hinweis">Gegen Endlosschleifen: die Höchstzahl der Aufträge beim Agenten, dazu Credit-Limit und Höchstdauer des Workflows.</span>
      <StapelKonfig knoten={knoten} setze={(stapel) => aendere({ stapel })} />
    </>
  );
}

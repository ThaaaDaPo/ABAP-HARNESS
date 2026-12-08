// Ein Baustein auf der Fläche: Typ, Name, Kurzfassung der Konfiguration, Prüfstatus und im Lauf der
// Ausführungsstatus. Beim Orchestrator zeigen kleine Marken live, welche Agenten er gerade beauftragt
// hat. Konfiguriert wird im Eigenschaften-Panel, nicht hier.
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { Befund, Knoten } from "../../../../gemeinsam/workflow/typen.ts";
import { schrittStatusText, type AnzeigeStatus } from "../texte.ts";

export interface KnotenDaten extends Record<string, unknown> {
  knoten: Knoten;
  typTitel: string;
  zusammenfassung: string;
  befunde: Befund[];
  status?: AnzeigeStatus;
  statusText?: string;
  /** Orchestrator im Lauf: beauftragte Agenten mit ihrem letzten Status */
  agenten?: { name: string; status: AnzeigeStatus; anzahl: number }[];
  nurLesen: boolean;
}

export type FlussKnoten = Node<KnotenDaten, "baustein">;

function Pruefzeichen({ befunde }: { befunde: Befund[] }) {
  if (befunde.length === 0) return null;
  const fehler = befunde.some((b) => b.schwere === "fehler");
  return (
    <span className={`pruef-zeichen ${fehler ? "fehler" : "warnung"}`} title={befunde.map((b) => b.text).join("\n")}>
      {fehler ? "!" : "?"} {befunde.length}
    </span>
  );
}

export function KnotenKarte({ data, selected }: NodeProps<FlussKnoten>) {
  const { knoten } = data;
  return (
    <div className={`knoten-karte typ-${knoten.typ}${selected ? " gewaehlt" : ""}${data.status ? ` status-${data.status}` : ""}`}>
      {knoten.typ !== "start" && <Handle type="target" position={Position.Left} isConnectable={!data.nurLesen} />}
      <div className="knoten-kopf">
        <span className="knoten-typ">{data.typTitel}</span>
        <Pruefzeichen befunde={data.befunde} />
        {data.status && (
          <span className={`knoten-status ${data.status}`} title={schrittStatusText[data.status]}>
            {data.statusText ?? schrittStatusText[data.status]}
          </span>
        )}
      </div>
      <div className="knoten-name">{knoten.name}</div>
      <div className="knoten-zusammenfassung">{data.zusammenfassung}</div>
      {data.agenten && data.agenten.length > 0 && (
        <div className="agenten-marken">
          {data.agenten.map((a) => (
            <span key={a.name} className={`agent-marke ${a.status}`} title={`${a.name}: ${a.anzahl} Auftrag/Aufträge, zuletzt ${schrittStatusText[a.status]}`}>
              {a.name}
              {a.anzahl > 1 && ` ×${a.anzahl}`}
            </span>
          ))}
        </div>
      )}
      {knoten.typ !== "output" && <Handle type="source" position={Position.Right} isConnectable={!data.nurLesen} />}
    </div>
  );
}

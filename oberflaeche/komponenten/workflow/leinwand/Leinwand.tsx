// Die Fläche des Builders (React Flow): Bausteine frei verschieben, verbinden, zoomen. Die Wahrheit ist
// die Workflow-Definition – die Fläche zeigt sie nur an und meldet Änderungen zurück. Ohne `aendere`
// ist sie nur zum Ansehen da (Lauf-Ansicht).
import { Background, Controls, ReactFlow, useReactFlow, type Connection, type Edge, type EdgeChangeset, type NodeChangeset } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { bausteine, zusammenfassung } from "../../../../gemeinsam/workflow/bausteine.ts";
import { neueKantenId, verbindungsProblem } from "../../../../gemeinsam/workflow/graph.ts";
import type { Befund, BuilderUmgebung, KnotenTyp, WorkflowDefinition } from "../../../../gemeinsam/workflow/typen.ts";
import type { AnzeigeStatus } from "../texte.ts";
import { KnotenKarte, type FlussKnoten, type KnotenDaten } from "./KnotenKarte.tsx";

const knotenTypen = { baustein: KnotenKarte };

/** Wie der Katalog per Drag-and-drop einen Baustein übergibt */
export const ziehFormat = "application/x-workflow-baustein";

export interface LaufStatusAnzeige {
  status: AnzeigeStatus;
  text?: string;
  agenten?: KnotenDaten["agenten"];
}

interface Eigenschaften {
  definition: WorkflowDefinition;
  umgebung: BuilderUmgebung;
  befunde: Befund[];
  status?: Map<string, LaufStatusAnzeige>;
  auswahl: string | null;
  waehle: (id: string | null) => void;
  aendere?: (aenderung: (d: WorkflowDefinition) => WorkflowDefinition) => void;
  /** Baustein aus dem Katalog an einer Stelle (Flächen-Koordinaten) ablegen */
  legeAb?: (typ: KnotenTyp, punkt: { x: number; y: number }) => void;
  melde?: (text: string) => void;
}

export function Leinwand({ definition, umgebung, befunde, status, auswahl, waehle, aendere, legeAb, melde }: Eigenschaften) {
  const { screenToFlowPosition, fitView } = useReactFlow();
  const nurLesen = !aendere;
  // Gemessene Größen: React Flow braucht sie in den Knoten, sonst blendet es sie aus
  const [masse, setMasse] = useState<Record<string, { width: number; height: number }>>({});
  const [kantenAuswahl, setKantenAuswahl] = useState<string | null>(null);
  // Kommt ein Baustein dazu, die Ansicht so anpassen, dass er zu sehen ist
  const anzahl = useRef(definition.knoten.length);
  useEffect(() => {
    if (definition.knoten.length > anzahl.current) setTimeout(() => void fitView({ padding: 0.2, maxZoom: 1.1, duration: 250 }), 50);
    anzahl.current = definition.knoten.length;
  }, [definition.knoten.length, fitView]);

  const knoten = useMemo<FlussKnoten[]>(
    () =>
      definition.knoten.map((k): FlussKnoten => {
        const anzeige = status?.get(k.id);
        return {
          id: k.id,
          type: "baustein",
          position: k.position,
          data: {
            knoten: k,
            typTitel: bausteine[k.typ].titel,
            zusammenfassung: zusammenfassung(k, definition, umgebung),
            befunde: befunde.filter((b) => b.knoten === k.id),
            ...(anzeige ? { status: anzeige.status, statusText: anzeige.text, agenten: anzeige.agenten } : status ? { status: "bereit" as const } : {}),
            nurLesen,
          },
          selected: k.id === auswahl,
          deletable: !nurLesen && k.typ !== "start",
          draggable: !nurLesen,
          ...(masse[k.id] ? { measured: masse[k.id] } : {}),
        };
      }),
    [definition, umgebung, befunde, status, auswahl, masse, nurLesen],
  );

  const kanten = useMemo<Edge[]>(
    () =>
      definition.kanten.map((k) => {
        const ziel = status?.get(k.nach)?.status;
        return {
          id: k.id,
          source: k.von,
          target: k.nach,
          className: status ? (ziel && ziel !== "bereit" ? "kante-gelaufen" : "kante-nicht") : undefined,
          animated: ziel === "laeuft" || ziel === "wartet",
          selected: k.id === kantenAuswahl,
          deletable: !nurLesen,
        };
      }),
    [definition.kanten, status, kantenAuswahl, nurLesen],
  );

  const aenderungenDerKnoten = (changes: NodeChangeset<FlussKnoten>) => {
    const neueMasse: Record<string, { width: number; height: number }> = {};
    const positionen = new Map<string, { x: number; y: number }>();
    const weg: string[] = [];
    for (const c of changes.toArray()) {
      if (c.type === "dimensions" && c.dimensions) neueMasse[c.id] = c.dimensions;
      if (c.type === "position" && c.position) positionen.set(c.id, c.position);
      if (c.type === "remove") weg.push(c.id);
    }
    if (Object.keys(neueMasse).length > 0) setMasse((alt) => ({ ...alt, ...neueMasse }));
    if (!aendere || (positionen.size === 0 && weg.length === 0)) return;
    aendere((d) => {
      const loeschen = new Set(weg.filter((id) => d.knoten.find((k) => k.id === id)?.typ !== "start"));
      return {
        ...d,
        knoten: d.knoten
          .filter((k) => !loeschen.has(k.id))
          .map((k) => {
            const position = positionen.get(k.id);
            return position ? { ...k, position: { x: Math.round(position.x), y: Math.round(position.y) } } : k;
          }),
        kanten: d.kanten.filter((k) => !loeschen.has(k.von) && !loeschen.has(k.nach)),
      };
    });
    if (weg.includes(auswahl ?? "")) waehle(null);
  };

  const aenderungenDerKanten = (changes: EdgeChangeset<Edge>) => {
    const weg = changes.toArray().flatMap((c) => (c.type === "remove" ? [c.id] : []));
    if (weg.length > 0 && aendere) aendere((d) => ({ ...d, kanten: d.kanten.filter((k) => !weg.includes(k.id)) }));
  };

  const verbinde = (c: Connection) => {
    if (!aendere) return;
    const problem = verbindungsProblem(definition, c.source, c.target);
    if (problem) return melde?.(problem);
    aendere((d) => ({ ...d, kanten: [...d.kanten, { id: neueKantenId(d), von: c.source, nach: c.target }] }));
  };

  const ablegen = (e: DragEvent) => {
    const typ = e.dataTransfer.getData(ziehFormat) as KnotenTyp;
    if (!typ || !legeAb) return;
    e.preventDefault();
    legeAb(typ, screenToFlowPosition({ x: e.clientX, y: e.clientY }));
  };

  return (
    <div className="leinwand" onDragOver={(e) => e.dataTransfer.types.includes(ziehFormat) && e.preventDefault()} onDrop={ablegen}>
      <ReactFlow<FlussKnoten, Edge>
        nodes={knoten}
        edges={kanten}
        nodeTypes={knotenTypen}
        onNodesChange={aenderungenDerKnoten}
        onEdgesChange={aenderungenDerKanten}
        onConnect={verbinde}
        isValidConnection={(c) => !nurLesen && verbindungsProblem(definition, c.source, c.target) === null}
        onNodeClick={(_e, n) => {
          setKantenAuswahl(null);
          waehle(n.id);
        }}
        onEdgeClick={(_e, kante) => !nurLesen && setKantenAuswahl(kante.id)}
        onPaneClick={() => {
          setKantenAuswahl(null);
          waehle(null);
        }}
        nodesConnectable={!nurLesen}
        deleteKeyCode={nurLesen ? null : ["Delete", "Backspace"]}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1.2 }}
        minZoom={0.2}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

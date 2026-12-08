// Der Workflow als Graph: Reihenfolge, Vorgänger, Erreichbarkeit. Die Position auf der Fläche spielt
// nirgends eine Rolle – nur die Verbindungen und, bei Gleichstand, die Reihenfolge in der Datei.
import type { Kante, Knoten, WorkflowDefinition } from "./typen.ts";

type Graph = Pick<WorkflowDefinition, "knoten" | "kanten">;

export function knotenMitId(graph: Graph, id: string): Knoten | undefined {
  return graph.knoten.find((k) => k.id === id);
}

export const eingehend = (graph: Graph, id: string): Kante[] => graph.kanten.filter((k) => k.nach === id);
export const ausgehend = (graph: Graph, id: string): Kante[] => graph.kanten.filter((k) => k.von === id);

/**
 * Ausführungsreihenfolge (Kahn): Ein Baustein kommt dran, wenn alle Vorgänger durch sind. Bei
 * Gleichstand entscheidet die Reihenfolge in der Datei. Bausteine in einem Kreis stehen in `zyklus`.
 */
export function reihenfolge(graph: Graph): { reihenfolge: Knoten[]; zyklus: Knoten[] } {
  const offen = new Map(graph.knoten.map((k) => [k.id, 0]));
  for (const kante of graph.kanten) if (offen.has(kante.nach) && offen.has(kante.von)) offen.set(kante.nach, offen.get(kante.nach)! + 1);
  const ergebnis: Knoten[] = [];
  const fertig = new Set<string>();
  for (;;) {
    const naechster = graph.knoten.find((k) => !fertig.has(k.id) && offen.get(k.id) === 0);
    if (!naechster) break;
    fertig.add(naechster.id);
    ergebnis.push(naechster);
    for (const kante of ausgehend(graph, naechster.id)) if (offen.has(kante.nach)) offen.set(kante.nach, offen.get(kante.nach)! - 1);
  }
  return { reihenfolge: ergebnis, zyklus: graph.knoten.filter((k) => !fertig.has(k.id)) };
}

/** Alle Bausteine vor diesem (transitiv über eingehende Verbindungen), in Ausführungsreihenfolge. */
export function vorgaenger(graph: Graph, id: string): Knoten[] {
  const menge = new Set<string>();
  const offen = [id];
  while (offen.length > 0) {
    const aktuell = offen.pop()!;
    for (const kante of eingehend(graph, aktuell)) {
      if (!menge.has(kante.von)) {
        menge.add(kante.von);
        offen.push(kante.von);
      }
    }
  }
  menge.delete(id);
  return reihenfolge(graph).reihenfolge.filter((k) => menge.has(k.id));
}

/** Kennungen aller Bausteine hinter diesem (transitiv über ausgehende Verbindungen) – ohne ihn selbst. */
export function nachfolger(graph: Graph, id: string): Set<string> {
  const menge = new Set<string>();
  const offen = [id];
  while (offen.length > 0) {
    for (const kante of ausgehend(graph, offen.pop()!)) {
      if (!menge.has(kante.nach)) {
        menge.add(kante.nach);
        offen.push(kante.nach);
      }
    }
  }
  menge.delete(id);
  return menge;
}

/** Bausteine, die vom Start aus erreichbar sind. */
export function erreichbarVomStart(graph: Graph): Set<string> {
  const start = graph.knoten.find((k) => k.typ === "start");
  const erreicht = new Set<string>();
  const offen = start ? [start.id] : [];
  while (offen.length > 0) {
    const aktuell = offen.pop()!;
    if (erreicht.has(aktuell)) continue;
    erreicht.add(aktuell);
    for (const kante of ausgehend(graph, aktuell)) offen.push(kante.nach);
  }
  return erreicht;
}

/** Neue, im Workflow eindeutige Kennung, z. B. "agent3". */
export function neueKnotenId(graph: Graph, basis: string): string {
  const vorhanden = new Set(graph.knoten.map((k) => k.id));
  for (let i = 1; ; i++) if (!vorhanden.has(`${basis}${i}`)) return `${basis}${i}`;
}

export function neueKantenId(graph: Graph): string {
  const vorhanden = new Set(graph.kanten.map((k) => k.id));
  for (let i = 1; ; i++) if (!vorhanden.has(`v${i}`)) return `v${i}`;
}

/** Grund, warum die Verbindung nicht geht – oder null. Für Builder und Prüfung. */
export function verbindungsProblem(graph: Graph, von: string, nach: string): string | null {
  const a = knotenMitId(graph, von);
  const b = knotenMitId(graph, nach);
  if (!a || !b) return "Unbekannter Baustein.";
  if (von === nach) return "Ein Baustein kann sich nicht selbst folgen.";
  if (a.typ === "output") return "Nach einem Output kommt nichts mehr.";
  if (b.typ === "start") return "Der Start hat keinen Eingang.";
  if (graph.kanten.some((k) => k.von === von && k.nach === nach)) return "Die Verbindung gibt es schon.";
  const probe = { knoten: graph.knoten, kanten: [...graph.kanten, { id: "probe", von, nach }] };
  if (reihenfolge(probe).zyklus.length > 0) return "Das würde einen Kreis ergeben. Wiederholungen organisiert der Orchestrator, Listen die Stapelverarbeitung.";
  return null;
}

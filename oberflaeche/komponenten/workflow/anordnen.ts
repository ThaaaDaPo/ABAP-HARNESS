// „Aufräumen“: ordnet die Bausteine von links nach rechts in Spalten an – Spalte = längste Kette vom
// Start. Bewusst einfach (kein Layout-Paket); die Ausführung hängt ohnehin nicht von der Position ab.
import { eingehend, reihenfolge } from "../../../gemeinsam/workflow/graph.ts";
import type { Knoten, WorkflowDefinition } from "../../../gemeinsam/workflow/typen.ts";

const spaltenBreite = 300;
const zeilenHoehe = 130;

export function ordneAn(definition: WorkflowDefinition): WorkflowDefinition {
  const { reihenfolge: liste, zyklus } = reihenfolge(definition);
  const spalte = new Map<string, number>();
  for (const k of [...liste, ...zyklus]) {
    const vorher = eingehend(definition, k.id).map((kante) => spalte.get(kante.von) ?? 0);
    spalte.set(k.id, vorher.length > 0 ? Math.max(...vorher) + 1 : 0);
  }
  const belegt = new Map<number, number>();
  const neu = (k: Knoten): Knoten => {
    const nr = spalte.get(k.id) ?? 0;
    const zeile = belegt.get(nr) ?? 0;
    belegt.set(nr, zeile + 1);
    return { ...k, position: { x: nr * spaltenBreite, y: zeile * zeilenHoehe } };
  };
  return { ...definition, knoten: definition.knoten.map(neu) };
}

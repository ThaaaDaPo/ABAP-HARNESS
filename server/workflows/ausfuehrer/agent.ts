// Baustein „Agent“: Ein vorhandener Agent erledigt eine Aufgabe – mit seinen eigenen Tools, Regeln,
// Skills, Instructions und seinem Modell. Er bekommt die Aufgabe, die Daten der Bausteine davor (bzw.
// in einer Teilausführung das eine Element) und liefert Text oder ein geprüftes, strukturiertes Ergebnis.
import type { KnotenVon } from "../../../gemeinsam/workflow/typen.ts";
import { nurDirekt } from "../../../gemeinsam/einrichter.ts";
import { holeAgent } from "../../agenten/agenten-ordner.ts";
import { ergebnisAnweisung, fuehreAufgabeAus } from "./aufgabe.ts";
import { alsDaten, bilderIn, datenAbschnitt, datenHinweis, KnotenFehler, type DatenTeil, type SchrittKontext, type StapelElement } from "./gemeinsam.ts";

/** Wird an den Auftrag des Agenten angehängt */
const agentenZusatz =
  "Du arbeitest gerade als Baustein in einem Workflow der Plattform. Bearbeite nur die beschriebene Aufgabe – keine zusätzlichen " +
  "Objekte, Tickets oder Daten, die nicht genannt sind. Über den weiteren Ablauf entscheidet die Plattform. Wird ein Tool-Aufruf " +
  "abgelehnt, wiederhole ihn nicht und nenne das in deinem Ergebnis.";

/** Die Nachricht an den Agenten. */
export function agentenNachricht(knoten: KnotenVon<"agent">, workflowName: string, daten: DatenTeil[], element?: StapelElement): string {
  const teile = [`Workflow „${workflowName}“, Baustein „${knoten.name}“.`, "", "## Aufgabe", knoten.konfiguration.aufgabe.trim()];
  if (element) {
    teile.push(
      "",
      `## Element ${element.index + 1} von ${element.anzahl}`,
      "Dieser Baustein läuft für jedes Element einer Liste einzeln. Bearbeite jetzt nur dieses eine Element:",
      alsDaten({ name: "element", wert: element.wert }),
    );
    teile.push(...(daten.length > 0 ? datenAbschnitt(daten, "Weitere Eingabedaten") : ["", datenHinweis]));
  } else {
    teile.push(...datenAbschnitt(daten));
  }
  teile.push(...ergebnisAnweisung(knoten.konfiguration.ergebnis));
  return teile.join("\n");
}

export async function agentAusfuehren(knoten: KnotenVon<"agent">, k: SchrittKontext, daten: DatenTeil[], element?: StapelElement): Promise<unknown> {
  const agent = holeAgent(knoten.konfiguration.agentId);
  if (!agent) throw new KnotenFehler("technisch", `Den Agenten „${knoten.konfiguration.agentId}“ gibt es nicht (mehr).`);
  if (nurDirekt(agent.id)) throw new KnotenFehler("technisch", `„${agent.name}“ arbeitet nur im Chat mit dir, nicht im Workflow.`);
  return fuehreAufgabeAus(k, {
    agentId: agent.id,
    titel: `${k.lauf.workflowName} · ${knoten.name}${element ? ` (${element.index + 1}/${element.anzahl})` : ""} · Lauf #${k.lauf.nr}`,
    nachricht: agentenNachricht(knoten, k.lauf.workflowName, daten, element),
    form: knoten.konfiguration.ergebnis,
    vorgaben: { systemText: agentenZusatz, ersetzeAuftrag: false },
    bilder: bilderIn(daten),
  });
}

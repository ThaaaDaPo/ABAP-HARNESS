// Baustein „Orchestrator“: Ein Agent, der andere beauftragen darf (Agenten-Seite), verfolgt ein Ziel
// und entscheidet selbst, welchen seiner Agenten er wann beauftragt – mit dem Tool agent_beauftragen
// (dasselbe wie im Chat, siehe beauftragung/). Er bewertet Ergebnisse, beauftragt erneut oder einen
// anderen Agenten und reagiert auf Fehler und Ablehnungen. Die Reihenfolge gibt niemand grafisch vor.
// Höchstens `maxAuftraege` (beim Agenten) Aufträge je Ausführung; dazu gelten Credit- und Zeitlimit des Laufs.
//
// Jeder Auftrag ist eine eigene Zeile im Protokoll ("<basis>/auftrag<n>") mit Agent, Auftrag, Status und
// Ergebnis – daraus zeigt die Lauf-Ansicht live, wen er beauftragt hat und was zurückkam; seine
// Überlegungen stehen in seinem Verlauf. Derselbe Agent behält über mehrere Aufträge seine Sitzung (er
// kennt seine frühere Arbeit), außer er arbeitet gerade noch an einem anderen Auftrag.
//
// Abbrechen (V-37): Hält David einen Auftrag an, endet er als „abgebrochen“ und der Orchestrator macht
// ohne sein Ergebnis weiter. Hält David den ganzen Baustein an, enden alle Aufträge und er selbst.
//
// Fortsetzen: Unterbrochene Aufträge werden zuerst in ihrer Sitzung zu Ende gebracht; der Orchestrator
// bekommt ihre Ergebnisse und macht dann in seiner Sitzung weiter.
import type { KnotenVon, LaufSchritt } from "../../../gemeinsam/workflow/typen.ts";
import {
  abgebrochenText,
  agentenListe,
  auftragsErgebnisText,
  auftragsWerkzeug,
  beauftragbareAgenten,
  beauftragtText,
  istOrchestrator,
  orchestratorText,
  type BeauftragbarerAgent,
} from "../../beauftragung/beauftragung.ts";
import { holeAgent } from "../../datenbank/agenten.ts";
import * as laeufe from "../../datenbank/workflow-laeufe.ts";
import { ergebnisAnweisung, fuehreAufgabeAus } from "./aufgabe.ts";
import { alsDaten, bilderIn, datenAbschnitt, datenHinweis, KnotenFehler, LaufAbbruch, type DatenTeil, type SchrittKontext, type StapelElement } from "./gemeinsam.ts";

export function orchestratorNachricht(
  knoten: KnotenVon<"orchestrator">,
  workflowName: string,
  agenten: BeauftragbarerAgent[],
  daten: DatenTeil[],
  element?: StapelElement,
): string {
  const c = knoten.konfiguration;
  const teile = [`Workflow „${workflowName}“, Baustein „${knoten.name}“.`, "", "## Ziel", c.ziel.trim()];
  if (c.anforderungen.trim()) teile.push("", "## Anforderungen", c.anforderungen.trim());
  teile.push("", "## Verfügbare Agenten", agentenListe(agenten));
  if (element) {
    teile.push("", `## Element ${element.index + 1} von ${element.anzahl}`, "Dieser Baustein läuft für jedes Element einer Liste einzeln. Verfolge das Ziel jetzt nur für dieses eine Element:", alsDaten({ name: "element", wert: element.wert }));
    teile.push(...(daten.length > 0 ? datenAbschnitt(daten, "Weitere Eingabedaten") : ["", datenHinweis]));
  } else {
    teile.push(...datenAbschnitt(daten));
  }
  teile.push(...ergebnisAnweisung(c.ergebnis));
  return teile.join("\n");
}

export async function orchestratorAusfuehren(knoten: KnotenVon<"orchestrator">, k: SchrittKontext, daten: DatenTeil[], element?: StapelElement): Promise<unknown> {
  const c = knoten.konfiguration;
  const { db } = k.umgebung;
  const orchestrator = holeAgent(db, c.agentId);
  if (!orchestrator) throw new KnotenFehler("technisch", `Den Agenten „${c.agentId}“ gibt es nicht.`);
  if (!istOrchestrator(orchestrator)) throw new KnotenFehler("technisch", `„${orchestrator.name}“ darf keine anderen Agenten beauftragen (Agenten-Seite).`);
  const agenten = beauftragbareAgenten(db, orchestrator);
  if (agenten.length === 0) throw new KnotenFehler("technisch", `„${orchestrator.name}“ hat keine Agenten, die er beauftragen kann.`);
  const basis = k.schluessel;
  const nameVon = (id: string) => agenten.find((a) => a.id === id)?.name ?? holeAgent(db, id)?.name ?? id;

  /** Nachricht an einen beauftragten Agenten: der Auftrag und die Daten, die der Orchestrator bekommen hat */
  const auftragsNachricht = (nr: number, auftrag: string) =>
    [
      `Auftrag #${nr} vom Orchestrator im Workflow „${k.lauf.workflowName}“:`,
      "",
      auftrag.trim(),
      ...datenAbschnitt(element ? [{ name: "element", wert: element.wert }, ...daten] : daten, "Eingabedaten des Workflows"),
      ...auftragsErgebnisText,
    ].join("\n");

  /** Führt einen Auftrag aus (neu oder fortgesetzt) und liefert den Text für den Orchestrator. */
  async function erledige(zeile: { schluessel: string; nr: number; agentId: string; auftrag: string }, vorher: LaufSchritt | null): Promise<string> {
    const name = nameVon(zeile.agentId);
    const kontext: SchrittKontext = {
      ...k,
      schluessel: zeile.schluessel,
      vorher,
      vermerke: (angaben) => {
        laeufe.vermerkeImSchritt(db, k.lauf.nr, zeile.schluessel, angaben);
        k.umgebung.geaendert();
      },
    };
    laeufe.beginneSchritt(db, k.lauf.nr, zeile.schluessel, { knotenId: knoten.id, typ: "auftrag", name, durchlauf: String(zeile.nr), ebene: element ? 2 : 1, eingabe: { agent: zeile.agentId, auftrag: zeile.auftrag } });
    k.umgebung.geaendert();
    // Gleicher Agent, gleiche Sitzung – solange sie nicht gerade an einem anderen Auftrag arbeitet
    const frueher = laeufe.holeAuftraege(db, k.lauf.nr, basis).filter((a) => a.schluessel !== zeile.schluessel && (a.eingabe as { agent?: string })?.agent === zeile.agentId && a.aufgabeId);
    const weiterIn = frueher.map((a) => a.aufgabeId!).findLast((id) => !k.umgebung.chat.istBeschaeftigt(id));
    try {
      const ergebnis = String(
        await fuehreAufgabeAus(kontext, {
          agentId: zeile.agentId,
          titel: `${k.lauf.workflowName} · ${knoten.name}${element ? ` (${element.index + 1}/${element.anzahl})` : ""} · ${name} · Lauf #${k.lauf.nr}`,
          nachricht: auftragsNachricht(zeile.nr, zeile.auftrag),
          form: { art: "text" },
          vorgaben: { systemText: beauftragtText("workflow"), ersetzeAuftrag: false },
          // Beauftragte bekommen die Eingabedaten – also auch die Bilder darin
          bilder: bilderIn(daten),
          ...(weiterIn ? { weiterIn } : {}),
        }),
      );
      laeufe.beendeSchritt(db, k.lauf.nr, zeile.schluessel, { status: "fertig", ergebnis });
      return `Ergebnis von ${name} (Auftrag #${zeile.nr}):\n${ergebnis}`;
    } catch (fehler) {
      const abbruch = fehler instanceof LaufAbbruch;
      // David hat genau diesen Auftrag angehalten (V-37): Der Orchestrator erfährt es und macht weiter.
      const einzeln = fehler instanceof KnotenFehler && fehler.art === "abbruch";
      const meldung = fehler instanceof Error ? fehler.message : String(fehler);
      laeufe.beendeSchritt(db, k.lauf.nr, zeile.schluessel, {
        status: abbruch || einzeln ? "abgebrochen" : "fehler",
        meldung,
        fehlerArt: fehler instanceof KnotenFehler ? fehler.art : "abbruch",
      });
      if (abbruch) throw fehler;
      // Hält David den ganzen Baustein an, endet hier auch der Orchestrator
      k.pruefeAbbruch();
      if (einzeln) return abgebrochenText(zeile.nr, name);
      return `Auftrag #${zeile.nr} an ${name} ist fehlgeschlagen: ${meldung}`;
    } finally {
      k.umgebung.geaendert();
    }
  }

  const werkzeug = auftragsWerkzeug({
    agenten,
    max: orchestrator.maxAuftraege,
    bisher: () => laeufe.holeAuftraege(db, k.lauf.nr, basis).length,
    erledige: (agent, auftrag, nr) => erledige({ schluessel: `${basis}/auftrag${nr}`, nr, agentId: agent.id, auftrag }, null),
  });

  /** Beim Fortsetzen: unterbrochene Aufträge zu Ende bringen und dem Orchestrator berichten */
  async function vorFortsetzen(): Promise<string[]> {
    const hinweise: string[] = [];
    for (const auftrag of laeufe.holeAuftraege(db, k.lauf.nr, basis)) {
      if (auftrag.status === "fertig" || auftrag.status === "fehler") continue;
      const angaben = auftrag.eingabe as { agent: string; auftrag: string };
      const nr = Number(auftrag.durchlauf);
      hinweise.push(`Auftrag #${nr} an ${nameVon(angaben.agent)} war unterbrochen und wurde jetzt zu Ende gebracht – erteile ihn nicht noch einmal. ${await erledige({ schluessel: auftrag.schluessel, nr, agentId: angaben.agent, auftrag: angaben.auftrag }, auftrag)}`);
    }
    return hinweise;
  }

  return fuehreAufgabeAus(k, {
    agentId: orchestrator.id,
    titel: `${k.lauf.workflowName} · ${knoten.name}${element ? ` (${element.index + 1}/${element.anzahl})` : ""} · Lauf #${k.lauf.nr}`,
    nachricht: orchestratorNachricht(knoten, k.lauf.workflowName, agenten, daten, element),
    form: c.ergebnis,
    vorgaben: { systemText: orchestratorText(agenten, orchestrator.maxAuftraege, "workflow"), ersetzeAuftrag: false },
    werkzeuge: [werkzeug],
    vorFortsetzen,
    bilder: bilderIn(daten),
  });
}

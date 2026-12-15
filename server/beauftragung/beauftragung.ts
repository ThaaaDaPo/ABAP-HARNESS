// Agenten beauftragen – was der Orchestrator im Chat und im Workflow gemeinsam hat: welche Agenten er
// beauftragen darf, das Tool agent_beauftragen und die Texte für ihn und die Beauftragten.
//
// Ein Orchestrator ist ein Agent mit der Liste „darf beauftragen“ (Agenten-Seite). Er hat seinen eigenen
// Auftrag, sein Modell, Instructions, Skills und Tools wie jeder Agent. Verschachteln geht (E-117): Ist
// ein beauftragter Agent selbst Orchestrator, beauftragt er weiter – wen, bestimmt allein seine Liste.
// Gesperrt sind Kreise: Wer in der Auftragskette schon weiter oben arbeitet, lässt sich darunter
// nicht noch einmal beauftragen (A → B → A würde nie enden). Und der Einrichter (E-174): ihn spricht nur David an.
//
// Gegen Endlosschleifen und Kosten: höchstens `maxAuftraege` Aufträge je Orchestrator – im Chat je
// Nachricht, als Beauftragter je Auftrag, im Workflow je Ausführung des Bausteins (dort gelten zusätzlich
// Credit- und Zeitlimit des Laufs).
import { nurDirekt } from "../../gemeinsam/einrichter.ts";
import type { Agent } from "../../gemeinsam/typen.ts";
import { holeAgent } from "../agenten/agenten-ordner.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";

export const auftragsToolName = "agent_beauftragen";

export interface BeauftragbarerAgent {
  id: string;
  name: string;
  /** Anfang seines Auftrags – damit der Orchestrator weiß, wofür er gut ist */
  beschreibung: string;
}

export const istOrchestrator = (agent: Agent): boolean => agent.beauftragt.length > 0;

/** Kurzbeschreibung eines Agenten: Anfang seines Auftrags, einzeilig */
function kurz(text: string): string {
  const einzeilig = text.replace(/\s+/g, " ").trim();
  return einzeilig.length > 220 ? `${einzeilig.slice(0, 219)}…` : einzeilig;
}

/**
 * Die Agenten, die der Orchestrator tatsächlich beauftragen kann: vorhanden, nicht er selbst und nicht in
 * der Auftragskette über ihm (`kette`: Kennungen der Agenten von oben bis zu ihm).
 */
export function beauftragbareAgenten(orchestrator: Agent, kette: string[] = []): BeauftragbarerAgent[] {
  return orchestrator.beauftragt.flatMap((id) => {
    const agent = holeAgent(id);
    // Den Einrichter beauftragt niemand – er ändert die Konfiguration der App (E-174)
    if (!agent || agent.id === orchestrator.id || kette.includes(agent.id) || nurDirekt(agent.id)) return [];
    return [{ id: agent.id, name: agent.name, beschreibung: kurz(agent.auftrag) }];
  });
}

export const agentenListe = (agenten: BeauftragbarerAgent[]): string =>
  agenten.map((a) => `- ${a.id} – ${a.name}${a.beschreibung ? `: ${a.beschreibung}` : ""}`).join("\n");

export interface AuftragsAblauf {
  agenten: BeauftragbarerAgent[];
  max: number;
  /**
   * Die Auftragskette über dem Orchestrator, er selbst zuletzt (Agenten-Kennungen). Wer darin steht, wird
   * nicht beauftragt – sonst entstünde ein Kreis. Eine Funktion, weil sich die Kette im Chat je Auftrag ändert.
   */
  kette?: () => string[];
  /** Ersetzt den ersten Teil der Tool-Beschreibung (z. B. beim Sprachassistenten: kehrt sofort zurück) */
  beschreibung?: string;
  /** Wie viele Aufträge schon erteilt sind (im Chat in dieser Nachricht, im Workflow in dieser Ausführung) */
  bisher(): number;
  /** Führt den Auftrag aus und liefert den Text, den der Orchestrator als Ergebnis bekommt. */
  erledige(agent: BeauftragbarerAgent, auftrag: string, nr: number): Promise<string>;
}

/** Das Tool agent_beauftragen: prüft Agent, Auftrag und Höchstzahl und lässt den Auftrag ausführen. */
export function auftragsWerkzeug(ablauf: AuftragsAblauf): PlattformTool {
  const { agenten, max } = ablauf;
  return {
    name: auftragsToolName,
    beschreibung:
      (ablauf.beschreibung ??
        "Gibt einem der verfügbaren Agenten einen Auftrag und wartet auf sein Ergebnis. Der Agent arbeitet mit seinen eigenen Tools; " +
          "Freigaben darin entscheidet der Nutzer. Formuliere den Auftrag vollständig – der Agent kennt nur diesen Auftrag. " +
          "Unabhängige Aufträge laufen gleichzeitig, wenn du das Tool mehrmals in derselben Antwort aufrufst.") +
      `\nAgenten:\n${agentenListe(agenten)}`,
    parameter: {
      type: "object",
      properties: {
        agent: { type: "string", enum: agenten.map((a) => a.id), description: "Kennung des Agenten" },
        auftrag: { type: "string", description: "Was der Agent tun soll, mit allen nötigen Angaben und Ergebnissen anderer Agenten" },
      },
      required: ["agent", "auftrag"],
    },
    async fuehreAus(argumente) {
      const agentId = String(argumente?.agent ?? "");
      const auftrag = String(argumente?.auftrag ?? "").trim();
      const agent = agenten.find((a) => a.id === agentId);
      if (!agent) return `Fehler: „${agentId}“ ist kein verfügbarer Agent. Möglich: ${agenten.map((a) => a.id).join(", ")}.`;
      if (!auftrag) return "Fehler: Der Auftrag ist leer.";
      if (ablauf.kette?.().includes(agent.id)) {
        return `Nicht beauftragt: ${agent.name} arbeitet in dieser Auftragskette schon weiter oben – ein Kreis würde nie enden. Erledige es selbst oder beauftrage einen anderen Agenten.`;
      }
      const nr = ablauf.bisher() + 1;
      if (nr > max) {
        return `Nicht beauftragt: Das Limit von ${max} Aufträgen ist erreicht. Erteile keine weiteren Aufträge; liefere jetzt dein Ergebnis – wenn es unvollständig ist, mit ehrlichem Hinweis.`;
      }
      try {
        return await ablauf.erledige(agent, auftrag, nr);
      } catch (fehler) {
        // z. B. Lauf abgebrochen: Die Sitzung des Orchestrators wird ohnehin angehalten
        return `Nicht ausgeführt: ${(fehler as Error).message}`;
      }
    },
  };
}

/**
 * Wird an den Auftrag des Orchestrators angehängt. `ort`: im Chat (Agent des Chats), im Workflow
 * (Orchestrator-Baustein) oder selbst beauftragt (von einem anderen Orchestrator, im Chat wie im Workflow).
 */
export function orchestratorText(agenten: BeauftragbarerAgent[], max: number, ort: "chat" | "workflow" | "auftrag"): string {
  const einstieg =
    ort === "workflow"
      ? "Du bist gerade der Orchestrator in einem Workflow der Plattform. Deine Aufgabe ist zu koordinieren: Lass die fachliche Arbeit " +
        `von den verfügbaren Agenten erledigen, indem du sie mit dem Tool ${auftragsToolName} beauftragst – in der Reihenfolge, die du für richtig hältst.`
      : `Du kannst andere Agenten mit dem Tool ${auftragsToolName} beauftragen. Tu das, wenn ein Agent für einen Teil der Aufgabe besser ` +
        "geeignet ist als du (eigene Tools, eigenes Wissen) – nicht für Kleinigkeiten, die du selbst erledigen kannst.";
  return [
    einstieg,
    "Jeder Agent arbeitet mit seinen eigenen Tools und meldet dir sein Ergebnis zurück. Verfügbare Agenten:",
    agentenListe(agenten),
    "So gehst du vor:",
    "- Schreib vor jedem Auftrag in einem Satz, warum du ihn erteilst. So bleiben deine Entscheidungen nachvollziehbar.",
    "- Gib jedem Agenten alles, was er braucht: Er sieht weder deine anderen Aufträge noch die Ergebnisse der anderen Agenten.",
    `- Aufträge, die nicht voneinander abhängen, erteilst du gleichzeitig: Ruf ${auftragsToolName} dafür mehrmals in derselben Antwort auf – ` +
      "die Agenten arbeiten dann parallel. Was auf ein Ergebnis angewiesen ist, beauftragst du erst, wenn es da ist.",
    "- Prüfe jedes Ergebnis kritisch. Bei Mängeln beauftrage erneut mit konkreten Hinweisen oder einen anderen Agenten.",
    "- Reagiere auf Fehler und abgelehnte Freigaben: nicht stur wiederholen, sondern einen anderen Weg wählen oder es offen benennen.",
    `- Du hast höchstens ${max} Aufträge${ort === "chat" ? " je Nachricht des Nutzers" : ort === "auftrag" ? " für diesen Auftrag" : ""}. Plane entsprechend.`,
    "- Behaupte keine Prüfung oder Änderung als erledigt, die kein Agent tatsächlich gemeldet hat.",
  ].join("\n");
}

/** Wird an den Auftrag eines beauftragten Agenten angehängt. */
export function beauftragtText(ort: "chat" | "workflow"): string {
  return (
    `Du arbeitest gerade im Auftrag eines Orchestrators${ort === "workflow" ? " in einem Workflow der Plattform" : ""}. Erledige genau seinen ` +
    "Auftrag mit deinen Tools und antworte mit deinem Ergebnis. Wird ein Tool-Aufruf abgelehnt oder klappt etwas nicht, wiederhole es " +
    "nicht stur, sondern sag es deutlich."
  );
}

/** Hat David den beauftragten Agenten angehalten (V-37), macht der Orchestrator ohne dieses Ergebnis weiter. */
export const abgebrochenText = (nr: number, name: string) =>
  `Auftrag #${nr} an ${name} wurde vom Nutzer abgebrochen. Erteile ihn nicht unverändert noch einmal; mach ohne dieses Ergebnis weiter oder sag offen, was deshalb fehlt.`;

/** Abschluss jeder Auftragsnachricht: wie der beauftragte Agent abliefert. */
export const auftragsErgebnisText = [
  "",
  "## Ergebnis",
  "Antworte mit dem Ergebnis als Text – vollständig, aber ohne Vorrede. Wenn etwas nicht geklappt hat oder abgelehnt wurde, sag das deutlich.",
];

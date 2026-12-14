// Aus welchem Zusammenhang ein Eintrag im Postfach kommt: aus welcher geplanten Aufgabe bzw. welchem
// Workflow-Lauf, welcher Agent ihn auslöst, was er bekommen hat, was er zuletzt geschrieben oder gedacht hat
// und welche Tools er davor schon benutzt hat. Alles steht im Verlauf der Aufgabe – hier wird nur
// herausgesucht, keine KI fasst zusammen. Gebraucht nur für die Postfach-Seite, nicht im Chat.
import type { GespeichertesEreignis, PostfachEintrag, PostfachKontext } from "../../gemeinsam/typen.ts";
import { holeAgent } from "../agenten/agenten-ordner.ts";
import { holeAufgabe } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { holeGeplante } from "../datenbank/geplante-aufgaben.ts";
import { holeLauf } from "../datenbank/workflow-laeufe.ts";

const maxAuftrag = 1200;
const maxAnlass = 1000;
const maxVorher = 8;

function kuerze(text: string, laenge: number): string {
  const sauber = text.trim();
  return sauber.length > laenge ? `${sauber.slice(0, laenge).trimEnd()} …` : sauber;
}

/** Hängt jedem Eintrag seinen Kontext an. Der Verlauf jeder Aufgabe wird dabei nur einmal gelesen. */
export function mitKontext(db: Datenbank, eintraege: PostfachEintrag[]): PostfachEintrag[] {
  const verlaeufe = new Map<string, GespeichertesEreignis[]>();
  const verlauf = (id: string) => {
    if (!verlaeufe.has(id)) verlaeufe.set(id, holeEreignisse(db, id));
    return verlaeufe.get(id)!;
  };
  return eintraege.map((e) => ({ ...e, kontext: kontextZu(db, e, verlauf(e.aufgabeId)) }));
}

export function kontextZu(db: Datenbank, eintrag: PostfachEintrag, ereignisse: GespeichertesEreignis[]): PostfachKontext {
  const davor = ereignisseDavor(eintrag, ereignisse);
  const aufgabe = holeAufgabe(db, eintrag.aufgabeId);

  // Die Nachricht, auf die der Agent gerade arbeitet – alles danach gehört zu dieser Runde
  const nachrichtIndex = davor.findLastIndex((e) => e.art === "nutzer_nachricht");
  const nachricht = davor[nachrichtIndex];
  const runde = davor.slice(nachrichtIndex + 1);

  const anlass = runde.findLast((e) => (e.art === "agent_nachricht" || e.art === "gedanke") && e.text.trim());
  const agentEreignis = davor.findLast((e) => e.art === "agent");
  const eltern = aufgabe?.elternAufgabe ? holeAufgabe(db, aufgabe.elternAufgabe) : null;

  return {
    quelle: quelleVon(db, eintrag),
    agent: agentEreignis?.art === "agent" ? agentEreignis.name : aufgabe ? (holeAgent(aufgabe.agentId)?.name ?? null) : null,
    beauftragtVon: eltern ? (holeAgent(eltern.agentId)?.name ?? null) : null,
    auftrag: nachricht?.art === "nutzer_nachricht" ? kuerze(nachricht.text, maxAuftrag) : null,
    anlass: anlass && (anlass.art === "agent_nachricht" || anlass.art === "gedanke") ? kuerze(anlass.text, maxAnlass) : null,
    vorher: toolsDerRunde(runde),
  };
}

/**
 * Alles vor dem Eintrag: bis zum Ereignis „postfach“ mit seiner Nummer. Fehlt es (ältere Einträge),
 * zählt der Zeitpunkt.
 */
function ereignisseDavor(eintrag: PostfachEintrag, ereignisse: GespeichertesEreignis[]): GespeichertesEreignis[] {
  const index = ereignisse.findIndex((e) => e.art === "postfach" && e.postfachNr === eintrag.nr);
  if (index >= 0) return ereignisse.slice(0, index);
  return ereignisse.filter((e) => e.zeitpunkt <= eintrag.erstelltAm);
}

/** Abgeschlossene Tool-Aufrufe der Runde. Was noch kein Ende hat, ist der Aufruf des Eintrags selbst (oder läuft daneben). */
function toolsDerRunde(runde: GespeichertesEreignis[]): PostfachKontext["vorher"] {
  const enden = new Map<string, boolean>();
  for (const e of runde) if (e.art === "tool_ende") enden.set(e.aufrufId, e.erfolgreich);
  const tools = runde.flatMap((e) => (e.art === "tool_start" && enden.has(e.aufrufId) ? [{ tool: e.toolName, ok: enden.get(e.aufrufId)! }] : []));
  return tools.slice(-maxVorher);
}

function quelleVon(db: Datenbank, eintrag: PostfachEintrag): PostfachKontext["quelle"] {
  if (eintrag.geplantId !== null) return { art: "geplant", name: holeGeplante(db, eintrag.geplantId)?.name ?? "Geplante Aufgabe" };
  if (eintrag.workflowLauf !== null) {
    return { art: "workflow", name: holeLauf(db, eintrag.workflowLauf)?.workflowName ?? "Workflow", lauf: eintrag.workflowLauf };
  }
  return { art: "chat", name: eintrag.aufgabeTitel };
}

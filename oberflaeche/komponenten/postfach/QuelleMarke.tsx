// Woher ein Eintrag kommt, als kleine Marke: Uhr und lila für geplante Aufgaben, Verzweigung und blau
// für Workflows. Klick öffnet den Lauf.
import type { PostfachKontext } from "../../../gemeinsam/typen.ts";
import { Zeichen } from "../Zeichen.tsx";

export function QuelleMarke({ quelle, oeffnen }: { quelle: PostfachKontext["quelle"]; oeffnen: () => void }) {
  const zeichen = quelle.art === "geplant" ? "uhr" : quelle.art === "workflow" ? "workflow" : "chat";
  const art = quelle.art === "geplant" ? "Geplante Aufgabe" : quelle.art === "workflow" ? "Workflow" : "Chat";
  return (
    <button className={`pf-quelle ${quelle.art}`} onClick={oeffnen} title={`${art} öffnen`}>
      <Zeichen name={zeichen} groesse={12} />
      <span>{quelle.name}</span>
      {quelle.art === "workflow" && <span className="pf-quelle-nr">#{quelle.lauf}</span>}
    </button>
  );
}

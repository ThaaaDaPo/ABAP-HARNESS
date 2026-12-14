// Die beiden Regeln eines Tools bzw. Servers nebeneinander: im Chat und in geplanten Aufgaben/Workflows
// (E-168). Darüber steht einmal RegelKopf mit den Spaltennamen. `mitPfeil`: Platz für den Aufklapp-Pfeil der
// Zeile lassen, damit die Spalten untereinander stehen.
import type { ReactNode } from "react";

export const umgebungTitel = {
  chat: "Im Chat – auch Agenten, die dort beauftragt werden",
  hintergrund: "In geplanten Aufgaben und Workflows – auch Agenten, die dort beauftragt werden. Ohne eigene Einstellung wie im Chat.",
};

export function RegelPaar({ chat, hintergrund, ohnePfeil }: { chat: ReactNode; hintergrund: ReactNode; ohnePfeil?: boolean }) {
  return (
    <span className={ohnePfeil ? "regel-paar ohne-pfeil" : "regel-paar"} onClick={(e) => e.stopPropagation()}>
      {chat}
      {hintergrund}
    </span>
  );
}

export function RegelKopf() {
  return (
    <div className="regel-kopf">
      <span title={umgebungTitel.chat}>Chat</span>
      <span title={umgebungTitel.hintergrund}>Aufgabe/Workflow</span>
    </div>
  );
}

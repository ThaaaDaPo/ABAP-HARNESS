// Ein Lauf einer geplanten Aufgabe als Chat – dieselbe Chat-Seite wie sonst, also mit Weiterschreiben,
// Freigaben (die auch im Postfach stehen), Abbrechen und Unter-Chats beauftragter Agenten. Oben eine Leiste
// zurück zur Aufgabe, mit der Zahl der Tools, die der Aufgabe weggenommen sind (Namen im Tooltip, E-114).
// Die Läufe stehen nicht in der Chat-Liste; deshalb lädt die Ansicht ihre Aufgabe selbst.
import { useEffect, useState } from "react";
import type { Projekt } from "../../../gemeinsam/projekt.ts";
import type { Aufgabe } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { ChatSeite } from "../../seiten/ChatSeite.tsx";
import { Zeichen } from "../Zeichen.tsx";
import { toolName } from "./texte.ts";

interface Eigenschaften {
  aufgabeId: string;
  /** Name der geplanten Aufgabe für „zurück“ */
  name: string;
  /** "server/tool" – fehlen dem Agenten in diesem Lauf */
  gesperrteTools: string[];
  zurueck: () => void;
  /** Einen anderen Lauf bzw. Unter-Chat hier öffnen */
  oeffne: (aufgabeId: string) => void;
  projekte: Projekt[];
  zeigeProjekt: (id: string) => void;
  zeigeLauf: (nr: number) => void;
}

export function GeplanterLaufChat({ aufgabeId, name, gesperrteTools, zurueck, oeffne, projekte, zeigeProjekt, zeigeLauf }: Eigenschaften) {
  const [aufgabe, setAufgabe] = useState<Aufgabe | null>(null);
  const [auftraggeber, setAuftraggeber] = useState<Aufgabe | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    setAufgabe(null);
    setAuftraggeber(null);
    api
      .holeAufgabe(aufgabeId)
      .then(async ({ aufgabe }) => {
        setAufgabe(aufgabe);
        if (aufgabe.auftraggeberId) setAuftraggeber((await api.holeAufgabe(aufgabe.auftraggeberId)).aufgabe);
      })
      .catch((e: Error) => setFehler(e.message));
  }, [aufgabeId]);

  return (
    <div className="geplant-lauf">
      <div className="geplant-lauf-leiste">
        <button className="knopf klein leise" onClick={zurueck} title="Zurück zur Aufgabe">
          <Zeichen name="pfeilLinks" groesse={13} /> {name}
        </button>
        {gesperrteTools.length > 0 && (
          <span className="marke" title={`Bekommt der Agent in diesem Lauf nicht: ${gesperrteTools.map(toolName).join(", ")}`}>
            {gesperrteTools.length} {gesperrteTools.length === 1 ? "Tool" : "Tools"} gesperrt
          </span>
        )}
      </div>
      {fehler ? (
        <div className="fehlerleiste">{fehler}</div>
      ) : (
        <ChatSeite
          aufgabe={aufgabe}
          chatId={aufgabeId}
          neuerChat={() => {}}
          chatGeaendert={setAufgabe}
          zeigeLauf={zeigeLauf}
          zeigeChat={oeffne}
          auftraggeber={auftraggeber}
          projekt={projekte.find((p) => p.id === aufgabe?.projektId) ?? null}
          zeigeProjekt={zeigeProjekt}
        />
      )}
    </div>
  );
}

// Im Chat: die Aufträge, die der Orchestrator auf eine Nachricht hin erteilt hat, als Ablauf-Baum (V-36).
// Je Auftrag der beauftragte Agent mit seinen Tool-Aufrufen live, Ergebnis und Verlauf; jeder laufende
// Auftrag lässt sich einzeln abbrechen – der Orchestrator macht dann ohne ihn weiter (V-37).
// Freigaben der beauftragten Agenten erscheinen wie bisher als eigene Karten im Chat (E-68).
import { useCallback, useEffect, useState } from "react";
import type { AblaufKnoten, ChatAblauf } from "../../../gemeinsam/ablauf.ts";
import * as api from "../../api.ts";
import { useGebuendelt } from "../../live/useGebuendelt.ts";
import { useUebersicht } from "../../live/useUebersicht.ts";
import { AblaufBaum } from "./AblaufBaum.tsx";

/** Ein Auftrag, wie ihn die Ereignisse des Chats kennen – gilt, bis der Baum vom Server da ist */
export interface AuftragsDaten {
  auftragId: string;
  aufgabeId: string;
  agentName: string;
  auftrag: string;
  ende?: { erfolgreich: boolean; ergebnis: string; abgebrochen?: boolean };
}

function vorlaeufig(daten: AuftragsDaten, chatAktiv: boolean): AblaufKnoten {
  const { ende } = daten;
  const status = ende ? (ende.abgebrochen ? "abgebrochen" : ende.erfolgreich ? "fertig" : "fehler") : chatAktiv ? "laeuft" : "abgebrochen";
  return { id: `a:${daten.auftragId}`, art: "auftrag", titel: `Auftrag an ${daten.agentName}`, agent: daten.agentName, text: daten.auftrag, status, aufgabeId: daten.aufgabeId, kinder: [] };
}

/** `chatAktiv`: Der Chat arbeitet oder wartet noch */
export function AuftragsBaum({
  chatId,
  auftraege,
  chatAktiv,
  zeigeChat,
}: {
  chatId: string;
  auftraege: AuftragsDaten[];
  chatAktiv: boolean;
  zeigeChat?: (aufgabeId: string) => void;
}) {
  const [ablauf, setAblauf] = useState<ChatAblauf>({});
  const lade = useCallback(() => {
    api.holeChatAblauf(chatId).then(setAblauf).catch(() => {});
  }, [chatId]);
  const ladeGebuendelt = useGebuendelt(lade);

  // Neu laden, wenn ein Auftrag dazukommt oder endet (das steht im Chat selbst) …
  const stand = auftraege.map((a) => `${a.auftragId}${a.ende ? "+" : ""}`).join(",");
  useEffect(() => ladeGebuendelt(), [stand, chatAktiv, ladeGebuendelt]);
  // … und wenn ein beauftragter Agent etwas tut (oder die Verbindung neu steht). Der Hinweis nennt den
  // obersten Chat; im Unter-Chat (beauftragter Orchestrator) ist das nicht chatId – dann bei jedem Chat-Ablauf.
  useUebersicht("ablauf", (ereignis) => {
    if (!ereignis || (ereignis.bereich === "ablauf" && ereignis.chat !== undefined)) ladeGebuendelt();
  });

  const knoten = auftraege.map((a) => ablauf[a.auftragId] ?? vorlaeufig(a, chatAktiv));
  const laufend = knoten.filter((k) => k.status === "laeuft" || k.status === "wartet").length;
  return (
    <div className="ablauf-karte">
      <div className="ablauf-karte-kopf">
        <span>
          {auftraege.length === 1 ? "1 Auftrag" : `${auftraege.length} Aufträge`} an andere Agenten
        </span>
        {laufend > 0 && <span className="hinweis">{laufend} in Arbeit</span>}
      </div>
      <AblaufBaum knoten={knoten} geaendert={lade} zeigeChat={zeigeChat} />
    </div>
  );
}

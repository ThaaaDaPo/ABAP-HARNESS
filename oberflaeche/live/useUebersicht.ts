// Hört auf die Live-Hinweise „Aufgaben, Postfach, Workflows oder ein Ablauf haben sich geändert“.
// So bleiben Chat-Liste, Postfach, Lauf-Ansicht und der Zähler in der Navigation aktuell, auch wenn der
// Agent gerade in einem anderen Chat arbeitet.
//
// Alle Hörer teilen sich eine Verbindung: Browser halten je Server nur wenige Verbindungen gleichzeitig
// offen (HTTP/1.1: sechs). Hätte jeder Hörer seine eigene, blieben bei vielen Karten im Chat oder in der
// Lauf-Ansicht die normalen Anfragen (z. B. „Abbrechen“) in der Warteschlange hängen.
import { useEffect, useRef } from "react";
import type { UebersichtsEreignis } from "../../gemeinsam/typen.ts";
import { uebersichtAdresse } from "../api.ts";

type Hoerer = (ereignis?: UebersichtsEreignis) => void;

const hoerer = new Set<Hoerer>();
let quelle: EventSource | null = null;

function verbinde(): void {
  if (quelle) return;
  quelle = new EventSource(uebersichtAdresse);
  quelle.onmessage = (nachricht) => {
    const ereignis: UebersichtsEreignis = JSON.parse(nachricht.data);
    for (const h of [...hoerer]) h(ereignis);
  };
  // Nach einem Verbindungsabbruch (z. B. Server neu gestartet) laden alle einmal neu
  quelle.onopen = () => {
    for (const h of [...hoerer]) h();
  };
}

/** `beiAenderung` bekommt das Ereignis – oder nichts, wenn die Verbindung (neu) steht und alles neu zu laden ist. */
export function useUebersicht(bereich: UebersichtsEreignis["bereich"], beiAenderung: (ereignis?: UebersichtsEreignis) => void) {
  const beiAenderungRef = useRef(beiAenderung);
  beiAenderungRef.current = beiAenderung;

  useEffect(() => {
    const h: Hoerer = (ereignis) => {
      if (!ereignis || ereignis.bereich === bereich) beiAenderungRef.current(ereignis);
    };
    hoerer.add(h);
    // Steht die Verbindung schon, bekommt der neue Hörer den Hinweis „verbunden“ wie mit eigener Verbindung
    if (quelle?.readyState === EventSource.OPEN) queueMicrotask(() => hoerer.has(h) && h());
    verbinde();
    return () => {
      hoerer.delete(h);
      if (hoerer.size === 0) {
        quelle?.close();
        quelle = null;
      }
    };
  }, [bereich]);
}

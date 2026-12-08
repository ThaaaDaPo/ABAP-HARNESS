// Im Chat: Der Agent hat einen Workflow gestartet. Die Karte zeigt den Ablauf-Baum des Laufs live –
// welcher Agent gerade was tut, Aufträge, Tool-Aufrufe (V-36) – und lässt ihn ganz oder in Teilen
// abbrechen (V-37). Freigaben des Laufs erscheinen als eigene Karten im Chat (E-68).
import { useCallback, useEffect, useState } from "react";
import { irgendwoAktiv, laufNummern } from "../../gemeinsam/ablauf.ts";
import type { LaufMitSchritten } from "../../gemeinsam/workflow/typen.ts";
import * as api from "../api.ts";
import { useGebuendelt } from "../live/useGebuendelt.ts";
import { useUebersicht } from "../live/useUebersicht.ts";
import { AblaufBaum } from "./ablauf/AblaufBaum.tsx";
import { dauerText, laufStatusText } from "./workflow/texte.ts";

interface Eigenschaften {
  laufNr: number;
  workflowName: string;
  zeigeLauf?: (nr: number) => void;
}

export function WorkflowLaufKarte({ laufNr, workflowName, zeigeLauf }: Eigenschaften) {
  const [daten, setDaten] = useState<LaufMitSchritten | null>(null);
  const [zeigeBaum, setZeigeBaum] = useState<boolean | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const lade = useCallback(() => {
    api.holeLauf(laufNr).then(setDaten).catch(() => {});
  }, [laufNr]);
  const ladeGebuendelt = useGebuendelt(lade);
  useEffect(lade, [lade]);

  const lauf = daten?.lauf;
  const aktiv = lauf?.status === "laeuft" || lauf?.status === "wartet";
  const nummern = laufNummern(daten?.ablauf ?? [], new Set([laufNr]));
  // Fertige Läufe ändern sich nicht mehr – nur laufende hören mit
  useUebersicht("workflows", () => aktiv && ladeGebuendelt());
  useUebersicht("ablauf", (ereignis) => {
    if (!ereignis || (ereignis.bereich === "ablauf" && ereignis.lauf !== undefined && nummern.has(ereignis.lauf))) ladeGebuendelt();
  });
  // Laufzeit im Kopf zählt mit
  const [, setTakt] = useState(0);
  useEffect(() => {
    if (!aktiv) return;
    const uhr = setInterval(() => setTakt((t) => t + 1), 1000);
    return () => clearInterval(uhr);
  }, [aktiv]);

  const brecheAb = async () => {
    if (!confirm(`Workflow „${workflowName}“ (Lauf #${laufNr}) ganz abbrechen?`)) return;
    try {
      await api.brecheLaufAb(laufNr);
    } catch (e) {
      setFehler((e as Error).message);
    }
    lade();
  };

  const baum = daten?.ablauf ?? [];
  // Solange er läuft, steht der Baum offen da; danach zugeklappt (ein Klick zeigt ihn)
  const baumOffen = zeigeBaum ?? (aktiv || irgendwoAktiv(baum));
  return (
    <div className={`workflow-lauf-karte ${lauf?.status ?? ""}`}>
      <div className="workflow-lauf-kopf">
        <span>
          Workflow <strong>{workflowName}</strong> · Lauf #{laufNr}
        </span>
        <span className="ablauf-knoepfe">
          {lauf && <span className="hinweis">{dauerText(lauf.gestartetAm, lauf.beendetAm)}</span>}
          {lauf && <span className={`lauf-status ${lauf.status}`}>{laufStatusText[lauf.status]}</span>}
          {aktiv && (
            <button className="ablauf-stopp" onClick={() => void brecheAb()} title="Den ganzen Lauf abbrechen">
              ⏹ Abbrechen
            </button>
          )}
        </span>
      </div>
      {fehler && <div className="fehler-text">{fehler}</div>}
      {lauf?.fehler && <div className="fehler-text">{lauf.fehler}</div>}
      {baumOffen && baum.length > 0 && <AblaufBaum knoten={baum} zeigeLauf={zeigeLauf} geaendert={lade} />}
      <div className="knopfreihe">
        {baum.length > 0 && (
          <button className="karten-chat" onClick={() => setZeigeBaum(!baumOffen)}>
            {baumOffen ? "Ablauf ausblenden" : "Ablauf zeigen"}
          </button>
        )}
        {zeigeLauf && (
          <button className="karten-chat" onClick={() => zeigeLauf(laufNr)}>
            Lauf ansehen
          </button>
        )}
      </div>
    </div>
  );
}

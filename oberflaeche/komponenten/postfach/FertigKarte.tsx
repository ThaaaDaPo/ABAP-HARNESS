// Ein beendeter Lauf einer geplanten Aufgabe: Name, Stand und Zeit, zugeklappt die erste Zeile des Ergebnisses.
// Aufklappen zeigt das ganze Ergebnis und gilt als gelesen – wie eine Mail.
import { useState } from "react";
import type { FertigerLauf } from "../../../gemeinsam/geplant.ts";
import { KopierKnopf } from "../KopierKnopf.tsx";
import { Markdown } from "../Markdown.tsx";
import { Zeichen, type ZeichenName } from "../Zeichen.tsx";
import { zeitText } from "../geplant/texte.ts";
import { ersteZeile } from "./texte.ts";

const zeichen: Record<FertigerLauf["stand"], ZeichenName> = { fertig: "haken", fehler: "warnung", abgebrochen: "kreuz" };
const standText: Record<FertigerLauf["stand"], string> = { fertig: "", fehler: "fehlgeschlagen", abgebrochen: "abgebrochen" };

interface Eigenschaften {
  lauf: FertigerLauf;
  gelesen: () => void;
  oeffnen: () => void;
}

export function FertigKarte({ lauf, gelesen, oeffnen }: Eigenschaften) {
  const [auf, setAuf] = useState(false);
  const text = lauf.ergebnis ?? lauf.meldung ?? "";

  function klappe() {
    if (!auf && lauf.neu) gelesen();
    setAuf(!auf);
  }

  return (
    <article className={`pf-karte fertig ${lauf.stand}${lauf.neu ? " ungelesen" : ""}`}>
      <div className="pf-kopf">
        <button className="pf-aufklappen" onClick={klappe} aria-expanded={auf}>
          <span className={`pf-symbol ${lauf.stand}`}>
            <Zeichen name={zeichen[lauf.stand]} groesse={14} />
          </span>
          <span className="pf-titel">
            <span className="pf-name">{lauf.name}</span>
            {!auf && text && <span className="pf-kurz">{ersteZeile(text)}</span>}
          </span>
        </button>
        {standText[lauf.stand] && <span className={`pf-status ${lauf.stand}`}>{standText[lauf.stand]}</span>}
        <span className="pf-zeit" title={new Date(lauf.gestartetAm).toLocaleString("de-DE")}>
          {zeitText(lauf.gestartetAm)}
        </span>
        {lauf.neu && (
          <button className="symbol-knopf" onClick={gelesen} title="Gelesen" aria-label="Gelesen">
            <Zeichen name="haken" groesse={14} />
          </button>
        )}
      </div>

      {auf && (
        <div className="pf-inhalt">
          {text ? <div className="pf-ergebnis-text">{lauf.ergebnis ? <Markdown text={lauf.ergebnis} /> : <p>{lauf.meldung}</p>}</div> : null}
          <div className="pf-aktionen">
            <button className="knopf klein" onClick={oeffnen} title="Als Chat öffnen und weiterschreiben">
              Öffnen
            </button>
            {lauf.ergebnis && <KopierKnopf text={lauf.ergebnis} titel="Ergebnis kopieren" />}
            {lauf.agent && (
              <span className="pf-agent">
                <Zeichen name="agent" groesse={12} />
                {lauf.agent}
              </span>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

// Ein Lauf einer geplanten Aufgabe – gebaut wie eine Karte im Postfach: zugeklappt eine Zeile mit Stand, Zeit und
// der ersten Zeile des Ergebnisses; aufgeklappt das Ergebnis, „Öffnen“ (der Lauf als Chat zum Weiterschreiben),
// Kopieren, der Ablauf und Löschen. Wartet der Lauf auf eine Freigabe oder Rückfrage, steht „Öffnen“ gleich in der
// Zeile – im Chat des Laufs stehen die Karten wie in jedem Chat (oder im Postfach).
import { useState } from "react";
import type { GeplanterLauf, LaufStand } from "../../../gemeinsam/geplant.ts";
import { creditText } from "../../verbrauch-text.ts";
import { KiVerlauf } from "../KiVerlauf.tsx";
import { KopierKnopf } from "../KopierKnopf.tsx";
import { Markdown } from "../Markdown.tsx";
import { ersteZeile } from "../postfach/texte.ts";
import { Zeichen, type ZeichenName } from "../Zeichen.tsx";
import { standKlasse, standText, zeitText } from "./texte.ts";

const zeichen: Record<Exclude<LaufStand, "laeuft">, ZeichenName> = { wartet: "schild", fertig: "haken", fehler: "warnung", abgebrochen: "kreuz" };

interface Eigenschaften {
  lauf: GeplanterLauf;
  /** Beendet und beim Ansehen noch nicht gesehen */
  neu: boolean;
  /** Der neueste Lauf ist gleich aufgeklappt */
  anfangsOffen: boolean;
  oeffnen: () => void;
  loeschen: () => void;
}

export function LaufKarte({ lauf, neu, anfangsOffen, oeffnen, loeschen }: Eigenschaften) {
  const [auf, setAuf] = useState(anfangsOffen);
  // Den Ablauf erst laden, wenn er aufgeklappt wird – sonst holte jede Karte ihren ganzen Verlauf
  const [ablaufOffen, setAblaufOffen] = useState(false);
  const imGang = lauf.stand === "laeuft" || lauf.stand === "wartet";
  const text = lauf.ergebnis ?? lauf.meldung ?? "";

  return (
    <article className={`pf-karte geplant-lauf-karte ${lauf.stand}${imGang ? " offen" : ""}${neu ? " ungelesen" : ""}`}>
      <div className="pf-kopf">
        <button className="pf-aufklappen" onClick={() => setAuf(!auf)} aria-expanded={auf}>
          <span className={`pf-symbol ${lauf.stand}`}>{lauf.stand === "laeuft" ? <span className="kreisel klein" /> : <Zeichen name={zeichen[lauf.stand]} groesse={14} />}</span>
          <span className="pf-titel">
            <span className="pf-name" title={new Date(lauf.gestartetAm).toLocaleString("de-DE")}>
              {zeitText(lauf.gestartetAm)}
            </span>
            {!auf && text && <span className="pf-kurz">{ersteZeile(text)}</span>}
          </span>
        </button>
        {lauf.stand !== "fertig" && <span className={`lauf-status ${standKlasse[lauf.stand]}`}>{standText[lauf.stand]}</span>}
        {lauf.stand === "wartet" && (
          <button className="knopf klein haupt" onClick={oeffnen} title={lauf.offenImPostfach > 1 ? `${lauf.offenImPostfach} Entscheidungen offen` : "Freigeben oder antworten"}>
            Öffnen
          </button>
        )}
      </div>

      {auf && (
        <div className="pf-inhalt">
          {lauf.ergebnis && (
            <div className="antwort">
              <Markdown text={lauf.ergebnis} />
            </div>
          )}
          {lauf.meldung && (lauf.stand === "fehler" || lauf.stand === "abgebrochen") && <div className="fehler-klein">{lauf.meldung}</div>}
          {lauf.stand === "laeuft" && !lauf.ergebnis && <p className="leise-text">Der Agent arbeitet …</p>}
          {!imGang && !lauf.ergebnis && !lauf.meldung && <p className="leise-text">Keine Antwort.</p>}

          <div className="pf-aktionen">
            <button className="knopf klein" onClick={oeffnen} title="Als Chat öffnen und weiterschreiben">
              Öffnen
            </button>
            {lauf.ergebnis && <KopierKnopf text={lauf.ergebnis} titel="Ergebnis kopieren" />}
            <button className={ablaufOffen ? "knopf klein leise aktiv" : "knopf klein leise"} onClick={() => setAblaufOffen(!ablaufOffen)} aria-expanded={ablaufOffen}>
              Ablauf
            </button>
            <span className="leiste-luecke" />
            {lauf.ausloeser === "manuell" && <span className="pf-leise">von Hand</span>}
            {lauf.weitergeschrieben && (
              <span className="pf-leise" title="Oben steht die letzte Antwort, der ganze Verlauf unter „Öffnen“">
                weitergeschrieben
              </span>
            )}
            {lauf.verbrauch.aufrufe > 0 && <span className="pf-leise">{creditText(lauf.verbrauch)}</span>}
            {!imGang && (
              <button className="symbol-knopf" onClick={loeschen} title="Lauf löschen (Verlauf und Arbeitsordner)" aria-label="Lauf löschen">
                <Zeichen name="papierkorb" groesse={14} />
              </button>
            )}
          </div>
          {ablaufOffen && <KiVerlauf aufgabeId={lauf.aufgabeId} />}
        </div>
      )}
    </article>
  );
}

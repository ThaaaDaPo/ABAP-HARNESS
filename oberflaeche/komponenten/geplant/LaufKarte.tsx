// Ein Lauf einer geplanten Aufgabe: wann, Stand, das Ergebnis groß (Markdown), der Ablauf
// aufklappbar. „Öffnen“ zeigt den Lauf als Chat zum Weiterschreiben. Wartet er auf eine Freigabe oder
// Rückfrage, geht das im Chat des Laufs (dort stehen die Karten wie in jedem Chat) oder im Postfach.
import { useState } from "react";
import type { GeplanterLauf } from "../../../gemeinsam/geplant.ts";
import { creditText } from "../../verbrauch-text.ts";
import { KiVerlauf } from "../KiVerlauf.tsx";
import { KopierKnopf } from "../KopierKnopf.tsx";
import { Markdown } from "../Markdown.tsx";
import { Zeichen } from "../Zeichen.tsx";
import { standKlasse, standText, zeitText } from "./texte.ts";

interface Eigenschaften {
  lauf: GeplanterLauf;
  /** Beendet und beim Ansehen noch nicht gesehen */
  neu: boolean;
  oeffnen: () => void;
  loeschen: () => void;
  zumPostfach: () => void;
}

export function LaufKarte({ lauf, neu, oeffnen, loeschen, zumPostfach }: Eigenschaften) {
  // Den Ablauf erst laden, wenn er aufgeklappt wird – sonst holte jede Karte ihren ganzen Verlauf
  const [ablaufOffen, setAblaufOffen] = useState(false);
  const imGang = lauf.stand === "laeuft" || lauf.stand === "wartet";

  return (
    <article className={`geplant-lauf-karte ${lauf.stand}${neu ? " neu" : ""}`}>
      <header className="karten-kopf">
        <span className="geplant-lauf-zeit">{zeitText(lauf.gestartetAm)}</span>
        <span className={`lauf-status ${standKlasse[lauf.stand]}`}>{standText[lauf.stand]}</span>
        {neu && <span className="neu-marke">neu</span>}
        {lauf.ausloeser === "manuell" && <span className="leise-text">von Hand gestartet</span>}
        <span className="leiste-luecke" />
        {lauf.verbrauch.aufrufe > 0 && <span className="leise-text">{creditText(lauf.verbrauch)}</span>}
        {lauf.ergebnis && <KopierKnopf text={lauf.ergebnis} titel="Ergebnis kopieren" />}
        <button className="knopf-klein" onClick={oeffnen} title="Den Lauf als Chat öffnen – dort kannst du weiterschreiben">
          Öffnen
        </button>
        {!imGang && (
          <button className="symbol-knopf" onClick={loeschen} title="Diesen Lauf löschen (Verlauf und Arbeitsordner)" aria-label="Lauf löschen">
            <Zeichen name="papierkorb" groesse={14} />
          </button>
        )}
      </header>

      {lauf.stand === "wartet" && (
        <div className="warnleiste-klein geplant-wartet">
          <span>
            {lauf.offenImPostfach > 1 ? `Wartet auf ${lauf.offenImPostfach} Entscheidungen.` : "Wartet auf deine Entscheidung."} Freigeben oder antworten kannst du im
            Chat des Laufs oder im Postfach.
          </span>
          <span className="leiste-luecke" />
          <button className="knopf-klein haupt" onClick={oeffnen} title="Den Lauf als Chat öffnen – dort stehen die Freigaben und Rückfragen">
            Im Chat freigeben
          </button>
          <button className="knopf-klein" onClick={zumPostfach}>
            Zum Postfach
          </button>
        </div>
      )}
      {lauf.stand === "laeuft" && !lauf.ergebnis && (
        <p className="leise-text">
          <span className="kreisel klein" /> Der Agent arbeitet …{" "}
          <button className="karten-chat" onClick={oeffnen}>
            zusehen
          </button>
        </p>
      )}
      {lauf.ergebnis && (
        <div className="antwort">
          <Markdown text={lauf.ergebnis} />
        </div>
      )}
      {lauf.meldung && (lauf.stand === "fehler" || lauf.stand === "abgebrochen") && <div className="fehler-klein">{lauf.meldung}</div>}
      {!imGang && !lauf.ergebnis && !lauf.meldung && <p className="leer">Keine Antwort.</p>}
      {lauf.weitergeschrieben && <p className="hinweis">Du hast im Lauf weitergeschrieben – oben steht die letzte Antwort, der ganze Verlauf unter „Öffnen“.</p>}

      <details className="geplant-ablauf" onToggle={(e) => setAblaufOffen((e.target as HTMLDetailsElement).open)}>
        <summary>Ablauf</summary>
        {ablaufOffen && <KiVerlauf aufgabeId={lauf.aufgabeId} />}
      </details>
    </article>
  );
}

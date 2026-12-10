// Aufklappliste im Design der App statt des <select> vom Betriebssystem – das sah unter Windows
// fremd aus. Öffnet nach oben, weil sie unter dem Eingabefeld sitzt. Bedienbar mit Maus und Tastatur
// (Pfeile, Pos1/Ende, Enter, Esc). `details` zeigt zum markierten Eintrag eine Karte daneben,
// z. B. die Preise eines Modells.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Zeichen } from "./Zeichen.tsx";

export interface AuswahlEintrag {
  wert: string;
  text: string;
  /** Leise rechts in der Zeile, z. B. der Kostenfaktor */
  zusatz?: string;
}

interface Eigenschaften {
  wert: string;
  eintraege: AuswahlEintrag[];
  waehle: (wert: string) => void;
  bezeichnung: string;
  titel?: string;
  /** Zeichen vor dem gewählten Text */
  vorne?: ReactNode;
  klasse?: string;
  details?: (wert: string) => ReactNode;
}

export function Auswahl({ wert, eintraege, waehle, bezeichnung, titel, vorne, klasse = "", details }: Eigenschaften) {
  const [offen, setOffen] = useState(false);
  const [markiert, setMarkiert] = useState(0);
  const huelle = useRef<HTMLDivElement>(null);
  const liste = useRef<HTMLUListElement>(null);
  const id = useId();
  const gewaehlt = eintraege.find((e) => e.wert === wert);

  // Klick daneben schließt
  useEffect(() => {
    if (!offen) return;
    const schliessen = (e: MouseEvent) => {
      if (!huelle.current?.contains(e.target as Node)) setOffen(false);
    };
    document.addEventListener("mousedown", schliessen);
    return () => document.removeEventListener("mousedown", schliessen);
  }, [offen]);

  // Mit der Tastatur markiert: in den sichtbaren Bereich holen
  useEffect(() => {
    if (offen) liste.current?.children[markiert]?.scrollIntoView({ block: "nearest" });
  }, [offen, markiert]);

  function oeffnen() {
    setMarkiert(Math.max(0, eintraege.findIndex((e) => e.wert === wert)));
    setOffen(true);
  }

  function nimm(index: number) {
    const eintrag = eintraege[index];
    setOffen(false);
    if (eintrag && eintrag.wert !== wert) waehle(eintrag.wert);
  }

  function taste(e: KeyboardEvent) {
    const letzter = eintraege.length - 1;
    const bewege = (ziel: number) => {
      e.preventDefault();
      if (!offen) return oeffnen();
      setMarkiert(Math.min(letzter, Math.max(0, ziel)));
    };
    switch (e.key) {
      case "ArrowDown":
        return bewege(markiert + 1);
      case "ArrowUp":
        return bewege(markiert - 1);
      case "Home":
        return bewege(0);
      case "End":
        return bewege(letzter);
      case "Enter":
      case " ":
        e.preventDefault();
        return offen ? nimm(markiert) : oeffnen();
      case "Escape":
        if (offen) e.preventDefault();
        return setOffen(false);
      case "Tab":
        return setOffen(false);
    }
  }

  const karte = offen && details && eintraege[markiert] ? details(eintraege[markiert].wert) : null;

  return (
    <div ref={huelle} className={`auswahl ${klasse}`}>
      <button
        type="button"
        className={`leiste-wahl ${offen ? "offen" : ""}`}
        title={offen ? undefined : titel}
        aria-label={bezeichnung}
        aria-haspopup="listbox"
        aria-expanded={offen}
        aria-controls={id}
        aria-activedescendant={offen ? `${id}-${markiert}` : undefined}
        onClick={() => (offen ? setOffen(false) : oeffnen())}
        onKeyDown={taste}
      >
        {vorne}
        <span className="auswahl-text">{gewaehlt?.text ?? wert}</span>
        <Zeichen name="pfeil" groesse={11} />
      </button>
      {offen && (
        <div className="auswahl-aufklapp">
          <ul ref={liste} id={id} role="listbox" aria-label={bezeichnung} className="auswahl-liste">
            {eintraege.map((e, i) => (
              <li
                key={e.wert}
                id={`${id}-${i}`}
                role="option"
                aria-selected={e.wert === wert}
                className={i === markiert ? "markiert" : ""}
                onMouseEnter={() => setMarkiert(i)}
                // mousedown statt click: der Knopf behält den Fokus
                onMouseDown={(ereignis) => {
                  ereignis.preventDefault();
                  nimm(i);
                }}
              >
                <span className="auswahl-eintrag-text">{e.text}</span>
                {e.zusatz && <span className="auswahl-zusatz">{e.zusatz}</span>}
                <span className="auswahl-haken">{e.wert === wert && <Zeichen name="haken" groesse={13} />}</span>
              </li>
            ))}
          </ul>
          {karte && <div className="auswahl-karte">{karte}</div>}
        </div>
      )}
    </div>
  );
}

// Bausteine der Agenten-Seite: ein Bereich (Werkzeuge, Skills, …) mit Titel und „+“, darin je zugeordnetem
// Eintrag eine Zeile – Symbol, Name, kurze Beschreibung, rechts Regel oder Entfernen; manche aufklappbar.
import { useState, type ReactNode } from "react";
import { Zeichen, type ZeichenName } from "../Zeichen.tsx";

interface BereichEigenschaften {
  titel: string;
  anzahl?: number;
  /** Öffnet die Leiste rechts auf diesem Bereich */
  hinzufuegen?: () => void;
  /** Text der leeren Zeile, z. B. „Werkzeug hinzufügen“ */
  leerText?: string;
  children?: ReactNode;
}

export function Bereich({ titel, anzahl = 0, hinzufuegen, leerText, children }: BereichEigenschaften) {
  return (
    <section className="agent-bereich">
      <header className="bereich-kopf">
        <h3>{titel}</h3>
        {anzahl > 0 && <span className="bereich-zahl">{anzahl}</span>}
        <span className="leiste-luecke" />
        {hinzufuegen && anzahl > 0 && (
          <button type="button" className="knopf-symbol" onClick={hinzufuegen} title={`${titel}: hinzufügen`}>
            <Zeichen name="plus" groesse={15} />
          </button>
        )}
      </header>
      <div className="zuordnungen">
        {children}
        {anzahl === 0 && hinzufuegen && (
          <button type="button" className="zuordnung-leer" onClick={hinzufuegen}>
            <Zeichen name="plus" groesse={14} /> {leerText ?? "Hinzufügen"}
          </button>
        )}
      </div>
    </section>
  );
}

interface ZeilenEigenschaften {
  zeichen: ZeichenName;
  name: ReactNode;
  beschreibung?: string;
  /** Kleine Marke hinter dem Namen, z. B. „fest“ */
  marke?: ReactNode;
  /** Zugeordnet, aber nicht (mehr) vorhanden */
  fehlt?: string;
  /** Rechts vor dem Entfernen, z. B. die Regel */
  rechts?: ReactNode;
  entfernen?: () => void;
  /** Inhalt zum Aufklappen */
  details?: ReactNode;
  titel?: string;
}

export function Zuordnung({ zeichen, name, beschreibung, marke, fehlt, rechts, entfernen, details, titel }: ZeilenEigenschaften) {
  const [offen, setOffen] = useState(false);
  return (
    <div className={`zuordnung${fehlt ? " fehlt" : ""}${offen ? " offen" : ""}`}>
      <div className={details ? "zuordnung-zeile klickbar" : "zuordnung-zeile"} onClick={details ? () => setOffen(!offen) : undefined} title={titel}>
        <span className="zuordnung-symbol">
          <Zeichen name={zeichen} groesse={15} />
        </span>
        <span className="zuordnung-text">
          <span className="zuordnung-name">
            {name}
            {marke}
            {fehlt && <span className="marke fehler">{fehlt}</span>}
          </span>
          {beschreibung && <span className="zuordnung-beschreibung">{beschreibung}</span>}
        </span>
        {rechts}
        {details && (
          <span className="zuordnung-pfeil">
            <Zeichen name={offen ? "hoch" : "runter"} groesse={14} />
          </span>
        )}
        {entfernen && (
          <button
            type="button"
            className="knopf-symbol zuordnung-weg"
            onClick={(e) => {
              e.stopPropagation();
              entfernen();
            }}
            title="Entfernen"
          >
            <Zeichen name="kreuz" groesse={14} />
          </button>
        )}
      </div>
      {offen && details && <div className="zuordnung-details">{details}</div>}
    </div>
  );
}

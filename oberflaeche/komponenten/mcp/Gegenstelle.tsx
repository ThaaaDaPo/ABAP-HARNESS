// Umschalter für die Gegenstelle eines eingebauten Servers (Übung | echt) – im Stil von „Formular | Markdown“.
interface Option<T extends string> {
  wert: T;
  text: string;
  titel?: string;
}

interface Eigenschaften<T extends string> {
  optionen: Option<T>[];
  wert: T;
  aendere: (wert: T) => void;
  deaktiviert?: boolean;
}

export function Gegenstelle<T extends string>({ optionen, wert, aendere, deaktiviert }: Eigenschaften<T>) {
  return (
    <div className="feld">
      <span className="feld-titel">Gegenstelle</span>
      <div className="modus-umschalter gegenstelle" role="tablist" aria-label="Gegenstelle">
        {optionen.map((o) => (
          <button
            key={o.wert}
            type="button"
            role="tab"
            aria-selected={o.wert === wert}
            className={o.wert === wert ? "aktiv" : ""}
            onClick={() => aendere(o.wert)}
            disabled={deaktiviert}
            title={o.titel}
          >
            {o.text}
          </button>
        ))}
      </div>
    </div>
  );
}

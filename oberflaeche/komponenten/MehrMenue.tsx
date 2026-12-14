// Ein kleines Menü hinter einem Symbolknopf („⋯“) – für seltene Aktionen wie Exportieren oder Löschen, damit
// die Kopfzeilen nicht voller Knöpfe stehen. Klick daneben oder Esc schließt.
import { useEffect, useRef, useState } from "react";
import { Zeichen, type ZeichenName } from "./Zeichen.tsx";

export interface MenueEintrag {
  titel: string;
  zeichen?: ZeichenName;
  aktion?: () => void;
  /** Statt einer Aktion: Link zum Herunterladen */
  herunterladen?: string;
  gefaehrlich?: boolean;
  deaktiviert?: boolean;
}

interface Eigenschaften {
  eintraege: MenueEintrag[];
  zeichen?: ZeichenName;
  titel?: string;
}

export function MehrMenue({ eintraege, zeichen = "mehr", titel = "Weitere Aktionen" }: Eigenschaften) {
  const [offen, setOffen] = useState(false);
  const huelle = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!offen) return;
    const daneben = (e: MouseEvent) => {
      if (!huelle.current?.contains(e.target as Node)) setOffen(false);
    };
    const taste = (e: KeyboardEvent) => e.key === "Escape" && setOffen(false);
    document.addEventListener("mousedown", daneben);
    document.addEventListener("keydown", taste);
    return () => {
      document.removeEventListener("mousedown", daneben);
      document.removeEventListener("keydown", taste);
    };
  }, [offen]);

  return (
    <div className="mehr-menue" ref={huelle}>
      <button type="button" className={offen ? "knopf-symbol gross offen" : "knopf-symbol gross"} onClick={() => setOffen(!offen)} title={titel} aria-haspopup="menu" aria-expanded={offen}>
        <Zeichen name={zeichen} groesse={16} />
      </button>
      {offen && (
        <div className="mehr-liste" role="menu">
          {eintraege.map((e) => {
            const inhalt = (
              <>
                {e.zeichen && <Zeichen name={e.zeichen} groesse={14} />}
                {e.titel}
              </>
            );
            const klasse = e.gefaehrlich ? "mehr-eintrag gefaehrlich" : "mehr-eintrag";
            return e.herunterladen ? (
              <a key={e.titel} role="menuitem" className={klasse} href={e.herunterladen} download onClick={() => setOffen(false)}>
                {inhalt}
              </a>
            ) : (
              <button
                key={e.titel}
                type="button"
                role="menuitem"
                className={klasse}
                disabled={e.deaktiviert}
                onClick={() => {
                  setOffen(false);
                  e.aktion?.();
                }}
              >
                {inhalt}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

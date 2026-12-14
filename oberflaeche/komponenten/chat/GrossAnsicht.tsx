// Großansicht über dem Chat (E-160): eine Datei oder ein ABAP-Objekt aus der Spalte rechts, groß.
// Gibt es vorher und nachher, wählt David oben „Vorher | Vergleich | Nachher“; sonst steht nur der Inhalt da.
// Mehrere Teile (z. B. Klasse mit Testklasse) wählt er oben daneben. Esc oder ✕ schließt.
import { useEffect, useState } from "react";
import { Nebeneinander } from "../Nebeneinander.tsx";
import { Zeichen } from "../Zeichen.tsx";

export interface AnsichtsTeil {
  name: string;
  /** null = gab es nicht bzw. nicht als Text */
  vorher: string | null;
  nachher: string | null;
}

export interface AnsichtsInhalt {
  titel: string;
  /** Zum Herunterladen (Dateien im Arbeitsordner, Projektdateien) */
  download?: string;
  /** Lädt die Teile erst beim Öffnen */
  lade: () => Promise<AnsichtsTeil[]>;
}

type Modus = "vorher" | "vergleich" | "nachher";

/** Der Umbruch am Dateiende ist keine eigene Zeile */
const ohneSchluss = (text: string | null) => (text ?? "").replace(/\n$/, "");

/** Ein Stand mit Zeilennummern, ohne Vergleich */
function Inhalt({ text }: { text: string }) {
  const zeilen = ohneSchluss(text).split("\n");
  return (
    <div className="gross-inhalt">
      <table>
        <tbody>
          {zeilen.map((zeile, i) => (
            <tr key={i}>
              <td className="nr">{i + 1}</td>
              <td className="code">{zeile || " "}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GrossAnsicht({ inhalt, schliesse }: { inhalt: AnsichtsInhalt; schliesse: () => void }) {
  const [teile, setTeile] = useState<AnsichtsTeil[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [teilNr, setTeilNr] = useState(0);
  const [modus, setModus] = useState<Modus>("vergleich");

  useEffect(() => {
    setTeile(null);
    setFehler(null);
    setTeilNr(0);
    inhalt.lade().then(setTeile, (f: Error) => setFehler(f.message));
  }, [inhalt]);

  useEffect(() => {
    const taste = (e: KeyboardEvent) => e.key === "Escape" && schliesse();
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [schliesse]);

  const teil = teile?.[teilNr] ?? null;
  const beide = teil !== null && teil.vorher !== null && teil.nachher !== null;
  // Nur eine Seite da (neu, gelöscht, Projektdatei): ohne Umschalter
  const zeige: Modus = beide ? modus : teil?.nachher !== null ? "nachher" : "vorher";

  return (
    <div className="gross-ansicht">
      <header className="gross-kopf">
        <span className="gross-titel" title={inhalt.titel}>{inhalt.titel}</span>
        {teile && teile.length > 1 && (
          <span className="modus-umschalter">
            {teile.map((t, i) => (
              <button key={t.name} className={i === teilNr ? "aktiv" : ""} onClick={() => setTeilNr(i)}>
                {t.name}
              </button>
            ))}
          </span>
        )}
        <span className="leiste-luecke" />
        {beide && (
          <span className="modus-umschalter">
            {(["vorher", "vergleich", "nachher"] as const).map((m) => (
              <button key={m} className={modus === m ? "aktiv" : ""} onClick={() => setModus(m)}>
                {m === "vorher" ? "Vorher" : m === "vergleich" ? "Vergleich" : "Nachher"}
              </button>
            ))}
          </span>
        )}
        {inhalt.download && (
          <a className="knopf-symbol" href={inhalt.download} download title="Herunterladen">
            <Zeichen name="herunterladen" groesse={15} />
          </a>
        )}
        <button className="knopf-symbol" onClick={schliesse} title="Schließen (Esc)">
          <Zeichen name="kreuz" groesse={15} />
        </button>
      </header>
      <div className="gross-koerper">
        {fehler && <div className="fehlerleiste">{fehler}</div>}
        {!teile && !fehler && <div className="leise-text">Lädt …</div>}
        {teile?.length === 0 && <div className="leise-text">Kein Inhalt.</div>}
        {teil && zeige === "vergleich" && <Nebeneinander titel={teil.name} vorher={ohneSchluss(teil.vorher)} nachher={ohneSchluss(teil.nachher)} />}
        {teil && zeige !== "vergleich" && (teil[zeige] !== null ? <Inhalt text={teil[zeige]!} /> : <div className="leise-text">Nicht als Text lesbar.</div>)}
      </div>
    </div>
  );
}

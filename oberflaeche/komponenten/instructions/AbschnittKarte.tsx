// Ein Abschnitt im Editor: gelesen als fertiges Markdown, ein Klick öffnet ihn zum Schreiben – Titel,
// Ebene und Text mit Werkzeugleiste. Jede Änderung geht sofort in die Datei (den Entwurf); gespeichert
// wird oben mit „Speichern“.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sichtbarerText, type Abschnitt } from "../../../gemeinsam/markdown/abschnitte.ts";
import { Markdown } from "../Markdown.tsx";
import { Zeichen } from "../Zeichen.tsx";
import { Werkzeugleiste } from "./Werkzeugleiste.tsx";

interface Eigenschaften {
  abschnitt: Abschnitt;
  /** Was in diesen Abschnitt gehört (passende Vorlage), sonst null */
  hinweis: string | null;
  bearbeiten: boolean;
  setzeBearbeiten: (an: boolean) => void;
  aendere: (titel: string, text: string, ebene: number) => void;
  loesche: () => void;
  hoch?: () => void;
  runter?: () => void;
}

/** Das Textfeld wächst mit dem Text, statt einen eigenen Scrollbalken zu bekommen */
function passeHoeheAn(feld: HTMLTextAreaElement | null) {
  if (!feld) return;
  feld.style.height = "auto";
  feld.style.height = `${feld.scrollHeight + 2}px`;
}

export function AbschnittKarte({ abschnitt, hinweis, bearbeiten, setzeBearbeiten, aendere, loesche, hoch, runter }: Eigenschaften) {
  const einleitung = abschnitt.ebene === 0;
  // Während des Schreibens gilt der eigene Stand – sonst gingen Leerzeilen am Ende beim Tippen verloren
  const [titel, setTitel] = useState(abschnitt.titel);
  const [text, setText] = useState(sichtbarerText(abschnitt));
  const feld = useRef<HTMLTextAreaElement>(null);
  const karte = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!bearbeiten) {
      setTitel(abschnitt.titel);
      setText(sichtbarerText(abschnitt));
    }
  }, [abschnitt, bearbeiten]);

  useLayoutEffect(() => passeHoeheAn(feld.current), [text, bearbeiten]);

  useEffect(() => {
    if (!bearbeiten) return;
    karte.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    feld.current?.focus();
  }, [bearbeiten]);

  function setzeText(neu: string) {
    setText(neu);
    aendere(titel, neu, abschnitt.ebene);
  }

  const inhalt = sichtbarerText(abschnitt);

  return (
    <section ref={karte} className={`abschnitt-karte${bearbeiten ? " bearbeiten" : ""}${einleitung ? " einleitung" : ""}`}>
      <header className="abschnitt-kopf">
        {einleitung ? (
          <span className="abschnitt-titel leise">Einleitung (vor dem ersten Abschnitt)</span>
        ) : bearbeiten ? (
          <>
            <select
              className="abschnitt-ebene"
              value={abschnitt.ebene}
              onChange={(e) => aendere(titel, text, Number(e.target.value))}
              title="Ebene der Überschrift: # Titel des Dokuments, ## Abschnitt"
            >
              <option value={1}>#</option>
              <option value={2}>##</option>
            </select>
            <input
              className="abschnitt-titel-eingabe"
              value={titel}
              onChange={(e) => {
                setTitel(e.target.value);
                aendere(e.target.value, text, abschnitt.ebene);
              }}
              placeholder="Überschrift"
            />
          </>
        ) : (
          <button type="button" className={`abschnitt-titel ebene-${abschnitt.ebene}`} onClick={() => setzeBearbeiten(true)}>
            <span className="abschnitt-marke">{"#".repeat(abschnitt.ebene)}</span> {abschnitt.titel}
          </button>
        )}
        <span className="leiste-luecke" />
        <div className="abschnitt-aktionen">
          {hoch && (
            <button type="button" className="knopf-symbol" onClick={hoch} title="Nach oben">
              <Zeichen name="hoch" groesse={14} />
            </button>
          )}
          {runter && (
            <button type="button" className="knopf-symbol" onClick={runter} title="Nach unten">
              <Zeichen name="runter" groesse={14} />
            </button>
          )}
          {!bearbeiten && (
            <button type="button" className="knopf-symbol" onClick={() => setzeBearbeiten(true)} title="Bearbeiten">
              <Zeichen name="stift" groesse={14} />
            </button>
          )}
          <button
            type="button"
            className="knopf-symbol"
            onClick={() => {
              if (!inhalt || confirm(`Abschnitt „${abschnitt.titel || "Einleitung"}“ samt Text entfernen?`)) loesche();
            }}
            title="Abschnitt entfernen"
          >
            <Zeichen name="papierkorb" groesse={14} />
          </button>
        </div>
      </header>

      {hinweis && bearbeiten && <p className="abschnitt-hinweis">{hinweis}</p>}

      {bearbeiten ? (
        <>
          <Werkzeugleiste feld={feld} aendere={setzeText} />
          <textarea
            ref={feld}
            className="abschnitt-text"
            value={text}
            onChange={(e) => setzeText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setzeBearbeiten(false);
            }}
            spellCheck
            placeholder="Text in Markdown – die Knöpfe oben helfen beim Formatieren."
          />
          <div className="knopfreihe">
            <button type="button" className="knopf klein" onClick={() => setzeBearbeiten(false)}>
              <Zeichen name="haken" groesse={13} /> Fertig
            </button>
            <span className="hinweis">Esc schließt; gespeichert wird oben.</span>
          </div>
        </>
      ) : (
        <div className="abschnitt-inhalt" onClick={() => setzeBearbeiten(true)} title="Klicken zum Bearbeiten">
          {inhalt ? <Markdown text={inhalt} /> : <span className="leer">{hinweis ?? "Leer – klicken zum Schreiben."}</span>}
        </div>
      )}
    </section>
  );
}

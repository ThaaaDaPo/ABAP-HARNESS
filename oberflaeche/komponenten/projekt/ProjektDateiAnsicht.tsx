// Eine Datei des Projekts in der Mitte der Projektseite: Gedächtnis als Markdown, zum Bearbeiten als Text;
// Quellen nur lesen (der ausgelesene Text) und herunterladen. Die Agenten schreiben dieselben Dateien – lädt die
// Seite neu, während David bearbeitet, bleibt sein Entwurf stehen.
import { useEffect, useState } from "react";
import { hauptDatei, type ProjektDatei } from "../../../gemeinsam/projekt.ts";
import * as api from "../../api.ts";
import { groessenText } from "../../dateien-lesen.ts";
import { zeitText } from "../geplant/texte.ts";
import { Markdown } from "../Markdown.tsx";
import { Zeichen } from "../Zeichen.tsx";

/** Wie hauptDateiRichtwert auf dem Server – darüber wird jede neue Sitzung unnötig teuer */
const richtwert = 8_000;

interface Eigenschaften {
  projektId: string;
  datei: ProjektDatei;
  geaendert: () => void;
  geloescht: () => void;
}

export function ProjektDateiAnsicht({ projektId, datei, geaendert, geloescht }: Eigenschaften) {
  const [inhalt, setInhalt] = useState<string | null>(null);
  const [entwurf, setEntwurf] = useState<string | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const quelle = datei.art === "quelle";

  // Neu laden, wenn sich die Datei ändert (der Agent schreibt) – nicht, während David bearbeitet
  useEffect(() => {
    setFehler(null);
    api
      .holeProjektDatei(projektId, datei.textPfad ?? datei.pfad)
      .then((d) => setInhalt(d.text))
      .catch((e) => {
        setInhalt(null);
        setFehler(e.message);
      });
  }, [projektId, datei.pfad, datei.textPfad, datei.geaendertAm]);

  async function speichere() {
    if (entwurf === null) return;
    try {
      await api.speichereProjektDatei(projektId, datei.pfad, entwurf);
      setInhalt(entwurf);
      setEntwurf(null);
      geaendert();
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  async function loesche() {
    if (!confirm(`${datei.pfad} löschen?`)) return;
    try {
      await api.loescheProjektDatei(projektId, datei.pfad);
      geloescht();
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  const markdown = datei.pfad.toLowerCase().endsWith(".md");
  const zuGross = datei.pfad === hauptDatei && inhalt !== null && inhalt.length > richtwert;

  return (
    <div className="projekt-mitte-inhalt projekt-datei">
      <div className="projekt-datei-leiste">
        <span className="leise-text" title={quelle ? "Quelle – nur lesen" : "Gedächtnis – die Agenten pflegen es selbst"}>
          {groessenText(datei.groesse)} · {zeitText(datei.geaendertAm)}
        </span>
        {zuGross && (
          <span className="marke warnung" title={`${inhalt!.length.toLocaleString("de-DE")} Zeichen – geht ganz in jede neue Sitzung. Details besser nach notizen/ auslagern.`}>
            groß
          </span>
        )}
        <span className="leiste-luecke" />
        {entwurf === null ? (
          <>
            {!quelle && inhalt !== null && (
              <button className="knopf-symbol" onClick={() => setEntwurf(inhalt)} title="Bearbeiten">
                <Zeichen name="stift" groesse={15} />
              </button>
            )}
            <a className="knopf-symbol" href={api.projektDateiAdresse(projektId, datei.pfad)} download title="Herunterladen">
              <Zeichen name="herunterladen" groesse={15} />
            </a>
            {datei.pfad !== hauptDatei && (
              <button className="knopf-symbol" onClick={() => void loesche()} title="Löschen">
                <Zeichen name="papierkorb" groesse={15} />
              </button>
            )}
          </>
        ) : (
          <>
            <button className="knopf leise klein" onClick={() => setEntwurf(null)}>
              Abbrechen
            </button>
            <button className="knopf haupt klein" onClick={() => void speichere()} disabled={entwurf === inhalt}>
              Speichern
            </button>
          </>
        )}
      </div>
      {fehler && <div className="fehlerleiste">{fehler}</div>}
      {entwurf !== null ? (
        <textarea className="editor projekt-editor" value={entwurf} onChange={(e) => setEntwurf(e.target.value)} spellCheck={false} autoFocus />
      ) : inhalt === null ? (
        !fehler && <div className="leer">Lädt …</div>
      ) : markdown ? (
        <div className="projekt-markdown" onDoubleClick={() => !quelle && setEntwurf(inhalt)}>
          <Markdown text={inhalt} />
        </div>
      ) : (
        <pre className="fest-text">{inhalt}</pre>
      )}
    </div>
  );
}

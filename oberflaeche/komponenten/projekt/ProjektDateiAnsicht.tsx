// Eine Datei des Projekts: Gedächtnis als Markdown-Vorschau, zum Bearbeiten als Text; Quellen nur lesen
// (der ausgelesene Text) und herunterladen. Die Agenten schreiben dieselben Dateien – lädt die Seite neu,
// während David bearbeitet, bleibt sein Entwurf stehen.
import { useEffect, useState } from "react";
import { hauptDatei, type ProjektDatei } from "../../../gemeinsam/projekt.ts";
import * as api from "../../api.ts";
import { groessenText } from "../../dateien-lesen.ts";
import { Markdown } from "../Markdown.tsx";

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
      .holeProjektDatei(projektId, datei.pfad)
      .then((d) => setInhalt(d.text))
      .catch((e) => {
        setInhalt(null);
        setFehler(e.message);
      });
  }, [projektId, datei.pfad, datei.geaendertAm]);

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
    if (!confirm(`${datei.pfad} löschen? Die Agenten des Projekts finden sie dann nicht mehr.`)) return;
    try {
      await api.loescheProjektDatei(projektId, datei.pfad);
      geloescht();
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  const markdown = datei.pfad.toLowerCase().endsWith(".md");

  return (
    <>
      <div className="server-kopf">
        <h2>{datei.pfad}</h2>
        <div className="knopfreihe">
          {entwurf === null ? (
            <>
              {!quelle && inhalt !== null && (
                <button className="knopf" onClick={() => setEntwurf(inhalt)}>
                  Bearbeiten
                </button>
              )}
              <a className="knopf" href={api.projektDateiAdresse(projektId, datei.pfad)} download>
                Herunterladen
              </a>
              {datei.pfad !== hauptDatei && (
                <button className="knopf" onClick={() => void loesche()}>
                  Löschen
                </button>
              )}
            </>
          ) : (
            <>
              <button className="knopf haupt" onClick={() => void speichere()} disabled={entwurf === inhalt}>
                Speichern
              </button>
              <button className="knopf" onClick={() => setEntwurf(null)}>
                Verwerfen
              </button>
            </>
          )}
        </div>
      </div>
      <p className="hinweis">
        {groessenText(datei.groesse)} · geändert {new Date(datei.geaendertAm).toLocaleString("de-DE")}
        {quelle ? (datei.textPfad ? " · Quelle; der Agent liest den ausgelesenen Text (unten)" : " · Quelle, nur lesen") : " · Gedächtnis – die Agenten pflegen es selbst"}
      </p>
      {datei.pfad === hauptDatei && inhalt !== null && inhalt.length > richtwert && (
        <p className="warn-text">
          PROJEKT.md hat {inhalt.length.toLocaleString("de-DE")} Zeichen. Sie geht in jede neue Sitzung ganz mit – Details besser nach notizen/ auslagern.
        </p>
      )}
      {fehler && <div className="fehlerleiste">{fehler}</div>}
      {entwurf !== null ? (
        <textarea className="editor" value={entwurf} onChange={(e) => setEntwurf(e.target.value)} spellCheck={false} />
      ) : inhalt === null ? (
        !fehler && <div className="leer">Lädt …</div>
      ) : markdown ? (
        <div className="vorschau">
          <Markdown text={inhalt} />
        </div>
      ) : (
        <pre className="fest-text">{inhalt}</pre>
      )}
    </>
  );
}
